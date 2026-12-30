"""The web side of the server (docs/design/sync-and-server.md sections 1, 2, 6 and 10).

Paths
    /                            redirects to /baby-tracker/
    /baby-tracker/...            the app files
    /baby-tracker/api/health     GET   {"ok": true}
    /baby-tracker/api/pair       POST  {"protocol", "code", "deviceId"} -> {"token", "deviceId", "server"}
    /baby-tracker/api/sync       POST  header "Authorization: Bearer <token>", bodies as in section 2

Errors are {"code": "..."} and nothing else (the codes are in STATUS), and close the connection. A GET where
a POST is wanted, or the other way round, is 405 with "bad-request". "unavailable" means no usable database;
the app files are still served.

Log: logger "baby_server", one record per request, whose message is a JSON object with exactly
"time" (server ms), "phone" (name or null), "push" (items sent), "records" (records returned),
"code" ("ok" or the error code) and "ms" (duration). A server-error also has "error" (the type's name),
"file" and "line". Nothing else is logged, by this or any other logger: no traceback.

While `restore` works on the database (backup.restore_unfinished), the server closes it and answers
"unavailable"; afterwards it opens whatever file is there then.

The database is only used by `async` functions that don't await while they do, so all of it happens on
one thread, one request after the other, and one connection is enough.
"""

import asyncio
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import sqlite3
import time
import traceback
from collections.abc import Callable
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
from starlette.exceptions import HTTPException
from starlette.requests import ClientDisconnect

from . import backup, decide, store

PROTOCOL = 1
MAX_BODY_BYTES = 1_000_000  # of a sync, counted while it is read
MAX_PAIR_BYTES = 1_000  # anybody can send these, and a real one has about 100
BODY_SECONDS = 30  # for a whole body to arrive; the phone stops waiting for its reply after as long
# Connections and requests, from which on uvicorn answers 503. Two phones that load the app's files at
# the same moment need about 20.
MAX_AT_ONCE = 32
MAX_PUSH = 200  # items in one request
MAX_REQUEST_IDS = 500
MAX_BEATEN_BYTES = 1_500_000  # of the replaced versions in one reply; section 2 leaves them 1,600,000 with the framing
MAX_DEPTH = 100  # lists and objects inside one another; the app's requests have about 6
SEEN_AHEAD_MS = 24 * 3600 * 1000  # how far `seen` may be ahead of the server's clock
APP_VERSION = r"[0-9A-Za-z.+-]{1,40}"  # must match the whole text, as in src/io/import-check.ts
CODE_TRIES = 5  # wrong tries until a setup code is void

TABLES = ("entries", "places", "sharedSettings")
API_CALLS = ("/baby-tracker/api/health", "/baby-tracker/api/pair", "/baby-tracker/api/sync")

# The error replies: the code that is sent, and its HTTP status.
STATUS = {
    "bad-request": 400, "not-connected": 401, "bad-code": 403, "not-found": 404,
    "server-older": 409, "app-older": 409, "other-server": 409, "new-number": 409, "device-in-use": 409,
    "too-big": 413, "server-error": 500, "unavailable": 503,
}

# On every reply. The policy is index.html's for the home build, plus frame-ancestors.
# No header lets another website in (no CORS).
SECURITY_HEADERS = {
    "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; "
                               "font-src 'none'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; "
                               "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
}

# Said here because what a computer thinks a file type is differs, and browsers refuse a script of the wrong one.
FILE_TYPES = {
    ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
    ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml",
}

# FastAPI can measure every request and export the measurements. Nothing may leave this machine, so all of it
# is off, also against settings in the environment. (The packages that could send anything aren't installed.)
NO_TELEMETRY = {"tracing": False, "metrics": False, "logs": False, "operation_spans": False, "auto_configure": False}

LOG = logging.getLogger("baby_server")


class Refused(Exception):
    """Ends a request with an error reply: `raise Refused(code)`, with a code from STATUS."""


def clock_ms() -> int:
    """The server's time, UTC in ms."""
    return time.time_ns() // 1_000_000


def secret_hash(secret: str) -> str:
    """What the database keeps of a token or a setup code."""
    # "surrogatepass": half a character in what was sent must give a wrong hash, not an error.
    return hashlib.sha256(secret.encode("utf-8", "surrogatepass")).hexdigest()


def create_app(database: Path, files: Path, *, version: str, now_ms: Callable[[], int] = clock_ms) -> FastAPI:
    """The server. `database` is never created here (`phones add` does that); `files` is the app's build.

    `version` is the release, sent as `appVersion`. Needs no ASGI lifespan events. FastAPI's docs pages and
    its telemetry are off, and there is no CORS. Tokens and codes are compared with hmac.compare_digest.
    """
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False, telemetry=NO_TELEMETRY)
    # The files there are now (a release never changes). What a request asks for is looked up in this list and
    # never used as a path, so nothing outside the folder can be reached.
    app_files = {path.relative_to(files).as_posix(): path for path in files.rglob("*") if path.is_file()}
    connection = None
    opened_file = None  # which file on disk the connection has open

    def open_database() -> sqlite3.Connection:
        """The connection, opened and checked at the first need. Refused("unavailable") if that can't be done."""
        nonlocal connection, opened_file
        # `restore` is at work: let go of the file, so that it can be moved.
        # An empty or missing file would be made into a new database, which only `phones add` may do.
        if backup.restore_unfinished(database) or not database.is_file() or database.stat().st_size == 0:
            close_database()
            raise Refused("unavailable")
        # Another file has been put there since: the open connection would go on writing into the old one.
        found = os.stat(database)
        if (found.st_dev, found.st_ino) != opened_file:
            close_database()
            opened_file = (found.st_dev, found.st_ino)
        if connection is None:
            try:
                # A file without our tables would be given them, which only `phones add` may do.
                if not store.has_tables(database):
                    raise Refused("unavailable")
                connection = store.open_store(database)
            except (store.DamagedDatabase, store.ForeignDatabase, store.NewerDatabase, sqlite3.Error, OSError):
                raise Refused("unavailable") from None
        return connection

    def close_database() -> None:
        nonlocal connection
        if connection is not None:
            connection.close()
            connection = None

    @app.middleware("http")
    async def every_request(request: Request, call_next) -> Response:
        """Around every request: the one place for error replies, headers and the log line."""
        started = time.monotonic()
        request.state.log = {"time": now_ms(), "phone": None, "push": 0, "records": 0, "code": "ok"}
        try:
            reply = await call_next(request)
        except Refused as refusal:
            _let_go(refusal)
            reply = _error_reply(request, refusal.args[0])
        except Exception as error:
            # The error's message may quote data, so it is never logged or sent.
            if isinstance(error, sqlite3.OperationalError):  # locked, disk full, can't be read
                reply = _error_reply(request, "unavailable")
            elif type(error) is sqlite3.DatabaseError:  # damaged since it was opened
                close_database()  # the next request checks the file again
                reply = _error_reply(request, "unavailable")
            else:
                file, line = _our_place(error)
                request.state.log.update(error=type(error).__name__, file=file, line=line)
                reply = _error_reply(request, "server-error")
            _let_go(error)
        reply.headers.update(SECURITY_HEADERS)
        # Data is never cached; app files are asked for again, so that an update is seen.
        under_api = request.scope["path"].startswith("/baby-tracker/api")
        reply.headers["cache-control"] = "no-store" if under_api else "no-cache"
        duration = int((time.monotonic() - started) * 1000)
        LOG.info(json.dumps({**request.state.log, "ms": duration}))
        return reply

    @app.exception_handler(HTTPException)
    async def no_such_call(request: Request, error: HTTPException) -> Response:
        """FastAPI's own "not found" (404) and "wrong method" (405), answered like every other error."""
        path = request.scope["path"]
        # FastAPI says "wrong method" for any POST under the path of the app files, also to no call at all.
        unknown_call = path.startswith("/baby-tracker/api") and path not in API_CALLS
        if error.status_code == 404 or unknown_call:
            return _error_reply(request, "not-found")
        return _error_reply(request, "bad-request", status=error.status_code)

    @app.get("/")
    @app.get("/baby-tracker")
    async def to_the_app() -> Response:
        return RedirectResponse("/baby-tracker/")

    @app.get("/baby-tracker/api/health")
    async def health() -> Response:
        open_database()
        return JSONResponse({"ok": True})

    @app.post("/baby-tracker/api/pair")
    async def pair(request: Request) -> Response:
        open_database()
        data = await _read_json(request, MAX_PAIR_BYTES)
        if not _is_pair_request(data):
            _refuse_shape(data)
        _check_protocol(data["protocol"])
        # The database is asked for again: another request may have closed it while the body arrived.
        return JSONResponse(_pair(open_database(), database, data, now_ms(), request.state.log))

    @app.post("/baby-tracker/api/sync")
    async def sync(request: Request) -> Response:
        token_header = request.headers.get("authorization", "")
        # Before the body: a stranger's is not even read.
        request.state.log["phone"] = _phone_asking(open_database(), token_header)["name"]
        data = await _read_json(request, MAX_BODY_BYTES)
        if not _is_sync_request(data):
            _refuse_shape(data)
        request.state.log["push"] = len(data["push"])
        reply = _sync(open_database(), database, data, token_header, version, now_ms(), request.state.log)
        return JSONResponse(reply)

    @app.get("/baby-tracker/{name:path}")
    async def app_file(name: str) -> Response:
        if name == "api" or name.startswith("api/"):  # only a call that no function above took gets here
            raise HTTPException(405 if name in ("api/pair", "api/sync") else 404)
        path = app_files.get(name or "index.html")
        if path is None:
            raise Refused("not-found")
        return Response(path.read_bytes(), media_type=FILE_TYPES.get(path.suffix, "application/octet-stream"))

    return app


def _error_reply(request: Request, code: str, status: int | None = None) -> Response:
    """Every error reply is made here. It holds a fixed word and nothing of what was sent."""
    request.state.log["code"] = code
    # Closed, so that a body that was not read to its end does not keep the connection.
    return JSONResponse({"code": code}, status_code=status or STATUS[code], headers={"connection": "close"})


def _let_go(error: Exception) -> None:
    """An error keeps the variables of every function it passed through, and the error before it. They hold
    the body of the request, and Python would free it only now and then. This frees it at once.
    """
    error.__traceback__ = error.__context__ = error.__cause__ = None


def _our_place(error: Exception) -> tuple[str, int]:
    """The file and line of this program where it went wrong, without the message."""
    here = Path(__file__).parent
    frames = traceback.extract_tb(error.__traceback__)
    ours = [frame for frame in frames if Path(frame.filename).parent == here][-1]
    return Path(ours.filename).name, ours.lineno


async def _read_json(request: Request, max_bytes: int) -> object:
    """The body as JSON. It is counted as it arrives: a Content-Length header can be missing or false."""
    body = bytearray()
    try:
        async with asyncio.timeout(BODY_SECONDS):
            async for piece in request.stream():
                body += piece
                if len(body) > max_bytes:
                    raise Refused("too-big")
    except (ClientDisconnect, TimeoutError):  # the phone went away, or is far too slow
        raise Refused("bad-request") from None
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError):  # not UTF-8, not JSON, a number of thousands of digits, nested too deeply
        raise Refused("bad-request") from None
    if _is_nested_deeper(data, MAX_DEPTH):
        raise Refused("bad-request")
    return data


def _is_nested_deeper(data: object, limit: int) -> bool:
    """A record can be nested so deeply that Python reads it but can't write it into a reply again. Stored, it
    would break every later sync, so such a body is turned away at the door.
    """
    level = [data]  # everything at one depth, then everything one deeper
    for _ in range(limit):
        deeper = []
        for value in level:
            if isinstance(value, dict):
                deeper.extend(value.values())
            elif isinstance(value, list):
                deeper.extend(value)
        level = deeper
    return bool(level)


# The shapes of the requests (section 2). Unknown fields are ignored.

def _is_uuid(value: object) -> bool:
    return isinstance(value, str) and re.fullmatch(decide.UUID, value) is not None


def _is_pair_request(data: object) -> bool:
    return (
        isinstance(data, dict)
        and type(data.get("protocol")) is int  # `type`, because in Python True is an int
        and isinstance(data.get("code"), str)
        and _is_uuid(data.get("deviceId"))
    )


def _is_sync_request(data: object) -> bool:
    """Everything but the content of the records, which store.push checks one by one."""
    if not isinstance(data, dict):
        return False
    version, request_ids, push = data.get("appVersion"), data.get("requestIds"), data.get("push")
    return (
        type(data.get("protocol")) is int
        and type(data.get("schemaVersion")) is int and data["schemaVersion"] >= 1
        and isinstance(version, str) and re.fullmatch(APP_VERSION, version) is not None
        and _is_uuid(data.get("server"))
        and _is_uuid(data.get("phoneNo"))
        and isinstance(request_ids, list) and 1 <= len(request_ids) <= MAX_REQUEST_IDS
        and all(_is_uuid(request_id) for request_id in request_ids)
        and store.is_count(data.get("since"))
        and type(data.get("seen")) is int and 0 <= data["seen"] <= decide.LAST_TIME
        and type(data.get("pull")) is bool
        and isinstance(push, list) and len(push) <= MAX_PUSH
        and all(_is_item(item) for item in push)
        and not _has_a_record_twice(push)
    )


def _is_item(item: object) -> bool:
    return (
        isinstance(item, dict)
        and item.get("table") in TABLES
        and "base" in item and "seq" in item and "record" in item
        and type(item.get("offer", False)) is bool
        and not (item.get("offer") and item["base"] is None)  # an offer says which version it is
    )


def _has_a_record_twice(push: list[dict]) -> bool:
    """Whether the same table and id stand twice. A record without a usable id is refused later, by itself."""
    keys = [(item["table"], store.sent_id(item["table"], item["record"])) for item in push]
    keys = [key for key in keys if key[1] is not None]
    return len(keys) != len(set(keys))


def _check_protocol(protocol: int) -> None:
    if protocol < PROTOCOL:
        raise Refused("app-older")
    if protocol > PROTOCOL:
        raise Refused("server-older")


def _refuse_shape(data: object) -> None:
    """For a request of the wrong shape. A newer or older app may send another shape, so another
    `protocol` is named first.
    """
    if isinstance(data, dict) and type(data.get("protocol")) is int:
        _check_protocol(data["protocol"])
    raise Refused("bad-request")


def _refuse_during_restore(database: Path) -> None:
    """Called once the write lock is held: `restore` waits for that lock before it reads the database, so
    nothing is saved after it has read it.
    """
    if backup.restore_unfinished(database):
        raise Refused("unavailable")


# Who is asking (section 6).

def _phone_asking(db: sqlite3.Connection, token_header: str) -> dict:
    """The connected phone whose token is in the Authorization header, else Refused("not-connected")."""
    word, _, token = token_header.partition(" ")
    if word == "Bearer" and token:
        sent = secret_hash(token)
        for phone in store.phones(db):
            if phone["token_hash"] and hmac.compare_digest(phone["token_hash"], sent):
                return phone
    raise Refused("not-connected")


def _pair(db: sqlite3.Connection, database: Path, data: dict, now: int, log: dict) -> dict:
    """Trades a setup code for a token. A wrong try is counted and saved."""
    with store.request(db):
        _refuse_during_restore(database)
        answer = _try_code(db, data, now, log)
    # Raised only here: inside the transaction it would undo the counted try.
    if isinstance(answer, str):
        raise Refused(answer)
    return answer


def _try_code(db: sqlite3.Connection, data: dict, now: int, log: dict) -> dict | str:
    """The reply to send, or the error code of a wrong try."""
    phones = store.phones(db)
    open_codes = [phone for phone in phones if phone["code_hash"] and now < phone["code_until"]]
    sent = secret_hash(data["code"].upper())  # letters in either case
    matches = [phone for phone in open_codes if hmac.compare_digest(phone["code_hash"], sent)]
    if not matches:
        # A wrong code names no phone, so it counts against all of them.
        for phone in open_codes:
            store.count_try(db, phone["id"], CODE_TRIES)
        return "bad-code"
    phone = matches[0]
    log["phone"] = phone["name"]
    # A reinstalled phone takes its old device id over, so that it stays the same author.
    device_id = phone["device_id"] or data["deviceId"]
    if any(other["device_id"] == device_id and other["id"] != phone["id"] and not other["revoked"]
           for other in phones):
        store.count_try(db, phone["id"], CODE_TRIES)
        return "device-in-use"
    token = secrets.token_urlsafe(32)  # 256 random bits
    store.connect_phone(db, phone["id"], device_id, secret_hash(token))
    return {"token": token, "deviceId": device_id, "server": store.server_id(db)}


# One round of sync (sections 2 and 3).

def _sync(db: sqlite3.Connection, database: Path, data: dict, token_header: str, version: str, now: int,
          log: dict) -> dict:
    """One transaction: a refusal raised in here saves nothing. The checks are in the order of section 2."""
    with store.request(db):
        _refuse_during_restore(database)
        # Asked again: the phone may have been revoked while its body arrived.
        phone = _phone_asking(db, token_header)
        log["phone"] = phone["name"]
        if data["server"] != store.server_id(db):
            raise Refused("other-server")
        _check_protocol(data["protocol"])
        if data["schemaVersion"] > decide.SCHEMA_VERSION:
            raise Refused("server-older")
        if not store.accept_request(db, data["phoneNo"], phone["id"], data["requestIds"]):
            raise Refused("new-number")
        # A far-off `seen` would push the rev counter past what a phone may send back. The counter counts
        # too: if the server's clock once ran ahead, the revs it gave out then are still good. Nothing is
        # added to it, or a `seen` sent again and again would move it on without end.
        if data["seen"] > max(now + SEEN_AHEAD_MS, store.last_rev(db)):
            raise Refused("bad-request")

        results, beaten = [], []
        page = {"records": [], "since": data["since"], "more": False, "stop": None}
        if store.has_lost_changes(db, data["seen"]):
            page["stop"] = "lost-changes"  # nothing of `push` is looked at
        else:
            results = store.push(db, data["push"], data["phoneNo"], phone["id"], now)
            # What doesn't fit holds `since` back, so it is told in a later reply.
            beaten, told_up_to = store.beaten_page(db, phone["id"], data["since"], MAX_BEATEN_BYTES)
            if data["pull"]:
                page = store.changes(db, data["since"], data["schemaVersion"], up_to=told_up_to)
        store.note_seen(db, phone["id"], data["appVersion"], now)

        reply = {
            "server": store.server_id(db), "now": now, "appVersion": version,
            "backupAt": backup.last_good_time(database),  # None until a copy is on the drive
            "results": results, "beaten": beaten, "records": page["records"], "since": page["since"],
            "more": page["more"], "totals": store.totals(db),
        }
        if page["stop"]:
            reply["stop"] = page["stop"]
    log["records"] = len(reply["records"])
    return reply  # only now: what it calls stored is on disk


def serve(app: FastAPI, *, port: int | None = None, fd: int | None = None) -> None:
    """Calls uvicorn.run: on 127.0.0.1 and `port`, or on the socket `fd` that systemd holds.

    The logs of uvicorn and asyncio are off. The "baby_server" logger gets a handler, so that its lines are
    written.
    """
    if not LOG.handlers:
        LOG.addHandler(logging.StreamHandler())  # the message alone, to stderr
    LOG.setLevel(logging.INFO)
    # Without this, Python itself would print their warnings and tracebacks to the screen.
    for name in ("uvicorn", "asyncio"):
        other_log = logging.getLogger(name)
        other_log.addHandler(logging.NullHandler())
        other_log.propagate = False
    where = {"fd": fd} if fd is not None else {"host": "127.0.0.1", "port": port}
    uvicorn.run(app, **where, access_log=False, log_config=None, lifespan="off", server_header=False,
                limit_concurrency=MAX_AT_ONCE)
