import io
import os

import pytest


def test_healthz(client):
    r = client.get("/healthz")
    assert r.status_code == 200
    assert r.get_json()["database"] is True


def test_api_security_headers_and_no_store(client):
    r = client.get("/api/public/info")
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["X-Frame-Options"] == "DENY"
    assert r.headers["Cache-Control"] == "no-store"
    assert "Referrer-Policy" in r.headers


def test_unknown_api_route_is_json_404(client):
    r = client.get("/api/nope")
    assert r.status_code == 404 and r.get_json()["error"]


def test_wrong_method_is_json_405(client):
    r = client.put("/api/login")
    assert r.status_code == 405 and r.get_json()["error"]


@pytest.fixture()
def dist(m, tmp_path, monkeypatch):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><title>Postiva</title>")
    (tmp_path / "assets" / "app-abc123.js").write_text("console.log(1)")
    (tmp_path / "secret.txt").write_text("x")
    web = tmp_path / "web"
    web.mkdir()
    for f in ("index.html", "assets"):
        os.rename(tmp_path / f, web / f)
    monkeypatch.setattr(m, "DIST", str(web))
    return web


def test_spa_index_is_revalidated_and_has_csp(client, dist):
    r = client.get("/some/client/route")
    assert r.status_code == 200 and b"Postiva" in r.data
    assert r.headers["Cache-Control"] == "no-cache"
    assert "default-src 'self'" in r.headers["Content-Security-Policy"]


def test_spa_assets_are_immutable(client, dist):
    r = client.get("/assets/app-abc123.js")
    assert r.status_code == 200
    assert "immutable" in r.headers["Cache-Control"]


def test_spa_missing_asset_is_404_not_index(client, dist):
    r = client.get("/assets/gone-123.js")
    assert r.status_code == 404
    assert b"<title>" not in r.data


def test_spa_path_traversal_blocked(client, dist):
    for p in ("/../secret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt"):
        r = client.get(p)
        assert b"x" != r.data and r.status_code in (200, 404)
        assert r.data != b"x"


def test_register_creates_pending_user(client):
    r = client.post("/api/register", json={"username": "Bob", "password": "longenough1"})
    assert r.status_code == 200
    body = r.get_json()
    assert body["username"] == "bob" and body["status"] == "pending"


@pytest.mark.parametrize("pw", ["short", "1234567", "x" * 129])
def test_register_rejects_bad_passwords(client, pw):
    r = client.post("/api/register", json={"username": "bob", "password": pw})
    assert r.status_code == 400 and "Password" in r.get_json()["error"]


def test_register_rejects_bad_username_and_duplicates(client, make_user):
    assert client.post("/api/register", json={"username": "a!", "password": "longenough1"}).status_code == 400
    make_user("taken")
    r = client.post("/api/register", json={"username": "taken", "password": "longenough1"})
    assert r.status_code == 400 and "taken" in r.get_json()["error"]


def test_registration_can_be_closed(client, m):
    m.ALLOW_REGISTRATION = False
    r = client.post("/api/register", json={"username": "bob", "password": "longenough1"})
    assert r.status_code == 403


def test_register_is_rate_limited(client):
    for i in range(5):
        client.post("/api/register", json={"username": f"user{i}", "password": "longenough1"})
    r = client.post("/api/register", json={"username": "user99", "password": "longenough1"})
    assert r.status_code == 429 and "Retry-After" in r.headers


def test_login_ok_and_wrong_password(client, make_user):
    name, pw = make_user()
    assert client.post("/api/login", json={"username": name, "password": "nope"}).status_code == 401
    assert client.post("/api/login", json={"username": "ghost", "password": "nope"}).status_code == 401
    r = client.post("/api/login", json={"username": name.upper(), "password": pw})
    assert r.status_code == 200 and r.get_json()["username"] == "alice"
    assert client.get("/api/me").get_json()["username"] == "alice"


def test_login_survives_garbage_bodies(client):
    assert client.post("/api/login", data="not json", content_type="application/json").status_code == 401
    assert client.post("/api/login", json=["a", "list"]).status_code == 401


def test_login_bruteforce_is_throttled(client, make_user):
    name, pw = make_user()
    for _ in range(10):
        assert client.post("/api/login", json={"username": name, "password": "bad"}).status_code == 401
    r = client.post("/api/login", json={"username": name, "password": pw})
    assert r.status_code == 429
    assert int(r.headers["Retry-After"]) > 0


def test_successful_logins_do_not_consume_the_budget(client, make_user):
    name, pw = make_user()
    for _ in range(15):
        assert client.post("/api/login", json={"username": name, "password": pw}).status_code == 200


def test_cross_site_write_is_blocked(client, make_user):
    name, pw = make_user()
    r = client.post("/api/login", json={"username": name, "password": pw}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    r = client.post("/api/login", json={"username": name, "password": pw}, headers={"Origin": "null"})
    assert r.status_code == 403


def test_same_origin_and_dev_server_writes_allowed(client, make_user):
    name, pw = make_user()
    for origin in ("http://localhost:5000", "http://localhost:5173"):
        r = client.post("/api/login", json={"username": name, "password": pw}, headers={"Origin": origin})
        assert r.status_code == 200


def test_oversized_json_is_rejected(client):
    r = client.post("/api/login", data=b'{"username":"' + b"a" * (2 * 1024 * 1024) + b'"}',
                    content_type="application/json")
    assert r.status_code == 413
    assert r.get_json()["error"]


def test_posts_require_login_and_approval(client, make_user, login):
    assert client.get("/api/posts").status_code == 401
    name, pw = make_user("pend", status="pending")
    login(name, pw)
    r = client.get("/api/posts")
    assert r.status_code == 403 and "approval" in r.get_json()["error"]


def test_approved_user_lists_only_own_posts(client, m, make_user, login):
    name, pw = make_user()
    other, _ = make_user("bob")
    uid = str(m.users.find_one({"username": name})["_id"])
    oid = str(m.users.find_one({"username": other})["_id"])
    for owner in (uid, oid):
        m.posts.insert_one({"user_id": owner, "title": "t", "platforms": ["youtube"], "publish_at": "2030-01-01T00:00:00",
                            "status": "scheduled", "results": {}})
    login(name, pw)
    rows = client.get("/api/posts").get_json()
    assert len(rows) == 1 and rows[0]["user_id"] == uid


def test_user_cannot_touch_someone_elses_post(client, m, make_user, login):
    name, pw = make_user()
    other, _ = make_user("bob")
    oid = str(m.users.find_one({"username": other})["_id"])
    pid = str(m.posts.insert_one({"user_id": oid, "title": "t", "platforms": ["youtube"],
                                  "publish_at": "2030-01-01T00:00:00", "status": "scheduled"}).inserted_id)
    login(name, pw)
    assert client.delete(f"/api/posts/{pid}").status_code == 404
    assert client.patch(f"/api/posts/{pid}", json={"title": "x"}).status_code == 404
    assert client.delete("/api/posts/not-an-id").status_code == 404


def test_admin_endpoints_need_admin_session(client):
    assert client.get("/api/admin/overview").status_code == 401
    assert client.post("/api/admin/login", json={"username": "root", "password": "wrong"}).status_code == 401
    r = client.post("/api/admin/login", json={"username": "root", "password": "correct horse battery"})
    assert r.status_code == 200
    assert client.get("/api/admin/overview").status_code == 200


def test_admin_login_is_throttled(client):
    for _ in range(5):
        client.post("/api/admin/login", json={"username": "root", "password": "wrong"})
    r = client.post("/api/admin/login", json={"username": "root", "password": "correct horse battery"})
    assert r.status_code == 429


def test_admin_password_policy(client, make_user):
    client.post("/api/admin/login", json={"username": "root", "password": "correct horse battery"})
    r = client.post("/api/admin/users", json={"username": "newbie", "password": "short"})
    assert r.status_code == 400
    r = client.post("/api/admin/users", json={"username": "newbie", "password": "longenough1"})
    assert r.status_code == 201


def _video():
    return (io.BytesIO(b"\x00\x00\x00\x18ftypmp42" + b"0" * 64), "clip.mp4")


def test_new_post_requires_destination_and_video(client, make_user, login):
    name, pw = make_user()
    login(name, pw)
    base = {"title": "Hello", "publish_at_utc": "2030-01-01T10:00:00Z"}
    r = client.post("/api/posts", data={**base, "video": _video()}, content_type="multipart/form-data")
    assert r.status_code == 400 and "destination" in r.get_json()["error"]
    r = client.post("/api/posts", data={**base, "platforms": "youtube", "video": _video()},
                    content_type="multipart/form-data")
    assert r.status_code == 400 and "Connect YouTube" in r.get_json()["error"]
    r = client.post("/api/posts", data={**base, "platforms": "tiktok"}, content_type="multipart/form-data")
    assert r.status_code == 400


def test_new_post_end_to_end_with_tiktok(client, m, make_user, login):
    name, pw = make_user()
    m.users.update_one({"username": name}, {"$set": {"tiktok_token": {"access_token": "x"}}})
    login(name, pw)
    r = client.post("/api/posts", content_type="multipart/form-data", data={
        "title": "T" * 150, "description": "d" * 9000, "platforms": "tiktok",
        "publish_at_utc": "2030-01-01T10:00:00Z", "video": _video()})
    assert r.status_code == 201, r.get_json()
    saved = m.posts.docs[0]
    assert len(saved["title"]) == 100 and len(saved["description"]) == m.MAX_DESCRIPTION_CHARS
    assert os.path.isfile(os.path.join(m.UPLOADS, saved["filename"]))
    assert r.get_json()["status"] == "scheduled"


def test_new_post_rejects_non_video_and_bad_date(client, m, make_user, login):
    name, pw = make_user()
    m.users.update_one({"username": name}, {"$set": {"tiktok_token": {"access_token": "x"}}})
    login(name, pw)
    ok = {"title": "t", "platforms": "tiktok", "publish_at_utc": "2030-01-01T10:00:00Z"}
    r = client.post("/api/posts", content_type="multipart/form-data",
                    data={**ok, "video": (io.BytesIO(b"hi"), "notes.txt")})
    assert r.status_code == 400
    r = client.post("/api/posts", content_type="multipart/form-data",
                    data={**ok, "publish_at_utc": "tomorrow-ish", "video": _video()})
    assert r.status_code == 400 and "date" in r.get_json()["error"]


class _FS:
    def __init__(self, name, data):
        self.filename, self._d = name, io.BytesIO(data)

    def read(self, n=-1):
        return self._d.read(n)


def test_thumbnail_magic_bytes(m):
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 20
    jpg = b"\xff\xd8\xff\xe0" + b"0" * 20
    webp = b"RIFF\x00\x00\x00\x00WEBP" + b"0" * 20
    for name, data in (("a.png", png), ("a.jpg", jpg), ("a.webp", webp)):
        saved = m.save_thumbnail_file(_FS(name, data))
        assert os.path.isfile(os.path.join(m.THUMBS, saved))
    with pytest.raises(ValueError):
        m.save_thumbnail_file(_FS("evil.png", b"<html><script>alert(1)</script></html>"))
    with pytest.raises(ValueError):
        m.save_thumbnail_file(_FS("big.png", png + b"0" * m.MAX_THUMB_BYTES))
    with pytest.raises(ValueError):
        m.save_thumbnail_file(_FS("a.gif", b"GIF89a"))


def test_redact_strips_tokens(m):
    msg = ("HTTPSConnectionPool(host='graph.facebook.com'): Max retries exceeded with url: "
           "/v21.0/me/accounts?fields=id&access_token=EAABsbCS1iHgBO&limit=100")
    out = m.redact(msg)
    assert "EAABsbCS1iHgBO" not in out and "limit=100" in out
    assert "ya29.a0AfB_byC-0123456789abcdefgh" not in m.redact("Bearer ya29.a0AfB_byC-0123456789abcdefgh")
    assert m.redact("status_code=FINISHED") == "status_code=FINISHED"
    assert m.redact("Google OAuth sign-in failed") == "Google OAuth sign-in failed"


def test_failed_upload_error_is_redacted_and_post_marked_failed(m, make_user):
    name, _ = make_user()
    u = m.users.find_one({"username": name})
    m.users.update_one({"username": name}, {"$set": {"tiktok_token": {"access_token": "x"}}})
    fname = "vid.mp4"
    open(os.path.join(m.UPLOADS, fname), "wb").write(b"0" * 10)
    pid = m.posts.insert_one({"user_id": str(u["_id"]), "filename": fname, "title": "t", "platforms": ["tiktok"],
                              "publish_at": "2020-01-01T00:00:00", "status": "posting", "results": {}}).inserted_id

    def boom(*a, **k):
        raise RuntimeError("Max retries exceeded with url: /x?access_token=SUPERSECRETTOKEN123")

    orig, m.upload_tiktok = m.upload_tiktok, boom
    try:
        m._publish_slots.acquire()
        m._publish_worker(m.posts.find_one({"_id": pid}))
    finally:
        m.upload_tiktok = orig
    saved = m.posts.find_one({"_id": pid})
    assert saved["status"] == "failed"
    assert "SUPERSECRETTOKEN123" not in str(saved["results"])
    assert os.path.exists(os.path.join(m.UPLOADS, fname))


def test_successful_upload_marks_done_and_removes_file(m, make_user):
    name, _ = make_user()
    u = m.users.find_one({"username": name})
    m.users.update_one({"username": name}, {"$set": {"tiktok_token": {"access_token": "x"}}})
    fname = "vid2.mp4"
    open(os.path.join(m.UPLOADS, fname), "wb").write(b"0" * 10)
    pid = m.posts.insert_one({"user_id": str(u["_id"]), "filename": fname, "title": "t", "platforms": ["tiktok"],
                              "publish_at": "2020-01-01T00:00:00", "status": "posting", "results": {}}).inserted_id
    orig, m.upload_tiktok = m.upload_tiktok, lambda *a, **k: "https://tiktok.example/v/1"
    try:
        m._publish_slots.acquire()
        m._publish_worker(m.posts.find_one({"_id": pid}))
    finally:
        m.upload_tiktok = orig
    assert m.posts.find_one({"_id": pid})["status"] == "done"
    assert not os.path.exists(os.path.join(m.UPLOADS, fname))


def test_unapproved_user_cannot_publish(m, make_user):
    name, _ = make_user(status="suspended")
    u = m.users.find_one({"username": name})
    pid = m.posts.insert_one({"user_id": str(u["_id"]), "filename": "x.mp4", "title": "t", "platforms": ["tiktok"],
                              "publish_at": "2020-01-01T00:00:00", "status": "posting", "results": {}}).inserted_id
    m._publish_slots.acquire()
    m._publish_worker(m.posts.find_one({"_id": pid}))
    assert m.posts.find_one({"_id": pid})["status"] == "failed"


def test_run_due_claims_each_post_once(m, make_user):
    name, _ = make_user()
    uid = str(m.users.find_one({"username": name})["_id"])
    m.posts.insert_one({"user_id": uid, "filename": None, "title": "t", "platforms": [], "publish_at": "2020-01-01T00:00:00",
                        "status": "scheduled", "results": {}})
    p = m.posts.find_one_and_update({"status": "scheduled", "publish_at": {"$lte": m.now_utc()}},
                                    {"$set": {"status": "posting"}}, return_document=True)
    assert p and p["status"] == "posting"
    assert m.posts.find_one_and_update({"status": "scheduled", "publish_at": {"$lte": m.now_utc()}},
                                       {"$set": {"status": "posting"}}) is None


def test_stale_posting_posts_are_requeued(m):
    m.posts.insert_one({"user_id": "u", "title": "t", "status": "posting", "heartbeat_at": 1})
    m.posts.insert_one({"user_id": "u", "title": "alive", "status": "posting", "heartbeat_at": m._utc_ts()})
    m.recover_stale_posts()
    states = {d["title"]: d["status"] for d in m.posts.docs}
    assert states == {"t": "scheduled", "alive": "posting"}


def test_healthz_reports_database_outage(client, m, monkeypatch):
    def down(_):
        raise RuntimeError("db down")
    monkeypatch.setattr(m.mongo.admin, "command", down)
    r = client.get("/healthz")
    assert r.status_code == 503 and r.get_json()["database"] is False


def test_upload_refused_when_disk_is_nearly_full(client, m, make_user, login, monkeypatch):
    name, pw = make_user()
    login(name, pw)
    import collections
    usage = collections.namedtuple("usage", "total used free")
    monkeypatch.setattr(m.shutil, "disk_usage", lambda p: usage(10**12, 10**12, 100 * 1024 * 1024))
    r = client.post("/api/posts", content_type="multipart/form-data",
                    data={"title": "t", "platforms": "tiktok", "publish_at_utc": "2030-01-01T10:00:00Z",
                          "video": (io.BytesIO(b"0" * (2 * 1024 * 1024)), "clip.mp4")})
    assert r.status_code == 507 and "storage" in r.get_json()["error"]


def test_unexpected_errors_return_json_500_without_details(client, m, make_user, login, monkeypatch):
    name, pw = make_user()
    login(name, pw)
    monkeypatch.setattr(m, "post_json", lambda *a, **k: 1 / 0)
    m.posts.insert_one({"user_id": str(m.users.find_one({"username": name})["_id"]), "title": "t",
                        "platforms": [], "publish_at": "2030-01-01T00:00:00", "status": "scheduled"})
    r = client.get("/api/posts")
    assert r.status_code == 500
    assert "division" not in r.get_data(as_text=True)


def _tiktok_user(client, m, make_user, login):
    name, pw = make_user()
    m.users.update_one({"username": name}, {"$set": {"tiktok_token": {"access_token": "x"}}})
    login(name, pw)


@pytest.mark.parametrize("title", ["", "   "])
def test_post_requires_title_even_with_description(client, m, make_user, login, title):
    _tiktok_user(client, m, make_user, login)
    r = client.post("/api/posts", content_type="multipart/form-data", data={
        "title": title, "description": "Plenty of description text", "platforms": "tiktok",
        "publish_at_utc": "2030-01-01T10:00:00Z", "video": _video()})
    assert r.status_code == 400 and "title" in r.get_json()["error"].lower()
    assert m.posts.docs == []


def test_editing_cannot_blank_the_title(client, m, make_user, login):
    _tiktok_user(client, m, make_user, login)
    pid = client.post("/api/posts", content_type="multipart/form-data", data={
        "title": "Keep me", "description": "d", "platforms": "tiktok",
        "publish_at_utc": "2030-01-01T10:00:00Z", "video": _video()}).get_json()["id"]
    assert client.patch(f"/api/posts/{pid}", json={"title": "  "}).status_code == 400
    r = client.patch(f"/api/posts/{pid}", json={"description": "new text"})
    assert r.status_code == 200 and r.get_json()["title"] == "Keep me"


def test_caption_is_title_only(m):
    assert m.post_caption({"title": "T", "description": "D"}) == "T"
    assert m.post_caption({"title": "T", "description": ""}) == "T"


def test_video_format_persisted_and_updated(client, m, make_user, login):
    _tiktok_user(client, m, make_user, login)
    r = client.post("/api/posts", content_type="multipart/form-data", data={
        "title": "Vertical clip", "platforms": "tiktok",
        "publish_at_utc": "2030-01-01T10:00:00Z", "video": _video(),
        "video_width": "1080", "video_height": "1920", "duration_sec": "34"})
    assert r.status_code == 201
    body = r.get_json()
    assert body["video_format"] == "reel"
    assert body["video_width"] == 1080 and body["video_height"] == 1920
    assert body["duration_sec"] == 34

    r2 = client.patch(f"/api/posts/{body['id']}", content_type="multipart/form-data", data={
        "title": "Wide clip", "platforms": "tiktok",
        "video": _video("wide.mp4"), "video_width": "1920", "video_height": "1080"})
    assert r2.status_code == 200
    body2 = r2.get_json()
    assert body2["video_format"] == "video"
    assert body2["video_width"] == 1920 and body2["video_height"] == 1080

    assert m.classify_video_format(1080, 1080) == "square"
    assert m.classify_video_format(None, None, platforms=["instagram"]) == "reel"
    assert m.classify_video_format(None, None, platforms=["youtube"]) == "video"


class _FakeResp:
    def __init__(self, payload, status_code=200):
        self._payload = payload
        self.status_code = status_code

    def json(self):
        return self._payload


def test_meta_fb_discovery_business_portfolio_and_access_levels(m, monkeypatch):
    def fake_get(url, params=None, timeout=None):
        if "/me/accounts" in url:
            return _FakeResp({
                "data": [
                    {
                        "id": "p_direct",
                        "name": "Direct Publish Page",
                        "access_token": "tok_direct",
                        "tasks": ["MANAGE", "CREATE_CONTENT"],
                        "category": "Creator",
                    },
                    {
                        "id": "p_view",
                        "name": "Analytics Only Page",
                        "access_token": "tok_view",
                        "tasks": ["ANALYZE"],
                    },
                ]
            })
        if "/me/businesses" in url:
            return _FakeResp({"data": [{"id": "biz_1", "name": "Acme Portfolio"}]})
        if "/biz_1/owned_pages" in url:
            return _FakeResp({
                "data": [
                    {
                        "id": "p_direct",
                        "name": "Direct Publish Page",
                        "access_token": "tok_direct",
                        "tasks": ["ANALYZE"],
                    },
                    {
                        "id": "p_biz_pub",
                        "name": "Client Brand Page",
                        "access_token": "tok_biz_pub",
                        "tasks": ["CREATE_CONTENT"],
                    },
                ]
            })
        if "/biz_1/client_pages" in url:
            return _FakeResp({
                "data": [
                    {
                        "id": "p_biz_view",
                        "name": "Client View Page",
                        "permitted_tasks": ["ANALYZE", "ADVERTISE"],
                    },
                ]
            })
        if url.endswith("/p_biz_view"):
            return _FakeResp({"id": "p_biz_view", "permitted_tasks": ["ANALYZE", "ADVERTISE"]})
        return _FakeResp({"data": []})

    monkeypatch.setattr(m.requests, "get", fake_get)
    pages = m.fetch_facebook_pages_list("user_tok")
    by_id = {p["id"]: p for p in pages}

    assert set(by_id.keys()) == {"p_direct", "p_view", "p_biz_pub", "p_biz_view"}
    assert by_id["p_direct"]["can_publish"] is True and by_id["p_direct"]["access_type"] == "full"
    assert by_id["p_biz_pub"]["can_publish"] is True and by_id["p_biz_pub"]["access_type"] == "partial"
    assert by_id["p_biz_pub"]["source"] == "business_portfolio"
    assert by_id["p_biz_pub"]["business_name"] == "Acme Portfolio"
    assert by_id["p_view"]["can_publish"] is False and by_id["p_view"]["access_level"] == "view"
    assert by_id["p_biz_view"]["can_publish"] is False and by_id["p_biz_view"]["access_level"] == "view"

    pub = m.public_fb_page(by_id["p_biz_pub"])
    assert "access_token" not in pub
    assert pub["can_publish"] is True and pub["business_name"] == "Acme Portfolio"


def test_meta_ig_discovery_includes_business_assets_and_dedupes(m, monkeypatch):
    def fake_get(url, params=None, timeout=None):
        if "/me/accounts" in url:
            return _FakeResp({
                "data": [
                    {
                        "id": "p1",
                        "name": "Page 1",
                        "access_token": "tok_p1",
                        "tasks": ["ANALYZE"],
                        "instagram_business_account": {"id": "ig_shared", "username": "shared_brand"},
                    }
                ]
            })
        if "/me/businesses" in url:
            return _FakeResp({"data": [{"id": "biz_1", "name": "Studio Biz"}]})
        if "/biz_1/owned_pages" in url:
            return _FakeResp({
                "data": [
                    {
                        "id": "p2",
                        "name": "Biz Page",
                        "access_token": "tok_p2",
                        "tasks": ["CREATE_CONTENT"],
                        "instagram_business_account": {"id": "ig_shared", "username": "shared_brand"},
                    }
                ]
            })
        if "/biz_1/owned_instagram_assets" in url:
            return _FakeResp({
                "data": [
                    {
                        "id": "ig_direct_biz",
                        "username": "biz_creator",
                        "permitted_tasks": ["CONTENT"],
                    },
                    {
                        "id": "ig_view_only",
                        "username": "readonly_ig",
                        "permitted_tasks": ["ANALYZE"],
                    },
                ]
            })
        if url.endswith("/ig_direct_biz") or url.endswith("/ig_view_only") or url.endswith("/ig_shared"):
            return _FakeResp({"username": url.rsplit("/", 1)[-1]})
        return _FakeResp({"data": []})

    monkeypatch.setattr(m.requests, "get", fake_get)
    accts = m.fetch_instagram_accounts_list("user_tok")
    by_id = {a["id"]: a for a in accts}

    assert set(by_id.keys()) == {"ig_shared", "ig_direct_biz", "ig_view_only"}
    assert by_id["ig_shared"]["can_publish"] is True
    assert by_id["ig_direct_biz"]["can_publish"] is True
    assert by_id["ig_direct_biz"]["source"] == "business_portfolio"
    assert by_id["ig_view_only"]["can_publish"] is False
    assert "access_token" not in m.public_ig_account(by_id["ig_shared"])


def test_destinations_reject_view_only_and_incompatible_post_types(client, m, make_user, login):
    name, pw = make_user()
    m.users.update_one({"username": name}, {"$set": {
        "fb_pages": [
            {"id": "fb_pub", "name": "Pub Page", "access_token": "tok_pub", "can_publish": True, "access_level": "publish"},
            {"id": "fb_view", "name": "View Page", "access_token": "tok_view", "can_publish": False, "access_level": "view"},
        ],
        "ig_accounts": [
            {"id": "ig_view", "username": "view_ig", "access_token": "tok_igv", "can_publish": False, "access_level": "view"},
        ],
        "tiktok_token": {"access_token": "tt"},
    }})
    login(name, pw)
    base = {"title": "Hello", "description": "Body", "publish_at_utc": "2030-01-01T10:00:00Z"}

    # View-only FB page rejected
    r_view_fb = client.post("/api/posts", content_type="multipart/form-data", data={
        **base, "post_type": "text", "platforms": "facebook", "fb_page_ids": "fb_view"})
    assert r_view_fb.status_code == 400 and "view" in r_view_fb.get_json()["error"].lower()

    # Text post rejects non-FB platforms
    r_text_tt = client.post("/api/posts", content_type="multipart/form-data", data={
        **base, "post_type": "text", "platforms": "tiktok"})
    assert r_text_tt.status_code == 400

    # View-only IG account rejected for image post
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    r_view_ig = client.post("/api/posts", content_type="multipart/form-data", data={
        **base, "post_type": "image", "platforms": "instagram", "ig_account_ids": "ig_view",
        "image": (io.BytesIO(png), "pic.png")})
    assert r_view_ig.status_code == 400 and "view" in r_view_ig.get_json()["error"].lower()

    # Valid FB text/link post accepted
    r_ok = client.post("/api/posts", content_type="multipart/form-data", data={
        **base, "post_type": "text", "platforms": "facebook", "fb_page_ids": "fb_pub",
        "fb_link": "https://example.com/news"})
    assert r_ok.status_code == 201
    assert r_ok.get_json()["post_type"] == "text"
    assert r_ok.get_json()["fb_link"] == "https://example.com/news"


def test_upload_facebook_text_image_and_carousel(m, monkeypatch):
    calls = []

    def fake_post(url, data=None, files=None, timeout=None):
        calls.append((url, data or {}, list((files or {}).keys())))
        if url.endswith("/photos") and (data or {}).get("published") == "false":
            return _FakeResp({"id": f"photo_{len(calls)}"})
        if url.endswith("/photos"):
            return _FakeResp({"post_id": "p_img_1"})
        return _FakeResp({"id": "p_feed_1"})

    monkeypatch.setattr(m.requests, "post", fake_post)
    u = {
        "fb_pages": [
            {"id": "pg1", "name": "Page One", "access_token": "tok1", "can_publish": True, "access_level": "publish"}
        ]
    }
    img1 = "item1.png"
    img2 = "item2.png"
    for f in (img1, img2):
        open(os.path.join(m.UPLOADS, f), "wb").write(b"\x89PNG\r\n\x1a\n" + b"0" * 16)

    # Text + link
    res_text = m.upload_facebook(u, {
        "_id": "t1", "post_type": "text", "title": "News", "description": "Read", "fb_link": "https://example.com"
    }, page_id="pg1")
    assert res_text == "https://facebook.com/p_feed_1"
    assert calls[0][0].endswith("/pg1/feed") and calls[0][1]["link"] == "https://example.com"

    # Single image
    res_img = m.upload_facebook(u, {
        "_id": "i1", "post_type": "image", "title": "Pic", "description": "Cap",
        "media_items": [{"filename": img1, "kind": "image", "mime_type": "image/png"}],
    }, page_id="pg1")
    assert res_img == "https://facebook.com/p_img_1"
    assert calls[1][0].endswith("/pg1/photos") and calls[1][1]["published"] == "true"

    # Multi-photo carousel
    res_car = m.upload_facebook(u, {
        "_id": "c1", "post_type": "carousel", "title": "Set", "description": "Cap",
        "media_items": [
            {"filename": img1, "kind": "image", "mime_type": "image/png"},
            {"filename": img2, "kind": "image", "mime_type": "image/png"},
        ],
    }, page_id="pg1")
    assert res_car == "https://facebook.com/p_feed_1"
    assert calls[2][0].endswith("/pg1/photos") and calls[2][1]["published"] == "false"
    assert calls[3][0].endswith("/pg1/photos") and calls[3][1]["published"] == "false"
    assert calls[4][0].endswith("/pg1/feed") and "attached_media" in calls[4][1]


def test_upload_instagram_image_carousel_and_token_fallback(m, monkeypatch):
    monkeypatch.setattr(m, "BASE", "https://postiva.example")
    monkeypatch.setattr(m.time, "sleep", lambda *_: None)
    post_calls = []

    def fake_post(url, data=None, headers=None, timeout=None):
        post_calls.append((url, dict(data or {})))
        if url.endswith("/ig1/media"):
            # Simulate OAuth error on user token to trigger page-token fallback
            if data.get("access_token") == "user_tok":
                return _FakeResp({"error": {"code": 200, "message": "Permission error"}})
            return _FakeResp({"id": f"cnt_{len(post_calls)}"})
        if url.endswith("/ig1/media_publish"):
            return _FakeResp({"id": "media_final_1"})
        return _FakeResp({})

    def fake_get(url, params=None, timeout=None):
        if "media_final_1" in url:
            return _FakeResp({"permalink": "https://instagram.com/p/abc"})
        return _FakeResp({"status_code": "FINISHED"})

    monkeypatch.setattr(m.requests, "post", fake_post)
    monkeypatch.setattr(m.requests, "get", fake_get)

    u = {
        "fb_pages": [{"id": "pg1", "access_token": "page_tok", "can_publish": True}],
        "ig_accounts": [{
            "id": "ig1",
            "username": "brand",
            "page_id": "pg1",
            "ig_user_token": "user_tok",
            "access_token": "page_tok",
            "can_publish": True,
        }],
    }
    img1 = "ig_item1.png"
    vid1 = "ig_item2.mp4"
    open(os.path.join(m.UPLOADS, img1), "wb").write(b"\x89PNG\r\n\x1a\n" + b"0" * 16)
    open(os.path.join(m.UPLOADS, vid1), "wb").write(b"\x00\x00\x00\x18ftypmp42" + b"0" * 16)

    # Single image with user-token-primary then page-token fallback
    url_img = m.upload_instagram(u, {
        "_id": "igp1", "post_type": "image", "title": "IG Pic", "description": "Cap",
        "media_items": [{"filename": img1, "kind": "image"}],
    }, ig_id="ig1")
    assert url_img == "https://instagram.com/p/abc"
    assert post_calls[0][1]["access_token"] == "user_tok"
    assert post_calls[1][1]["access_token"] == "page_tok"
    assert post_calls[1][1]["image_url"].startswith("https://postiva.example/media/item/igp1/0/")

    # Carousel with image + video child (video child MUST use media_type="VIDEO" + is_carousel_item="true")
    post_calls.clear()
    url_car = m.upload_instagram(u, {
        "_id": "igp2", "post_type": "carousel", "title": "IG Car", "description": "Cap",
        "media_items": [
            {"filename": img1, "kind": "image"},
            {"filename": vid1, "kind": "video"},
        ],
    }, ig_id="ig1")
    assert url_car == "https://instagram.com/p/abc"
    vid_child = [d for _, d in post_calls if d.get("media_type") == "VIDEO"]
    assert vid_child and vid_child[0].get("is_carousel_item") == "true"
    parent_call = [d for _, d in post_calls if d.get("media_type") == "CAROUSEL"]
    assert parent_call and "," in parent_call[0]["children"]


def test_signed_media_item_route(client, m, make_user):
    name, _ = make_user()
    uid = str(m.users.find_one({"username": name})["_id"])
    fname = "signed_pic.png"
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    open(os.path.join(m.UPLOADS, fname), "wb").write(png)
    pid = str(m.posts.insert_one({
        "user_id": uid, "post_type": "image", "title": "Pic", "platforms": ["instagram"],
        "publish_at": "2030-01-01T00:00:00", "status": "scheduled",
        "media_items": [{"filename": fname, "kind": "image", "mime_type": "image/png"}],
    }).inserted_id)

    good_sig = m.item_signature(pid, 0, fname)
    assert client.get(f"/media/item/{pid}/0/{good_sig}").status_code == 200
    assert client.get(f"/media/item/{pid}/0/deadbeefdeadbeef").status_code in (403, 404)


def test_signed_video_media_route_and_drive_active_filename(client, m, make_user):
    name, _ = make_user()
    uid = str(m.users.find_one({"username": name})["_id"])
    fname = "signed_reel.mp4"
    open(os.path.join(m.UPLOADS, fname), "wb").write(b"\x00\x00\x00\x18ftypmp42" + b"0" * 32)
    pid = str(m.posts.insert_one({
        "user_id": uid, "post_type": "video", "title": "Drive Reel", "platforms": ["instagram"],
        "publish_at": "2030-01-01T00:00:00", "status": "posting",
        "source": "drive", "active_video_filename": fname,
    }).inserted_id)

    good_sig = m.video_signature(pid, fname)
    r = client.get(f"/media/video/{pid}/{good_sig}", headers={"Range": "bytes=0-15"})
    assert r.status_code in (200, 206)
    assert r.mimetype == "video/mp4"
    assert client.get(f"/media/video/{pid}/deadbeefdeadbeef").status_code == 404


def test_upload_instagram_reel_video_url_and_rupload_fallback(m, monkeypatch):
    monkeypatch.setattr(m, "BASE", "https://postiva.example")
    monkeypatch.setattr(m.time, "sleep", lambda *_: None)
    fname = "reel_fix.mp4"
    vpath = os.path.join(m.UPLOADS, fname)
    raw = b"\x00\x00\x00\x18ftypmp42" + b"0" * 32
    open(vpath, "wb").write(raw)
    png_thumb = "reel_thumb.png"
    open(os.path.join(m.THUMBS, png_thumb), "wb").write(b"\x89PNG\r\n\x1a\n" + b"0" * 16)

    u = {
        "ig_accounts": [{"id": "ig1", "username": "idunnlab", "ig_user_token": "tok", "can_publish": True}],
    }
    post = {
        "_id": "reel1", "post_type": "video", "title": "My Reel", "description": "Cap",
        "filename": fname, "thumbnail_filename": png_thumb,
    }

    # 1. Prefers video_url on HTTPS and skips non-JPEG PNG cover_url
    calls = []

    def fake_post_url_ok(url, data=None, headers=None, timeout=None):
        calls.append((url, dict(data or {}), dict(headers or {})))
        if url.endswith("/ig1/media"):
            return _FakeResp({"id": "cnt_url"})
        if url.endswith("/ig1/media_publish"):
            return _FakeResp({"id": "pub_url"})
        return _FakeResp({})

    def fake_get_ok(url, params=None, timeout=None):
        if "pub_url" in url:
            return _FakeResp({"permalink": "https://instagram.com/reel/ok"})
        return _FakeResp({"status_code": "FINISHED"})

    monkeypatch.setattr(m.requests, "post", fake_post_url_ok)
    monkeypatch.setattr(m.requests, "get", fake_get_ok)
    assert m.upload_instagram(u, post, ig_id="ig1") == "https://instagram.com/reel/ok"
    assert calls[0][1]["video_url"].startswith("https://postiva.example/media/video/reel1/")
    assert "cover_url" not in calls[0][1]

    # 2. Falls back to rupload with explicit Content-Length & video/mp4 Content-Type when video_url fails
    calls.clear()

    def fake_post_fallback(url, data=None, headers=None, timeout=None):
        calls.append((url, data if isinstance(data, dict) else "<stream>", dict(headers or {})))
        if url.endswith("/ig1/media") and isinstance(data, dict) and data.get("video_url"):
            return _FakeResp({"error": {"message": "Could not fetch video_url"}})
        if url.endswith("/ig1/media") and isinstance(data, dict) and data.get("upload_type") == "resumable":
            return _FakeResp({"id": "cnt_res", "uri": "https://rupload.facebook.com/ig-api-upload/v21.0/cnt_res"})
        if "rupload.facebook.com" in url:
            return _FakeResp({"success": True})
        if url.endswith("/ig1/media_publish"):
            return _FakeResp({"id": "pub_res"})
        return _FakeResp({})

    monkeypatch.setattr(m.requests, "post", fake_post_fallback)
    assert m.upload_instagram(u, post, ig_id="ig1") == "https://instagram.com/reel/ok"
    rupload_calls = [c for c in calls if "rupload.facebook.com" in c[0]]
    assert rupload_calls
    hdrs = rupload_calls[0][2]
    assert hdrs["Content-Length"] == str(len(raw))
    assert hdrs["file_size"] == str(len(raw))
    assert hdrs["Content-Type"] == "video/mp4"

    # 3. Enriches ProcessingFailedError with actionable guidance when both fail
    class _FailResp:
        status_code = 400
        text = '{"debug_info":{"retriable":false,"type":"ProcessingFailedError","message":"Request processing failed"}}'

        def json(self):
            return {"debug_info": {"retriable": False, "type": "ProcessingFailedError", "message": "Request processing failed"}}

    def fake_post_both_fail(url, data=None, headers=None, timeout=None):
        if url.endswith("/ig1/media") and isinstance(data, dict) and data.get("video_url"):
            return _FakeResp({"error": {"message": "Unreachable URL"}})
        if url.endswith("/ig1/media"):
            return _FakeResp({"id": "cnt_fail", "uri": "https://rupload.facebook.com/ig-api-upload/v21.0/cnt_fail"})
        if "rupload.facebook.com" in url:
            return _FailResp()
        return _FakeResp({})

    monkeypatch.setattr(m.requests, "post", fake_post_both_fail)
    with pytest.raises(RuntimeError) as exc:
        m.upload_instagram(u, post, ig_id="ig1")
    assert "H.264" in str(exc.value) and "48kHz" in str(exc.value)



