# Postiva: schedule YouTube + Facebook + Instagram + TikTok videos

React + Tailwind front end (`frontend/`), Flask JSON API + scheduler (`app.py`), MongoDB storage.
The status list refreshes live every 5 seconds, uploads show a progress bar.

## Run with Docker (builds the React app too)
    cp .env.example .env             # fill in values (BASE_URL, SECRET_KEY, MONGODB_URI are required)
    docker compose up -d --build     # http://localhost:8000
Uploads live in the `postiva-data` Docker volume, so they survive rebuilds.
The container has a health check (`GET /healthz`); `docker compose ps` shows `healthy` once MongoDB is reachable.

On Koyeb (or any PaaS): builder = Dockerfile, port 8000, health check path `/healthz`, set the variables from
`.env.example`, and attach a **persistent volume at `/app/data`** (see "Storage" below).

## Develop locally (two terminals)
    pip install -r requirements-dev.txt && python app.py      # API on :5000
    cd frontend && npm install && npm run dev                 # UI on :5173 (proxies /api to :5000)

## Tests
    pip install -r requirements-dev.txt
    python -m pytest
The suite uses in-memory fakes for MongoDB, the scheduler and the Google client libraries, so it needs no
database, network or credentials. GitHub Actions (`.github/workflows/ci.yml`) runs it and builds the front end.

## Production checklist
1. **HTTPS**: set `BASE_URL=https://your.domain`. This turns on secure cookies and HSTS, and every OAuth
   redirect URI below must use the same origin.
2. **Secrets**: `SECRET_KEY` (32+ random chars) and a long unique `ADMIN_PASSWORD`. Never commit `.env`.
   Changing `SECRET_KEY` signs everyone out and invalidates existing thumbnail links.
3. **MongoDB**: use a dedicated database user with read/write on `MONGODB_DB` only. Enable backups: the
   `users` collection holds the platform tokens that let Postiva publish for people.
4. **Storage**: queued videos are files in `DATA_DIR` (`/app/data` in Docker). Put it on a persistent volume;
   on ephemeral disks, restarts delete queued videos (their posts fail with "file is missing").
   The app refuses uploads when less than 512 MB would remain free.
5. **One instance**: run a single instance. Uploads are on local disk, and the in-process scheduler claims posts
   atomically, but a second instance would not see the first one's files. Scale up the machine, not the count.
6. **Reverse proxy**: `TRUSTED_PROXIES` (default 1 for https URLs) tells the app how many proxies set
   `X-Forwarded-*`, so rate limiting sees real client IPs. Set it to `0` when exposing gunicorn directly.
   If your proxy has its own body-size or timeout limits, raise them for `/api/posts` (videos up to 4 GB).
7. **Sign-ups**: new accounts are `pending` until the admin approves them. Set `ALLOW_REGISTRATION=false`
   to close public sign-ups entirely.
8. **Monitoring**: point an uptime monitor at `GET /healthz` (200 = app and database reachable, 503 = database
   down). Logs go to stdout; set `LOG_LEVEL=DEBUG` when troubleshooting.

## What the server enforces
- Passwords: 8 to 128 characters, salted hashes. Login, sign-up and admin login are rate limited per client IP
  (10 failed logins / 5 min, 5 sign-ups / hour, 5 failed admin logins / 15 min), answering `429` with `Retry-After`.
- Cross-site writes are rejected (Origin check on top of `SameSite=Lax` cookies); JSON bodies are capped at 1 MB.
- Security headers on every response (CSP, `nosniff`, frame denial, referrer policy, HSTS on https).
  Adjust the policy with `CONTENT_SECURITY_POLICY` if you add third-party scripts.
- Platform access tokens are redacted from stored error messages and logs.
- Thumbnails are checked by content (JPEG/PNG/WEBP signature), not just file extension.
- Hashed front-end assets are cached for a year; `index.html` is always revalidated so deploys apply instantly.

## Setup notes
- `MONGODB_URI`: Atlas must allow your host's IP (or `0.0.0.0/0`); URL-encode special characters in the password.
  `MONGODB_DB` defaults to `reelclock` (the original database name) if unset.
- Google: enable YouTube Data API v3 and Google Drive API, add test users, redirect URI `BASE_URL/google/callback`.
  Test mode tokens expire after 7 days; unaudited projects may upload as private.
- Facebook: Facebook Login, redirect URI `BASE_URL/facebook/callback`, testers under App roles.
  Works for Pages you admin, not personal profiles.
- Instagram: uses the same Meta app (`FB_APP_ID` / `FB_APP_SECRET`) via Facebook Login + Instagram Graph API (`instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`). Add redirect URI `BASE_URL/instagram/callback` to Facebook Login settings and link your Instagram Business or Creator account to a Facebook Page you admin.
- TikTok: create an app in the TikTok Developer Portal with Login Kit + Content Posting API (`user.info.basic`, `video.publish`, `video.upload`; optionally `user.info.profile`, `user.info.stats`), set `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET`, and add redirect URI `BASE_URL/tiktok/callback`. Unaudited apps can only Direct Post as `Only me` or send to `TikTok Drafts (Inbox)`.
- Admin & access control: set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env` and sign in at `/admin/login` to open the standalone Admin panel (`/admin`). Public signups stay `pending` until approved by the admin, and regular users cannot become admins.
- `PUBLISH_WORKERS` (default 3) sets how many scheduled videos publish in parallel.

## Known limitations
- Platform tokens are stored in MongoDB as plain fields. Protect the database accordingly (network allow-list,
  least-privilege user, encrypted-at-rest cluster).
- Rate-limit counters are in memory, so they reset when the app restarts.
