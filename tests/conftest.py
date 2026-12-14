import importlib
import os
import sys
import tempfile

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import fakes  # noqa: E402

_DATA = tempfile.mkdtemp(prefix="postiva-test-")
os.environ.update(
    MONGODB_URI="mongodb://fake",
    MONGODB_DB="test",
    BASE_URL="http://localhost:5000",
    SECRET_KEY="test-secret-key-0123456789abcdef",
    ADMIN_USERNAME="root",
    ADMIN_PASSWORD="correct horse battery",
    DATA_DIR=_DATA,
    LOG_LEVEL="WARNING",
)
fakes.install()
app_module = importlib.import_module("app")


@pytest.fixture()
def m():
    """The app module with a clean database and rate limiter for every test."""
    app_module.users.docs.clear()
    app_module.posts.docs.clear()
    app_module.limiter.reset()
    app_module.RATELIMIT_ENABLED = True
    app_module.ALLOW_REGISTRATION = True
    return app_module


@pytest.fixture()
def client(m):
    m.app.config["TESTING"] = False  # exercise the real error handlers
    return m.app.test_client()


@pytest.fixture()
def make_user(m):
    def _make(name="alice", pw="supersecret1", status="approved"):
        m.users.insert_one({"username": name, "pw": m.generate_password_hash(pw), "status": status,
                            "created_at": m.now_utc()})
        return name, pw
    return _make


@pytest.fixture()
def login(client):
    def _login(name, pw):
        r = client.post("/api/login", json={"username": name, "password": pw})
        assert r.status_code == 200, r.get_json()
        return r
    return _login
