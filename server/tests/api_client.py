"""Talks to the app directly (ASGI), so that a test sees how much of a body was read. All data is made up."""

import asyncio
import json
import re
import sqlite3
from contextlib import closing

from baby_server import cli
from baby_server.api import HomeServer
from baby_server.store import Store
from builders import T0

VERSION = "0.4.0"
API = "/baby-tracker/api/"


def uid(number):
    return f"{number:08x}-0000-4000-8000-{number:012x}"


class Clock:
    def __init__(self):
        self.now = T0

    def __call__(self):
        return self.now


class Reply:
    def __init__(self, status, headers, body, chunks_read):
        self.status, self.headers, self.body, self.chunks_read = status, headers, body, chunks_read

    def json(self):
        return json.loads(self.body)


def call(app, method, path, body=b"", headers=None, chunks=None, disconnect=False, stall=False):
    """One request. `chunks` is a body sent in pieces, with no Content-Length unless `headers` has one.
    `disconnect` drops the connection after the pieces, before the body is complete.
    `stall` sends nothing more after the pieces and stays connected.
    """
    headers = dict(headers or {})
    if chunks is None:
        headers.setdefault("content-length", str(len(body)))
        chunks = [body]
    scope = {"type": "http", "asgi": {"version": "3.0", "spec_version": "2.3"}, "http_version": "1.1",
             "method": method, "scheme": "http", "path": path, "raw_path": path.encode(), "root_path": "",
             "query_string": b"", "client": ("127.0.0.1", 50000), "server": ("127.0.0.1", 80),
             "headers": [(name.lower().encode(), value.encode()) for name, value in headers.items()]}
    return asyncio.run(_exchange(app, scope, iter(chunks), disconnect, stall))


async def _exchange(app, scope, chunks, disconnect, stall):
    sent, read, done, finished = [], 0, False, asyncio.Event()

    async def receive():
        nonlocal read, done
        if not done:
            chunk = next(chunks, None)
            if chunk is not None:
                read += 1
                return {"type": "http.request", "body": chunk, "more_body": True}
            if stall:
                await finished.wait()
            done = True
            if not disconnect:
                return {"type": "http.request", "body": b"", "more_body": False}
        if not disconnect:
            await finished.wait()
        return {"type": "http.disconnect"}

    async def send(message):
        sent.append(message)
        if message["type"] == "http.response.body" and not message.get("more_body"):
            finished.set()

    await asyncio.wait_for(app(scope, receive, send), timeout=30)
    start = next((m for m in sent if m["type"] == "http.response.start"), {"status": None, "headers": []})
    headers = {name.decode().lower(): value.decode() for name, value in start["headers"]}
    body = b"".join(m.get("body", b"") for m in sent if m["type"] == "http.response.body")
    return Reply(start["status"], headers, body, read)


class Server:
    """A database, app files and a clock of their own."""

    def __init__(self, path, files):
        self.path, self.files, self.clock = path, files, Clock()
        self._home = None

    @property
    def home(self):
        """The program itself."""
        if self._home is None:
            self._home = HomeServer(self.path, self.files, version=VERSION, now_ms=self.clock)
        return self._home

    @property
    def app(self):
        return self.home.app

    def request(self, method, path, **options):
        return call(self.app, method, path, **options)

    def get(self, path, **options):
        return self.request("GET", path, **options)

    def post(self, name, data, token=None, headers=None):
        """A POST to /api/<name>. `data` is bytes, or something to send as JSON."""
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        all_headers = {"content-type": "application/json", **(headers or {})}
        if token is not None:
            all_headers["authorization"] = f"Bearer {token}"
        return self.request("POST", API + name, body=body, headers=all_headers)

    def cli(self, *words):
        try:
            return cli.main(["--db", str(self.path), *words], now_ms=self.clock)
        except SystemExit as exit_:  # argparse ends this way
            return exit_.code

    def add_code(self, capsys, name="iphone"):
        """`phones add`: the code it prints."""
        capsys.readouterr()
        assert self.cli("phones", "add", name) == 0
        return code_in(capsys.readouterr().out)

    def pair(self, code, device_id=uid(1), /, **changes):  # noqa: B008 (a plain text)
        return self.post("pair", {"protocol": 1, "code": code, "deviceId": device_id, **changes})

    def connect(self, capsys, name="iphone", device_id=None):
        """Adds and pairs a phone."""
        device_id = device_id or uid({"iphone": 1, "android": 2}[name])
        reply = self.pair(self.add_code(capsys, name), device_id)
        assert reply.status == 200, reply.body
        return Phone(self, **reply.json(), phone_no=uid({"iphone": 101, "android": 102}[name]))

    def rows(self, sql, *values):
        with closing(sqlite3.connect(self.path)) as db:
            return db.execute(sql, values).fetchall()

    def version_count(self):
        return self.rows("SELECT COUNT(*) FROM versions")[0][0]

    def server_id(self):
        with closing(Store(self.path)) as store:
            return store.server_id()


class Phone:
    """What a phone keeps between requests (section 3.3)."""

    def __init__(self, home, token, deviceId, server, phone_no):
        self.home, self.token, self.device_id = home, token, deviceId
        self.server, self.phone_no = server, phone_no
        self.request_ids, self.requests = [], 0

    def body(self, push=(), since=0, seen=0, **changes):
        """The next request. A new request id goes to the end of the list."""
        self.requests += 1
        self.request_ids.append(uid(int(self.phone_no[:8], 16) * 10_000 + self.requests))
        return {"protocol": 1, "schemaVersion": 4, "appVersion": VERSION, "server": self.server,
                "phoneNo": self.phone_no, "requestIds": list(self.request_ids), "since": since, "seen": seen,
                "pull": True, "push": list(push), **changes}

    def send(self, data, **options):
        return self.home.post("sync", data, token=self.token, **options)

    def sync(self, push=(), **changes):
        """A round that must succeed: the reply's JSON."""
        reply = self.send(self.body(push, **changes))
        assert reply.status == 200, reply.body
        return reply.json()


def code_in(text):
    """The one setup code in what `phones add` printed."""
    codes = re.findall(r"\b[A-Z0-9]{10}\b", text)
    assert len(codes) == 1, "expected one 10-character code"
    return codes[0]
