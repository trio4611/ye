# ADAMIN private fanpage

A Node.js + Express fanpage with a server-verified admin login, SQLite-backed sessions, and server-side photo storage.

## Run locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env`.
3. Keep `ADMIN_USERNAME=zeti`. Set `ADMIN_PASSWORD` to your chosen password.
4. Replace `SESSION_SECRET` with a random secret of at least 32 characters.
   - Example generation command: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
5. In this folder, run:
   ```bash
   npm install
   npm start
   ```
6. Open http://localhost:3000
7. Click ADMIN and sign in.

## Deploy online

Use a Node.js host that supports a persistent disk/volume (for example, Render with a persistent disk, Railway with a volume, or a VPS). This app stores uploaded images in `data/uploads`, photo metadata in `data/photos.json`, and sessions in `data/sessions.sqlite`. Attach persistent storage at the app's `data` directory so uploads and sessions survive redeploys/restarts.

Set these environment variables in the host dashboard:
- `ADMIN_USERNAME` = `zeti`
- `ADMIN_PASSWORD` = your password (change the starter password before public deployment)
- `SESSION_SECRET` = a unique random value of 48+ characters
- `NODE_ENV` = `production`
- `PORT` = usually provided automatically by the host

Build command: `npm install`
Start command: `npm start`

Enable HTTPS on the host. Secure session cookies require HTTPS in production. Do not upload `.env` to GitHub or share it. The included `.gitignore` excludes it.

## Security notes

- The password is checked server-side using bcrypt; it is not embedded in frontend HTML/JavaScript.
- Login attempts are rate-limited.
- Sessions use HTTP-only, same-site cookies and are stored in SQLite.
- Admin API endpoints require an authenticated session.
- Images are limited to 5 MB and JPG, PNG, WEBP, or GIF.
- This is a starter deployment, not a substitute for ongoing server maintenance, backups, and monitoring. Anyone can view public gallery images; only management actions are private.
