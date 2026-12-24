# RemoteLink
Connect. Assist. Resolve. Browser-based screen sharing and remote support.

## 1. Database (Neon)
Create a project, open the SQL Editor, run `schema.sql`.

## 2. Run locally (Node 20+)
    cd server && cp .env.example .env   # fill in values
    npm install && npm run dev
    cd ../client && cp .env.example .env
    npm install && npm run dev

## 3. Deploy
- Backend on Render (Web Service): root `server`, build `npm install`, start `npm start`.
  Env: DATABASE_URL, JWT_SECRET, CLIENT_URL (your Vercel URL, no trailing slash).
- Frontend on Vercel: root `client`, preset Vite. Env: VITE_API_URL (your Render URL, no trailing slash).

## Test
Use two computers (or two different browsers) with two accounts. A adds a device and sends B the ID.
B enters it, A accepts and presses "Share my screen".

## Limits
No remote mouse or keyboard control. Restrictive networks may need a TURN server (add it in client/src/Session.tsx).
"Online" means the owner has RemoteLink open.
