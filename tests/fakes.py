"""In-memory stand-ins for MongoDB, APScheduler and the Google client libraries.

They let the test-suite import and exercise `app.py` with no database, network or credentials.
Only the small API surface that app.py uses is implemented."""
import copy
import itertools
import sys
import types

_counter = itertools.count(1)


class InvalidId(Exception):
    pass


class ObjectId:
    def __init__(self, value=None):
        if value is None:
            value = format(next(_counter), "024x")
        if isinstance(value, ObjectId):
            value = value._v
        if not isinstance(value, str):
            raise TypeError("id must be a string")
        if len(value) != 24 or any(c not in "0123456789abcdef" for c in value.lower()):
            raise InvalidId(f"{value!r} is not a valid ObjectId")
        self._v = value.lower()

    def __str__(self):
        return self._v

    __repr__ = __str__

    def __eq__(self, other):
        return isinstance(other, ObjectId) and other._v == self._v

    def __hash__(self):
        return hash(self._v)


class DuplicateKeyError(Exception):
    pass


class PyMongoError(Exception):
    pass


class ReturnDocument:
    BEFORE, AFTER = False, True


def _get(doc, dotted):
    cur = doc
    for part in dotted.split("."):
        if not isinstance(cur, dict) or part not in cur:
            return False, None
        cur = cur[part]
    return True, cur


def _match(doc, flt):
    for key, cond in flt.items():
        if key == "$or":
            if not any(_match(doc, sub) for sub in cond):
                return False
            continue
        present, val = _get(doc, key)
        if isinstance(cond, dict) and any(k.startswith("$") for k in cond):
            for op, arg in cond.items():
                if op == "$exists":
                    if present != bool(arg):
                        return False
                elif op == "$in":
                    if val not in arg:
                        return False
                elif op == "$ne":
                    if val == arg:
                        return False
                elif op in ("$lt", "$lte"):
                    if not present or val is None or not (val < arg if op == "$lt" else val <= arg):
                        return False
                else:
                    raise NotImplementedError(op)
        elif val != cond:
            return False
    return True


def _apply_set(doc, updates):
    for key, value in updates.items():
        parts = key.split(".")
        cur = doc
        for part in parts[:-1]:
            cur = cur.setdefault(part, {})
        cur[parts[-1]] = copy.deepcopy(value)


class _Result:
    def __init__(self, **kw):
        self.__dict__.update(kw)


class Cursor:
    def __init__(self, docs):
        self._docs = docs

    def sort(self, key, direction=1):
        if isinstance(key, list):
            key, direction = key[0]
        self._docs.sort(key=lambda d: (d.get(key) is None, d.get(key)), reverse=direction == -1)
        return self

    def __iter__(self):
        return iter(self._docs)


class Collection:
    def __init__(self):
        self.docs, self.unique = [], []

    def create_index(self, keys, unique=False, **_):
        if unique and isinstance(keys, str):
            self.unique.append(keys)

    def insert_one(self, doc):
        doc = copy.deepcopy(doc)
        for field in self.unique:
            if any(d.get(field) == doc.get(field) for d in self.docs):
                raise DuplicateKeyError(field)
        doc.setdefault("_id", ObjectId())
        self.docs.append(doc)
        return _Result(inserted_id=doc["_id"])

    def _find(self, flt):
        return [d for d in self.docs if _match(d, flt or {})]

    def find_one(self, flt=None, projection=None, sort=None):
        rows = self._find(flt)
        if sort:
            rows = Cursor(rows).sort(*sort[0])._docs
        return copy.deepcopy(rows[0]) if rows else None

    def find(self, flt=None, projection=None):
        return Cursor([copy.deepcopy(d) for d in self._find(flt)])

    def update_one(self, flt, update):
        rows = self._find(flt)
        if rows:
            _apply_set(rows[0], update.get("$set", {}))
        return _Result(matched_count=len(rows[:1]))

    def update_many(self, flt, update):
        rows = self._find(flt)
        for d in rows:
            _apply_set(d, update.get("$set", {}))
        return _Result(matched_count=len(rows))

    def find_one_and_update(self, flt, update, sort=None, return_document=False):
        rows = self._find(flt)
        if sort:
            rows = Cursor(rows).sort(*sort[0])._docs
        if not rows:
            return None
        before = copy.deepcopy(rows[0])
        _apply_set(rows[0], update.get("$set", {}))
        return copy.deepcopy(rows[0]) if return_document else before

    def delete_one(self, flt):
        rows = self._find(flt)
        if rows:
            self.docs.remove(rows[0])

    def delete_many(self, flt):
        for d in self._find(flt):
            self.docs.remove(d)


class _Admin:
    def command(self, name):
        if name != "ping":
            raise NotImplementedError(name)
        return {"ok": 1}


class MongoClient:
    def __init__(self, *a, **k):
        self.admin = _Admin()
        self._dbs = {}

    def __getitem__(self, name):
        return self._dbs.setdefault(name, _Database())


class _Database:
    def __init__(self):
        self._cols = {}

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return self._cols.setdefault(name, Collection())


class BackgroundScheduler:
    def __init__(self, *a, **k):
        self.running = False

    def add_job(self, *a, **k):
        pass

    def start(self):
        self.running = True

    def shutdown(self, wait=False):
        self.running = False


def _module(name, **attrs):
    mod = types.ModuleType(name)
    mod.__dict__.update(attrs)
    sys.modules[name] = mod
    return mod


def install():
    """Register the fakes in sys.modules (must run before `import app`)."""
    _module("bson", ObjectId=ObjectId)
    _module("bson.errors", InvalidId=InvalidId)
    _module("pymongo", MongoClient=MongoClient, ReturnDocument=ReturnDocument)
    _module("pymongo.errors", DuplicateKeyError=DuplicateKeyError, PyMongoError=PyMongoError)
    _module("apscheduler")
    _module("apscheduler.schedulers")
    _module("apscheduler.schedulers.background", BackgroundScheduler=BackgroundScheduler)
    for name in ("google", "google.auth", "google.auth.transport", "google.oauth2",
                 "google_auth_oauthlib", "googleapiclient"):
        _module(name)
    _module("google_auth_oauthlib.flow", Flow=type("Flow", (), {}))
    _module("google.auth.transport.requests", Request=type("Request", (), {}))
    _module("google.oauth2.credentials", Credentials=type("Credentials", (), {}))
    _module("googleapiclient.discovery", build=lambda *a, **k: None)
    _module("googleapiclient.http", MediaFileUpload=type("MediaFileUpload", (), {"__init__": lambda *a, **k: None}),
            MediaIoBaseDownload=type("MediaIoBaseDownload", (), {}))
