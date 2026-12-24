import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { io, Socket } from 'socket.io-client';
import Globe from './Globe';
import Session from './Session';
import './style.css';

const URL = (import.meta as any).env.VITE_API_URL ?? 'http://localhost:4000';
const read = () => { try { return localStorage.getItem('rl'); } catch { return null; } };
const nine = (c: string) => c.replace(/(\d{3})(?=\d)/g, '$1 ');

function App() {
  const [token, setToken] = useState(read);
  const [data, setData] = useState<any>(null);
  const [socket, setSocket] = useState<Socket>();
  const [panel, setPanel] = useState('connect');
  const [note, setNote] = useState('');
  const [join, setJoin] = useState(false);

  const save = (t: string | null) => { try { t ? localStorage.setItem('rl', t) : localStorage.removeItem('rl'); } catch {} setToken(t); setData(null); setNote(''); };
  const api = useCallback(async (path: string, body?: any, method = body ? 'POST' : 'GET') => {
    const r = await fetch(`${URL}/api${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) })
      .catch(() => { setNote('Cannot reach the server. It may be waking up, so try again in a minute.'); throw new Error('offline'); });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setNote(j.error ?? 'Request failed.'); if (r.status === 401 && token) save(null); throw new Error(j.error); }
    return j;
  }, [token]);
  const load = useCallback(() => api('/state').then(setData).catch(() => {}), [api]);

  useEffect(() => {
    if (!token) return;
    const s = io(URL, { auth: { token } });
    s.on('refresh', load).on('connect', load).on('disconnect', () => setNote('Connection lost. Reconnecting…'));
    setSocket(s); load();
    return () => { s.disconnect(); };
  }, [token]);

  const act = async (p: Promise<any>, done = '') => { try { await p; setNote(done); load(); } catch {} };
  const notify = (title: string) => { try { if ('Notification' in window && Notification.permission === 'granted') new Notification(title); } catch {} };
  const askNotify = () => { try { if ('Notification' in window) Notification.requestPermission(); } catch {} };
  const getId = () => {
    const add = (at: object = {}) => act(api('/devices', { name: 'This device', ...at }), 'Your ID is ready.');
    if (!navigator.geolocation) return add();
    navigator.geolocation.getCurrentPosition(p => add({ lat: Math.round(p.coords.latitude * 10) / 10, lng: Math.round(p.coords.longitude * 10) / 10 }), () => add());
  };
  const waiting = data?.requests[0];
  useEffect(() => { if (waiting) notify(`${waiting.full_name} wants to connect`); }, [waiting?.id]);
  const form = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };

  if (!token) return (
    <main className="welcome">
      <Globe devices={[]} onPick={() => {}} />
      <form className="card" onSubmit={async e => { const f = form(e); if (join) askNotify(); try { save((await api(join ? '/register' : '/login', f)).token); if (join) { setNote('Account created. Welcome to RemoteLink! Get your ID to start.'); notify('Welcome to RemoteLink'); } } catch {} }}>
        <h1>RemoteLink</h1><p>Connect. Assist. Resolve. See someone’s screen, with their permission, and fix it together.</p>
        {join && <label>Full name<input name="name" autoComplete="name" required /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" minLength={8} autoComplete={join ? 'new-password' : 'current-password'} required /></label>
        <button className="primary">{join ? 'Create account' : 'Sign in'}</button>
        <button type="button" className="link" onClick={() => { setJoin(!join); setNote(''); }}>{join ? 'I already have an account' : 'Create a new account'}</button>
        <p role="alert">{note}</p>
      </form>
    </main>
  );
  if (!data || !socket) return <p className="loading" role="status">{note || 'Loading your devices…'}</p>;
  if (data.session) return <Session key={data.session.id} s={data.session} me={data.me} socket={socket} api={api} />;

  const addDevice = (e: React.FormEvent<HTMLFormElement>) => {
    const f = form(e), el = e.currentTarget;
    const add = (at: object = {}) => act(api('/devices', { name: f.name, ...at }), 'Device added.').then(() => el.reset());
    if (!f.place || !navigator.geolocation) return add();
    navigator.geolocation.getCurrentPosition(p => add({ lat: Math.round(p.coords.latitude * 10) / 10, lng: Math.round(p.coords.longitude * 10) / 10 }), () => add());
  };
  return (
    <main className="home">
      <header><strong>RemoteLink</strong><span>{data.me.full_name}</span><button onClick={() => save(null)}>Sign out</button></header>
      <Globe devices={data.devices} onPick={() => setPanel('devices')} />
      <section className="card panel">
        {panel === 'connect' && <form onSubmit={e => { const f = form(e); act(api('/requests', f), 'Request sent. Waiting for them to accept.'); }}>
          <div className="myid">{data.devices[0]
            ? <><span>Your ID. Share it with your helper.</span><b className="code">{nine(data.devices[0].device_code)}</b>
              <button type="button" onClick={() => { navigator.clipboard.writeText(data.devices[0].device_code); setNote('ID copied.'); }}>Copy ID</button></>
            : <><span>Need help? Create an ID for this device. Allowing location puts it on the globe.</span>
              <button type="button" className="primary" onClick={getId}>Get my ID</button></>}</div>
          <h1>Who are you helping?</h1>
          <label>Their 9-digit device ID<input name="code" inputMode="numeric" placeholder="123 456 789" required /></label>
          <button className="primary">Send request</button></form>}
        {panel === 'devices' && <><h1>Your devices</h1>
          {!data.devices.length && <p>Add this computer to get an ID you can give to a helper.</p>}
          <ul>{data.devices.map((d: any) => <li key={d.id}><div><b>{d.device_name}</b><span className="code">{nine(d.device_code)}</span></div>
            <button onClick={() => navigator.clipboard.writeText(d.device_code).then(() => setNote('ID copied.'))}>Copy ID</button>
            <button className="danger" onClick={() => act(api(`/devices/${d.id}`, undefined, 'DELETE'), 'Device removed.')}>Remove</button></li>)}</ul>
          <form onSubmit={addDevice}><label>Device name<input name="name" placeholder="Work laptop" maxLength={40} required /></label>
            <label className="check"><input type="checkbox" name="place" /> Show on the globe (saves an approximate location)</label>
            <button className="primary">Add device</button></form></>}
        {panel === 'requests' && <><h1>Incoming requests</h1>
          {!data.requests.length && <p>No one is waiting. Requests expire after 10 minutes.</p>}
          <ul>{data.requests.map((r: any) => <li key={r.id}><div><b>{r.full_name}</b><span>{r.email}</span></div>
            <button className="primary" onClick={() => act(api(`/requests/${r.id}`, { accept: true }))}>Accept</button>
            <button onClick={() => act(api(`/requests/${r.id}`, { accept: false }), 'Request declined.')}>Decline</button></li>)}</ul></>}
        {panel === 'settings' && <><form onSubmit={e => { const f = form(e), el = e.currentTarget; act(api('/me', f, 'PATCH').then(() => el.reset()), 'Settings saved.'); }}>
          <h1>Settings</h1><p>{data.me.email}</p>
          <label>Full name<input name="name" defaultValue={data.me.full_name} required /></label>
          <label>Current password (only to change it)<input name="current" type="password" autoComplete="current-password" /></label>
          <label>New password<input name="password" type="password" minLength={8} autoComplete="new-password" /></label>
          <button className="primary">Save changes</button></form></>}
        {panel === 'history' && <><h1>Past sessions</h1>
          {!data.history.length && <p>Your finished sessions will appear here.</p>}
          <ul>{data.history.map((h: any) => <li key={h.id}><div><b>{h.guest_name} helped {h.host_name}</b>
            <span>{new Date(h.started_at).toLocaleString()}, {Math.floor(h.seconds / 60)} min {h.seconds % 60} s, {h.status}</span></div></li>)}</ul></>}
      </section>
      <div className="toasts" aria-live="assertive">
        {data.requests.map((r: any) => <div className="card" key={r.id} role="alertdialog" aria-label="Connection request">
          <p><b>{r.full_name}</b> ({r.email}) wants to connect. Accept only if you know this person.</p>
          <div className="row"><button className="primary" onClick={() => act(api(`/requests/${r.id}`, { accept: true }))}>Accept</button>
            <button onClick={() => act(api(`/requests/${r.id}`, { accept: false }), 'Request declined.')}>Decline</button></div></div>)}
        {note && <button className="note" onClick={() => setNote('')}>{note} (dismiss)</button>}
      </div>
      <nav aria-label="Main">{[['connect', 'Connect'], ['devices', 'Devices'], ['requests', `Requests${data.requests.length ? ` (${data.requests.length})` : ''}`], ['history', 'History'], ['settings', 'Settings']].map(([k, label]) =>
        <button key={k} aria-current={panel === k ? 'page' : undefined} onClick={() => setPanel(k)}>{label}</button>)}</nav>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
