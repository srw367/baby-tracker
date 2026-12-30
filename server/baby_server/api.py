# Author: Sam Reed-Weidner
# Written: December 29, 2026
#
# Purpose: The web side of the server (docs/design/sync-and-server.md sections 1, 2, 6 and 10)
#
# Modified:
#   SRW 12/30/26 - Rebuilt with the class HomeServer and a dataclass per request, the replies unchanged
#   SRW 12/30/26 - Every phone is told the replaced versions
#   SRW 12/30/26 - Logs through AppLog, one line in words per request
#   SRW 12/30/26 - The name of a connected phone is checked before it is logged

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from pathlib import Path
from typing import ClassVar

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
from starlette.exceptions import HTTPException
from starlette.requests import ClientDisconnect

from . import backup
from .applog import AppLog
from .decide import Item, RecordCheck, matches
from .store import DamagedDatabase, DatabaseFile, ForeignDatabase, NewerDatabase, Page, Phone, Store, is_count


class Refused(Exception):
    """ Ends a request with an error reply: `raise Refused(code)`, with a code from STATUS. """

    STATUS: ClassVar[dict[str, int]] = {  # the code that is sent, and its HTTP status
        "bad-request": 400, "not-connected": 401, "bad-code": 403, "not-found": 404,
        "server-older": 409, "app-older": 409, "other-server": 409, "new-number": 409, "device-in-use": 409,
        "too-big": 413, "server-error": 500, "unavailable": 503,
    }


# The requests (section 2). Unknown fields are ignored.

@dataclass(frozen=True)
class PairRequest:
    """ The body of `pair`. """

    protocol: int
    code: str  # the setup code, as it was typed
    device_id: str

    @classmethod
    def from_json(cls, data: object) -> PairRequest:
        """ Check the shape of the body and take its fields. Refused if it is wrong.

            :param data: The JSON that was sent, which can be anything
            :return asked: The request
        """
        good = (
            isinstance(data, dict)
            and type(data.get("protocol")) is int  # `type`, because in Python True is an int
            and isinstance(data.get("code"), str)
            and matches(data.get("deviceId"), RecordCheck.UUID)
        )
        if not good:
            refuse_shape(data)
        return cls(data["protocol"], data["code"], data["deviceId"])


@dataclass(frozen=True)
class SyncRequest:
    """ The body of `sync`. """

    MAX_PUSH: ClassVar[int] = 200  # items in one request
    MAX_REQUEST_IDS: ClassVar[int] = 500
    APP_VERSION: ClassVar[str] = r"[0-9A-Za-z.+-]{1,40}"  # must match the whole text, as in src/io/import-check.ts
    TABLES: ClassVar[tuple[str, ...]] = ("entries", "places", "sharedSettings")

    protocol: int
    schema_version: int  # the app's data version
    app_version: str
    server: str  # the id of the server the phone was connected to
    phone_no: str  # the phone's number (section 3.3)
    request_ids: list[str]  # this request's id is the last
    since: int  # the rev up to which the phone has everything
    seen: int  # the highest rev it was ever given
    pull: bool  # whether it wants records too
    push: list[Item]

    @classmethod
    def from_json(cls, data: object) -> SyncRequest:
        """ Check the shape of the body and take its fields. Refused if it is wrong.

            The content of the records is left to Store.push, which checks them one by one.

            :param data: The JSON that was sent, which can be anything
            :return asked: The request
        """
        if not cls._has_good_shape(data):
            refuse_shape(data)
        return cls(
            data["protocol"], data["schemaVersion"], data["appVersion"], data["server"], data["phoneNo"],
            data["requestIds"], data["since"], data["seen"], data["pull"],
            [Item.from_json(line) for line in data["push"]])

    @classmethod
    def _has_good_shape(cls, data: object) -> bool:
        """ Whether every field is there and can be used.

            :param data: The JSON that was sent
            :return good: True if so
        """
        if not isinstance(data, dict):
            return False
        version, request_ids, push = data.get("appVersion"), data.get("requestIds"), data.get("push")
        return (
            type(data.get("protocol")) is int
            and type(data.get("schemaVersion")) is int and data["schemaVersion"] >= 1
            and matches(version, cls.APP_VERSION)
            and matches(data.get("server"), RecordCheck.UUID)
            and matches(data.get("phoneNo"), RecordCheck.UUID)
            and isinstance(request_ids, list) and 1 <= len(request_ids) <= cls.MAX_REQUEST_IDS
            and all(matches(request_id, RecordCheck.UUID) for request_id in request_ids)
            and is_count(data.get("since"))
            and type(data.get("seen")) is int and 0 <= data["seen"] <= RecordCheck.LAST_TIME
            and type(data.get("pull")) is bool
            and isinstance(push, list) and len(push) <= cls.MAX_PUSH
            and all(cls._is_item(line) for line in push)
            and not cls._has_a_record_twice(push)
        )

    @classmethod
    def _is_item(cls, line: object) -> bool:
        """ Whether one line of `push` has the shape of an item.

            :param line: The line
            :return good: True if it does
        """
        return (
            isinstance(line, dict)
            and line.get("table") in cls.TABLES
            and "base" in line and "seq" in line and "record" in line
            and type(line.get("offer", False)) is bool
            and not (line.get("offer") and line["base"] is None)  # an offer says which version it is
        )

    @staticmethod
    def _has_a_record_twice(push: list[dict]) -> bool:
        """ Whether the same table and id stand twice. A record without a usable id is refused later, by itself.

            :param push: The lines, each with the shape of an item
            :return twice: True if they do
        """
        items = [Item.from_json(line) for line in push]
        keys = [(item.table, item.record_id) for item in items if item.record_id is not None]
        return len(keys) != len(set(keys))


class HomeServer:
    """ The web server: its settings, its limits and the open database. `app` is what uvicorn runs.

        Paths
            /                            redirects to /baby-tracker/
            /baby-tracker/...            the app files
            /baby-tracker/api/health     GET   {"ok": true}
            /baby-tracker/api/pair       POST  {"protocol", "code", "deviceId"} -> {"token", "deviceId", "server"}
            /baby-tracker/api/sync       POST  header "Authorization: Bearer <token>", bodies as in section 2

        Errors are {"code": "..."} and nothing else (the codes are in Refused.STATUS), and close the connection. A GET
        where a POST is wanted, or the other way round, is 405 with "bad-request". "unavailable" means no usable
        database; the app files are still served.

        Log (AppLog, started by `serve`): one line per request, such as
            sync phone=iphone push=1 records=3 code=ok ms=12
        with the call (health, pair, sync, file or other; never the path that was asked for), the phone's name ("-"
        if none, "?" if it isn't a plain word), the items sent, the records returned, "ok" or the error code, and the
        duration. A server-error ends with `where=` and AppLog.where. INFO for "ok", ERROR for "server-error" and
        "unavailable", WARNING for any other code. Besides: the server starting (version), the database opened or
        closed because of a restore, a phone connected (its name), and what the store warns of. Nothing else, by this
        or any other logger: no traceback.

        While `restore` works on the database (backup.restore_unfinished), the server closes it and answers
        "unavailable"; afterwards it opens whatever file is there then.

        The database is only used by `async` methods that don't await while they do, so all of it happens on
        one thread, one request after the other, and one connection is enough.
    """

    MAX_BODY_BYTES: ClassVar[int] = 1_000_000  # of a sync, counted while it is read
    MAX_PAIR_BYTES: ClassVar[int] = 1_000  # anybody can send these, and a real one has about 100
    # Of the replaced versions in one reply; section 2 leaves them 1,600,000 with the framing.
    MAX_BEATEN_BYTES: ClassVar[int] = 1_500_000
    MAX_DEPTH: ClassVar[int] = 100  # lists and objects inside one another; the app's requests have about 6
    # Seconds for a whole body to arrive; the phone stops waiting for its reply after as long.
    BODY_SECONDS: ClassVar[float] = 30
    # Connections and requests, from which on uvicorn answers 503. Two phones that load the app's files at
    # the same moment need about 20.
    MAX_AT_ONCE: ClassVar[int] = 32
    SEEN_AHEAD_MS: ClassVar[int] = 24 * 3600 * 1000  # how far `seen` may be ahead of the server's clock
    CODE_TRIES: ClassVar[int] = 5  # wrong tries until a setup code is void

    API_CALLS: ClassVar[dict[str, str]] = {  # the path of each call, and its word in the log
        "/baby-tracker/api/health": "health", "/baby-tracker/api/pair": "pair", "/baby-tracker/api/sync": "sync"}
    LOGGED_NAME: ClassVar[str] = r"[0-9A-Za-z_-]{1,40}"  # a phone's name that can't add a line or a field

    # On every reply. The policy is index.html's for the home build, plus frame-ancestors.
    # No header lets another website in (no CORS).
    SECURITY_HEADERS: ClassVar[dict[str, str]] = {
        "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; "
                                   "font-src 'none'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; "
                                   "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        "x-content-type-options": "nosniff",
    }

    # Said here because what a computer thinks a file type is differs, and browsers refuse a script of the wrong one.
    FILE_TYPES: ClassVar[dict[str, str]] = {
        ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
        ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml",
    }

    # FastAPI can measure every request and export the measurements. Nothing may leave this machine, so all of it
    # is off, also against settings in the environment. (The packages that could send anything aren't installed.)
    NO_TELEMETRY: ClassVar[dict[str, bool]] = {
        "tracing": False, "metrics": False, "logs": False, "operation_spans": False, "auto_configure": False}

    def __init__(self, database: Path, files: Path, *, version: str, now_ms: Callable[[], int] | None = None) -> None:
        """ Take the settings and make the app. The database is opened at the first need.

            :param database: The database file. It is never created here (`phones add` does that)
            :param files: The folder with the app's build
            :param version: The release, sent as `appVersion`
            :param now_ms: The clock (ms, UTC), by default clock_ms
        """
        self.database = database
        self.version = version
        self.now_ms = now_ms or clock_ms
        # The files there are now (a release never changes). What a request asks for is looked up in this list and
        # never used as a path, so nothing outside the folder can be reached.
        self.app_files = {path.relative_to(files).as_posix(): path for path in files.rglob("*") if path.is_file()}
        self._store: Store | None = None
        self._opened_file: tuple[int, int] | None = None  # which file on disk the store has open
        self.app = self._make_app()

    def _make_app(self) -> FastAPI:
        """ Say which method answers which path. FastAPI's docs pages are off, and it needs no lifespan events.

            :return app: The ASGI app
        """
        app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False,
                      telemetry=self.NO_TELEMETRY)
        app.middleware("http")(self._every_request)
        app.exception_handler(HTTPException)(self._no_such_call)
        app.get("/")(self._to_the_app)
        app.get("/baby-tracker")(self._to_the_app)
        app.get("/baby-tracker/api/health")(self._health)
        app.post("/baby-tracker/api/pair")(self._pair)
        app.post("/baby-tracker/api/sync")(self._sync)
        app.get("/baby-tracker/{name:path}")(self._app_file)  # last, because it takes every path
        return app

    def serve(self, *, port: int | None = None, fd: int | None = None) -> None:
        """ Run the server until it is stopped, on 127.0.0.1 or on the socket that systemd holds.

            The log is started; the logs of uvicorn and asyncio are off.

            :param port: The port
            :param fd: The number of systemd's socket, instead of a port
        """
        AppLog.start()
        AppLog.info(f"server starting version={self.version}")
        where = {"fd": fd} if fd is not None else {"host": "127.0.0.1", "port": port}
        uvicorn.run(self.app, **where, access_log=False, log_config=None, lifespan="off", server_header=False,
                    limit_concurrency=self.MAX_AT_ONCE)

    # ---- the database ----

    def _open_store(self) -> Store:
        """ Open and check the database at the first need. Refused("unavailable") if that can't be done.

            :return store: The open store
        """
        # `restore` is at work: let go of the file, so that it can be moved.
        # An empty or missing file would be made into a new database, which only `phones add` may do.
        restoring = backup.restore_unfinished(self.database)
        if restoring or not self.database.is_file() or self.database.stat().st_size == 0:
            if restoring and self._store is not None:
                AppLog.info("database closed because of a restore")
            self.close_store()
            raise Refused("unavailable")
        # Another file has been put there since: the open connection would go on writing into the old one.
        found = os.stat(self.database)
        if (found.st_dev, found.st_ino) != self._opened_file:
            self.close_store()
            self._opened_file = (found.st_dev, found.st_ino)
        if self._store is None:
            try:
                # A file without our tables would be given them, which only `phones add` may do.
                if not DatabaseFile(self.database).has_tables():
                    raise Refused("unavailable")
                self._store = Store(self.database)
            except (DamagedDatabase, ForeignDatabase, NewerDatabase, sqlite3.Error, OSError):
                raise Refused("unavailable") from None
            AppLog.info("database opened")
        return self._store

    def close_store(self) -> None:
        """ Let go of the database. The next request opens it again. """
        if self._store is not None:
            self._store.close()
            self._store = None

    def _refuse_during_restore(self) -> None:
        """ Refuse while a restore is unfinished. Called once the write lock is held: `restore` waits for that lock
            before it reads the database, so nothing is saved after it has read it.
        """
        if backup.restore_unfinished(self.database):
            raise Refused("unavailable")

    # ---- around every request ----

    async def _every_request(self, request: Request,
                             call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        """ The one place for error replies, headers and the log line.

            :param request: The request
            :param call_next: Answers it with one of the methods below
            :return reply: The reply
        """
        started = time.monotonic()
        request.state.log = {"phone": None, "push": 0, "records": 0, "code": "ok"}
        try:
            reply = await call_next(request)
        except Refused as refusal:
            let_go(refusal)
            reply = self._error_reply(request, refusal.args[0])
        except Exception as error:
            reply = self._failure_reply(request, error)
            let_go(error)
        reply.headers.update(self.SECURITY_HEADERS)
        # Data is never cached; app files are asked for again, so that an update is seen.
        path = request.scope["path"]
        reply.headers["cache-control"] = "no-store" if path.startswith("/baby-tracker/api") else "no-cache"
        self._log_request(path, request.state.log, int((time.monotonic() - started) * 1000))
        return reply

    def _log_request(self, path: str, log: dict, duration: int) -> None:
        """ Write the request's line. Of the path only a fixed word is written: it can hold anything.

            :param path: The path that was asked for
            :param log: The phone's name, the two counts, the code and, after a server-error, where
            :param duration: How long it took (ms)
        """
        call = self.API_CALLS.get(path)
        if call is None:
            under_app = path in ("/", "/baby-tracker") or path.startswith("/baby-tracker/")
            under_api = path == "/baby-tracker/api" or path.startswith("/baby-tracker/api/")
            call = "file" if under_app and not under_api else "other"
        line = (f"{call} phone={self._logged_name(log['phone'])} push={log['push']} records={log['records']} "
                f"code={log['code']} ms={duration}")
        if "where" in log:
            line += f" where={log['where']}"
        if log["code"] == "ok":
            AppLog.info(line)
        elif log["code"] in ("server-error", "unavailable"):
            AppLog.error(line)
        else:
            AppLog.warning(line)

    def _logged_name(self, name: str | None) -> str:
        """ Make a phone's name safe for a log line. The database may have been edited.

            :param name: The name, or None if there is no phone
            :return word: The name, "-" for none, "?" if it isn't a plain word
        """
        if name is None:
            return "-"
        return name if matches(name, self.LOGGED_NAME) else "?"

    def _failure_reply(self, request: Request, error: Exception) -> Response:
        """ Answer a request that failed. The error's message may quote data, so it is never logged or sent.

            :param request: The request
            :param error: What went wrong
            :return reply: "unavailable" if it is the database, else "server-error"
        """
        if isinstance(error, sqlite3.OperationalError):  # locked, disk full, can't be read
            return self._error_reply(request, "unavailable")
        if type(error) is sqlite3.DatabaseError:  # damaged since it was opened
            self.close_store()  # the next request checks the file again
            return self._error_reply(request, "unavailable")
        request.state.log["where"] = AppLog.where(error)
        return self._error_reply(request, "server-error")

    def _error_reply(self, request: Request, code: str, status: int | None = None) -> Response:
        """ Make an error reply, the only place that does. It holds a fixed word and nothing of what was sent.

            :param request: The request
            :param code: The code, also for the log line
            :param status: The HTTP status, by default the code's
            :return reply: The reply
        """
        request.state.log["code"] = code
        # Closed, so that a body that was not read to its end does not keep the connection.
        return JSONResponse({"code": code}, status_code=status or Refused.STATUS[code],
                            headers={"connection": "close"})

    async def _no_such_call(self, request: Request, error: HTTPException) -> Response:
        """ Answer FastAPI's own "not found" (404) and "wrong method" (405) like every other error.

            :param request: The request
            :param error: FastAPI's error
            :return reply: The reply
        """
        path = request.scope["path"]
        # FastAPI says "wrong method" for any POST under the path of the app files, also to no call at all.
        unknown_call = path.startswith("/baby-tracker/api") and path not in self.API_CALLS
        if error.status_code == 404 or unknown_call:
            return self._error_reply(request, "not-found")
        return self._error_reply(request, "bad-request", status=error.status_code)

    async def _read_json(self, request: Request, max_bytes: int) -> object:
        """ Read the body. It is counted as it arrives: a Content-Length header can be missing or false.

            :param request: The request
            :param max_bytes: A longer body is refused
            :return data: Its JSON
        """
        body = bytearray()
        try:
            async with asyncio.timeout(self.BODY_SECONDS):
                async for piece in request.stream():
                    body += piece
                    if len(body) > max_bytes:
                        raise Refused("too-big")
        except (ClientDisconnect, TimeoutError):  # the phone went away, or is far too slow
            raise Refused("bad-request") from None
        try:
            data = json.loads(body.decode("utf-8"))
        except (ValueError, RecursionError):  # not UTF-8, not JSON, a number of thousands of digits, too deeply nested
            raise Refused("bad-request") from None
        if is_nested_deeper(data, self.MAX_DEPTH):
            raise Refused("bad-request")
        return data

    # ---- the app's files and health ----

    async def _to_the_app(self) -> Response:
        """ Send a browser on to the app.

            :return reply: The redirect
        """
        return RedirectResponse("/baby-tracker/")

    async def _app_file(self, name: str) -> Response:
        """ Send one of the app's files.

            :param name: What stands after /baby-tracker/
            :return reply: The file
        """
        if name == "api" or name.startswith("api/"):  # only a call that no other method took gets here
            raise HTTPException(405 if name in ("api/pair", "api/sync") else 404)
        path = self.app_files.get(name or "index.html")
        if path is None:
            raise Refused("not-found")
        return Response(path.read_bytes(), media_type=self.FILE_TYPES.get(path.suffix, "application/octet-stream"))

    async def _health(self) -> Response:
        """ Say whether the database can be used.

            :return reply: {"ok": true}, or "unavailable"
        """
        self._open_store()
        return JSONResponse({"ok": True})

    # ---- connecting a phone (section 6) ----

    async def _pair(self, request: Request) -> Response:
        """ Trade a setup code for a token. A wrong try is counted and saved.

            :param request: The request
            :return reply: The token, the phone's device id and the server's id
        """
        self._open_store()
        asked = PairRequest.from_json(await self._read_json(request, self.MAX_PAIR_BYTES))
        check_protocol(asked.protocol)
        # The store is asked for again: another request may have closed it while the body arrived.
        store = self._open_store()
        now = self.now_ms()
        with store.request():
            self._refuse_during_restore()
            answer = self._try_code(store, asked, now, request.state.log)
        # Raised only here: inside the transaction it would undo the counted try.
        if isinstance(answer, str):
            raise Refused(answer)
        AppLog.info(f"phone connected name={self._logged_name(request.state.log['phone'])}")
        return JSONResponse(answer)

    def _try_code(self, store: Store, asked: PairRequest, now: int, log: dict) -> dict | str:
        """ Look for the phone that the code belongs to, and connect it.

            :param store: The store, inside a request
            :param asked: The request
            :param now: The server's time (ms, UTC)
            :param log: Gets the phone's name
            :return answer: The reply to send, or the error code of a wrong try
        """
        phones = store.phones()
        open_codes = [phone for phone in phones if phone.code_hash and now < phone.code_until]
        sent = secret_hash(asked.code.upper())  # letters in either case
        matching = [phone for phone in open_codes if hmac.compare_digest(phone.code_hash, sent)]
        if not matching:
            # A wrong code names no phone, so it counts against all of them.
            for phone in open_codes:
                store.count_try(phone.id, self.CODE_TRIES)
            return "bad-code"
        phone = matching[0]
        log["phone"] = phone.name
        # A reinstalled phone takes its old device id over, so that it stays the same author.
        device_id = phone.device_id or asked.device_id
        if any(other.device_id == device_id and other.id != phone.id and not other.revoked for other in phones):
            store.count_try(phone.id, self.CODE_TRIES)
            return "device-in-use"
        token = secrets.token_urlsafe(32)  # 256 random bits
        store.connect_phone(phone.id, device_id, secret_hash(token))
        return {"token": token, "deviceId": device_id, "server": store.server_id()}

    def _phone_asking(self, store: Store, token_header: str) -> Phone:
        """ Find the connected phone whose token was sent. Refused("not-connected") if there is none.

            :param store: The store
            :param token_header: The Authorization header
            :return phone: The phone
        """
        word, _, token = token_header.partition(" ")
        if word == "Bearer" and token:
            sent = secret_hash(token)
            for phone in store.phones():
                if phone.token_hash and hmac.compare_digest(phone.token_hash, sent):
                    return phone
        raise Refused("not-connected")

    # ---- one round of sync (sections 2 and 3) ----

    async def _sync(self, request: Request) -> Response:
        """ Take what a phone sends and give it what it lacks. One transaction: a refusal saves nothing.

            :param request: The request
            :return reply: The reply of section 2
        """
        log = request.state.log
        token_header = request.headers.get("authorization", "")
        # Before the body: a stranger's is not even read.
        log["phone"] = self._phone_asking(self._open_store(), token_header).name
        asked = SyncRequest.from_json(await self._read_json(request, self.MAX_BODY_BYTES))
        log["push"] = len(asked.push)
        store = self._open_store()
        now = self.now_ms()
        with store.request():
            self._refuse_during_restore()
            # Asked again: the phone may have been revoked while its body arrived.
            phone = self._phone_asking(store, token_header)
            log["phone"] = phone.name
            self._admit(store, asked, phone, now)
            reply = self._exchange(store, asked, phone, now)
        log["records"] = len(reply["records"])
        return JSONResponse(reply)  # only now: what it calls stored is on disk

    def _admit(self, store: Store, asked: SyncRequest, phone: Phone, now: int) -> None:
        """ Refuse a request that must not be answered. The checks are in the order of section 2.

            :param store: The store, inside a request
            :param asked: The request
            :param phone: The phone that sent it
            :param now: The server's time (ms, UTC)
        """
        if asked.server != store.server_id():
            raise Refused("other-server")
        check_protocol(asked.protocol)
        if asked.schema_version > RecordCheck.SCHEMA_VERSION:
            raise Refused("server-older")
        if not store.accept_request(asked.phone_no, phone.id, asked.request_ids):
            raise Refused("new-number")
        # A far-off `seen` would push the rev counter past what a phone may send back. The counter counts
        # too: if the server's clock once ran ahead, the revs it gave out then are still good. Nothing is
        # added to it, or a `seen` sent again and again would move it on without end.
        if asked.seen > max(now + self.SEEN_AHEAD_MS, store.last_rev()):
            raise Refused("bad-request")

    def _exchange(self, store: Store, asked: SyncRequest, phone: Phone, now: int) -> dict:
        """ Store what the phone sent and put its reply together.

            :param store: The store, inside a request
            :param asked: The request
            :param phone: The phone that sent it
            :param now: The server's time (ms, UTC)
            :return reply: The JSON of section 2
        """
        results, beaten = [], []
        page = Page([], asked.since, more=False)
        if store.has_lost_changes(asked.seen):
            page = Page([], asked.since, more=False, stop="lost-changes")  # nothing of `push` is looked at
        else:
            results = store.push(asked.push, asked.phone_no, phone.id, now)
            # What doesn't fit holds `since` back, so it is told in a later reply.
            beaten, cut = store.beaten(asked.since, self.MAX_BEATEN_BYTES)
            if asked.pull:
                page = store.changes(asked.since, asked.schema_version, cut=cut)
        store.note_seen(phone.id, asked.app_version, now)

        reply = {
            "server": store.server_id(), "now": now, "appVersion": self.version,
            "backupAt": backup.last_good_time(self.database),  # None until a copy is on the drive
            "results": results, "beaten": beaten, "records": page.records, "since": page.since,
            "more": page.more, "totals": store.totals(),
        }
        if page.stop:
            reply["stop"] = page.stop
        return reply


def clock_ms() -> int:
    """ Read the server's clock.

        :return now: The time (ms, UTC)
    """
    return time.time_ns() // 1_000_000


def secret_hash(secret: str) -> str:
    """ Work out what the database keeps of a token or a setup code. Hashes are compared with hmac.compare_digest.

        :param secret: The token or the code
        :return digest: Its SHA-256
    """
    # "surrogatepass": half a character in what was sent must give a wrong hash, not an error.
    return hashlib.sha256(secret.encode("utf-8", "surrogatepass")).hexdigest()


def check_protocol(protocol: int, ours: int = 1) -> None:
    """ Refuse a phone that speaks another protocol, and say which side is older.

        :param protocol: The phone's
        :param ours: The server's
    """
    if protocol < ours:
        raise Refused("app-older")
    if protocol > ours:
        raise Refused("server-older")


def refuse_shape(data: object) -> None:
    """ Refuse a request of the wrong shape. A newer or older app may send another shape, so another
        `protocol` is named first.

        :param data: The JSON that was sent
    """
    if isinstance(data, dict) and type(data.get("protocol")) is int:
        check_protocol(data["protocol"])
    raise Refused("bad-request")


def is_nested_deeper(data: object, limit: int) -> bool:
    """ Whether lists and objects stand too deeply inside one another. Python reads such a record but can't write it
        into a reply again. Stored, it would break every later sync, so such a body is turned away at the door.

        :param data: The JSON that was sent
        :param limit: The most levels allowed
        :return deeper: True if there are more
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


def let_go(error: Exception) -> None:
    """ Free the body of a request that failed. An error keeps the variables of every function it passed through, and
        the error before it. They hold the body, and Python would free it only now and then. This frees it at once.

        :param error: The error
    """
    error.__traceback__ = error.__context__ = error.__cause__ = None
