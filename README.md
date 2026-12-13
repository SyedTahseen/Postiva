# Postiva: schedule YouTube + Facebook + Instagram + TikTok videos

React + Tailwind front end (`frontend/`), Flask JSON API + scheduler (`app.py`), MongoDB storage.
The status list refreshes live every 5 seconds, uploads show a progress bar.

## Run with Docker (builds the React app too)
    cp .env.example .env   # fill in values
    docker compose up -d --build     # http://localhost:8000
On Koyeb: builder = Dockerfile, port 8000, set the env variables from `.env.example`.

## Develop locally (two terminals)
    pip install -r requirements.txt && python app.py          # API on :5000
    cd frontend && npm install && npm run dev                 # UI on :5173 (proxies /api to :5000)

## Setup notes
- `MONGODB_URI`: Atlas must allow `0.0.0.0/0`; URL-encode special characters in the password.
- Google: enable YouTube Data API v3 and Google Drive API, add test users, redirect URI `BASE_URL/google/callback`.
  Test mode tokens expire after 7 days; unaudited projects may upload as private.
- Facebook: Facebook Login, redirect URI `BASE_URL/facebook/callback`, testers under App roles.
  Works for Pages you admin, not personal profiles.
- Instagram: uses the same Meta app (`FB_APP_ID` / `FB_APP_SECRET`) via Facebook Login + Instagram Graph API (`instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`). Add redirect URI `BASE_URL/instagram/callback` to Facebook Login settings and link your Instagram Business or Creator account to a Facebook Page you admin.
- TikTok: create an app in the TikTok Developer Portal with Login Kit + Content Posting API (`user.info.basic`, `video.publish`, `video.upload`; optionally `user.info.profile`, `user.info.stats`), set `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET`, and add redirect URI `BASE_URL/tiktok/callback`. Unaudited apps can only Direct Post as `Only me` or send to `TikTok Drafts (Inbox)`.
- Queued videos live on the server disk (`data/uploads`) until posted. Free hosts that restart or
  sleep lose them and cannot post while asleep.
- Admin & access control: set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env` and sign in at `/admin/login` to open the standalone Admin panel (`/admin`). Public signups stay `pending` until approved by the admin, and regular users cannot become admins.
- `SECRET_KEY` is required (16+ random chars) and the app refuses to start on a non-localhost `BASE_URL` without it. `PUBLISH_WORKERS` (default 3) sets how many scheduled videos publish in parallel.
