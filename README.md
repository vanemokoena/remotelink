# RemoteLink
**Connect. Assist. Resolve.** Browser-based screen sharing and remote support.

Live: https://remotelink-alpha.vercel.app

## Features
- Register, sign in, change your name or password
- One-tap 9-digit device ID; add and remove devices
- Permission-based connection requests (expire after 10 minutes)
- Screen sharing over WebRTC, with session chat
- Session history and activity records
- Globe home screen with optional approximate location
- Welcome and connection request notifications while the app is open

## Stack
React, TypeScript, Vite, d3-geo, plain CSS | Node, Express, Socket.IO, TypeScript | Neon PostgreSQL (plain SQL) | Vercel + Render

## Database
Run `schema.sql` in the Neon SQL Editor.

## Run locally (Node 20+)
    cd server && cp .env.example .env   # fill in values
    npm install && npm run dev
In a second terminal:

    cd client && cp .env.example .env
    npm install && npm run dev

## Environment variables
| Where | Name | Value |
|---|---|---|
| Render | `DATABASE_URL` | Neon connection string |
| Render | `JWT_SECRET` | long random string |
| Render | `CLIENT_URL` | Vercel address, no trailing slash |
| Vercel | `VITE_API_URL` | Render address with `https://`, no trailing slash |
| Vercel (optional) | `VITE_TURN_URL`, `VITE_TURN_USER`, `VITE_TURN_PASS` | TURN server details |

`VITE_` values are visible in the browser. Never put database or JWT secrets in them.

## Deploy
- **Render** (Web Service): root `server`, build `npm install`, start `npm start`
- **Vercel**: root `client`, preset Vite

## How to use
1. The person needing help signs in, presses **Get my ID** and sends the ID to the helper.
2. The helper enters the ID and sends a request.
3. The person accepts, presses **Share my screen** and picks a window or screen.

## Limitations
- No remote mouse or keyboard control
- Sharing needs a browser that supports screen capture (desktop browsers recommended)
- Restrictive or mobile networks may need a TURN server
- Free Render services sleep when idle, so the first request can take about a minute
- Connection lines between cities on the globe are decorative
