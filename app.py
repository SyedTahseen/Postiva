import atexit, base64, hashlib, hmac, io, logging, os, re, json, secrets, shutil, struct, threading, time, uuid, datetime as dt
from concurrent.futures import ThreadPoolExecutor
from functools import wraps
from urllib.parse import urlsplit
import requests
from bson import ObjectId
from bson.errors import InvalidId
from dotenv import load_dotenv
from flask import (Flask, g, request, redirect, session,
                   jsonify, send_from_directory)
from pymongo import MongoClient, ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash, safe_join
from apscheduler.schedulers.background import BackgroundScheduler
from google_auth_oauthlib.flow import Flow
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload, MediaIoBaseDownload

load_dotenv()
E = os.environ.get
logging.basicConfig(
    level=(E("LOG_LEVEL") or "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
log = logging.getLogger("postiva")
BASE = (E("BASE_URL") or "http://localhost:5000").strip().rstrip("/")
if BASE.startswith("http://"):
    os.environ["OAUTHLIB_INSECURE_TRANSPORT"] = "1"
os.environ["OAUTHLIB_RELAX_TOKEN_SCOPE"] = "1"

DATA_DIR = os.path.abspath(E("DATA_DIR") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "data"))
UPLOADS = os.path.join(DATA_DIR, "uploads")
THUMBS = os.path.join(DATA_DIR, "thumbnails")
os.makedirs(UPLOADS, exist_ok=True)
os.makedirs(THUMBS, exist_ok=True)
MAX_VIDEO_BYTES = 4 * 1024 ** 3
MAX_THUMB_BYTES = 2 * 1024 * 1024
MAX_JSON_BYTES = 1024 * 1024
MAX_DESCRIPTION_CHARS = 5000
MIN_PASSWORD_LEN = 8
MAX_PASSWORD_LEN = 128
MIN_FREE_DISK_BYTES = 512 * 1024 ** 2
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_CAROUSEL_ITEMS = 10
POST_TYPES = ("video", "image", "carousel", "text")
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp"}
IMAGE_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}
VIDEO_EXT = {".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v"}
VIDEO_MIME = {
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".avi": "video/x-msvideo",
    ".mkv": "video/x-matroska",
}
THUMB_EXT = {".jpg", ".jpeg", ".png", ".webp"}
THUMB_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}
MIME_TO_EXT = {
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "video/x-msvideo": ".avi",
    "video/x-matroska": ".mkv",
    "video/webm": ".webm",
    "video/x-m4v": ".m4v",
}
YT_SCOPES = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
]
DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly"
DRIVE_SCOPES = [DRIVE_SCOPE]
YT_READ_SCOPE = "https://www.googleapis.com/auth/youtube.readonly"
FB_API = "v21.0"
FB_SCOPES = "business_management,pages_show_list,pages_read_engagement,pages_manage_posts,publish_video"
IG_SCOPES = "business_management,instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement"
FB_PUBLISH_TASKS = {"CREATE_CONTENT", "MANAGE"}
IG_PUBLISH_TASKS = {"CONTENT", "CREATE_CONTENT", "MANAGE"}
TIKTOK_API = "https://open.tiktokapis.com/v2"
TIKTOK_SCOPES = E("TIKTOK_SCOPES") or "user.info.basic,video.publish,video.upload"
TIKTOK_PRIVACY_OPTIONS = ("PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY", "INBOX")
VALID_PLATFORMS = ("youtube", "facebook", "instagram", "tiktok")
EXT_TO_MIME = {
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".avi": "video/x-msvideo",
    ".mkv": "video/x-matroska",
    ".m4v": "video/mp4",
}
ADMIN_USERNAME = (E("ADMIN_USERNAME") or "").strip().lower()
ADMIN_PASSWORD = (E("ADMIN_PASSWORD") or "").strip()
SUPPORT_EMAIL = (E("SUPPORT_EMAIL") or "").strip()

app = Flask(__name__, static_folder=None)
_INSECURE_KEYS = {"", "dev-only-change-me", "change-me", "secret"}
_secret = (E("SECRET_KEY") or "").strip()
if _secret in _INSECURE_KEYS or len(_secret) < 16:
    if BASE.startswith("http://localhost") or BASE.startswith("http://127.0.0.1"):

        _secret = secrets.token_hex(32)
        logging.getLogger(__name__).warning("SECRET_KEY missing/weak: using a temporary random key (dev only).")
    else:
        raise SystemExit("Set SECRET_KEY to a random string of at least 16 characters "
                         "(e.g. python -c \"import secrets; print(secrets.token_hex(32))\").")
app.secret_key = _secret
app.config["MAX_CONTENT_LENGTH"] = MAX_VIDEO_BYTES
app.config.update(SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=BASE.startswith("https"),
                  SESSION_COOKIE_HTTPONLY=True,
                  PERMANENT_SESSION_LIFETIME=dt.timedelta(days=30))
IS_HTTPS = BASE.startswith("https://")
BASE_ORIGIN = "{0.scheme}://{0.netloc}".format(urlsplit(BASE))
IS_LOCAL = urlsplit(BASE).hostname in ("localhost", "127.0.0.1", "::1")
ALLOW_REGISTRATION = (E("ALLOW_REGISTRATION", "true") or "true").strip().lower() not in ("false", "0", "no", "off")


TRUSTED_PROXIES = int(E("TRUSTED_PROXIES") or (1 if IS_HTTPS else 0))
if TRUSTED_PROXIES > 0:
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=TRUSTED_PROXIES, x_proto=TRUSTED_PROXIES)


_SECRET_RE = re.compile(
    r"(?<![A-Za-z_])(access_token|client_secret|refresh_token|fb_exchange_token|code_verifier|code|key)=[^&\s'\"]+"
    r"|\b(Bearer|OAuth)\s+[A-Za-z0-9._~+/-]{20,}=*",
    re.I,
)


def redact(text):
    """Strip OAuth tokens/secrets from text. `requests` puts query strings (incl. access_token) into
    its exception messages, and those messages are stored on posts and shown in the UI."""
    return _SECRET_RE.sub(lambda m: (m.group(1) + "=[redacted]") if m.group(1) else (m.group(2) + " [redacted]"), str(text))


def safe_err(exc, limit=300):
    return redact(exc)[:limit]


class RateLimiter:
    def __init__(self):
        self._hits, self._lock = {}, threading.Lock()

    def _live(self, key, window, now):
        hits = [t for t in self._hits.get(key, ()) if now - t < window]
        if hits:
            self._hits[key] = hits
        else:
            self._hits.pop(key, None)
        return hits

    def blocked(self, key, limit, window):
        """Return seconds until another attempt is allowed (0 = allowed)."""
        now = time.monotonic()
        with self._lock:
            hits = self._live(key, window, now)
            return max(1, int(window - (now - hits[0])) + 1) if len(hits) >= limit else 0

    def record(self, key, window):
        now = time.monotonic()
        with self._lock:
            self._live(key, window, now)
            self._hits.setdefault(key, []).append(now)
            if len(self._hits) > 20000:
                for k in list(self._hits):
                    self._live(k, window, now)

    def reset(self):
        with self._lock:
            self._hits.clear()


limiter = RateLimiter()
RATELIMIT_ENABLED = (E("RATELIMIT_ENABLED", "true") or "true").strip().lower() not in ("false", "0", "no", "off")


def client_ip():
    return request.remote_addr or "unknown"


if not E("MONGODB_URI"):
    raise SystemExit("Set the MONGODB_URI environment variable.")
mongo = MongoClient(E("MONGODB_URI"), serverSelectionTimeoutMS=10000)
mdb = mongo[E("MONGODB_DB") or "reelclock"]
users, posts = mdb.users, mdb.posts
try:
    users.create_index("username", unique=True)
    posts.create_index([("status", 1), ("publish_at", 1)])
    posts.create_index([("user_id", 1), ("publish_at", 1)])
except PyMongoError as exc:
    raise SystemExit(f"Cannot reach MongoDB ({type(exc).__name__}). Check MONGODB_URI and that the "
                     f"database allows connections from this host.")


def now_utc():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")


def scopes_from_token_json(tok):
    if not tok:
        return set()
    try:
        info = json.loads(tok)
        scopes = info.get("scopes") or []
        if isinstance(scopes, str):
            return set(scopes.split())
        return set(scopes)
    except Exception:
        return set()


def ensure_user_migration():
    """Migrate legacy users created before approval gating and decouple legacy Drive tokens."""
    users.update_many({"status": {"$exists": False}}, {"$set": {"status": "approved"}})

    for u in users.find({"drive_token": {"$in": [None, ""]}, "drive_disconnected": {"$ne": True}}):
        tok = None
        for ch in (u.get("yt_channels") or []):
            if ch and ch.get("google_token") and DRIVE_SCOPE in scopes_from_token_json(ch.get("google_token")):
                tok = ch["google_token"]
                break
        if not tok and u.get("google_token") and DRIVE_SCOPE in scopes_from_token_json(u.get("google_token")):
            tok = u["google_token"]
        if tok:
            users.update_one({"_id": u["_id"]}, {"$set": {"drive_token": tok, "drive_disconnected": False}})


ensure_user_migration()


def doc(d):
    """Add template-friendly fields to a Mongo document."""
    if d:
        d["id"] = str(d["_id"])
        d["tile"] = int(d["id"][-4:], 16) % 5
    return d


def is_admin_session():
    return bool(session.get("is_admin")) and bool(ADMIN_USERNAME and ADMIN_PASSWORD)


def is_approved(u):
    return bool(u) and u.get("status") == "approved"


def parse_publish_utc(raw):
    when = dt.datetime.fromisoformat(str(raw or "").replace("Z", "+00:00"))
    return when.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")


def public_yt_channel(ch):
    if not ch:
        return None
    return {
        "id": ch.get("id") or "primary",
        "title": ch.get("title") or "YouTube Channel",
        "handle": ch.get("handle") or "",
        "description": ch.get("description") or "",
        "avatar": ch.get("avatar"),
        "subscribers": ch.get("subscribers"),
        "videos": ch.get("videos"),
        "views": ch.get("views"),
        "url": ch.get("url"),
        "drive": bool(ch.get("drive")),
        "yt_read": bool(ch.get("yt_read")),
        "synced_at": ch.get("synced_at"),
    }


def user_yt_channels(u):
    raw = u.get("yt_channels") or []
    out = []
    for item in raw:
        if item and item.get("google_token"):
            entry = dict(item)
            sc = scopes_from_token_json(entry["google_token"])
            entry["id"] = entry.get("id") or "primary"
            entry["title"] = entry.get("title") or "YouTube Channel"
            entry["drive"] = DRIVE_SCOPE in sc
            entry["yt_read"] = YT_READ_SCOPE in sc
            out.append(entry)
    if out:
        return out
    if u.get("google_token"):
        ch = u.get("yt_channel") or {}
        sc = scopes_from_token_json(u["google_token"])
        return [{
            "id": ch.get("id") or "primary",
            "title": ch.get("title") or "YouTube Channel",
            "handle": ch.get("handle") or "",
            "description": ch.get("description") or "",
            "avatar": ch.get("avatar"),
            "subscribers": ch.get("subscribers"),
            "videos": ch.get("videos"),
            "views": ch.get("views"),
            "url": ch.get("url"),
            "synced_at": ch.get("synced_at"),
            "google_token": u["google_token"],
            "drive": DRIVE_SCOPE in sc,
            "yt_read": YT_READ_SCOPE in sc,
        }]
    return []


def get_yt_channel_entry(u, channel_id=None, strict=False):
    chs = user_yt_channels(u)
    if not chs:
        return None
    if channel_id:
        for c in chs:
            if c.get("id") == channel_id:
                return c
        return None if strict else chs[0]
    default_id = u.get("yt_default_channel_id")
    if default_id:
        for c in chs:
            if c.get("id") == default_id:
                return c
    return chs[0]


def sync_yt_default_fields(chs, default_id=None):
    cleaned = [dict(c) for c in (chs or []) if c and c.get("google_token")]
    if not cleaned:
        return {
            "yt_channels": [],
            "yt_default_channel_id": None,
            "google_token": None,
            "yt_channel": None,
        }
    active = next((c for c in cleaned if default_id and c.get("id") == default_id), cleaned[0])
    return {
        "yt_channels": cleaned,
        "yt_default_channel_id": active["id"],
        "google_token": active["google_token"],
        "yt_channel": public_yt_channel(active),
    }


def google_scopes_of(u, channel_id=None):
    if channel_id:
        entry = get_yt_channel_entry(u, channel_id=channel_id, strict=True)
        return scopes_from_token_json(entry.get("google_token") if entry else None)
    all_scopes = set()
    for ch in user_yt_channels(u):
        all_scopes |= scopes_from_token_json(ch.get("google_token"))
    return all_scopes


def google_creds(u, channel_id=None, strict=False):
    entry = get_yt_channel_entry(u, channel_id=channel_id, strict=strict)
    if not entry or not entry.get("google_token"):
        return None
    creds = Credentials.from_authorized_user_info(json.loads(entry["google_token"]))
    if creds.expired and creds.refresh_token:
        creds.refresh(GoogleRequest())
        new_tok = creds.to_json()
        chs = user_yt_channels(u)
        for c in chs:
            if c.get("id") == entry.get("id"):
                c["google_token"] = new_tok
                break
        synced = sync_yt_default_fields(chs, default_id=u.get("yt_default_channel_id"))
        users.update_one({"_id": u["_id"]}, {"$set": synced})
        u.update(synced)
    return creds


def find_legacy_drive_token(u):
    if u.get("drive_disconnected"):
        return None
    chs = user_yt_channels(u)
    if not chs:
        return None
    default_entry = get_yt_channel_entry(u)
    if default_entry and DRIVE_SCOPE in scopes_from_token_json(default_entry.get("google_token")):
        return default_entry["google_token"]
    for c in chs:
        if DRIVE_SCOPE in scopes_from_token_json(c.get("google_token")):
            return c["google_token"]
    return None


def has_drive_connection(u):
    return bool(u.get("drive_token")) or bool(find_legacy_drive_token(u))


def google_drive_creds(u):
    tok = u.get("drive_token")
    if not tok:
        tok = find_legacy_drive_token(u)
        if tok and u.get("_id"):
            users.update_one({"_id": u["_id"]}, {"$set": {"drive_token": tok, "drive_disconnected": False}})
            u["drive_token"] = tok
            u["drive_disconnected"] = False
    if not tok or DRIVE_SCOPE not in scopes_from_token_json(tok):
        return None
    creds = Credentials.from_authorized_user_info(json.loads(tok))
    if creds.expired and creds.refresh_token:
        creds.refresh(GoogleRequest())
        new_tok = creds.to_json()
        if u.get("_id"):
            users.update_one({"_id": u["_id"]}, {"$set": {"drive_token": new_tok}})
        u["drive_token"] = new_tok
    return creds


def fetch_drive_account(creds):
    try:
        drive = build("drive", "v3", credentials=creds, cache_discovery=False)
        about = drive.about().get(
            fields="user(displayName,emailAddress,photoLink),storageQuota(limit,usage,usageInDrive)"
        ).execute()
        uinfo = about.get("user") or {}
        quota = about.get("storageQuota") or {}
        limit_raw = quota.get("limit")
        usage_raw = quota.get("usage")
        return {
            "name": uinfo.get("displayName") or uinfo.get("emailAddress") or "Google Drive",
            "email": uinfo.get("emailAddress") or "",
            "avatar": uinfo.get("photoLink"),
            "storage_used": int(usage_raw) if usage_raw is not None else None,
            "storage_limit": int(limit_raw) if limit_raw else None,
            "synced_at": now_utc(),
        }
    except Exception:
        return None


def fetch_youtube_channel(creds):
    try:
        yt = build("youtube", "v3", credentials=creds, cache_discovery=False)
        resp = yt.channels().list(part="snippet,statistics", mine=True).execute()
        items = resp.get("items") or []
        if not items:
            return None
        ch = items[0]
        sn = ch.get("snippet") or {}
        st = ch.get("statistics") or {}
        thumbs = sn.get("thumbnails") or {}
        avatar = (thumbs.get("medium") or thumbs.get("default") or {}).get("url")
        handle = sn.get("customUrl") or ""
        cid = ch.get("id", "")
        url = f"https://youtube.com/{handle}" if handle else f"https://youtube.com/channel/{cid}"
        return {
            "id": cid,
            "title": sn.get("title") or "YouTube Channel",
            "handle": handle,
            "description": (sn.get("description") or "")[:240],
            "avatar": avatar,
            "subscribers": None if st.get("hiddenSubscriberCount") else int(st.get("subscriberCount") or 0),
            "videos": int(st.get("videoCount") or 0),
            "views": int(st.get("viewCount") or 0),
            "url": url,
            "synced_at": now_utc(),
        }
    except Exception:
        return None


def _normalize_tasks(raw):
    out, seen = [], set()
    for t in (raw or []):
        s = str(t or "").strip().upper()
        if s and s not in seen:
            seen.add(s)
            out.append(s)
    return out


def _classify_fb_access(tasks, has_token, explicit_can_publish=None):
    norm = _normalize_tasks(tasks)
    if norm:
        has_pub_task = any(t in FB_PUBLISH_TASKS for t in norm)
        can_pub = bool(has_token and has_pub_task)
        access_type = "full" if "MANAGE" in norm else "partial"
    elif explicit_can_publish is not None:
        can_pub = bool(has_token and explicit_can_publish)
        access_type = "full" if can_pub else "partial"
    else:
        can_pub = bool(has_token)
        access_type = "full" if can_pub else "partial"
    return {
        "tasks": norm,
        "can_publish": can_pub,
        "access_level": "publish" if can_pub else "view",
        "access_type": access_type,
    }


def _classify_ig_access(tasks, has_token=True, explicit_can_publish=None):
    norm = _normalize_tasks(tasks)
    if norm:
        has_pub_task = any(t in IG_PUBLISH_TASKS for t in norm)
        can_pub = bool(has_token and has_pub_task)
        access_type = "full" if "MANAGE" in norm else "partial"
    elif explicit_can_publish is not None:
        can_pub = bool(has_token and explicit_can_publish)
        access_type = "full" if can_pub else "partial"
    else:
        can_pub = bool(has_token)
        access_type = "full" if can_pub else "partial"
    return {
        "tasks": norm,
        "can_publish": can_pub,
        "access_level": "publish" if can_pub else "view",
        "access_type": access_type,
    }


def _meta_paginate(url, params, max_pages=10, timeout=20):
    """Fetch paginated Graph API edge items. Returns list on success, or None if the first call errors."""
    items = []
    next_url = url
    cur_params = dict(params or {})
    for idx in range(max_pages):
        try:
            r = requests.get(next_url, params=cur_params if idx == 0 else None, timeout=timeout).json()
        except Exception:
            return None if idx == 0 else items
        if not isinstance(r, dict) or "error" in r:
            return None if idx == 0 else items
        batch = r.get("data")
        if isinstance(batch, list):
            items.extend(batch)
        next_url = (r.get("paging") or {}).get("next")
        if not next_url:
            break
    return items


def _fetch_user_businesses(user_token):
    g_url = f"https://graph.facebook.com/{FB_API}/me/businesses"
    rows = _meta_paginate(g_url, {"fields": "id,name,permitted_tasks", "limit": 100, "access_token": user_token})
    if rows is None:
        rows = _meta_paginate(g_url, {"fields": "id,name", "limit": 100, "access_token": user_token})
    return [b for b in (rows or []) if isinstance(b, dict) and b.get("id")]


def _merge_fb_page_entry(existing, incoming):
    if not existing:
        return dict(incoming)
    merged = dict(existing)
    for k in ("name", "category", "followers", "likes", "link", "avatar", "synced_at"):
        if incoming.get(k) is not None and (merged.get(k) is None or merged.get(k) in ("", "Facebook Page")):
            merged[k] = incoming[k]
    if incoming.get("access_token") and not merged.get("access_token"):
        merged["access_token"] = incoming["access_token"]
    tasks = _normalize_tasks((existing.get("tasks") or []) + (incoming.get("tasks") or []))
    merged["tasks"] = tasks
    if incoming.get("business_id") and not merged.get("business_id"):
        merged["business_id"] = incoming["business_id"]
    if incoming.get("business_name") and not merged.get("business_name"):
        merged["business_name"] = incoming["business_name"]
    if incoming.get("business_relation") and not merged.get("business_relation"):
        merged["business_relation"] = incoming["business_relation"]
    if incoming.get("source") == "business_portfolio" or merged.get("business_id"):
        merged["source"] = "business_portfolio"
    else:
        merged["source"] = merged.get("source") or incoming.get("source") or "direct"
    acc = _classify_fb_access(merged["tasks"], bool(merged.get("access_token")))
    merged.update(acc)
    return merged


def _normalize_fb_page(pg):
    entry = dict(pg)
    entry["id"] = str(entry["id"])
    entry["name"] = entry.get("name") or "Facebook Page"
    entry["link"] = entry.get("link") or f"https://facebook.com/{entry['id']}"
    entry["source"] = entry.get("source") or ("business_portfolio" if entry.get("business_id") else "direct")
    tasks = _normalize_tasks(entry.get("tasks") or entry.get("permitted_tasks") or [])
    acc = _classify_fb_access(tasks, bool(entry.get("access_token")), explicit_can_publish=entry.get("can_publish") if not tasks else None)
    entry.update(acc)
    return entry


def public_fb_page(pg):
    if not pg:
        return None
    norm = _normalize_fb_page(pg)
    return {
        "id": norm.get("id"),
        "name": norm.get("name") or "Facebook Page",
        "category": norm.get("category"),
        "followers": norm.get("followers"),
        "likes": norm.get("likes"),
        "link": norm.get("link") or (f"https://facebook.com/{norm.get('id')}" if norm.get("id") else None),
        "avatar": norm.get("avatar"),
        "synced_at": norm.get("synced_at"),
        "can_publish": bool(norm.get("can_publish")),
        "access_level": norm.get("access_level") or ("publish" if norm.get("can_publish") else "view"),
        "access_type": norm.get("access_type") or "full",
        "tasks": norm.get("tasks") or [],
        "source": norm.get("source") or "direct",
        "business_id": norm.get("business_id"),
        "business_name": norm.get("business_name"),
        "business_relation": norm.get("business_relation"),
    }


def user_fb_pages(u):
    raw = u.get("fb_pages") or []
    out = [_normalize_fb_page(p) for p in raw if isinstance(p, dict) and p.get("id")]
    if out:
        return out
    if u.get("fb_page_id") and u.get("fb_page_token"):
        pg = u.get("fb_page") or {}
        return [_normalize_fb_page({
            "id": u["fb_page_id"],
            "name": pg.get("name") or u.get("fb_page_name") or "Facebook Page",
            "category": pg.get("category"),
            "followers": pg.get("followers"),
            "likes": pg.get("likes"),
            "link": pg.get("link") or f"https://facebook.com/{u['fb_page_id']}",
            "avatar": pg.get("avatar"),
            "access_token": u["fb_page_token"],
            "synced_at": pg.get("synced_at"),
            "source": "direct",
        })]
    return []


def get_fb_page_entry(u, page_id=None, strict=False):
    pages = user_fb_pages(u)
    if not pages:
        return None
    if page_id:
        for p in pages:
            if p.get("id") == str(page_id):
                return p
        return None if strict else pages[0]
    default_id = u.get("fb_page_id")
    if default_id:
        for p in pages:
            if p.get("id") == str(default_id):
                return p
    publishable = [p for p in pages if p.get("can_publish") and p.get("access_token")]
    return publishable[0] if publishable else pages[0]


def sync_fb_default_fields(pages, default_id=None):
    cleaned = [_normalize_fb_page(p) for p in (pages or []) if isinstance(p, dict) and p.get("id")]
    if not cleaned:
        return {
            "fb_pages": [],
            "fb_page_id": None,
            "fb_page_name": None,
            "fb_page_token": None,
            "fb_page": None,
        }
    publishable = [p for p in cleaned if p.get("can_publish") and p.get("access_token")]
    active = next((p for p in publishable if default_id and p.get("id") == str(default_id)), None)
    if not active and publishable:
        active = publishable[0]
    if not active:
        active = next((p for p in cleaned if default_id and p.get("id") == str(default_id)), cleaned[0])
    return {
        "fb_pages": cleaned,
        "fb_page_id": active["id"],
        "fb_page_name": active.get("name") or "Facebook Page",
        "fb_page_token": active.get("access_token") or None,
        "fb_page": public_fb_page(active),
    }


def fetch_facebook_page(page_id, page_token):
    if not page_id or not page_token:
        return None
    try:
        r = requests.get(
            f"https://graph.facebook.com/{FB_API}/{page_id}",
            params={
                "fields": "id,name,category,followers_count,fan_count,link,picture.type(large),tasks",
                "access_token": page_token,
            },
            timeout=15,
        ).json()
        if "error" in r or "id" not in r:
            return None
        out = {
            "id": str(r.get("id")),
            "name": r.get("name"),
            "category": r.get("category"),
            "followers": r.get("followers_count"),
            "likes": r.get("fan_count"),
            "link": r.get("link") or f"https://facebook.com/{r.get('id')}",
            "avatar": (r.get("picture") or {}).get("data", {}).get("url"),
            "synced_at": now_utc(),
        }
        if r.get("tasks") is not None:
            out["tasks"] = _normalize_tasks(r.get("tasks"))
        return out
    except Exception:
        return None


def _build_fb_page_item(item, source="direct", business=None, relation=None):
    pid = str(item["id"])
    biz_obj = item.get("business") if isinstance(item.get("business"), dict) else None
    biz_id = (business or {}).get("id") or (biz_obj or {}).get("id")
    biz_name = (business or {}).get("name") or (biz_obj or {}).get("name")
    tasks = _normalize_tasks(item.get("tasks") or item.get("permitted_tasks") or [])
    token = item.get("access_token") or None
    eff_source = "business_portfolio" if (source == "business_portfolio" or biz_id) else "direct"
    acc = _classify_fb_access(tasks, bool(token))
    return {
        "id": pid,
        "name": item.get("name") or "Facebook Page",
        "category": item.get("category"),
        "followers": item.get("followers_count"),
        "likes": item.get("fan_count"),
        "link": item.get("link") or f"https://facebook.com/{pid}",
        "avatar": (item.get("picture") or {}).get("data", {}).get("url"),
        "access_token": token,
        "source": eff_source,
        "business_id": str(biz_id) if biz_id else None,
        "business_name": biz_name,
        "business_relation": relation,
        "synced_at": now_utc(),
        **acc,
    }


def fetch_facebook_pages_list(user_token):
    if not user_token:
        return []
    g_url = f"https://graph.facebook.com/{FB_API}"
    full_fields = "id,name,category,access_token,tasks,followers_count,fan_count,link,picture.type(large),business{id,name}"
    mid_fields = "id,name,category,access_token,tasks,picture.type(large)"
    basic_fields = "id,name,category,access_token,picture.type(large)"
    biz_full_fields = "id,name,category,access_token,tasks,permitted_tasks,followers_count,fan_count,link,picture.type(large)"
    biz_mid_fields = "id,name,category,access_token,tasks,picture.type(large)"
    biz_basic_fields = "id,name,category,picture.type(large)"

    pages_by_id = {}

    def _add(item, source="direct", business=None, relation=None):
        if not isinstance(item, dict) or not item.get("id"):
            return
        entry = _build_fb_page_item(item, source=source, business=business, relation=relation)
        pid = entry["id"]
        pages_by_id[pid] = _merge_fb_page_entry(pages_by_id.get(pid), entry)

    def _fetch_edge(url, field_candidates):
        for fields in field_candidates:
            rows = _meta_paginate(url, {"fields": fields, "limit": 100, "access_token": user_token})
            if rows is not None:
                return rows
        return []

    for item in _fetch_edge(f"{g_url}/me/accounts", (full_fields, mid_fields, basic_fields)):
        _add(item, source="direct")

    for biz in _fetch_user_businesses(user_token):
        biz_id = str(biz["id"])
        for edge, relation in (("owned_pages", "owned"), ("client_pages", "client")):
            rows = _fetch_edge(
                f"{g_url}/{biz_id}/{edge}",
                (biz_full_fields, biz_mid_fields, biz_basic_fields),
            )
            for item in rows:
                _add(item, source="business_portfolio", business=biz, relation=relation)

    # For Business Portfolio pages returned without a Page token, attempt a direct lookup (non-fatal).
    for pid, entry in list(pages_by_id.items()):
        if entry.get("access_token"):
            continue
        try:
            r = requests.get(
                f"{g_url}/{pid}",
                params={"fields": "access_token,tasks,permitted_tasks", "access_token": user_token},
                timeout=15,
            ).json()
            if isinstance(r, dict) and "error" not in r:
                extra_tasks = _normalize_tasks((entry.get("tasks") or []) + (r.get("tasks") or []) + (r.get("permitted_tasks") or []))
                tok = r.get("access_token") or None
                entry["tasks"] = extra_tasks
                if tok:
                    entry["access_token"] = tok
                entry.update(_classify_fb_access(extra_tasks, bool(entry.get("access_token"))))
                pages_by_id[pid] = entry
        except Exception:
            pass

    result = list(pages_by_id.values())
    result.sort(key=lambda p: (0 if p.get("can_publish") else 1, (p.get("name") or "").lower()))
    return result


def _normalize_ig_account(acct):
    entry = dict(acct)
    entry["id"] = str(entry["id"])
    username = (entry.get("username") or "").lstrip("@")
    entry["username"] = username
    entry["name"] = entry.get("name") or (f"@{username}" if username else "Instagram Account")
    entry["url"] = entry.get("url") or (f"https://www.instagram.com/{username}/" if username else None)
    entry["source"] = entry.get("source") or ("business_portfolio" if entry.get("business_id") else "direct")
    tasks = _normalize_tasks(entry.get("tasks") or entry.get("permitted_tasks") or [])
    explicit_pub = entry.get("can_publish") if not tasks else None
    has_tok = bool(entry.get("access_token") or entry.get("has_token", True))
    if "access_token" in entry and entry["access_token"] is None and explicit_pub is None and not tasks:
        has_tok = True
    acc = _classify_ig_access(tasks, has_token=has_tok, explicit_can_publish=explicit_pub)
    entry.update(acc)
    return entry


def public_ig_account(acct):
    if not acct:
        return None
    norm = _normalize_ig_account(acct)
    username = norm.get("username") or ""
    return {
        "id": norm.get("id"),
        "username": username,
        "name": norm.get("name") or (f"@{username}" if username else "Instagram Account"),
        "avatar": norm.get("avatar"),
        "followers": norm.get("followers"),
        "media_count": norm.get("media_count"),
        "page_id": norm.get("page_id"),
        "page_name": norm.get("page_name"),
        "url": norm.get("url") or (f"https://www.instagram.com/{username}/" if username else None),
        "synced_at": norm.get("synced_at"),
        "can_publish": bool(norm.get("can_publish")),
        "access_level": norm.get("access_level") or ("publish" if norm.get("can_publish") else "view"),
        "access_type": norm.get("access_type") or "full",
        "tasks": norm.get("tasks") or [],
        "source": norm.get("source") or "direct",
        "business_id": norm.get("business_id"),
        "business_name": norm.get("business_name"),
        "business_relation": norm.get("business_relation"),
    }


def user_ig_accounts(u):
    raw = u.get("ig_accounts") or []
    return [_normalize_ig_account(a) for a in raw if isinstance(a, dict) and a.get("id")]


def get_ig_account_entry(u, ig_id=None, strict=False):
    accts = user_ig_accounts(u)
    if not accts:
        return None
    if ig_id:
        for a in accts:
            if a.get("id") == str(ig_id):
                return a
        return None if strict else accts[0]
    publishable = [a for a in accts if a.get("can_publish")]
    return publishable[0] if publishable else accts[0]


def _merge_ig_entry(existing, incoming):
    if not existing:
        return dict(incoming)
    merged = dict(existing)
    for k in ("username", "name", "avatar", "followers", "media_count", "page_id", "page_name", "url", "synced_at"):
        if incoming.get(k) is not None and not merged.get(k):
            merged[k] = incoming[k]
    if incoming.get("access_token") and not merged.get("access_token"):
        merged["access_token"] = incoming["access_token"]
    tasks = _normalize_tasks((existing.get("tasks") or []) + (incoming.get("tasks") or []))
    merged["tasks"] = tasks
    if incoming.get("business_id") and not merged.get("business_id"):
        merged["business_id"] = incoming["business_id"]
    if incoming.get("business_name") and not merged.get("business_name"):
        merged["business_name"] = incoming["business_name"]
    if incoming.get("business_relation") and not merged.get("business_relation"):
        merged["business_relation"] = incoming["business_relation"]
    if incoming.get("source") == "business_portfolio" or merged.get("business_id"):
        merged["source"] = "business_portfolio"
    else:
        merged["source"] = merged.get("source") or incoming.get("source") or "direct"
    # If ANY discovery path grants publish access, preserve publishability.
    if existing.get("can_publish") or incoming.get("can_publish"):
        merged["can_publish"] = True
        merged["access_level"] = "publish"
        merged["access_type"] = "full" if ("MANAGE" in tasks or existing.get("access_type") == "full" or incoming.get("access_type") == "full") else "partial"
    else:
        merged.update(_classify_ig_access(tasks, has_token=True, explicit_can_publish=False))
    return merged


def fetch_instagram_accounts_list(user_token):
    if not user_token:
        return []
    g_url = f"https://graph.facebook.com/{FB_API}"
    page_full_fields = (
        "id,name,access_token,tasks,business{id,name},"
        "instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count},"
        "connected_instagram_account{id,username,name,profile_picture_url,followers_count,media_count}"
    )
    page_mid_fields = (
        "id,name,access_token,tasks,"
        "instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count},"
        "connected_instagram_account{id,username,name,profile_picture_url,followers_count,media_count}"
    )
    page_basic_fields = (
        "id,name,access_token,"
        "instagram_business_account{id,username,name,profile_picture_url},"
        "connected_instagram_account{id,username,name,profile_picture_url}"
    )
    ig_full_fields = "id,username,name,profile_picture_url,followers_count,media_count,tasks"
    ig_basic_fields = "id,username,name,profile_picture_url"

    accounts_by_id = {}

    def _add_ig(ig, page=None, source="direct", business=None, relation=None, tasks=None):
        if not isinstance(ig, dict) or not ig.get("id"):
            return
        ig_id = str(ig["id"])
        username = (ig.get("username") or "").lstrip("@")
        biz_obj = (page or {}).get("business") if isinstance((page or {}).get("business"), dict) else None
        biz_id = (business or {}).get("id") or (biz_obj or {}).get("id")
        biz_name = (business or {}).get("name") or (biz_obj or {}).get("name")
        raw_tasks = tasks if tasks is not None else (
            (page or {}).get("tasks")
            or (page or {}).get("permitted_tasks")
            or ig.get("tasks")
            or ig.get("permitted_tasks")
            or []
        )
        norm_tasks = _normalize_tasks(raw_tasks)
        eff_source = "business_portfolio" if (source == "business_portfolio" or biz_id) else "direct"
        if page is not None:
            # Linked via Facebook Page: publishing IG content requires CREATE_CONTENT or MANAGE on the Page (when tasks returned).
            page_acc = _classify_fb_access(norm_tasks, has_token=bool(page.get("access_token") or user_token))
            can_pub = page_acc["can_publish"]
            acc = {
                "tasks": norm_tasks,
                "can_publish": can_pub,
                "access_level": "publish" if can_pub else "view",
                "access_type": page_acc["access_type"],
            }
        else:
            acc = _classify_ig_access(norm_tasks, has_token=bool(user_token))
        entry = {
            "id": ig_id,
            "username": username,
            "name": ig.get("name") or (f"@{username}" if username else "Instagram Account"),
            "avatar": ig.get("profile_picture_url"),
            "followers": ig.get("followers_count"),
            "media_count": ig.get("media_count"),
            "page_id": str(page["id"]) if page and page.get("id") else None,
            "page_name": (page or {}).get("name") or (None if not page else "Facebook Page"),
            "url": f"https://www.instagram.com/{username}/" if username else None,
            "access_token": (page or {}).get("access_token") or None,
            "source": eff_source,
            "business_id": str(biz_id) if biz_id else None,
            "business_name": biz_name,
            "business_relation": relation,
            "synced_at": now_utc(),
            **acc,
        }
        accounts_by_id[ig_id] = _merge_ig_entry(accounts_by_id.get(ig_id), entry)

    def _fetch_edge(url, field_candidates):
        for fields in field_candidates:
            rows = _meta_paginate(url, {"fields": fields, "limit": 100, "access_token": user_token})
            if rows is not None:
                return rows
        return []

    for page in _fetch_edge(f"{g_url}/me/accounts", (page_full_fields, page_mid_fields, page_basic_fields)):
        ig = page.get("instagram_business_account") or page.get("connected_instagram_account")
        if ig and ig.get("id"):
            _add_ig(ig, page=page, source="direct")

    for biz in _fetch_user_businesses(user_token):
        biz_id = str(biz["id"])
        # 1) IG accounts connected to Business Portfolio owned/client Facebook Pages
        for edge, relation in (("owned_pages", "owned"), ("client_pages", "client")):
            rows = _fetch_edge(
                f"{g_url}/{biz_id}/{edge}",
                (page_mid_fields, page_basic_fields),
            )
            for page in rows:
                ig = page.get("instagram_business_account") or page.get("connected_instagram_account")
                if ig and ig.get("id"):
                    _add_ig(ig, page=page, source="business_portfolio", business=biz, relation=relation)

        # 2) IG accounts directly assigned to the Business Portfolio
        for ig_edge, relation in (
            ("owned_instagram_assets", "owned"),
            ("client_instagram_assets", "client"),
            ("instagram_accounts", "owned"),
            ("owned_instagram_accounts", "owned"),
            ("client_instagram_accounts", "client"),
        ):
            rows = _fetch_edge(f"{g_url}/{biz_id}/{ig_edge}", (ig_full_fields, ig_basic_fields))
            for ig in rows:
                _add_ig(ig, page=None, source="business_portfolio", business=biz, relation=relation)

    result = list(accounts_by_id.values())
    result.sort(key=lambda a: (0 if a.get("can_publish") else 1, (a.get("username") or a.get("name") or "").lower()))
    return result


def tiktok_scopes_of(u):
    tok = u.get("tiktok_token") or {}
    raw = tok.get("scope") or ""
    return {s.strip() for s in re.split(r"[,\s]+", raw) if s.strip()}


def tiktok_access_token(u):
    """Return a valid TikTok access token, refreshing & rotating refresh_token when expired."""
    tok = u.get("tiktok_token")
    if not tok or not tok.get("access_token"):
        raise RuntimeError("TikTok account is not connected.")
    now_ts = int(time.time())
    if tok.get("expires_at", 0) > now_ts + 300:
        return tok["access_token"]
    refresh_tok = tok.get("refresh_token")
    if not refresh_tok:
        return tok["access_token"]
    r = requests.post(
        f"{TIKTOK_API}/oauth/token/",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data={
            "client_key": E("TIKTOK_CLIENT_KEY", ""),
            "client_secret": E("TIKTOK_CLIENT_SECRET", ""),
            "grant_type": "refresh_token",
            "refresh_token": refresh_tok,
        },
        timeout=20,
    ).json()
    if not r.get("access_token"):
        msg = r.get("error_description") or r.get("error") or "TikTok token refresh failed. Please reconnect TikTok."
        raise RuntimeError(msg)
    new_tok = {
        "access_token": r["access_token"],
        "refresh_token": r.get("refresh_token") or refresh_tok,
        "expires_at": now_ts + int(r.get("expires_in") or 86400),
        "refresh_expires_at": now_ts + int(r.get("refresh_expires_in") or 31536000),
        "open_id": r.get("open_id") or tok.get("open_id"),
        "scope": r.get("scope") or tok.get("scope") or "",
    }
    users.update_one({"_id": u["_id"]}, {"$set": {"tiktok_token": new_tok}})
    u["tiktok_token"] = new_tok
    return new_tok["access_token"]


def tiktok_creator_info(access_token):
    try:
        r = requests.post(
            f"{TIKTOK_API}/post/publish/creator_info/query/",
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json; charset=UTF-8",
            },
            timeout=15,
        ).json()
        if (r.get("error") or {}).get("code") == "ok":
            return r.get("data") or {}
    except Exception:
        pass
    return {}


def fetch_tiktok_profile(u):
    if not u.get("tiktok_token"):
        return None
    try:
        access_token = tiktok_access_token(u)
        scopes = tiktok_scopes_of(u)
        fields = ["open_id", "display_name", "avatar_url"]
        if "user.info.profile" in scopes:
            fields.extend(["username", "profile_deep_link"])
        if "user.info.stats" in scopes:
            fields.extend(["follower_count", "likes_count", "video_count"])

        info = {}
        r = requests.get(
            f"{TIKTOK_API}/user/info/",
            headers={"Authorization": f"Bearer {access_token}"},
            params={"fields": ",".join(fields)},
            timeout=15,
        ).json()
        if (r.get("error") or {}).get("code") == "ok":
            info = (r.get("data") or {}).get("user") or {}

        creator = tiktok_creator_info(access_token)
        username = info.get("username") or creator.get("creator_username")
        display_name = info.get("display_name") or creator.get("creator_nickname") or username or "TikTok Account"
        avatar = info.get("avatar_url") or creator.get("creator_avatar_url")
        url = info.get("profile_deep_link") or (f"https://www.tiktok.com/@{username}" if username else None)

        return {
            "open_id": info.get("open_id") or (u.get("tiktok_token") or {}).get("open_id"),
            "display_name": display_name,
            "username": f"@{username.lstrip('@')}" if username else None,
            "avatar": avatar,
            "followers": info.get("follower_count"),
            "likes": info.get("likes_count"),
            "videos": info.get("video_count"),
            "privacy_options": creator.get("privacy_level_options") or [],
            "url": url,
            "synced_at": now_utc(),
        }
    except Exception:
        return None


def extract_drive_file_id(raw):
    s = str(raw or "").strip()
    if not s:
        return None
    patterns = [
        r"/file/d/([a-zA-Z0-9_-]{10,})",
        r"[?&]id=([a-zA-Z0-9_-]{10,})",
        r"^([a-zA-Z0-9_-]{10,})$",
    ]
    for pat in patterns:
        m = re.search(pat, s)
        if m:
            return m.group(1)
    return None


def inspect_drive_video(u, file_id_or_url):
    """Validate access and video metadata in Google Drive without downloading to server disk."""
    file_id = extract_drive_file_id(file_id_or_url)
    if not file_id:
        raise ValueError("Enter a valid Google Drive file ID or share link.")
    creds = google_drive_creds(u)
    if not creds:
        raise ValueError("Connect Google Drive on the Accounts page first.")

    drive = build("drive", "v3", credentials=creds, cache_discovery=False)
    try:
        meta = drive.files().get(
            fileId=file_id,
            fields="id,name,mimeType,size,trashed,videoMediaMetadata",
            supportsAllDrives=True,
        ).execute()
    except Exception as e:
        raise ValueError(f"Could not access that Google Drive file: {safe_err(e, 180)}")

    if meta.get("trashed"):
        raise ValueError("That Google Drive file is in the trash.")
    orig_name = meta.get("name") or f"{file_id}.mp4"
    mime = (meta.get("mimeType") or "").lower()
    ext = os.path.splitext(orig_name)[1].lower()
    if ext not in VIDEO_EXT:
        ext = MIME_TO_EXT.get(mime, "")
    if ext not in VIDEO_EXT and not mime.startswith("video/"):
        raise ValueError("Selected Google Drive file is not a supported video (mp4, mov, avi, mkv, webm).")
    if ext not in VIDEO_EXT:
        ext = ".mp4"

    size = int(meta.get("size") or 0)
    if size > MAX_VIDEO_BYTES:
        raise ValueError("Google Drive video exceeds the 4 GB limit.")

    vmeta = meta.get("videoMediaMetadata") or {}
    dur_ms = vmeta.get("durationMillis")
    duration_sec = round(int(dur_ms) / 1000) if dur_ms and str(dur_ms).isdigit() else None

    return {
        "file_id": file_id,
        "name": orig_name,
        "ext": ext,
        "mime_type": mime,
        "size": size,
        "width": parse_pos_int(vmeta.get("width")),
        "height": parse_pos_int(vmeta.get("height")),
        "duration_sec": duration_sec,
    }


def download_drive_video_to_disk(u, file_id_or_url):
    """Download a Google Drive video into a temporary file on disk right before publishing."""
    info = inspect_drive_video(u, file_id_or_url)
    creds = google_drive_creds(u)
    drive = build("drive", "v3", credentials=creds, cache_discovery=False)
    saved_name = "tmp_drive_" + uuid.uuid4().hex + info["ext"]
    dest = os.path.join(UPLOADS, saved_name)
    try:
        dl_req = drive.files().get_media(fileId=info["file_id"], supportsAllDrives=True)
        with io.FileIO(dest, "wb") as fh:
            downloader = MediaIoBaseDownload(fh, dl_req, chunksize=16 * 1024 * 1024)
            done = False
            while not done:
                _, done = downloader.next_chunk()
        if os.path.getsize(dest) == 0:
            raise ValueError("Downloaded Google Drive file was empty.")
    except Exception:
        try:
            os.remove(dest)
        except OSError:
            pass
        raise
    return saved_name, info["name"]


def pop_oauth_state(session_key, received):
    """One-time OAuth state check. Rejects missing/empty values (None == None must not pass)."""
    expected = session.pop(session_key, None)
    if not expected or not received:
        return False
    return hmac.compare_digest(str(expected), str(received))


def err(msg, code=400):
    return jsonify(error=msg), code


def post_caption(p, limit=2200):
    """Post text for Facebook, Instagram and TikTok, which have no separate description: just the title."""
    return (p.get("title") or "").strip()[:limit]


def too_many(retry_after):
    resp = err(f"Too many attempts. Try again in {max(1, (retry_after + 59) // 60)} minute(s).", 429)
    resp[0].headers["Retry-After"] = str(retry_after)
    return resp


CSP = (E("CONTENT_SECURITY_POLICY") or
       "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
       "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' blob:; "
       "connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'")
_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def _origin_allowed(origin):
    origin = origin.rstrip("/")
    if origin in (BASE_ORIGIN, request.host_url.rstrip("/")):
        return True

    return IS_LOCAL and urlsplit(origin).hostname in ("localhost", "127.0.0.1", "::1")


@app.before_request
def guard_request():
    if request.method not in _SAFE_METHODS:

        origin = request.headers.get("Origin")
        if origin and origin != "null" and not _origin_allowed(origin):
            return err("Cross-site request blocked.", 403)
        if origin == "null":
            return err("Cross-site request blocked.", 403)
        if request.mimetype == "application/json":
            try:
                request.max_content_length = MAX_JSON_BYTES
            except AttributeError:
                pass
        if request.path in ("/api/posts",) or request.path.startswith("/api/posts/"):
            size = request.content_length or 0
            if size > 1024 * 1024:
                try:
                    free = shutil.disk_usage(UPLOADS).free
                except OSError:
                    free = None
                if free is not None and free < size + MIN_FREE_DISK_BYTES:
                    return err("The server is low on storage space. Try a smaller file or contact support.", 507)


@app.after_request
def add_security_headers(resp):
    h = resp.headers
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
    if IS_HTTPS:
        h.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    if CSP and CSP.lower() != "off" and resp.mimetype == "text/html":
        h.setdefault("Content-Security-Policy", CSP)
    if request.path.startswith("/api/"):
        h["Cache-Control"] = "no-store"
    return resp


@app.errorhandler(HTTPException)
def handle_http_error(e):
    if request.path.startswith(("/api/", "/media/")):
        msg = {
            413: "That file is too large (4 GB maximum).",
            405: "Method not allowed.",
            404: "Not found.",
        }.get(e.code, e.description or "Request failed.")
        return err(msg, e.code or 500)
    return e


@app.errorhandler(Exception)
def handle_unexpected_error(e):
    log.exception("Unhandled error on %s %s", request.method, request.path)
    if request.path.startswith(("/api/", "/media/")):
        return err("Something went wrong on our side. Please try again.", 500)
    return "Internal server error", 500


@app.get("/healthz")
def healthz():
    """Liveness/readiness probe for Docker, Koyeb, load balancers and uptime monitors."""
    try:
        mongo.admin.command("ping")
    except Exception:
        return jsonify(status="degraded", database=False), 503
    return jsonify(status="ok", database=True, scheduler=bool(sched.running))


def me():
    if "me" not in g:
        try:
            g.me = doc(users.find_one({"_id": ObjectId(session.get("uid", ""))}))
        except (InvalidId, TypeError):
            g.me = None
    return g.me


def login_required(f):
    @wraps(f)
    def wrap(*a, **k):
        if not me():
            return err("Please log in.", 401)
        return f(*a, **k)
    return wrap


def approved_required(f):
    @wraps(f)
    def wrap(*a, **k):
        u = me()
        if not u:
            return err("Please log in.", 401)
        if not is_approved(u):
            msg = (
                "Your account has been suspended. Contact an administrator."
                if u.get("status") == "suspended"
                else "Your account is awaiting administrator approval."
            )
            return err(msg, 403)
        return f(*a, **k)
    return wrap


def admin_required(f):
    @wraps(f)
    def wrap(*a, **k):
        if not is_admin_session():
            return err("Admin sign-in required.", 401)
        return f(*a, **k)
    return wrap


def page_approved_required(f):
    @wraps(f)
    def wrap(*a, **k):
        u = me()
        if not u:
            return redirect("/login")
        if not is_approved(u):
            return redirect("/")
        return f(*a, **k)
    return wrap


def user_json(u):
    yt_entries = user_yt_channels(u)
    yt_public = [public_yt_channel(c) for c in yt_entries]
    active_yt = get_yt_channel_entry(u)
    fb_entries = user_fb_pages(u)
    fb_public = [public_fb_page(p) for p in fb_entries]
    active_fb = get_fb_page_entry(u)
    ig_entries = user_ig_accounts(u)
    ig_public = [public_ig_account(a) for a in ig_entries]
    return {
        "id": str(u["_id"]),
        "username": u["username"],
        "status": u.get("status", "pending"),
        "created_at": u.get("created_at"),
        "last_login_at": u.get("last_login_at"),
        "youtube": bool(yt_entries),
        "drive": has_drive_connection(u),
        "drive_account": u.get("drive_account") if has_drive_connection(u) else None,
        "yt_read": any(c.get("yt_read") for c in yt_entries),
        "yt_channel": public_yt_channel(active_yt) if active_yt else None,
        "yt_default_channel_id": active_yt["id"] if active_yt else None,
        "yt_channels": yt_public,
        "facebook": bool(fb_entries),
        "fb_page_id": active_fb["id"] if active_fb else None,
        "fb_page_name": active_fb.get("name") if active_fb else None,
        "fb_page": public_fb_page(active_fb) if active_fb else None,
        "fb_pages": fb_public,
        "instagram": bool(ig_entries),
        "ig_accounts": ig_public,
        "tiktok": bool(u.get("tiktok_token")),
        "tiktok_profile": u.get("tiktok_profile"),
    }


def post_yt_targets(p):
    raw = p.get("yt_targets")
    if isinstance(raw, list) and raw:
        return [{"id": t["id"], "title": t.get("title") or "YouTube"} for t in raw if isinstance(t, dict) and t.get("id")]
    if p.get("yt_channel_id"):
        return [{"id": p["yt_channel_id"], "title": p.get("yt_channel_title") or "YouTube"}]
    return []


def post_fb_targets(p):
    raw = p.get("fb_targets")
    if isinstance(raw, list) and raw:
        return [{"id": t["id"], "name": t.get("name") or "Facebook Page"} for t in raw if isinstance(t, dict) and t.get("id")]
    if p.get("fb_page_id"):
        return [{"id": p["fb_page_id"], "name": p.get("fb_page_name") or "Facebook Page"}]
    return []


def post_ig_targets(p):
    raw = p.get("ig_targets")
    if isinstance(raw, list) and raw:
        return [
            {
                "id": t["id"],
                "username": (t.get("username") or "").lstrip("@"),
                "name": t.get("name") or (f"@{t.get('username')}" if t.get("username") else "Instagram"),
            }
            for t in raw
            if isinstance(t, dict) and t.get("id")
        ]
    return []


def thumb_signature(post_id, thumb_filename):
    key = (app.secret_key or "postiva").encode("utf-8")
    msg = f"{post_id}:{thumb_filename}".encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).hexdigest()[:24]


def item_signature(post_id, idx, filename):
    key = (app.secret_key or "postiva").encode("utf-8")
    msg = f"item:{post_id}:{idx}:{filename}".encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).hexdigest()[:24]


def video_signature(post_id, filename):
    key = (app.secret_key or "postiva").encode("utf-8")
    msg = f"video:{post_id}:{filename}".encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).hexdigest()[:24]


def validate_http_url(raw):
    s = str(raw or "").strip()
    if not s:
        return None
    parts = urlsplit(s)
    if parts.scheme not in ("http", "https") or not parts.netloc:
        raise ValueError("Enter a valid link starting with http:// or https://.")
    return s[:1000]


def _is_valid_image_bytes(head):
    is_jpeg = head.startswith(b"\xff\xd8\xff")
    is_png = head.startswith(b"\x89PNG\r\n\x1a\n")
    is_webp = head[:4] == b"RIFF" and head[8:12] == b"WEBP"
    return is_jpeg or is_png or is_webp


def save_media_item_file(file_storage, allow_video=True):
    orig = os.path.basename(file_storage.filename or "")
    ext = os.path.splitext(orig)[1].lower()
    if ext in IMAGE_EXT:
        data = file_storage.read(MAX_IMAGE_BYTES + 1)
        if not data:
            raise ValueError(f"Image \"{orig or 'file'}\" is empty.")
        if len(data) > MAX_IMAGE_BYTES:
            raise ValueError(f"Image \"{orig or 'file'}\" must be 8 MB or smaller.")
        if not _is_valid_image_bytes(data[:16]):
            raise ValueError(f"\"{orig or 'file'}\" is not a valid JPG, PNG, or WEBP image.")
        saved_name = uuid.uuid4().hex + ext
        full_path = os.path.join(UPLOADS, saved_name)
        with open(full_path, "wb") as fh:
            fh.write(data)
        w, h = read_image_size(full_path)
        return {
            "filename": saved_name,
            "original_name": orig or saved_name,
            "mime_type": IMAGE_MIME.get(ext, "image/jpeg"),
            "kind": "image",
            "width": w,
            "height": h,
        }
    if allow_video and ext in VIDEO_EXT:
        saved_name = uuid.uuid4().hex + ext
        full_path = os.path.join(UPLOADS, saved_name)
        file_storage.save(full_path)
        if os.path.getsize(full_path) <= 0:
            try:
                os.remove(full_path)
            except OSError:
                pass
            raise ValueError(f"Video \"{orig or 'file'}\" is empty.")
        return {
            "filename": saved_name,
            "original_name": orig or saved_name,
            "mime_type": EXT_TO_MIME.get(ext, "video/mp4"),
            "kind": "video",
            "width": None,
            "height": None,
        }
    allowed_msg = "JPG, PNG, WEBP, MP4, MOV, or WEBM" if allow_video else "JPG, PNG, or WEBP"
    raise ValueError(f"Unsupported file \"{orig or 'file'}\". Choose {allowed_msg}.")


def remove_media_items(items):
    for item in (items or []):
        fname = (item or {}).get("filename") if isinstance(item, dict) else None
        if fname:
            safe_path = safe_join(UPLOADS, os.path.basename(fname))
            if safe_path:
                try:
                    os.remove(safe_path)
                except OSError:
                    pass


def post_media_items_public(p):
    pid = str(p["_id"])
    out = []
    for idx, item in enumerate(p.get("media_items") or []):
        if not isinstance(item, dict) or not item.get("filename"):
            continue
        fname = os.path.basename(item["filename"])
        exists = os.path.isfile(os.path.join(UPLOADS, fname))
        url = f"/media/item/{pid}/{idx}/{item_signature(pid, idx, fname)}" if exists else None
        out.append({
            "index": idx,
            "kind": item.get("kind") or "image",
            "mime_type": item.get("mime_type") or "image/jpeg",
            "original_name": item.get("original_name") or fname,
            "width": parse_pos_int(item.get("width")),
            "height": parse_pos_int(item.get("height")),
            "url": url,
        })
    return out


def post_thumbnail_url(p):
    tf = p.get("thumbnail_filename")
    if not tf or not os.path.isfile(os.path.join(THUMBS, tf)):
        return None
    pid = str(p["_id"])
    return f"/media/thumb/{pid}/{thumb_signature(pid, tf)}"


def post_preview_url(p):
    thumb = post_thumbnail_url(p)
    if thumb:
        return thumb
    for item in post_media_items_public(p):
        if item.get("kind") == "image" and item.get("url"):
            return item["url"]
    return None


def save_thumbnail_file(file_storage):
    ext = os.path.splitext(file_storage.filename or "")[1].lower()
    if ext not in THUMB_EXT:
        raise ValueError("Choose a thumbnail image (JPG, PNG, or WEBP).")
    data = file_storage.read(MAX_THUMB_BYTES + 1)
    if not data:
        raise ValueError("Thumbnail image is empty.")
    if len(data) > MAX_THUMB_BYTES:
        raise ValueError("Thumbnail image must be 2 MB or smaller.")
    if not _is_valid_image_bytes(data[:16]):
        raise ValueError("That file is not a valid JPG, PNG, or WEBP image.")
    saved_name = uuid.uuid4().hex + ext
    with open(os.path.join(THUMBS, saved_name), "wb") as fh:
        fh.write(data)
    return saved_name


def remove_thumbnail_file(fname):
    if not fname:
        return
    try:
        os.remove(os.path.join(THUMBS, fname))
    except OSError:
        pass


VIDEO_FORMATS = {"video", "reel", "square"}


def parse_pos_int(val, max_val=16384):
    if val is None or val == "":
        return None
    try:
        n = int(float(val))
        return n if 0 < n <= max_val else None
    except (TypeError, ValueError):
        return None


def parse_pos_duration(val):
    if val is None or val == "":
        return None
    try:
        n = float(val)
        return round(n) if 0 < n <= 86400 else None
    except (TypeError, ValueError):
        return None


def read_image_size(path):
    """Read (width, height) from PNG, JPEG, or WEBP headers without external deps."""
    if not path or not os.path.isfile(path):
        return None, None
    try:
        with open(path, "rb") as fh:
            head = fh.read(32)
            if len(head) >= 24 and head.startswith(b"\x89PNG\r\n\x1a\n"):
                w, h = struct.unpack(">II", head[16:24])
                return (w, h) if w > 0 and h > 0 else (None, None)
            if len(head) >= 30 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
                chunk = head[12:16]
                if chunk == b"VP8X":
                    w = 1 + int.from_bytes(head[24:27], "little")
                    h = 1 + int.from_bytes(head[27:30], "little")
                    return (w, h) if w > 0 and h > 0 else (None, None)
                if chunk == b"VP8 ":
                    w, h = struct.unpack("<HH", head[26:30])
                    w, h = w & 0x3FFF, h & 0x3FFF
                    return (w, h) if w > 0 and h > 0 else (None, None)
                if chunk == b"VP8L":
                    bits = struct.unpack("<I", head[21:25])[0]
                    w = (bits & 0x3FFF) + 1
                    h = ((bits >> 14) & 0x3FFF) + 1
                    return (w, h) if w > 0 and h > 0 else (None, None)
            if head.startswith(b"\xff\xd8"):
                fh.seek(2)
                while True:
                    b = fh.read(1)
                    if not b:
                        break
                    while b == b"\xff":
                        b = fh.read(1)
                    if not b:
                        break
                    marker = b[0]
                    if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
                        continue
                    seg_len_bytes = fh.read(2)
                    if len(seg_len_bytes) < 2:
                        break
                    seg_len = struct.unpack(">H", seg_len_bytes)[0]
                    if seg_len < 2:
                        break
                    if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                        sof = fh.read(5)
                        if len(sof) == 5:
                            h, w = struct.unpack(">HH", sof[1:5])
                            return (w, h) if w > 0 and h > 0 else (None, None)
                        break
                    fh.seek(seg_len - 2, os.SEEK_CUR)
    except OSError:
        return None, None
    return None, None


def classify_video_format(width=None, height=None, explicit=None, platforms=None, thumb_path=None):
    w = parse_pos_int(width)
    h = parse_pos_int(height)
    if w and h:
        ratio = w / h
        if ratio < 0.85:
            return "reel"
        if ratio <= 1.15:
            return "square"
        return "video"
    exp = str(explicit or "").strip().lower()
    if exp == "short":
        exp = "reel"
    if exp in VIDEO_FORMATS:
        return exp
    if thumb_path:
        tw, th = read_image_size(thumb_path)
        if tw and th:
            ratio = tw / th
            if ratio < 0.85:
                return "reel"
            if ratio <= 1.15:
                return "square"
            return "video"
    plats = [str(x).lower() for x in (platforms or []) if x]
    if plats and set(plats).issubset({"instagram", "tiktok"}):
        return "reel"
    return "video"


def post_json(p, owner_username=None):
    yt_targets = post_yt_targets(p)
    fb_targets = post_fb_targets(p)
    ig_targets = post_ig_targets(p)
    post_type = p.get("post_type") or "video"
    if post_type not in POST_TYPES:
        post_type = "video"
    media_public = post_media_items_public(p)
    thumb_url = post_thumbnail_url(p)
    preview_url = thumb_url or next((m["url"] for m in media_public if m.get("kind") == "image" and m.get("url")), None)
    tf = p.get("thumbnail_filename")
    thumb_path = os.path.join(THUMBS, tf) if tf else None
    vid_w = parse_pos_int(p.get("video_width"))
    vid_h = parse_pos_int(p.get("video_height"))
    if (not vid_w or not vid_h) and media_public:
        vid_w = media_public[0].get("width")
        vid_h = media_public[0].get("height")
    vid_dur = parse_pos_duration(p.get("duration_sec"))
    vid_fmt = classify_video_format(
        vid_w, vid_h, explicit=p.get("video_format"), platforms=p.get("platforms"), thumb_path=thumb_path
    )
    out = {
        "id": str(p["_id"]),
        "user_id": p.get("user_id"),
        "title": p["title"],
        "description": p.get("description", ""),
        "post_type": post_type,
        "media_items": media_public,
        "media_count": len(media_public),
        "fb_link": p.get("fb_link") or "",
        "ig_media_type": p.get("ig_media_type") or ("IMAGE" if post_type == "image" else "CAROUSEL" if post_type == "carousel" else "REELS"),
        "platforms": p["platforms"],
        "publish_at": p["publish_at"],
        "status": p["status"],
        "results": p.get("results") or {},
        "source": p.get("source", "upload"),
        "drive_file_id": p.get("drive_file_id"),
        "original_name": p.get("original_name") or p.get("filename") or "",
        "thumbnail_url": preview_url,
        "custom_thumbnail_url": thumb_url,
        "has_thumbnail": bool(thumb_url),
        "video_width": vid_w,
        "video_height": vid_h,
        "duration_sec": vid_dur,
        "video_format": vid_fmt,
        "tiktok_privacy": p.get("tiktok_privacy", "PUBLIC_TO_EVERYONE"),
        "ig_share_to_feed": bool(p.get("ig_share_to_feed", True)),
        "yt_targets": yt_targets,
        "fb_targets": fb_targets,
        "ig_targets": ig_targets,
        "yt_channel_id": yt_targets[0]["id"] if yt_targets else p.get("yt_channel_id"),
        "yt_channel_title": yt_targets[0]["title"] if yt_targets else p.get("yt_channel_title"),
        "fb_page_id": fb_targets[0]["id"] if fb_targets else p.get("fb_page_id"),
        "fb_page_name": fb_targets[0]["name"] if fb_targets else p.get("fb_page_name"),
    }
    if owner_username is not None:
        out["owner_username"] = owner_username
    return out


@app.get("/media/thumb/<pid>/<sig>")
def serve_thumbnail(pid, sig):
    try:
        oid = ObjectId(pid)
    except InvalidId:
        return err("Not found.", 404)
    p = posts.find_one({"_id": oid}, {"thumbnail_filename": 1})
    tf = (p or {}).get("thumbnail_filename")
    if not tf or not hmac.compare_digest(str(sig or ""), thumb_signature(pid, tf)):
        return err("Not found.", 404)
    if not os.path.isfile(os.path.join(THUMBS, tf)):
        return err("Not found.", 404)
    resp = send_from_directory(THUMBS, tf)
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp


@app.get("/media/item/<pid>/<int:idx>/<sig>")
def serve_media_item(pid, idx, sig):
    try:
        oid = ObjectId(pid)
    except InvalidId:
        return err("Not found.", 404)
    p = posts.find_one({"_id": oid}, {"media_items": 1})
    items = (p or {}).get("media_items") or []
    if idx < 0 or idx >= len(items) or not isinstance(items[idx], dict):
        return err("Not found.", 404)
    fname = os.path.basename(str(items[idx].get("filename") or ""))
    if not fname or not hmac.compare_digest(str(sig or ""), item_signature(pid, idx, fname)):
        return err("Not found.", 404)
    full = safe_join(UPLOADS, fname)
    if not full or not os.path.isfile(full):
        return err("Not found.", 404)
    resp = send_from_directory(UPLOADS, fname, mimetype=items[idx].get("mime_type") or None, conditional=True)
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp


@app.get("/media/video/<pid>/<sig>")
def serve_video_media(pid, sig):
    try:
        oid = ObjectId(pid)
    except InvalidId:
        return err("Not found.", 404)
    p = posts.find_one({"_id": oid}, {"filename": 1, "active_video_filename": 1})
    if not p:
        return err("Not found.", 404)
    matched = None
    for candidate in (p.get("active_video_filename"), p.get("filename")):
        fname = os.path.basename(str(candidate or ""))
        if fname and hmac.compare_digest(str(sig or ""), video_signature(pid, fname)):
            matched = fname
            break
    if not matched:
        return err("Not found.", 404)
    full = safe_join(UPLOADS, matched)
    if not full or not os.path.isfile(full):
        return err("Not found.", 404)
    ext = os.path.splitext(matched)[1].lower()
    resp = send_from_directory(
        UPLOADS,
        matched,
        mimetype=VIDEO_MIME.get(ext, "video/mp4"),
        conditional=True,
    )
    resp.headers["Cache-Control"] = "private, max-age=3600"
    return resp


@app.get("/api/public/info")
def api_public_info():
    return jsonify({"support_email": SUPPORT_EMAIL or None})


@app.get("/api/me")
@login_required
def api_me():
    return jsonify(user_json(me()))


@app.post("/api/accounts/refresh")
@approved_required
def api_refresh_accounts():
    u = me()
    updates = {}

    yt_entries = user_yt_channels(u)
    if yt_entries:
        refreshed_yt = []
        changed_yt = False
        for entry in yt_entries:
            updated_entry = dict(entry)
            if YT_READ_SCOPE in scopes_from_token_json(entry.get("google_token")):
                try:
                    creds = google_creds(u, channel_id=entry["id"], strict=True)
                    ch = fetch_youtube_channel(creds) if creds else None
                    if ch:
                        old_id = entry["id"]
                        updated_entry.update(ch)
                        if old_id == u.get("yt_default_channel_id") and ch.get("id"):
                            u["yt_default_channel_id"] = ch["id"]
                        changed_yt = True
                except Exception:
                    pass
            refreshed_yt.append(updated_entry)
        if changed_yt or not u.get("yt_channels"):
            updates.update(sync_yt_default_fields(refreshed_yt, default_id=u.get("yt_default_channel_id")))

    fb_entries = user_fb_pages(u)
    if u.get("fb_user_token"):
        fresh_pages = fetch_facebook_pages_list(u["fb_user_token"])
        if fresh_pages:
            updates.update(sync_fb_default_fields(fresh_pages, default_id=u.get("fb_page_id")))
    elif fb_entries:
        refreshed_fb = []
        changed_fb = False
        for pg in fb_entries:
            updated_pg = dict(pg)
            if pg.get("access_token"):
                info = fetch_facebook_page(pg["id"], pg["access_token"])
                if info:
                    updated_pg.update(info)
                    changed_fb = True
            refreshed_fb.append(updated_pg)
        if changed_fb or not u.get("fb_pages"):
            updates.update(sync_fb_default_fields(refreshed_fb, default_id=u.get("fb_page_id")))

    if u.get("ig_user_token"):
        fresh_ig = fetch_instagram_accounts_list(u["ig_user_token"])
        if fresh_ig:
            updates["ig_accounts"] = fresh_ig

    if has_drive_connection(u):
        try:
            d_creds = google_drive_creds(u)
            d_info = fetch_drive_account(d_creds) if d_creds else None
            if d_info:
                updates["drive_account"] = d_info
        except Exception:
            pass

    if u.get("tiktok_token"):
        tt = fetch_tiktok_profile(u)
        if tt:
            updates["tiktok_profile"] = tt
    if updates:
        users.update_one({"_id": u["_id"]}, {"$set": updates})
        u.update(updates)
    return jsonify(user_json(u))


@app.delete("/api/accounts/youtube/<channel_id>")
@approved_required
def api_remove_youtube_channel(channel_id):
    u = me()
    chs = user_yt_channels(u)
    remaining = [c for c in chs if c.get("id") != channel_id]
    if len(remaining) == len(chs):
        return err("YouTube channel not found.", 404)
    synced = sync_yt_default_fields(remaining, default_id=u.get("yt_default_channel_id"))
    users.update_one({"_id": u["_id"]}, {"$set": synced})
    u.update(synced)
    return jsonify(user_json(u))


_DUMMY_HASH = generate_password_hash("postiva-timing-equaliser")


def password_problem(pw):
    if len(pw) < MIN_PASSWORD_LEN:
        return f"Password must be at least {MIN_PASSWORD_LEN} characters."
    if len(pw) > MAX_PASSWORD_LEN:
        return f"Password must be at most {MAX_PASSWORD_LEN} characters."
    return None


@app.post("/api/login")
def api_login():
    d = request.get_json(silent=True) or {}
    if not isinstance(d, dict):
        d = {}
    rl_key = f"login:{client_ip()}"
    if RATELIMIT_ENABLED:
        wait = limiter.blocked(rl_key, 10, 300)
        if wait:
            return too_many(wait)
    u = users.find_one({"username": str(d.get("username", "")).strip().lower()})
    pw = str(d.get("password", ""))[:MAX_PASSWORD_LEN * 4]

    ok = check_password_hash(u["pw"] if u and u.get("pw") else _DUMMY_HASH, pw) and bool(u)
    if ok:
        now = now_utc()
        users.update_one({"_id": u["_id"]}, {"$set": {"last_login_at": now}})
        u["last_login_at"] = now
        session.pop("uid", None)
        session.permanent = True
        session["uid"] = str(u["_id"])
        return jsonify(user_json(u))
    if RATELIMIT_ENABLED:
        limiter.record(rl_key, 300)
    return err("Wrong username or password.", 401)


@app.post("/api/register")
def api_register():
    if not ALLOW_REGISTRATION:
        return err("Sign-ups are closed. Ask an administrator to create an account for you.", 403)
    d = request.get_json(silent=True) or {}
    if not isinstance(d, dict):
        d = {}
    name = str(d.get("username", "")).strip().lower()
    pw = str(d.get("password", ""))
    if RATELIMIT_ENABLED:
        rl_key = f"register:{client_ip()}"
        wait = limiter.blocked(rl_key, 5, 3600)
        if wait:
            return too_many(wait)
        limiter.record(rl_key, 3600)
    if not re.fullmatch(r"[a-z0-9._-]{3,32}", name):
        return err("Username must be 3–32 characters (letters, numbers, ., _, -).")
    pw_problem = password_problem(pw)
    if pw_problem:
        return err(pw_problem)

    now = now_utc()
    try:
        r = users.insert_one({
            "username": name,
            "pw": generate_password_hash(pw),
            "status": "pending",
            "created_at": now,
            "last_login_at": now,
            "google_token": None,
            "yt_channel": None,
            "yt_channels": [],
            "yt_default_channel_id": None,
            "drive_token": None,
            "drive_account": None,
            "drive_disconnected": False,
            "fb_page_id": None,
            "fb_page_name": None,
            "fb_page_token": None,
            "fb_page": None,
            "fb_pages": [],
            "fb_user_token": None,
            "ig_accounts": [],
            "ig_user_token": None,
            "tiktok_token": None,
            "tiktok_profile": None,
        })
    except DuplicateKeyError:
        return err("That username is already taken.")

    session.permanent = True
    session["uid"] = str(r.inserted_id)
    return jsonify(user_json(users.find_one({"_id": r.inserted_id})))


@app.post("/api/logout")
def api_logout():
    session.pop("uid", None)
    return jsonify(ok=True)


@app.get("/api/posts")
@approved_required
def api_posts():
    rows = posts.find({"user_id": session["uid"]}).sort("publish_at", 1)
    return jsonify([post_json(p) for p in rows])


def dedupe_ids(values):
    out, seen = [], set()
    for v in values or []:
        s = str(v or "").strip()
        if s and s not in seen:
            seen.add(s)
            out.append(s)
    return out


def parse_bool_flag(raw, default=True):
    if raw is None:
        return default
    if isinstance(raw, bool):
        return raw
    s = str(raw).strip().lower()
    if s in ("false", "0", "no", "off"):
        return False
    if s in ("true", "1", "yes", "on"):
        return True
    return default


def resolve_post_destinations(u, plats_in, yt_ids_in, fb_ids_in, ig_ids_in=None, post_type="video"):
    plats = []
    for p in plats_in or []:
        if p in VALID_PLATFORMS and p not in plats:
            plats.append(p)
    yt_ids = dedupe_ids(yt_ids_in)
    fb_ids = dedupe_ids(fb_ids_in)
    ig_ids = dedupe_ids(ig_ids_in)

    if yt_ids and "youtube" not in plats:
        plats.append("youtube")
    if fb_ids and "facebook" not in plats:
        plats.append("facebook")
    if ig_ids and "instagram" not in plats:
        plats.append("instagram")

    if post_type == "text":
        bad = [p for p in plats if p != "facebook"]
        if bad:
            return None, None, None, None, "Text & link posts can only be published to Facebook Pages."
    elif post_type in ("image", "carousel"):
        bad = [p for p in plats if p not in ("facebook", "instagram")]
        if bad:
            label = "Image" if post_type == "image" else "Carousel"
            return None, None, None, None, f"{label} posts are supported for Facebook Pages and Instagram only."

    yt_targets = []
    if "youtube" in plats:
        chs = user_yt_channels(u)
        if not chs:
            return None, None, None, None, "Connect YouTube first."
        ch_map = {c["id"]: c for c in chs}
        chosen_ids = yt_ids if yt_ids else [chs[0]["id"]]
        for cid in chosen_ids:
            ch = ch_map.get(cid)
            if not ch:
                return None, None, None, None, "One of the selected YouTube channels is not connected."
            yt_targets.append({"id": ch["id"], "title": ch.get("title") or "YouTube Channel"})

    fb_targets = []
    if "facebook" in plats:
        pages = user_fb_pages(u)
        if not pages:
            return None, None, None, None, "Connect Facebook first."
        publishable_pages = [pg for pg in pages if pg.get("can_publish") and pg.get("access_token")]
        pg_map = {pg["id"]: pg for pg in pages}
        if fb_ids:
            chosen_ids = fb_ids
        elif publishable_pages:
            chosen_ids = [publishable_pages[0]["id"]]
        else:
            return None, None, None, None, "All connected Facebook Pages have viewing access only. Ask a Business admin for Create Content permission to publish."
        for pid in chosen_ids:
            pg = pg_map.get(pid)
            if not pg:
                return None, None, None, None, "One of the selected Facebook Pages is not connected."
            if not pg.get("can_publish") or not pg.get("access_token"):
                return None, None, None, None, f"\"{pg.get('name') or 'Facebook Page'}\" has viewing access only and cannot be published to."
            fb_targets.append({"id": pg["id"], "name": pg.get("name") or "Facebook Page"})

    ig_targets = []
    if "instagram" in plats:
        accts = user_ig_accounts(u)
        if not accts:
            return None, None, None, None, "Connect Instagram first."
        publishable_igs = [a for a in accts if a.get("can_publish")]
        ig_map = {a["id"]: a for a in accts}
        if ig_ids:
            chosen_ids = ig_ids
        elif publishable_igs:
            chosen_ids = [publishable_igs[0]["id"]]
        else:
            return None, None, None, None, "All connected Instagram accounts have viewing access only. Ask a Business admin for content publishing access."
        for iid in chosen_ids:
            acct = ig_map.get(iid)
            if not acct:
                return None, None, None, None, "One of the selected Instagram accounts is not connected."
            if not acct.get("can_publish"):
                disp = f"@{acct['username']}" if acct.get("username") else (acct.get("name") or "Instagram")
                return None, None, None, None, f"\"{disp}\" has viewing access only and cannot be published to."
            ig_targets.append({
                "id": acct["id"],
                "username": (acct.get("username") or "").lstrip("@"),
                "name": acct.get("name") or (f"@{acct.get('username')}" if acct.get("username") else "Instagram"),
            })

    if "tiktok" in plats and not u.get("tiktok_token"):
        return None, None, None, None, "Connect TikTok first."

    if not plats:
        return None, None, None, None, "Pick at least one destination."
    return plats, yt_targets, fb_targets, ig_targets, None


@app.post("/api/posts")
@approved_required
def api_new_post():
    u = me()
    post_type = str(request.form.get("post_type") or "video").strip().lower()
    if post_type not in POST_TYPES:
        return err("Unsupported post type.")
    f = request.files.get("video")
    drive_ref = (request.form.get("drive_file_id") or request.form.get("drive_url") or "").strip()
    plats_raw = request.form.getlist("platforms")
    title = request.form.get("title", "").strip()
    description = request.form.get("description", "")[:MAX_DESCRIPTION_CHARS]
    tiktok_privacy = request.form.get("tiktok_privacy", "PUBLIC_TO_EVERYONE").strip()
    if tiktok_privacy not in TIKTOK_PRIVACY_OPTIONS:
        tiktok_privacy = "PUBLIC_TO_EVERYONE"
    ig_share_to_feed = parse_bool_flag(request.form.get("ig_share_to_feed"), default=True)
    yt_ids_raw = request.form.getlist("yt_channel_ids") or ([request.form.get("yt_channel_id")] if request.form.get("yt_channel_id") else [])
    fb_ids_raw = request.form.getlist("fb_page_ids") or ([request.form.get("fb_page_id")] if request.form.get("fb_page_id") else [])
    ig_ids_raw = request.form.getlist("ig_account_ids") or ([request.form.get("ig_account_id")] if request.form.get("ig_account_id") else [])

    try:
        fb_link = validate_http_url(request.form.get("fb_link"))
    except ValueError as e:
        return err(str(e))

    try:
        when = parse_publish_utc(request.form.get("publish_at_utc"))
    except Exception:
        return err("Pick a valid date and time.")

    if not title:
        return err("Add a title. A title is required for every post.")
    title = title[:100]

    plats, yt_targets, fb_targets, ig_targets, dest_err = resolve_post_destinations(
        u, plats_raw, yt_ids_raw, fb_ids_raw, ig_ids_raw, post_type=post_type
    )
    if dest_err:
        return err(dest_err)

    thumb_file = request.files.get("thumbnail")
    thumb_name = None
    if thumb_file and thumb_file.filename and post_type == "video":
        try:
            thumb_name = save_thumbnail_file(thumb_file)
        except ValueError as e:
            return err(str(e))

    vid_width = parse_pos_int(request.form.get("video_width"))
    vid_height = parse_pos_int(request.form.get("video_height"))
    vid_duration = parse_pos_duration(request.form.get("duration_sec"))
    vid_format_raw = (request.form.get("video_format") or "").strip().lower()

    drive_file_id = None
    name = None
    orig_name = ""
    source = "upload"
    media_items = []
    ig_media_type = "REELS"

    if post_type == "video":
        if f and f.filename:
            ext = os.path.splitext(f.filename)[1].lower()
            if ext not in VIDEO_EXT:
                remove_thumbnail_file(thumb_name)
                return err("Choose a video file (mp4, mov, avi, mkv, webm).")
            name = uuid.uuid4().hex + ext
            f.save(os.path.join(UPLOADS, name))
            orig_name = f.filename
            source = "upload"
        elif drive_ref:
            try:
                info = inspect_drive_video(u, drive_ref)
                name = None
                orig_name = info["name"]
                drive_file_id = info["file_id"]
                source = "drive"
                vid_width = info.get("width") or vid_width
                vid_height = info.get("height") or vid_height
                vid_duration = info.get("duration_sec") or vid_duration
            except ValueError as e:
                remove_thumbnail_file(thumb_name)
                return err(str(e))
            except Exception as e:
                remove_thumbnail_file(thumb_name)
                return err(f"Google Drive check failed: {safe_err(e, 200)}")
        else:
            remove_thumbnail_file(thumb_name)
            return err("Choose a video file or select one from Google Drive.")
        ig_media_type = "REELS"
    elif post_type == "image":
        raw_img = request.files.get("image") or (request.files.getlist("media") or [None])[0]
        if not raw_img or not raw_img.filename:
            return err("Choose an image file (JPG, PNG, or WEBP).")
        try:
            saved_item = save_media_item_file(raw_img, allow_video=False)
        except ValueError as e:
            return err(str(e))
        media_items = [saved_item]
        orig_name = saved_item["original_name"]
        vid_width = saved_item.get("width") or vid_width
        vid_height = saved_item.get("height") or vid_height
        ig_media_type = "IMAGE"
    elif post_type == "carousel":
        uploads_list = [fs for fs in request.files.getlist("media") if fs and fs.filename]
        if len(uploads_list) < 2:
            return err("Carousel posts require at least 2 images or videos.")
        if len(uploads_list) > MAX_CAROUSEL_ITEMS:
            return err(f"Carousel posts support up to {MAX_CAROUSEL_ITEMS} items.")
        try:
            for fs in uploads_list:
                media_items.append(save_media_item_file(fs, allow_video=True))
        except ValueError as e:
            remove_media_items(media_items)
            return err(str(e))
        if "facebook" in plats and any(m.get("kind") == "video" for m in media_items):
            remove_media_items(media_items)
            return err("Facebook multi-photo posts support images only. Remove videos from the carousel or post to Instagram only.")
        orig_name = f"{len(media_items)} carousel items"
        vid_width = media_items[0].get("width") or vid_width
        vid_height = media_items[0].get("height") or vid_height
        ig_media_type = "CAROUSEL"
    else:
        # Facebook text / link post
        source = "text"
        orig_name = fb_link or "Text post"
        ig_media_type = None

    thumb_path = os.path.join(THUMBS, thumb_name) if thumb_name else None
    vid_format = classify_video_format(
        vid_width, vid_height, explicit=vid_format_raw, platforms=plats, thumb_path=thumb_path
    )

    r = posts.insert_one({
        "user_id": session["uid"],
        "post_type": post_type,
        "media_items": media_items,
        "fb_link": fb_link,
        "ig_media_type": ig_media_type,
        "filename": name,
        "original_name": orig_name,
        "drive_file_id": drive_file_id,
        "thumbnail_filename": thumb_name,
        "source": source,
        "video_width": vid_width,
        "video_height": vid_height,
        "duration_sec": vid_duration,
        "video_format": vid_format,
        "title": title,
        "description": description,
        "platforms": plats,
        "tiktok_privacy": tiktok_privacy,
        "ig_share_to_feed": ig_share_to_feed,
        "yt_targets": yt_targets,
        "fb_targets": fb_targets,
        "ig_targets": ig_targets,
        "yt_channel_id": yt_targets[0]["id"] if yt_targets else None,
        "yt_channel_title": yt_targets[0]["title"] if yt_targets else None,
        "fb_page_id": fb_targets[0]["id"] if fb_targets else None,
        "fb_page_name": fb_targets[0]["name"] if fb_targets else None,
        "publish_at": when,
        "status": "scheduled",
        "results": {},
    })
    return jsonify(post_json(posts.find_one({"_id": r.inserted_id}))), 201


def own_post(pid):
    try:
        return posts.find_one({"_id": ObjectId(pid), "user_id": session["uid"]})
    except InvalidId:
        return None


@app.route("/api/posts/<pid>", methods=["PATCH", "PUT"])
@approved_required
def api_update_post(pid):
    u = me()
    p = own_post(pid)
    if not p:
        return err("Not found.", 404)
    if p["status"] == "posting":
        return err("This post is publishing right now.")
    if p["status"] == "done":
        return err("Published posts cannot be edited.")

    post_type = p.get("post_type") or "video"
    if post_type not in POST_TYPES:
        post_type = "video"

    existing_yt_ids = [t["id"] for t in post_yt_targets(p)]
    existing_fb_ids = [t["id"] for t in post_fb_targets(p)]
    existing_ig_ids = [t["id"] for t in post_ig_targets(p)]

    is_multipart = request.content_type and "multipart/form-data" in request.content_type
    if is_multipart:
        title = request.form.get("title", p["title"]).strip()
        description = request.form.get("description", p.get("description", ""))
        fb_link_raw = request.form.get("fb_link") if "fb_link" in request.form else p.get("fb_link")
        plats_raw = request.form.getlist("platforms") if "platforms" in request.form else p["platforms"]
        publish_raw = request.form.get("publish_at_utc")
        new_file = request.files.get("video")
        new_thumb = request.files.get("thumbnail")
        remove_thumb = parse_bool_flag(request.form.get("remove_thumbnail"), default=False)
        drive_ref = (request.form.get("drive_file_id") or request.form.get("drive_url") or "").strip()
        vid_width_in = parse_pos_int(request.form.get("video_width"))
        vid_height_in = parse_pos_int(request.form.get("video_height"))
        vid_dur_in = parse_pos_duration(request.form.get("duration_sec"))
        vid_fmt_in = (request.form.get("video_format") or "").strip().lower()
        tt_priv_raw = request.form.get("tiktok_privacy")
        ig_share_raw = request.form.get("ig_share_to_feed") if "ig_share_to_feed" in request.form else None
        if "yt_channel_ids" in request.form:
            yt_ids_raw = request.form.getlist("yt_channel_ids")
        elif "yt_channel_id" in request.form:
            yt_ids_raw = [request.form.get("yt_channel_id")]
        else:
            yt_ids_raw = existing_yt_ids if "youtube" in plats_raw else []
        if "fb_page_ids" in request.form:
            fb_ids_raw = request.form.getlist("fb_page_ids")
        elif "fb_page_id" in request.form:
            fb_ids_raw = [request.form.get("fb_page_id")]
        else:
            fb_ids_raw = existing_fb_ids if "facebook" in plats_raw else []
        if "ig_account_ids" in request.form:
            ig_ids_raw = request.form.getlist("ig_account_ids")
        elif "ig_account_id" in request.form:
            ig_ids_raw = [request.form.get("ig_account_id")]
        else:
            ig_ids_raw = existing_ig_ids if "instagram" in plats_raw else []
    else:
        d = request.get_json(silent=True) or {}
        title = str(d.get("title", p["title"])).strip()
        description = str(d.get("description", p.get("description", "")))
        fb_link_raw = d.get("fb_link") if "fb_link" in d else p.get("fb_link")
        plats_raw = d.get("platforms", p["platforms"])
        publish_raw = d.get("publish_at_utc")
        new_file = None
        new_thumb = None
        remove_thumb = parse_bool_flag(d.get("remove_thumbnail"), default=False)
        drive_ref = str(d.get("drive_file_id") or d.get("drive_url") or "").strip()
        vid_width_in = parse_pos_int(d.get("video_width"))
        vid_height_in = parse_pos_int(d.get("video_height"))
        vid_dur_in = parse_pos_duration(d.get("duration_sec"))
        vid_fmt_in = str(d.get("video_format") or "").strip().lower()
        tt_priv_raw = d.get("tiktok_privacy")
        ig_share_raw = d.get("ig_share_to_feed") if "ig_share_to_feed" in d else None
        if "yt_channel_ids" in d:
            yt_ids_raw = d.get("yt_channel_ids") or []
        elif "yt_channel_id" in d:
            yt_ids_raw = [d.get("yt_channel_id")] if d.get("yt_channel_id") else []
        else:
            yt_ids_raw = existing_yt_ids if "youtube" in (plats_raw or []) else []
        if "fb_page_ids" in d:
            fb_ids_raw = d.get("fb_page_ids") or []
        elif "fb_page_id" in d:
            fb_ids_raw = [d.get("fb_page_id")] if d.get("fb_page_id") else []
        else:
            fb_ids_raw = existing_fb_ids if "facebook" in (plats_raw or []) else []
        if "ig_account_ids" in d:
            ig_ids_raw = d.get("ig_account_ids") or []
        elif "ig_account_id" in d:
            ig_ids_raw = [d.get("ig_account_id")] if d.get("ig_account_id") else []
        else:
            ig_ids_raw = existing_ig_ids if "instagram" in (plats_raw or []) else []

    if not title:
        return err("Add a title. A title is required for every post.")
    title = title[:100]

    try:
        fb_link = validate_http_url(fb_link_raw)
    except ValueError as e:
        return err(str(e))

    plats, yt_targets, fb_targets, ig_targets, dest_err = resolve_post_destinations(
        u, plats_raw, yt_ids_raw, fb_ids_raw, ig_ids_raw, post_type=post_type
    )
    if dest_err:
        return err(dest_err)

    if post_type == "carousel" and "facebook" in plats and any(m.get("kind") == "video" for m in (p.get("media_items") or [])):
        return err("Facebook multi-photo posts support images only.")

    when = p["publish_at"]
    if publish_raw:
        try:
            when = parse_publish_utc(publish_raw)
        except Exception:
            return err("Pick a valid date and time.")

    updates = {
        "title": title,
        "description": description[:MAX_DESCRIPTION_CHARS],
        "fb_link": fb_link,
        "platforms": plats,
        "publish_at": when,
        "yt_targets": yt_targets,
        "fb_targets": fb_targets,
        "ig_targets": ig_targets,
        "yt_channel_id": yt_targets[0]["id"] if yt_targets else None,
        "yt_channel_title": yt_targets[0]["title"] if yt_targets else None,
        "fb_page_id": fb_targets[0]["id"] if fb_targets else None,
        "fb_page_name": fb_targets[0]["name"] if fb_targets else None,
    }
    if tt_priv_raw and str(tt_priv_raw).strip() in TIKTOK_PRIVACY_OPTIONS:
        updates["tiktok_privacy"] = str(tt_priv_raw).strip()
    if ig_share_raw is not None:
        updates["ig_share_to_feed"] = parse_bool_flag(ig_share_raw, default=True)

    old_thumb = None
    new_thumb_name = None
    if post_type == "video":
        if new_thumb and new_thumb.filename:
            try:
                new_thumb_name = save_thumbnail_file(new_thumb)
            except ValueError as e:
                return err(str(e))
            old_thumb = p.get("thumbnail_filename")
            updates["thumbnail_filename"] = new_thumb_name
        elif remove_thumb:
            old_thumb = p.get("thumbnail_filename")
            updates["thumbnail_filename"] = None

    old_filename = None
    video_replaced = False
    eff_w = p.get("video_width")
    eff_h = p.get("video_height")
    eff_dur = p.get("duration_sec")
    if post_type == "video" and new_file and new_file.filename:
        ext = os.path.splitext(new_file.filename)[1].lower()
        if ext not in VIDEO_EXT:
            remove_thumbnail_file(new_thumb_name)
            return err("Choose a video file (mp4, mov, avi, mkv, webm).")
        saved_name = uuid.uuid4().hex + ext
        new_file.save(os.path.join(UPLOADS, saved_name))
        old_filename = p.get("filename")
        updates["filename"] = saved_name
        updates["original_name"] = new_file.filename
        updates["drive_file_id"] = None
        updates["source"] = "upload"
        eff_w = vid_width_in
        eff_h = vid_height_in
        eff_dur = vid_dur_in
        updates["video_width"] = eff_w
        updates["video_height"] = eff_h
        updates["duration_sec"] = eff_dur
        video_replaced = True
    elif post_type == "video" and drive_ref:
        try:
            info = inspect_drive_video(u, drive_ref)
        except ValueError as e:
            remove_thumbnail_file(new_thumb_name)
            return err(str(e))
        except Exception as e:
            remove_thumbnail_file(new_thumb_name)
            return err(f"Google Drive check failed: {safe_err(e, 200)}")
        old_filename = p.get("filename")
        updates["filename"] = None
        updates["original_name"] = info["name"]
        updates["drive_file_id"] = info["file_id"]
        updates["source"] = "drive"
        eff_w = info.get("width") or vid_width_in
        eff_h = info.get("height") or vid_height_in
        eff_dur = info.get("duration_sec") or vid_dur_in
        updates["video_width"] = eff_w
        updates["video_height"] = eff_h
        updates["duration_sec"] = eff_dur
        video_replaced = True
    else:
        if vid_width_in and vid_height_in:
            eff_w = vid_width_in
            eff_h = vid_height_in
            updates["video_width"] = eff_w
            updates["video_height"] = eff_h
        if vid_dur_in:
            eff_dur = vid_dur_in
            updates["duration_sec"] = eff_dur

    eff_thumb_name = updates.get("thumbnail_filename", p.get("thumbnail_filename"))
    eff_thumb_path = os.path.join(THUMBS, eff_thumb_name) if eff_thumb_name else None
    if video_replaced or vid_fmt_in or (vid_width_in and vid_height_in) or new_thumb_name or remove_thumb:
        updates["video_format"] = classify_video_format(
            eff_w,
            eff_h,
            explicit=vid_fmt_in or (None if video_replaced else p.get("video_format")),
            platforms=plats,
            thumb_path=eff_thumb_path,
        )

    if p["status"] == "failed" and (video_replaced or publish_raw):
        updates["status"] = "scheduled"

    updated = posts.find_one_and_update(
        {"_id": p["_id"], "status": {"$in": ["scheduled", "failed"]}},
        {"$set": updates},
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        remove_thumbnail_file(new_thumb_name)
        return err("Post status changed while editing.", 409)

    if old_filename and old_filename != updates.get("filename"):
        try:
            os.remove(os.path.join(UPLOADS, old_filename))
        except OSError:
            pass
    if old_thumb and old_thumb != updates.get("thumbnail_filename"):
        remove_thumbnail_file(old_thumb)

    return jsonify(post_json(updated))


@app.delete("/api/posts/<pid>")
@approved_required
def api_delete_post(pid):
    p = own_post(pid)
    if not p:
        return err("Not found.", 404)
    if p["status"] == "posting":
        return err("This post is publishing right now.")
    if p.get("filename"):
        try:
            os.remove(os.path.join(UPLOADS, p["filename"]))
        except OSError:
            pass
    remove_media_items(p.get("media_items"))
    remove_thumbnail_file(p.get("thumbnail_filename"))
    posts.delete_one({"_id": p["_id"]})
    return jsonify(ok=True)


@app.post("/api/posts/<pid>/retry")
@approved_required
def api_retry_post(pid):
    u = me()
    p = own_post(pid)
    if not p or p["status"] != "failed":
        return err("Nothing to retry.", 404)
    post_type = p.get("post_type") or "video"
    if post_type == "text":
        pass
    elif post_type in ("image", "carousel"):
        items = p.get("media_items") or []
        if not items or not all(os.path.exists(os.path.join(UPLOADS, os.path.basename(m["filename"]))) for m in items if m.get("filename")):
            return err("One or more media files are gone (the server restarted). Delete this post and schedule it again.")
    elif p.get("source") == "drive" and p.get("drive_file_id"):
        if not google_drive_creds(u):
            return err("Connect Google Drive on the Accounts page before retrying this video.")
    else:
        if not p.get("filename") or not os.path.exists(os.path.join(UPLOADS, p["filename"])):
            return err("The video file is gone (the server restarted). Edit this video to attach a new file, or delete it.")
    posts.update_one({"_id": p["_id"]}, {"$set": {"status": "scheduled"}})
    return jsonify(ok=True)


@app.get("/api/admin/me")
def api_admin_me():
    configured = bool(ADMIN_USERNAME and ADMIN_PASSWORD)
    if is_admin_session():
        return jsonify({"authenticated": True, "configured": True, "username": ADMIN_USERNAME})
    return jsonify({"authenticated": False, "configured": configured, "username": None})


@app.post("/api/admin/login")
def api_admin_login():
    if not (ADMIN_USERNAME and ADMIN_PASSWORD):
        return err("Admin credentials are not configured. Set ADMIN_USERNAME and ADMIN_PASSWORD.", 503)
    d = request.get_json(silent=True) or {}
    if not isinstance(d, dict):
        d = {}
    rl_key = f"admin-login:{client_ip()}"
    if RATELIMIT_ENABLED:
        wait = limiter.blocked(rl_key, 5, 900)
        if wait:
            return too_many(wait)
    name = str(d.get("username", "")).strip().lower()
    pw = str(d.get("password", ""))
    if (hmac.compare_digest(name.encode("utf-8"), ADMIN_USERNAME.encode("utf-8"))
            and hmac.compare_digest(pw.encode("utf-8"), ADMIN_PASSWORD.encode("utf-8"))):
        session.permanent = True
        session["is_admin"] = True
        return jsonify({"authenticated": True, "configured": True, "username": ADMIN_USERNAME})
    if RATELIMIT_ENABLED:
        limiter.record(rl_key, 900)
    log.warning("Failed admin sign-in from %s", client_ip())
    return err("Invalid admin username or password.", 401)


@app.post("/api/admin/logout")
def api_admin_logout():
    session.pop("is_admin", None)
    return jsonify(ok=True)


@app.get("/api/admin/overview")
@admin_required
def api_admin_overview():
    all_users = list(users.find({}).sort("_id", -1))
    all_posts = list(posts.find({}).sort("publish_at", -1))

    user_map = {}
    counts_by_uid = {}
    for p in all_posts:
        uid = p.get("user_id")
        c = counts_by_uid.setdefault(uid, {"total": 0, "scheduled": 0, "done": 0, "failed": 0})
        c["total"] += 1
        st = p.get("status")
        if st in ("scheduled", "posting"):
            c["scheduled"] += 1
        elif st == "done":
            c["done"] += 1
        elif st == "failed":
            c["failed"] += 1

    users_out = []
    for u in all_users:
        uid = str(u["_id"])
        user_map[uid] = u["username"]
        uj = user_json(u)
        uj["post_counts"] = counts_by_uid.get(uid, {"total": 0, "scheduled": 0, "done": 0, "failed": 0})
        users_out.append(uj)


    status_order = {"pending": 0, "approved": 1, "suspended": 2}
    users_out.sort(key=lambda x: status_order.get(x["status"], 3))

    posts_out = [post_json(p, owner_username=user_map.get(p.get("user_id"), "unknown")) for p in all_posts]

    stats = {
        "total_users": len(users_out),
        "pending_users": sum(1 for u in users_out if u["status"] == "pending"),
        "approved_users": sum(1 for u in users_out if u["status"] == "approved"),
        "suspended_users": sum(1 for u in users_out if u["status"] == "suspended"),
        "connected_youtube": sum(1 for u in users_out if u["youtube"]),
        "connected_drive": sum(1 for u in users_out if u["drive"]),
        "connected_facebook": sum(1 for u in users_out if u["facebook"]),
        "connected_instagram": sum(1 for u in users_out if u["instagram"]),
        "connected_tiktok": sum(1 for u in users_out if u["tiktok"]),
        "total_posts": len(posts_out),
        "scheduled_posts": sum(1 for p in posts_out if p["status"] in ("scheduled", "posting")),
        "done_posts": sum(1 for p in posts_out if p["status"] == "done"),
        "failed_posts": sum(1 for p in posts_out if p["status"] == "failed"),
    }
    return jsonify({"stats": stats, "users": users_out, "posts": posts_out})


@app.post("/api/admin/users")
@admin_required
def api_admin_create_user():
    d = request.get_json(silent=True) or {}
    name = str(d.get("username", "")).strip().lower()
    pw = str(d.get("password", ""))
    status = d.get("status", "approved")

    if not re.fullmatch(r"[a-z0-9._-]{3,32}", name):
        return err("Username must be 3–32 characters (letters, numbers, ., _, -).")
    pw_problem = password_problem(pw)
    if pw_problem:
        return err(pw_problem)
    if status not in ("pending", "approved", "suspended"):
        return err("Invalid status.")

    try:
        r = users.insert_one({
            "username": name,
            "pw": generate_password_hash(pw),
            "status": status,
            "created_at": now_utc(),
            "last_login_at": None,
            "google_token": None,
            "yt_channel": None,
            "yt_channels": [],
            "yt_default_channel_id": None,
            "drive_token": None,
            "drive_account": None,
            "drive_disconnected": False,
            "fb_page_id": None,
            "fb_page_name": None,
            "fb_page_token": None,
            "fb_page": None,
            "fb_pages": [],
            "fb_user_token": None,
            "ig_accounts": [],
            "ig_user_token": None,
            "tiktok_token": None,
            "tiktok_profile": None,
        })
    except DuplicateKeyError:
        return err("That username is already taken.")

    created = users.find_one({"_id": r.inserted_id})
    uj = user_json(created)
    uj["post_counts"] = {"total": 0, "scheduled": 0, "done": 0, "failed": 0}
    return jsonify(uj), 201


@app.patch("/api/admin/users/<uid>")
@admin_required
def api_admin_update_user(uid):
    try:
        oid = ObjectId(uid)
    except InvalidId:
        return err("User not found.", 404)

    target = users.find_one({"_id": oid})
    if not target:
        return err("User not found.", 404)

    d = request.get_json(silent=True) or {}
    updates = {}

    if "status" in d:
        st = d["status"]
        if st not in ("pending", "approved", "suspended"):
            return err("Invalid status.")
        updates["status"] = st

    if "password" in d and str(d["password"]).strip():
        pw = str(d["password"])
        pw_problem = password_problem(pw)
        if pw_problem:
            return err(pw_problem)
        updates["pw"] = generate_password_hash(pw)

    if not updates:
        return err("No changes specified.")

    updated = users.find_one_and_update(
        {"_id": oid},
        {"$set": updates},
        return_document=ReturnDocument.AFTER,
    )
    return jsonify(user_json(updated))


@app.delete("/api/admin/users/<uid>")
@admin_required
def api_admin_delete_user(uid):
    try:
        oid = ObjectId(uid)
    except InvalidId:
        return err("User not found.", 404)

    target = users.find_one({"_id": oid})
    if not target:
        return err("User not found.", 404)

    user_posts = list(posts.find({"user_id": uid}))
    if any(p.get("status") == "posting" for p in user_posts):
        return err("Wait for this user's active upload to finish before deleting.")

    for p in user_posts:
        if p.get("filename"):
            try:
                os.remove(os.path.join(UPLOADS, p["filename"]))
            except OSError:
                pass
        remove_thumbnail_file(p.get("thumbnail_filename"))
    posts.delete_many({"user_id": uid})
    users.delete_one({"_id": oid})
    return jsonify(ok=True)


@app.post("/api/admin/users/<uid>/disconnect/<platform>")
@admin_required
def api_admin_disconnect_user_platform(uid, platform):
    try:
        oid = ObjectId(uid)
    except InvalidId:
        return err("User not found.", 404)
    fields = {
        "youtube": {"google_token": None, "yt_channel": None, "yt_channels": [], "yt_default_channel_id": None},
        "drive": {"drive_token": None, "drive_account": None, "drive_disconnected": True},
        "facebook": {"fb_page_id": None, "fb_page_name": None, "fb_page_token": None, "fb_page": None, "fb_pages": [], "fb_user_token": None},
        "instagram": {"ig_accounts": [], "ig_user_token": None},
        "tiktok": {"tiktok_token": None, "tiktok_profile": None},
    }
    if platform not in fields:
        return err("Unknown platform.", 404)
    updated = users.find_one_and_update(
        {"_id": oid},
        {"$set": fields[platform]},
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        return err("User not found.", 404)
    return jsonify(user_json(updated))


@app.delete("/api/admin/posts/<pid>")
@admin_required
def api_admin_delete_post(pid):
    try:
        oid = ObjectId(pid)
    except InvalidId:
        return err("Not found.", 404)
    p = posts.find_one({"_id": oid})
    if not p:
        return err("Not found.", 404)
    if p["status"] == "posting":
        return err("This video is uploading right now.")
    if p.get("filename"):
        try:
            os.remove(os.path.join(UPLOADS, p["filename"]))
        except OSError:
            pass
    remove_thumbnail_file(p.get("thumbnail_filename"))
    posts.delete_one({"_id": oid})
    return jsonify(ok=True)


@app.post("/api/admin/posts/<pid>/retry")
@admin_required
def api_admin_retry_post(pid):
    try:
        oid = ObjectId(pid)
    except InvalidId:
        return err("Not found.", 404)
    p = posts.find_one({"_id": oid})
    if not p or p["status"] != "failed":
        return err("Nothing to retry.", 404)
    if p.get("source") == "drive" and p.get("drive_file_id"):
        owner = users.find_one({"_id": ObjectId(p["user_id"])}) or {}
        if not google_drive_creds(owner):
            return err("The user's Google Drive account is not connected.")
    else:
        if not p.get("filename") or not os.path.exists(os.path.join(UPLOADS, p["filename"])):
            return err("The video file is missing on disk.")
    posts.update_one({"_id": oid}, {"$set": {"status": "scheduled"}})
    return jsonify(ok=True)


@app.get("/api/drive/files")
@approved_required
def api_drive_files():
    u = me()
    creds = google_drive_creds(u)
    if not creds:
        return err("Connect Google Drive on the Accounts page first.", 403)

    q_search = (request.args.get("q") or "").strip().replace("\\", "\\\\").replace("'", "\\'")
    page_token = request.args.get("page_token") or None
    q_parts = ["mimeType contains 'video/'", "trashed = false"]
    if q_search:
        q_parts.append(f"name contains '{q_search}'")

    try:
        drive = build("drive", "v3", credentials=creds, cache_discovery=False)
        resp = drive.files().list(
            q=" and ".join(q_parts),
            pageSize=24,
            pageToken=page_token,
            orderBy="modifiedTime desc",
            fields="nextPageToken,files(id,name,size,mimeType,modifiedTime,thumbnailLink,videoMediaMetadata)",
            includeItemsFromAllDrives=True,
            supportsAllDrives=True,
        ).execute()
        files = []
        for item in resp.get("files") or []:
            vmeta = item.get("videoMediaMetadata") or {}
            dur_ms = vmeta.get("durationMillis")
            w = parse_pos_int(vmeta.get("width"))
            h = parse_pos_int(vmeta.get("height"))
            files.append({
                "id": item["id"],
                "name": item.get("name", "Untitled"),
                "size": int(item.get("size") or 0),
                "mimeType": item.get("mimeType", ""),
                "modifiedTime": item.get("modifiedTime"),
                "thumbnail": item.get("thumbnailLink"),
                "duration_sec": round(int(dur_ms) / 1000) if dur_ms else None,
                "width": w,
                "height": h,
                "format": classify_video_format(w, h) if (w and h) else None,
            })
        return jsonify({"files": files, "next_page_token": resp.get("nextPageToken")})
    except Exception as e:
        return err(f"Could not list Google Drive videos: {safe_err(e, 200)}", 502)


def gflow(scopes=None):
    cfg = {"web": {"client_id": E("GOOGLE_CLIENT_ID"), "client_secret": E("GOOGLE_CLIENT_SECRET"),
                   "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                   "token_uri": "https://oauth2.googleapis.com/token"}}
    return Flow.from_client_config(cfg, scopes=scopes or YT_SCOPES,
                                   redirect_uri=BASE + "/google/callback")


@app.route("/connect/google")
@page_approved_required
def connect_google():
    flow = gflow(YT_SCOPES)
    url, state = flow.authorization_url(
        access_type="offline",
        prompt="select_account consent",
    )
    session["g_state"], session["g_cv"] = state, flow.code_verifier
    session["g_purpose"] = "youtube"
    return redirect(url)


@app.route("/connect/drive")
@page_approved_required
def connect_drive():
    flow = gflow(DRIVE_SCOPES)
    url, state = flow.authorization_url(
        access_type="offline",
        prompt="select_account consent",
    )
    session["g_state"], session["g_cv"] = state, flow.code_verifier
    session["g_purpose"] = "drive"
    return redirect(url)


@app.route("/google/callback")
@page_approved_required
def google_callback():
    purpose = session.pop("g_purpose", "youtube")
    code_verifier = session.pop("g_cv", None)
    state_ok = pop_oauth_state("g_state", request.args.get("state"))
    if not state_ok or "error" in request.args or "code" not in request.args:
        label = "Google Drive" if purpose == "drive" else "YouTube"
        return redirect(f"/accounts?error={requests.utils.quote(label + ' connection was cancelled')}")

    flow = gflow(DRIVE_SCOPES if purpose == "drive" else YT_SCOPES)
    flow.code_verifier = code_verifier
    try:
        flow.fetch_token(authorization_response=BASE + request.full_path)
    except Exception as exc:
        app.logger.warning("Google token exchange failed: %s", exc)
        return redirect("/accounts?error=Google+sign-in+failed.+Please+try+again")
    creds = flow.credentials
    tok_json = creds.to_json()
    sc = scopes_from_token_json(tok_json)
    uid = ObjectId(session["uid"])

    if purpose == "drive":
        if DRIVE_SCOPE not in sc:
            return redirect("/accounts?error=Google+Drive+read+permission+was+not+granted")
        drive_acct = fetch_drive_account(creds) or {
            "name": "Google Drive",
            "email": "",
            "avatar": None,
            "storage_used": None,
            "storage_limit": None,
            "synced_at": now_utc(),
        }
        users.update_one(
            {"_id": uid},
            {"$set": {
                "drive_token": tok_json,
                "drive_account": drive_acct,
                "drive_disconnected": False,
            }},
        )
        return redirect("/accounts?connected=Google+Drive")


    ch = fetch_youtube_channel(creds) or {
        "id": "yt_" + uuid.uuid4().hex[:8],
        "title": "YouTube Channel",
        "handle": "",
        "synced_at": now_utc(),
    }
    entry = dict(ch)
    entry["id"] = entry.get("id") or ("yt_" + uuid.uuid4().hex[:8])
    entry["google_token"] = tok_json
    entry["drive"] = DRIVE_SCOPE in sc
    entry["yt_read"] = YT_READ_SCOPE in sc

    u = users.find_one({"_id": uid}) or {}
    updates = {}

    if not u.get("drive_token") and not u.get("drive_disconnected"):
        legacy_drive = find_legacy_drive_token(u)
        if legacy_drive:
            updates["drive_token"] = legacy_drive
            updates["drive_disconnected"] = False

    existing = user_yt_channels(u)
    replaced = False
    for idx, item in enumerate(existing):
        if item.get("id") == entry["id"]:
            existing[idx] = entry
            replaced = True
            break
    if not replaced:
        if len(existing) == 1 and existing[0].get("id") == "primary" and not str(entry["id"]).startswith("yt_"):
            existing[0] = entry
        else:
            existing.append(entry)

    default_id = u.get("yt_default_channel_id")
    if not default_id or not any(c.get("id") == default_id for c in existing):
        default_id = entry["id"]
    updates.update(sync_yt_default_fields(existing, default_id=default_id))
    users.update_one({"_id": uid}, {"$set": updates})
    label = entry.get("title") or "YouTube"
    return redirect(f"/accounts?connected={requests.utils.quote(label)}")


def upload_youtube(u, p, channel_id=None):
    cid = channel_id if channel_id is not None else p.get("yt_channel_id")
    creds = google_creds(u, channel_id=cid, strict=bool(cid))
    if not creds:
        raise RuntimeError("Selected YouTube channel is no longer connected.")
    yt = build("youtube", "v3", credentials=creds, cache_discovery=False)
    body = {"snippet": {"title": p["title"][:100], "description": p.get("description", "")},
            "status": {"privacyStatus": "public", "selfDeclaredMadeForKids": False}}
    media = MediaFileUpload(os.path.join(UPLOADS, p["filename"]),
                            chunksize=8 * 1024 * 1024, resumable=True)
    req, resp = yt.videos().insert(part="snippet,status", body=body, media_body=media), None
    while resp is None:
        _, resp = req.next_chunk(num_retries=5)
    video_id = resp["id"]
    tf = p.get("thumbnail_filename")
    if tf:
        thumb_path = os.path.join(THUMBS, tf)
        if os.path.isfile(thumb_path):
            t_ext = os.path.splitext(tf)[1].lower()
            t_mime = THUMB_MIME.get(t_ext, "image/jpeg")
            try:
                yt.thumbnails().set(
                    videoId=video_id,
                    media_body=MediaFileUpload(thumb_path, mimetype=t_mime, resumable=False),
                ).execute()
            except Exception as exc:
                app.logger.warning("YouTube thumbnail upload skipped for %s: %s", video_id, exc)
    return "https://youtu.be/" + video_id


@app.route("/connect/facebook")
@page_approved_required
def connect_facebook():
    session["fb_state"] = uuid.uuid4().hex
    q = requests.Request("GET", f"https://www.facebook.com/{FB_API}/dialog/oauth", params={
        "client_id": E("FB_APP_ID"), "redirect_uri": BASE + "/facebook/callback",
        "state": session["fb_state"],
        "auth_type": "rerequest",
        "scope": FB_SCOPES}).prepare()
    return redirect(q.url)


@app.route("/facebook/callback")
@page_approved_required
def facebook_callback():
    if not pop_oauth_state("fb_state", request.args.get("state")) or "code" not in request.args:
        return redirect("/accounts?error=Facebook+connection+was+cancelled")
    g_url = f"https://graph.facebook.com/{FB_API}"
    r = requests.get(g_url + "/oauth/access_token", params={
        "client_id": E("FB_APP_ID"), "client_secret": E("FB_APP_SECRET"),
        "redirect_uri": BASE + "/facebook/callback", "code": request.args["code"]}, timeout=20).json()
    if not r.get("access_token"):
        msg = (r.get("error") or {}).get("message") or "Facebook authorization failed"
        return redirect(f"/accounts?error={requests.utils.quote(msg)}")
    r2 = requests.get(g_url + "/oauth/access_token", params={
        "grant_type": "fb_exchange_token", "client_id": E("FB_APP_ID"),
        "client_secret": E("FB_APP_SECRET"), "fb_exchange_token": r["access_token"]}, timeout=20).json()
    user_token = r2.get("access_token") or r["access_token"]
    pages = fetch_facebook_pages_list(user_token)
    if not pages:
        return redirect(
            "/accounts?error="
            + requests.utils.quote(
                "No Facebook Page found. Grant access to your Pages or Business Portfolio during Facebook login."
            )
        )

    uid = ObjectId(session["uid"])
    u = users.find_one({"_id": uid}) or {}
    synced = sync_fb_default_fields(pages, default_id=u.get("fb_page_id"))
    synced["fb_user_token"] = user_token
    users.update_one({"_id": uid}, {"$set": synced})
    pub_count = sum(1 for pg in pages if pg.get("can_publish"))
    view_count = len(pages) - pub_count
    if len(pages) > 1:
        suffix = f", {view_count} view-only" if view_count else ""
        msg = f"Facebook ({len(pages)} Pages{suffix})"
    elif view_count:
        msg = f"{synced['fb_page_name'] or 'Facebook'} (view-only access)"
    else:
        msg = synced["fb_page_name"] or "Facebook"
    return redirect(f"/accounts?connected={requests.utils.quote(msg)}")


FB_CHUNK_FALLBACK = 8 * 1024 * 1024


def _fb_json(resp):
    try:
        return resp.json()
    except ValueError:
        return {"error": {"message": f"HTTP {resp.status_code}: {resp.text[:200]}"}}


def _fb_post_message(p):
    title = (p.get("title") or "").strip()
    desc = (p.get("description") or "").strip()
    if title and desc and desc != title:
        return f"{title}\n\n{desc}"[:5000]
    return (title or desc)[:5000]


def upload_facebook(u, p, page_id=None):
    """Publish Facebook Page text/link posts, single photos, multi-photo posts, or chunked videos."""
    pid = page_id if page_id is not None else p.get("fb_page_id")
    pg = get_fb_page_entry(u, page_id=pid, strict=bool(pid))
    if not pg:
        raise RuntimeError("Selected Facebook Page is no longer connected.")
    if not pg.get("can_publish") or not pg.get("access_token"):
        raise RuntimeError(f"\"{pg.get('name') or 'Facebook Page'}\" has viewing access only and cannot be published to.")
    token = pg["access_token"]
    post_type = p.get("post_type") or "video"
    g_url = f"https://graph.facebook.com/{FB_API}"

    if post_type == "text":
        data = {"message": _fb_post_message(p), "access_token": token}
        if p.get("fb_link"):
            data["link"] = p["fb_link"]
        r = _fb_json(requests.post(f"{g_url}/{pg['id']}/feed", data=data, timeout=60))
        if not r.get("id"):
            raise RuntimeError((r.get("error") or {}).get("message") or str(r))
        return f"https://facebook.com/{r['id']}"

    if post_type == "image":
        items = p.get("media_items") or []
        if not items or not items[0].get("filename"):
            raise RuntimeError("Image file is missing.")
        fname = os.path.basename(items[0]["filename"])
        img_path = safe_join(UPLOADS, fname)
        if not img_path or not os.path.isfile(img_path):
            raise RuntimeError("Image file is missing on server disk.")
        mime = items[0].get("mime_type") or IMAGE_MIME.get(os.path.splitext(fname)[1].lower(), "image/jpeg")
        with open(img_path, "rb") as ifh:
            r = _fb_json(requests.post(
                f"{g_url}/{pg['id']}/photos",
                data={"caption": _fb_post_message(p), "published": "true", "access_token": token},
                files={"source": (fname, ifh, mime)},
                timeout=120,
            ))
        photo_id = r.get("post_id") or r.get("id")
        if not photo_id:
            raise RuntimeError((r.get("error") or {}).get("message") or str(r))
        return f"https://facebook.com/{photo_id}"

    if post_type == "carousel":
        items = p.get("media_items") or []
        if len(items) < 2:
            raise RuntimeError("Carousel post requires at least 2 images.")
        if any(m.get("kind") == "video" for m in items):
            raise RuntimeError("Facebook multi-photo posts support images only.")
        attached = []
        for idx, item in enumerate(items):
            fname = os.path.basename(item.get("filename") or "")
            img_path = safe_join(UPLOADS, fname) if fname else None
            if not img_path or not os.path.isfile(img_path):
                raise RuntimeError(f"Carousel image #{idx + 1} is missing on server disk.")
            mime = item.get("mime_type") or IMAGE_MIME.get(os.path.splitext(fname)[1].lower(), "image/jpeg")
            with open(img_path, "rb") as ifh:
                up = _fb_json(requests.post(
                    f"{g_url}/{pg['id']}/photos",
                    data={"published": "false", "access_token": token},
                    files={"source": (fname, ifh, mime)},
                    timeout=120,
                ))
            fbid = up.get("id")
            if not fbid:
                raise RuntimeError((up.get("error") or {}).get("message") or str(up))
            attached.append({"media_fbid": str(fbid)})
        feed_data = {
            "message": _fb_post_message(p),
            "attached_media": json.dumps(attached),
            "access_token": token,
        }
        r = _fb_json(requests.post(f"{g_url}/{pg['id']}/feed", data=feed_data, timeout=60))
        if not r.get("id"):
            raise RuntimeError((r.get("error") or {}).get("message") or str(r))
        return f"https://facebook.com/{r['id']}"

    video_path = os.path.join(UPLOADS, p["filename"])
    file_size = os.path.getsize(video_path)
    if file_size <= 0:
        raise RuntimeError("Video file is empty.")
    fb_url = f"https://graph-video.facebook.com/{FB_API}/{pg['id']}/videos"

    start = _fb_json(requests.post(fb_url, data={
        "upload_phase": "start", "file_size": file_size, "access_token": token}, timeout=60))
    if "upload_session_id" not in start:
        raise RuntimeError((start.get("error") or {}).get("message") or str(start))
    session_id = start["upload_session_id"]
    video_id = start.get("video_id")
    start_off, end_off = int(start["start_offset"]), int(start["end_offset"])

    with open(video_path, "rb") as fh:
        stalls = 0
        chunk = b""
        while start_off < file_size:
            fh.seek(start_off)
            chunk = fh.read((end_off - start_off) or FB_CHUNK_FALLBACK)
            r = _fb_json(requests.post(
                fb_url,
                data={"upload_phase": "transfer", "upload_session_id": session_id,
                      "start_offset": start_off, "access_token": token},
                files={"video_file_chunk": ("chunk", chunk, "application/octet-stream")},
                timeout=600,
            ))
            if "start_offset" not in r:
                raise RuntimeError((r.get("error") or {}).get("message") or str(r))
            new_start, new_end = int(r["start_offset"]), int(r["end_offset"])
            stalls = stalls + 1 if new_start == start_off else 0
            if stalls >= 3:
                raise RuntimeError("Facebook upload stalled (no progress).")
            start_off, end_off = new_start, new_end
    del chunk

    finish_data = {
        "upload_phase": "finish", "upload_session_id": session_id, "access_token": token,
        "title": p["title"], "description": post_caption(p, 5000),
    }
    tf = p.get("thumbnail_filename")
    thumb_path = os.path.join(THUMBS, tf) if tf else None
    r = None
    if thumb_path and os.path.isfile(thumb_path):
        t_mime = THUMB_MIME.get(os.path.splitext(tf)[1].lower(), "image/jpeg")
        with open(thumb_path, "rb") as tfh:
            r = _fb_json(requests.post(fb_url, data=finish_data,
                                       files={"thumb": (tf, tfh, t_mime)}, timeout=300))
        if not r.get("success"):
            app.logger.warning("Facebook finish with thumbnail failed, retrying without it: %s", r)
            r = None
    if r is None:
        r = _fb_json(requests.post(fb_url, data=finish_data, timeout=300))
    if not r.get("success"):
        raise RuntimeError((r.get("error") or {}).get("message") or str(r))
    if not video_id:
        raise RuntimeError("Facebook did not return a video id.")
    return "https://facebook.com/" + str(video_id)


@app.route("/connect/instagram")
@page_approved_required
def connect_instagram():
    app_id = E("FB_APP_ID")
    app_secret = E("FB_APP_SECRET")
    if not app_id or not app_secret:
        return redirect("/accounts?error=Meta+app+is+not+configured+on+the+server")
    session["ig_state"] = secrets.token_urlsafe(24)
    q = requests.Request(
        "GET",
        f"https://www.facebook.com/{FB_API}/dialog/oauth",
        params={
            "client_id": app_id,
            "redirect_uri": BASE + "/instagram/callback",
            "state": session["ig_state"],
            "auth_type": "rerequest",
            "scope": IG_SCOPES,
        },
    ).prepare()
    return redirect(q.url)


@app.route("/instagram/callback")
@page_approved_required
def instagram_callback():
    if not pop_oauth_state("ig_state", request.args.get("state")) or "code" not in request.args:
        msg = request.args.get("error_message") or "Instagram connection was cancelled"
        return redirect(f"/accounts?error={requests.utils.quote(msg)}")
    g_url = f"https://graph.facebook.com/{FB_API}"
    r = requests.get(
        g_url + "/oauth/access_token",
        params={
            "client_id": E("FB_APP_ID"),
            "client_secret": E("FB_APP_SECRET"),
            "redirect_uri": BASE + "/instagram/callback",
            "code": request.args["code"],
        },
        timeout=20,
    ).json()
    short_tok = r.get("access_token")
    if not short_tok:
        msg = (r.get("error") or {}).get("message") or "Instagram authorization failed"
        return redirect(f"/accounts?error={requests.utils.quote(msg)}")

    r2 = requests.get(
        g_url + "/oauth/access_token",
        params={
            "grant_type": "fb_exchange_token",
            "client_id": E("FB_APP_ID"),
            "client_secret": E("FB_APP_SECRET"),
            "fb_exchange_token": short_tok,
        },
        timeout=20,
    ).json()
    user_token = r2.get("access_token") or short_tok

    ig_accounts = fetch_instagram_accounts_list(user_token)
    if not ig_accounts:
        return redirect(
            "/accounts?error="
            + requests.utils.quote(
                "No Instagram Business or Creator account found. Link your Instagram Professional account to a Facebook Page or Business Portfolio you can access."
            )
        )

    uid = ObjectId(session["uid"])
    users.update_one(
        {"_id": uid},
        {"$set": {"ig_accounts": ig_accounts, "ig_user_token": user_token}},
    )
    pub_count = sum(1 for a in ig_accounts if a.get("can_publish"))
    view_count = len(ig_accounts) - pub_count
    if len(ig_accounts) > 1:
        suffix = f", {view_count} view-only" if view_count else ""
        msg = f"Instagram ({len(ig_accounts)} accounts{suffix})"
    else:
        uname = ig_accounts[0].get("username")
        base_name = f"@{uname}" if uname else (ig_accounts[0].get("name") or "Instagram")
        msg = f"{base_name} (view-only access)" if view_count else base_name
    return redirect(f"/accounts?connected={requests.utils.quote(msg)}")


def _ig_tokens_for(u, acct):
    out = []
    # Business Portfolio & IG Graph API publishing officially use the User Access Token;
    # keep the linked Page token as fallback if needed.
    for tok in (u.get("ig_user_token"), acct.get("access_token")):
        if tok and tok not in out:
            out.append(tok)
    return out


def _ig_wait_container(g_url, container_id, token, label="media", max_polls=45, sleep_sec=4):
    status_code = None
    for _ in range(max_polls):
        st = requests.get(
            f"{g_url}/{container_id}",
            params={"fields": "status_code,status", "access_token": token},
            timeout=20,
        ).json()
        if "error" in st:
            raise RuntimeError((st.get("error") or {}).get("message") or str(st))
        status_code = st.get("status_code")
        if status_code in ("FINISHED", "PUBLISHED"):
            return status_code
        if status_code in ("ERROR", "EXPIRED"):
            detail = st.get("status") or status_code
            raise RuntimeError(f"Instagram rejected the {label} during processing ({detail}).")
        time.sleep(sleep_sec)
    raise RuntimeError(f"Instagram took too long to process the {label}. Please retry.")


def _ig_publish_container(g_url, ig_id, container_id, token, acct):
    pub = requests.post(
        f"{g_url}/{ig_id}/media_publish",
        data={"creation_id": container_id, "access_token": token},
        timeout=30,
    ).json()
    media_id = pub.get("id")
    if not media_id:
        msg = (pub.get("error") or {}).get("message") or str(pub)
        raise RuntimeError(f"Instagram publish failed: {msg}")
    try:
        perm = requests.get(
            f"{g_url}/{media_id}",
            params={"fields": "permalink", "access_token": token},
            timeout=15,
        ).json()
        if perm.get("permalink"):
            return perm["permalink"]
    except Exception:
        pass
    username = (acct.get("username") or "").lstrip("@")
    return f"https://www.instagram.com/{username}/" if username else "https://www.instagram.com/"


def _ig_is_auth_error(resp_json):
    err_obj = (resp_json or {}).get("error") or {}
    return err_obj.get("code") in (10, 100, 190, 200, 803) or err_obj.get("type") == "OAuthException"


def _ig_post_with_token_fallback(url, data, tokens, timeout=30):
    last_resp = {}
    for tok in tokens:
        payload = dict(data, access_token=tok)
        resp = requests.post(url, data=payload, timeout=timeout).json()
        if resp.get("id"):
            return resp, tok
        last_resp = resp
        if not _ig_is_auth_error(resp):
            return resp, tok
    return last_resp, tokens[0]


def upload_instagram(u, p, ig_id=None):
    acct = get_ig_account_entry(u, ig_id=ig_id, strict=bool(ig_id))
    if not acct:
        raise RuntimeError("Selected Instagram account is no longer connected.")
    if not acct.get("can_publish"):
        disp = f"@{acct['username']}" if acct.get("username") else (acct.get("name") or "Instagram")
        raise RuntimeError(f"\"{disp}\" has viewing access only and cannot be published to.")

    tokens = _ig_tokens_for(u, acct)
    if not tokens:
        raise RuntimeError("Instagram token is missing. Please reconnect Instagram.")

    post_type = p.get("post_type") or "video"
    caption = _fb_post_message(p) if post_type in ("image", "carousel") else post_caption(p)
    g_url = f"https://graph.facebook.com/{FB_API}"
    pid = str(p["_id"])

    if post_type == "image":
        if not BASE.startswith("https://"):
            raise RuntimeError("Instagram image publishing requires a public HTTPS BASE_URL so Meta can fetch the image.")
        items = p.get("media_items") or []
        if not items or not items[0].get("filename"):
            raise RuntimeError("Image file is missing.")
        fname = os.path.basename(items[0]["filename"])
        if not os.path.isfile(os.path.join(UPLOADS, fname)):
            raise RuntimeError("Image file is missing on server disk.")
        img_url = f"{BASE}/media/item/{pid}/0/{item_signature(pid, 0, fname)}"
        init_resp, active_token = _ig_post_with_token_fallback(
            f"{g_url}/{acct['id']}/media",
            {"image_url": img_url, "caption": caption},
            tokens,
        )
        container_id = init_resp.get("id")
        if not container_id:
            msg = (init_resp.get("error") or {}).get("message") or str(init_resp)
            raise RuntimeError(f"Instagram image container failed: {msg}")
        _ig_wait_container(g_url, container_id, active_token, label="image", max_polls=20, sleep_sec=2)
        return _ig_publish_container(g_url, acct["id"], container_id, active_token, acct)

    if post_type == "carousel":
        if not BASE.startswith("https://"):
            raise RuntimeError("Instagram carousel publishing requires a public HTTPS BASE_URL so Meta can fetch the media items.")
        items = p.get("media_items") or []
        if len(items) < 2 or len(items) > MAX_CAROUSEL_ITEMS:
            raise RuntimeError(f"Instagram carousels require between 2 and {MAX_CAROUSEL_ITEMS} items.")
        active_token = tokens[0]
        child_ids = []
        for idx, item in enumerate(items):
            fname = os.path.basename(item.get("filename") or "")
            if not fname or not os.path.isfile(os.path.join(UPLOADS, fname)):
                raise RuntimeError(f"Carousel item #{idx + 1} is missing on server disk.")
            item_url = f"{BASE}/media/item/{pid}/{idx}/{item_signature(pid, idx, fname)}"
            if item.get("kind") == "video":
                child_payload = {"media_type": "VIDEO", "video_url": item_url, "is_carousel_item": "true"}
            else:
                child_payload = {"image_url": item_url, "is_carousel_item": "true"}
            cand_tokens = tokens if idx == 0 else [active_token]
            c_resp, used_tok = _ig_post_with_token_fallback(
                f"{g_url}/{acct['id']}/media", child_payload, cand_tokens
            )
            if idx == 0:
                active_token = used_tok
            cid = c_resp.get("id")
            if not cid:
                msg = (c_resp.get("error") or {}).get("message") or str(c_resp)
                raise RuntimeError(f"Instagram carousel item #{idx + 1} failed: {msg}")
            child_ids.append(cid)
            _ig_wait_container(
                g_url,
                cid,
                active_token,
                label=f"carousel item #{idx + 1}",
                max_polls=45 if item.get("kind") == "video" else 20,
                sleep_sec=4 if item.get("kind") == "video" else 2,
            )
        parent_resp = requests.post(
            f"{g_url}/{acct['id']}/media",
            data={
                "media_type": "CAROUSEL",
                "children": ",".join(child_ids),
                "caption": caption,
                "access_token": active_token,
            },
            timeout=30,
        ).json()
        parent_id = parent_resp.get("id")
        if not parent_id:
            msg = (parent_resp.get("error") or {}).get("message") or str(parent_resp)
            raise RuntimeError(f"Instagram carousel container failed: {msg}")
        _ig_wait_container(g_url, parent_id, active_token, label="carousel", max_polls=30, sleep_sec=3)
        return _ig_publish_container(g_url, acct["id"], parent_id, active_token, acct)

    if post_type == "text":
        raise RuntimeError("Instagram does not support text-only posts.")

    fname = os.path.basename(str(p.get("filename") or ""))
    path = safe_join(UPLOADS, fname) if fname else None
    if not path or not os.path.isfile(path):
        raise RuntimeError("Video file is missing on server disk.")
    file_size = os.path.getsize(path)
    if file_size <= 0:
        raise RuntimeError("Video file is empty.")
    video_ext = os.path.splitext(fname)[1].lower()
    video_mime = VIDEO_MIME.get(video_ext, "video/mp4")

    share_to_feed = "true" if p.get("ig_share_to_feed", True) else "false"
    init_base = {
        "media_type": "REELS",
        "caption": caption,
        "share_to_feed": share_to_feed,
    }
    # Meta Reels API only accepts JPEG cover_url images.
    thumb_fname = os.path.basename(str(p.get("thumbnail_filename") or ""))
    thumb_rel = post_thumbnail_url(p)
    cover_url = None
    if thumb_rel and BASE.startswith("https://") and os.path.splitext(thumb_fname)[1].lower() in (".jpg", ".jpeg"):
        cover_url = BASE + thumb_rel

    def _try_video_url(use_cover):
        data = dict(init_base)
        data["video_url"] = f"{BASE}/media/video/{pid}/{video_signature(pid, fname)}"
        if use_cover and cover_url:
            data["cover_url"] = cover_url
        init_resp, active_tok = _ig_post_with_token_fallback(f"{g_url}/{acct['id']}/media", data, tokens)
        if not init_resp.get("id") and "cover_url" in data:
            log.warning("Instagram video_url init with cover_url failed, retrying without cover_url: %s", safe_err(init_resp, 220))
            data.pop("cover_url", None)
            init_resp, active_tok = _ig_post_with_token_fallback(f"{g_url}/{acct['id']}/media", data, tokens)
        cid = init_resp.get("id")
        if not cid:
            msg = (init_resp.get("error") or {}).get("message") or str(init_resp)
            raise RuntimeError(f"Instagram container init failed: {msg}")
        _ig_wait_container(g_url, cid, active_tok, label="video", max_polls=45, sleep_sec=4)
        return cid, active_tok

    def _try_resumable(use_cover):
        data = dict(init_base, upload_type="resumable")
        if use_cover and cover_url:
            data["cover_url"] = cover_url
        init_resp, active_tok = _ig_post_with_token_fallback(f"{g_url}/{acct['id']}/media", data, tokens)
        if not init_resp.get("id") and "cover_url" in data:
            log.warning("Instagram container init with cover_url failed, retrying without cover_url: %s", safe_err(init_resp, 220))
            data.pop("cover_url", None)
            init_resp, active_tok = _ig_post_with_token_fallback(f"{g_url}/{acct['id']}/media", data, tokens)
        cid = init_resp.get("id")
        if not cid:
            msg = (init_resp.get("error") or {}).get("message") or str(init_resp)
            raise RuntimeError(f"Instagram container init failed: {msg}")
        upload_uri = init_resp.get("uri") or f"https://rupload.facebook.com/ig-api-upload/{FB_API}/{cid}"
        with open(path, "rb") as fh:
            up_res = requests.post(
                upload_uri,
                headers={
                    "Authorization": f"OAuth {active_tok}",
                    "offset": "0",
                    "file_size": str(file_size),
                    "Content-Length": str(file_size),
                    "Content-Type": video_mime,
                },
                data=fh,
                timeout=3600,
            )
        if up_res.status_code >= 400:
            raise RuntimeError(f"Instagram video upload failed ({up_res.status_code}): {up_res.text[:220]}")
        try:
            up_json = up_res.json()
            if up_json.get("debug_info") and not up_json.get("success", True):
                raise RuntimeError(up_json["debug_info"].get("message") or str(up_json))
            if "error" in up_json:
                raise RuntimeError((up_json.get("error") or {}).get("message") or str(up_json))
        except ValueError:
            pass
        _ig_wait_container(g_url, cid, active_tok, label="video", max_polls=45, sleep_sec=4)
        return cid, active_tok

    def _run_with_cover_retry(fn):
        try:
            return fn(use_cover=bool(cover_url))
        except Exception as e:
            if not cover_url:
                raise
            log.warning("Instagram video upload with cover_url failed (%s); retrying fresh container without cover_url", safe_err(e, 220))
            return fn(use_cover=False)

    last_err = None
    # Prefer async video_url ingestion when BASE is public HTTPS to avoid rupload's ~35s ProcessingFailedError timeout.
    if BASE.startswith("https://"):
        try:
            container_id, token = _run_with_cover_retry(_try_video_url)
            return _ig_publish_container(g_url, acct["id"], container_id, token, acct)
        except Exception as e:
            last_err = e
            log.warning("Instagram video_url upload failed (%s); falling back to resumable upload", safe_err(e, 260))

    try:
        container_id, token = _run_with_cover_retry(_try_resumable)
        return _ig_publish_container(g_url, acct["id"], container_id, token, acct)
    except Exception as e:
        msg = str(e)
        if "ProcessingFailedError" in msg or "Request processing failed" in msg:
            hint = (
                " Ensure the video is MP4 (H.264 video, AAC 48kHz audio, faststart moov atom)"
                " and within Instagram Reels duration/size limits."
            )
            if last_err:
                hint += f" (Hosted URL attempt also failed: {safe_err(last_err, 160)})"
            raise RuntimeError(f"{msg}{hint}") from e
        raise


@app.route("/connect/tiktok")
@page_approved_required
def connect_tiktok():
    client_key = E("TIKTOK_CLIENT_KEY")
    client_secret = E("TIKTOK_CLIENT_SECRET")
    if not client_key or not client_secret:
        return redirect("/accounts?error=TikTok+is+not+configured+on+the+server")
    state = secrets.token_urlsafe(24)
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    session["tt_state"] = state
    session["tt_cv"] = verifier
    q = requests.Request(
        "GET",
        "https://www.tiktok.com/v2/auth/authorize/",
        params={
            "client_key": client_key,
            "scope": TIKTOK_SCOPES,
            "response_type": "code",
            "redirect_uri": BASE + "/tiktok/callback",
            "state": state,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        },
    ).prepare()
    return redirect(q.url)


@app.route("/tiktok/callback")
@page_approved_required
def tiktok_callback():
    tt_verifier = session.pop("tt_cv", "")
    if not pop_oauth_state("tt_state", request.args.get("state")) or "code" not in request.args:
        msg = request.args.get("error_description") or "TikTok connection was cancelled"
        return redirect(f"/accounts?error={requests.utils.quote(msg)}")
    now_ts = int(time.time())
    r = requests.post(
        f"{TIKTOK_API}/oauth/token/",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data={
            "client_key": E("TIKTOK_CLIENT_KEY", ""),
            "client_secret": E("TIKTOK_CLIENT_SECRET", ""),
            "code": request.args["code"],
            "grant_type": "authorization_code",
            "redirect_uri": BASE + "/tiktok/callback",
            "code_verifier": tt_verifier,
        },
        timeout=20,
    ).json()
    if not r.get("access_token"):
        msg = r.get("error_description") or r.get("error") or "TikTok authorization failed"
        return redirect(f"/accounts?error={requests.utils.quote(msg)}")

    tok = {
        "access_token": r["access_token"],
        "refresh_token": r.get("refresh_token"),
        "expires_at": now_ts + int(r.get("expires_in") or 86400),
        "refresh_expires_at": now_ts + int(r.get("refresh_expires_in") or 31536000),
        "open_id": r.get("open_id"),
        "scope": r.get("scope") or "",
    }
    uid = ObjectId(session["uid"])
    users.update_one({"_id": uid}, {"$set": {"tiktok_token": tok}})
    fresh_u = users.find_one({"_id": uid})
    profile = fetch_tiktok_profile(fresh_u)
    if profile:
        users.update_one({"_id": uid}, {"$set": {"tiktok_profile": profile}})
    return redirect("/accounts?connected=TikTok")


def upload_tiktok(u, p):
    access_token = tiktok_access_token(u)
    path = os.path.join(UPLOADS, p["filename"])
    file_size = os.path.getsize(path)
    if file_size <= 0:
        raise RuntimeError("Video file is empty.")

    ext = os.path.splitext(p["filename"])[1].lower()
    mime = EXT_TO_MIME.get(ext, "video/mp4")


    if file_size <= 64 * 1024 * 1024:
        chunk_size = file_size
        total_chunks = 1
    else:
        chunk_size = 10 * 1024 * 1024
        total_chunks = file_size // chunk_size

    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json; charset=UTF-8",
    }
    caption = post_caption(p)

    scopes = tiktok_scopes_of(u)
    requested_privacy = p.get("tiktok_privacy") or "PUBLIC_TO_EVERYONE"
    use_inbox = requested_privacy == "INBOX" or ("video.publish" not in scopes and "video.upload" in scopes)

    source_info = {
        "source": "FILE_UPLOAD",
        "video_size": file_size,
        "chunk_size": chunk_size,
        "total_chunk_count": total_chunks,
    }

    if use_inbox:
        init_resp = requests.post(
            f"{TIKTOK_API}/post/publish/inbox/video/init/",
            headers=headers,
            json={"source_info": source_info},
            timeout=30,
        ).json()
    else:
        creator = tiktok_creator_info(access_token)
        allowed = creator.get("privacy_level_options") or []
        privacy = requested_privacy
        if allowed and privacy not in allowed:
            privacy = "SELF_ONLY" if "SELF_ONLY" in allowed else allowed[0]

        def call_direct_init(priv):
            return requests.post(
                f"{TIKTOK_API}/post/publish/video/init/",
                headers=headers,
                json={
                    "post_info": {
                        "title": caption,
                        "privacy_level": priv,
                        "disable_duet": False,
                        "disable_comment": False,
                        "disable_stitch": False,
                    },
                    "source_info": source_info,
                },
                timeout=30,
            ).json()

        init_resp = call_direct_init(privacy)
        err_code = (init_resp.get("error") or {}).get("code")
        if err_code == "unaudited_client_can_only_post_to_private_accounts" and privacy != "SELF_ONLY":
            init_resp = call_direct_init("SELF_ONLY")

    err_obj = init_resp.get("error") or {}
    if err_obj.get("code") != "ok":
        raise RuntimeError(err_obj.get("message") or err_obj.get("code") or str(init_resp))

    init_data = init_resp.get("data") or {}
    upload_url = init_data.get("upload_url")
    publish_id = init_data.get("publish_id")
    if not upload_url or not publish_id:
        raise RuntimeError("TikTok did not return an upload URL.")

    with open(path, "rb") as fh:
        for idx in range(total_chunks):
            start = idx * chunk_size
            if idx == total_chunks - 1:
                end = file_size - 1
            else:
                end = start + chunk_size - 1
            length = end - start + 1
            fh.seek(start)
            chunk = fh.read(length)
            put_res = requests.put(
                upload_url,
                headers={
                    "Content-Type": mime,
                    "Content-Length": str(length),
                    "Content-Range": f"bytes {start}-{end}/{file_size}",
                },
                data=chunk,
                timeout=600,
            )
            if put_res.status_code not in (200, 201, 206):
                raise RuntimeError(f"TikTok upload chunk failed ({put_res.status_code}): {put_res.text[:200]}")


    post_id = None
    for _ in range(30):
        st_resp = requests.post(
            f"{TIKTOK_API}/post/publish/status/fetch/",
            headers=headers,
            json={"publish_id": publish_id},
            timeout=20,
        ).json()
        st_data = st_resp.get("data") or {}
        status = st_data.get("status")
        if status == "PUBLISH_COMPLETE":
            ids = st_data.get("publicaly_available_post_id") or []
            if ids:
                post_id = str(ids[0])
            break
        if status == "SEND_TO_USER_INBOX":
            break
        if status == "FAILED":
            reason = st_data.get("fail_reason") or "TikTok rejected the video during processing."
            raise RuntimeError(f"TikTok processing failed: {reason}")
        time.sleep(4)

    profile = u.get("tiktok_profile") or {}
    handle = (profile.get("username") or "").lstrip("@")
    if post_id and handle:
        return f"https://www.tiktok.com/@{handle}/video/{post_id}"
    if profile.get("url"):
        return profile["url"]
    if handle:
        return f"https://www.tiktok.com/@{handle}"
    return "https://www.tiktok.com/"


@app.post("/api/disconnect/<platform>")
@approved_required
def disconnect(platform):
    uid = ObjectId(session["uid"])
    u = users.find_one({"_id": uid}) or {}
    fields = {
        "youtube": {"google_token": None, "yt_channel": None, "yt_channels": [], "yt_default_channel_id": None},
        "drive": {"drive_token": None, "drive_account": None, "drive_disconnected": True},
        "facebook": {"fb_page_id": None, "fb_page_name": None, "fb_page_token": None, "fb_page": None, "fb_pages": [], "fb_user_token": None},
        "instagram": {"ig_accounts": [], "ig_user_token": None},
        "tiktok": {"tiktok_token": None, "tiktok_profile": None},
    }
    if platform not in fields:
        return err("Unknown platform.", 404)
    to_set = dict(fields[platform])

    if platform == "youtube" and not u.get("drive_token") and not u.get("drive_disconnected"):
        legacy_drive = find_legacy_drive_token(u)
        if legacy_drive:
            to_set["drive_token"] = legacy_drive
            to_set["drive_disconnected"] = False
    users.update_one({"_id": uid}, {"$set": to_set})
    return jsonify(user_json(users.find_one({"_id": uid})))


def build_upload_jobs(p):
    """Expand a scheduled post into per-channel / per-Page / per-account upload jobs."""
    jobs = []
    plats = p.get("platforms") or []
    if "youtube" in plats:
        yt_targets = post_yt_targets(p)
        if yt_targets:
            for t in yt_targets:
                safe_id = re.sub(r"[^a-zA-Z0-9_-]", "_", t["id"])
                jobs.append({
                    "key": f"youtube:{safe_id}",
                    "legacy_key": "youtube" if len(yt_targets) == 1 else None,
                    "platform": "youtube",
                    "target_id": t["id"],
                    "label": t.get("title") or "YouTube",
                })
        else:
            jobs.append({"key": "youtube", "legacy_key": None, "platform": "youtube", "target_id": None, "label": "YouTube"})
    if "facebook" in plats:
        fb_targets = post_fb_targets(p)
        if fb_targets:
            for t in fb_targets:
                safe_id = re.sub(r"[^a-zA-Z0-9_-]", "_", t["id"])
                jobs.append({
                    "key": f"facebook:{safe_id}",
                    "legacy_key": "facebook" if len(fb_targets) == 1 else None,
                    "platform": "facebook",
                    "target_id": t["id"],
                    "label": t.get("name") or "Facebook Page",
                })
        else:
            jobs.append({"key": "facebook", "legacy_key": None, "platform": "facebook", "target_id": None, "label": "Facebook"})
    if "instagram" in plats:
        ig_targets = post_ig_targets(p)
        if ig_targets:
            for t in ig_targets:
                safe_id = re.sub(r"[^a-zA-Z0-9_-]", "_", t["id"])
                uname = (t.get("username") or "").lstrip("@")
                jobs.append({
                    "key": f"instagram:{safe_id}",
                    "legacy_key": "instagram" if len(ig_targets) == 1 else None,
                    "platform": "instagram",
                    "target_id": t["id"],
                    "label": f"@{uname}" if uname else (t.get("name") or "Instagram"),
                })
        else:
            jobs.append({"key": "instagram", "legacy_key": None, "platform": "instagram", "target_id": None, "label": "Instagram"})
    if "tiktok" in plats:
        jobs.append({"key": "tiktok", "legacy_key": None, "platform": "tiktok", "target_id": None, "label": "TikTok"})
    return jobs


PUBLISH_WORKERS = max(1, int(E("PUBLISH_WORKERS") or 3))
HEARTBEAT_SECONDS = 30
STALE_AFTER_SECONDS = 180
_publish_pool = ThreadPoolExecutor(max_workers=PUBLISH_WORKERS, thread_name_prefix="publish")
_publish_slots = threading.BoundedSemaphore(PUBLISH_WORKERS)


def _utc_ts():
    return int(time.time())


def recover_stale_posts():
    """Re-queue posts whose worker died (crash / deploy). Posts being actively uploaded by ANY
    instance keep refreshing `heartbeat_at`, so they are left alone."""
    cutoff = _utc_ts() - STALE_AFTER_SECONDS
    posts.update_many(
        {"status": "posting", "$or": [{"heartbeat_at": {"$lt": cutoff}}, {"heartbeat_at": {"$exists": False}}]},
        {"$set": {"status": "scheduled"}},
    )


class _Heartbeat:
    """Keeps a claimed post's lease alive while its uploads run."""

    def __init__(self, post_id):
        self.post_id, self._stop = post_id, threading.Event()
        self._t = threading.Thread(target=self._run, daemon=True)

    def _run(self):
        while not self._stop.wait(HEARTBEAT_SECONDS):
            try:
                posts.update_one({"_id": self.post_id, "status": "posting"}, {"$set": {"heartbeat_at": _utc_ts()}})
            except Exception:
                pass

    def __enter__(self):
        self._t.start()
        return self

    def __exit__(self, *exc):
        self._stop.set()


def _save_job_result(post_id, key, value):
    """Persist each destination's outcome immediately, so a crash can never cause a re-upload
    to a destination that already succeeded."""
    posts.update_one({"_id": post_id}, {"$set": {f"results.{key}": value}})


def process_post(p):
    u = users.find_one({"_id": ObjectId(p["user_id"])}) or {}
    res = dict(p.get("results") or {})
    jobs = build_upload_jobs(p)

    def finish(status):
        posts.update_one({"_id": p["_id"]}, {"$set": {"status": status, "results": res}})

    if not is_approved(u):
        for job in jobs:
            res[job["key"]] = {"ok": False, "error": "Account is not approved to publish.",
                               "platform": job["platform"], "label": job["label"]}
        return finish("failed")

    pending_jobs = [
        job for job in jobs
        if not (res.get(job["key"], {}).get("ok") or (job["legacy_key"] and res.get(job["legacy_key"], {}).get("ok")))
    ]

    post_type = p.get("post_type") or "video"
    temp_drive_filename = None
    prep_error = None
    if pending_jobs:
        if post_type == "text":
            pass
        elif post_type in ("image", "carousel"):
            items = p.get("media_items") or []
            if not items:
                prep_error = "Media files are missing on server disk."
            else:
                for idx, item in enumerate(items):
                    fname = os.path.basename((item or {}).get("filename") or "")
                    if not fname or not os.path.exists(os.path.join(UPLOADS, fname)):
                        prep_error = f"Media file #{idx + 1} is missing on server disk."
                        break
        elif p.get("source") == "drive" and p.get("drive_file_id"):
            try:
                temp_drive_filename, _ = download_drive_video_to_disk(u, p["drive_file_id"])
                p["filename"] = temp_drive_filename
                posts.update_one({"_id": p["_id"]}, {"$set": {"active_video_filename": temp_drive_filename}})
            except Exception as e:
                prep_error = f"Google Drive download failed: {safe_err(e, 260)}"
        elif not p.get("filename") or not os.path.exists(os.path.join(UPLOADS, p["filename"])):
            prep_error = "Video file is missing on server disk. Edit this video to attach a new file."

    if prep_error:
        for job in pending_jobs:
            res[job["key"]] = {"ok": False, "error": prep_error, "platform": job["platform"], "label": job["label"]}
        return finish("failed")

    try:
        for job in pending_jobs:
            key = job["key"]
            try:
                if job["platform"] == "youtube":
                    link = upload_youtube(u, p, channel_id=job["target_id"])
                elif job["platform"] == "facebook":
                    link = upload_facebook(u, p, page_id=job["target_id"])
                elif job["platform"] == "instagram":
                    link = upload_instagram(u, p, ig_id=job["target_id"])
                else:
                    link = upload_tiktok(u, p)
                res[key] = {"ok": True, "link": link, "platform": job["platform"], "label": job["label"]}
            except Exception as e:
                log.warning("Upload to %s failed for post %s: %s", key, p.get("_id"), safe_err(e, 500))
                res[key] = {"ok": False, "error": safe_err(e), "platform": job["platform"], "label": job["label"]}
            _save_job_result(p["_id"], key, res[key])
        done = all(
            res.get(j["key"], {}).get("ok") or (j["legacy_key"] and res.get(j["legacy_key"], {}).get("ok"))
            for j in jobs
        )
        finish("done" if done else "failed")
        if done:
            if not temp_drive_filename and p.get("filename"):
                try:
                    os.remove(os.path.join(UPLOADS, p["filename"]))
                except OSError:
                    pass
            if p.get("media_items"):
                remove_media_items(p.get("media_items"))
    finally:
        if temp_drive_filename:
            try:
                posts.update_one({"_id": p["_id"]}, {"$unset": {"active_video_filename": ""}})
            except Exception:
                pass
            try:
                os.remove(os.path.join(UPLOADS, temp_drive_filename))
            except OSError:
                pass


def _publish_worker(p):
    try:
        with _Heartbeat(p["_id"]):
            process_post(p)
    except Exception:
        app.logger.exception("Publishing post %s crashed", p.get("_id"))
        try:
            posts.update_one({"_id": p["_id"], "status": "posting"}, {"$set": {"status": "failed"}})
        except Exception:
            pass
    finally:
        _publish_slots.release()


def run_due():
    """Claim due posts (atomically) and hand each to a worker thread, up to PUBLISH_WORKERS at once,
    so one long upload no longer blocks every other scheduled post."""
    recover_stale_posts()
    while _publish_slots.acquire(blocking=False):
        p = posts.find_one_and_update(
            {"status": "scheduled", "publish_at": {"$lte": now_utc()}},
            {"$set": {"status": "posting", "heartbeat_at": _utc_ts()}},
            sort=[("publish_at", 1)],
            return_document=ReturnDocument.AFTER,
        )
        if not p:
            _publish_slots.release()
            return
        _publish_pool.submit(_publish_worker, p)


for _fname in os.listdir(UPLOADS):
    if _fname.startswith("tmp_drive_"):
        try:
            os.remove(os.path.join(UPLOADS, _fname))
        except OSError:
            pass

recover_stale_posts()
sched = BackgroundScheduler(daemon=True)
sched.add_job(run_due, "interval", seconds=15, max_instances=1, coalesce=True)
sched.start()
atexit.register(lambda: sched.shutdown(wait=False))


DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend", "dist")


@app.get("/", defaults={"path": ""})
@app.get("/<path:path>")
def spa(path):
    if path.startswith("api/"):
        return err("Not found.", 404)
    if path:
        full = safe_join(DIST, path)
        if full and os.path.isfile(full):

            age = 31536000 if path.startswith("assets/") else 86400
            resp = send_from_directory(DIST, path, max_age=age)
            if path.startswith("assets/"):
                resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return resp
        if path.startswith("assets/") or os.path.splitext(path)[1]:
            return err("Not found.", 404)
    if not os.path.isfile(os.path.join(DIST, "index.html")):
        return "Frontend not built. Run: cd frontend && npm ci && npm run build", 503
    resp = send_from_directory(DIST, "index.html", max_age=0)
    resp.headers["Cache-Control"] = "no-cache"
    return resp


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(E("PORT") or 5000), debug=False)
