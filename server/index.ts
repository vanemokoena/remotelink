import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { Server } from 'socket.io';

const { DATABASE_URL, JWT_SECRET, CLIENT_URL = 'http://localhost:5173', PORT = 4000 } = process.env;
if (!DATABASE_URL || !JWT_SECRET) throw new Error('Set DATABASE_URL and JWT_SECRET');
const db = new pg.Pool({ connectionString: DATABASE_URL });
const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: CLIENT_URL }), express.json({ limit: '10kb' }));
const http = createServer(app);
const io = new Server(http, { cors: { origin: CLIENT_URL } });
const room = (id: number) => `u${id}`;
const refresh = (...ids: number[]) => ids.forEach(id => io.to(room(id)).emit('refresh'));
const userFrom = (t = '') => (jwt.verify(t, JWT_SECRET) as { id: number }).id;
const token = (id: number) => jwt.sign({ id }, JWT_SECRET, { expiresIn: '7d' });
const fail = (res: express.Response, msg: string, code = 400) => { res.status(code).json({ error: msg }); };
const limit = rateLimit({ windowMs: 15 * 60_000, limit: 30 });

app.post('/api/register', limit, async (req, res) => {
  const { name = '', email = '', password = '' } = req.body;
  if (!String(name).trim() || !/^\S+@\S+\.\S+$/.test(email) || String(password).length < 8)
    return fail(res, 'Enter your name, a valid email and a password of 8+ characters.');
  const [u] = await q(`INSERT INTO users(full_name,email,password_hash) VALUES($1,$2,$3)
    ON CONFLICT(email) DO NOTHING RETURNING id`, [String(name).trim(), String(email).toLowerCase(), await bcrypt.hash(password, 12)]);
  u ? res.json({ token: token(u.id) }) : fail(res, 'That email already has an account. Sign in instead.');
});
app.post('/api/login', limit, async (req, res) => {
  const [u] = await q('SELECT * FROM users WHERE email=$1', [String(req.body.email).toLowerCase()]);
  if (!u || !(await bcrypt.compare(String(req.body.password), u.password_hash))) return fail(res, 'Email or password is incorrect.', 401);
  res.json({ token: token(u.id) });
});

app.use('/api', (req, res, next) => {
  try { res.locals.id = userFrom(req.headers.authorization?.slice(7)); next(); }
  catch { fail(res, 'Please sign in again.', 401); }
});
const activeFor = async (id: number) =>
  (await q(`SELECT s.*, h.full_name host_name, g.full_name guest_name FROM remote_sessions s
    JOIN users h ON h.id=host_id JOIN users g ON g.id=guest_id
    WHERE status='active' AND $1 IN (host_id,guest_id)`, [id]))[0];

const log = (sid: number, uid: number, event: string) =>
  q('INSERT INTO session_activity(session_id,user_id,event) VALUES($1,$2,$3)', [sid, uid, event]);
app.patch('/api/me', limit, async (req, res) => {
  const name = String(req.body.name ?? '').trim(), password = String(req.body.password ?? ''), id = res.locals.id;
  if (!name) return fail(res, 'Enter your name.');
  if (password) {
    const [u] = await q('SELECT password_hash FROM users WHERE id=$1', [id]);
    if (password.length < 8) return fail(res, 'Use 8 or more characters for the new password.');
    if (!(await bcrypt.compare(String(req.body.current), u.password_hash))) return fail(res, 'Current password is incorrect.');
    await q('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(password, 12), id]);
  }
  await q('UPDATE users SET full_name=$1 WHERE id=$2', [name, id]);
  res.json({});
});
app.get('/api/state', async (_req, res) => {
  const id = res.locals.id;
  const [me] = await q('SELECT id,full_name,email FROM users WHERE id=$1', [id]);
  if (!me) return fail(res, 'Account not found.', 401);
  res.json({
    me, session: (await activeFor(id)) ?? null,
    devices: await q('SELECT * FROM devices WHERE user_id=$1 ORDER BY id', [id]),
    requests: await q(`SELECT r.id, u.full_name, u.email FROM connection_requests r JOIN users u ON u.id=requester_id
      WHERE recipient_id=$1 AND status='pending' AND r.created_at > now() - interval '10 minutes'`, [id]),
    history: await q(`SELECT s.id, s.status, s.started_at, h.full_name host_name, g.full_name guest_name,
      EXTRACT(EPOCH FROM COALESCE(ended_at,now())-started_at)::int seconds FROM remote_sessions s
      JOIN users h ON h.id=host_id JOIN users g ON g.id=guest_id
      WHERE $1 IN (host_id,guest_id) ORDER BY s.id DESC LIMIT 30`, [id]),
  });
});
app.post('/api/devices', async (req, res) => {
  const name = String(req.body.name ?? '').trim().slice(0, 40);
  if (!name) return fail(res, 'Give the device a name.');
  const { lat, lng } = req.body;
  const ok = Number.isFinite(lat) && Number.isFinite(lng);
  await q('INSERT INTO devices(user_id,device_name,device_code,lat,lng) VALUES($1,$2,$3,$4,$5)',
    [res.locals.id, name, String(randomInt(100_000_000, 1_000_000_000)), ok ? lat : null, ok ? lng : null]);
  res.json({});
});
app.delete('/api/devices/:id', async (req, res) => {
  await q('DELETE FROM devices WHERE id=$1 AND user_id=$2', [Number(req.params.id), res.locals.id]);
  res.json({});
});
app.post('/api/requests', async (req, res) => {
  const [d] = await q('SELECT user_id FROM devices WHERE device_code=$1', [String(req.body.code).replace(/\D/g, '')]);
  if (!d) return fail(res, 'No device has that ID. Check the 9 digits.', 404);
  if (d.user_id === res.locals.id) return fail(res, 'That is your own device. Use the ID of another person.');
  if (!(await io.in(room(d.user_id)).fetchSockets()).length) return fail(res, 'That person is offline. Ask them to open RemoteLink.');
  await q('INSERT INTO connection_requests(requester_id,recipient_id) VALUES($1,$2)', [res.locals.id, d.user_id]);
  refresh(d.user_id);
  res.json({});
});
app.post('/api/requests/:id', async (req, res) => {
  const id = res.locals.id, accept = req.body.accept === true;
  if (accept && (await activeFor(id))) return fail(res, 'End your current session first.');
  const [r] = await q(`UPDATE connection_requests SET status=$1 WHERE id=$2 AND recipient_id=$3 AND status='pending'
    AND created_at > now() - interval '10 minutes' RETURNING requester_id`, [accept ? 'accepted' : 'rejected', Number(req.params.id), id]);
  if (!r) return fail(res, 'That request has expired.');
  if (accept) {
    if (await activeFor(r.requester_id)) return fail(res, 'They are already in another session.');
    const [n] = await q('INSERT INTO remote_sessions(host_id,guest_id) VALUES($1,$2) RETURNING id', [id, r.requester_id]);
    await log(n.id, id, 'started');
  }
  refresh(id, r.requester_id);
  res.json({});
});
const mine = async (sid: unknown, id: number) => { const s = await activeFor(id); return s && s.id === Number(sid) ? s : null; };
app.post('/api/sessions/:id/end', async (req, res) => {
  const s = await mine(req.params.id, res.locals.id);
  if (!s) return fail(res, 'Session not found.', 404);
  await q(`UPDATE remote_sessions SET status='ended', ended_at=now() WHERE id=$1`, [s.id]);
  await log(s.id, res.locals.id, 'ended');
  refresh(s.host_id, s.guest_id);
  res.json({});
});
app.get('/api/sessions/:id/messages', async (req, res) => {
  res.json(await q(`SELECT m.* FROM messages m JOIN remote_sessions s ON s.id=session_id
    WHERE session_id=$1 AND $2 IN (host_id,guest_id) ORDER BY m.id`, [Number(req.params.id), res.locals.id]));
});
app.post('/api/sessions/:id/messages', async (req, res) => {
  const s = await mine(req.params.id, res.locals.id);
  const text = String(req.body.message ?? '').trim().slice(0, 1000);
  if (!s || !text) return fail(res, 'Message not sent.');
  const [m] = await q('INSERT INTO messages(session_id,sender_id,message) VALUES($1,$2,$3) RETURNING *', [s.id, res.locals.id, text]);
  io.to([room(s.host_id), room(s.guest_id)]).emit('message', m);
  res.json({});
});

io.use((socket, next) => {
  try { socket.data.id = userFrom(socket.handshake.auth.token); next(); } catch { next(new Error('unauthorised')); }
});
io.on('connection', socket => {
  const id = socket.data.id;
  socket.join(room(id));
  const presence = async (online: boolean) => {
    try {
      const s = await activeFor(id);
      if (!s) return;
      await log(s.id, id, online ? 'connected' : 'disconnected');
      io.to(room(s.host_id === id ? s.guest_id : s.host_id)).emit('presence', online);
    } catch (e) { console.error(e); }
  };
  presence(true);
  socket.on('disconnect', async () => { if (!(await io.in(room(id)).fetchSockets()).length) presence(false); });
  socket.on('signal', async data => {
    try {
      const s = await activeFor(socket.data.id);
      if (s && (data.stopped || data.sdp?.type === 'offer')) await log(s.id, socket.data.id, data.stopped ? 'sharing stopped' : 'sharing started');
      if (s) io.to(room(s.host_id === socket.data.id ? s.guest_id : s.host_id)).emit('signal', data);
    } catch (e) { console.error(e); }
  });
});
app.use((e: Error, _req: express.Request, res: express.Response, _n: express.NextFunction) => { console.error(e); fail(res, 'Something went wrong on the server.', 500); });
http.listen(PORT, () => console.log(`RemoteLink API on ${PORT}`));
