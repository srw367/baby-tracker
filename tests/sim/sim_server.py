"""The real home server for the simulation (tests/sim/), with what a test has to steer. Made-up data only.

    python sim_server.py FOLDER PORT NONCE

It is baby_server's own app, store and `serve`, on 127.0.0.1. Added around it:
- the server's clock is the `x-sim-now` header of each request, so that a run repeats exactly;
- POST /__sim/<op> with a JSON body: a new database, setup codes, a copy and a restore as section 8 of
  sync-and-server.md describes it, the limits, a crash before a commit, and the stored versions for the checks.
It ends when its standard input closes, so that no server is left behind.
"""

import json
import logging
import os
import sqlite3
import sys
import threading
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "server"))

from baby_server.api import HomeServer, secret_hash  # noqa: E402
from baby_server.decide import RecordCheck  # noqa: E402
from baby_server.store import Store  # noqa: E402

FOLDER = Path(sys.argv[1])
PORT = int(sys.argv[2])
NONCE = sys.argv[3]  # so that a test knows it talks to its own server, not to one already on the port
CLOCK = [0]
LIMITS = (dict(Store.MAX_IDS), Store.MAX_DB_BYTES, RecordCheck.SCHEMA_VERSION)
STATE = {"name": "baby", "server": None}


def database(name):
    return FOLDER / f"{name}.sqlite"


def let_go():
    """The running server lets go of the database, as before a restore or a stop."""
    if STATE["server"] is not None:
        STATE["server"].close_store()
    STATE["server"] = None


def real_server():
    if STATE["server"] is None:
        STATE["server"] = HomeServer(database(STATE["name"]), FOLDER / "app", version="0.3.0",
                                     now_ms=lambda: CLOCK[0])
    return STATE["server"]


def remove(name):
    for suffix in ("", "-wal", "-shm"):
        Path(f"{database(name)}{suffix}").unlink(missing_ok=True)


def connect(name):
    return closing(sqlite3.connect(database(name), autocommit=True))


def set_meta(name, key, value):
    with connect(name) as db:
        db.execute("UPDATE meta SET value = ? WHERE key = ?", (str(value), key))


def get_meta(name, key):
    with connect(name) as db:
        return db.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()[0]


def copy(source, target):
    remove(target)
    with connect(source) as db, connect(target) as out:
        db.backup(out)


def control(op, body):
    name = STATE["name"]
    if op == "who":
        return {"nonce": NONCE}
    if op == "new":  # an empty database, now the one that is served
        let_go()
        STATE["name"] = body["name"]
        remove(body["name"])
        with closing(Store(database(body["name"]))):
            pass
        set_meta(body["name"], "server", body["server"])
    elif op == "use":  # another database answers at the same address
        let_go()
        STATE["name"] = body["name"]
    elif op == "drop":  # the test's own cleaning up
        remove(body["name"])
    elif op == "restart":
        let_go()
    elif op == "code":  # `phones add`, with a code the test chose
        with closing(Store(database(name))) as store, store.request():
            store.set_code(body["phone"], secret_hash(body["code"]), body["now"] + 900_000)
    elif op == "revoke":
        with closing(Store(database(name))) as store, store.request():
            store.revoke_phone(body["phone"])
    elif op == "snapshot":
        copy(name, body["as"])
    elif op == "restore":  # as `restore` does it (sections 5.3 and 8, piece 7)
        let_go()
        # "readable": false stands for a database file that can't be read any more.
        old = (get_meta(name, "server"), int(get_meta(name, "rev"))) if body.get("readable", True) else None
        copy(body["from"], name)
        if old and old[0] == get_meta(name, "server"):
            set_meta(name, "rev", max(old[1], int(get_meta(name, "rev"))))
        else:  # the file replaced can't be read or had another id: the server gets the new one the test chose
            set_meta(name, "server", body["server"])
    elif op == "limits":
        Store.MAX_IDS = dict(LIMITS[0])
        Store.MAX_DB_BYTES = LIMITS[1]
        Store.MAX_IDS.update(body.get("ids", {}))
        if "bytes" in body:
            Store.MAX_DB_BYTES = body["bytes"]
        RecordCheck.SCHEMA_VERSION = body.get("schema", LIMITS[2])
    elif op == "crash":  # the process dies inside a transaction, at the n-th version it adds
        add, left = Store.add_version, [body["after"]]

        def add_and_die(*args, **kwargs):
            rev = add(*args, **kwargs)
            left[0] -= 1
            if left[0] <= 0:
                os._exit(3)
            return rev

        Store.add_version = add_and_die
    elif op == "dump":  # versions newer than `after`, the server id and the rev counter
        with connect(name) as db:
            rows = db.execute("SELECT rev, tbl, id, body, phone_no, seq, dropped, beat FROM versions WHERE rev > ?"
                              " ORDER BY rev", (body["after"],)).fetchall()
            meta = dict(db.execute("SELECT key, value FROM meta"))
        return {"server": meta["server"], "counter": int(meta["rev"]), "versions": [
            {"rev": rev, "table": tbl, "id": key, "record": json.loads(text), "phoneNo": phone_no, "seq": seq,
             "dropped": dropped, "beat": beat} for rev, tbl, key, text, phone_no, seq, dropped, beat in rows]}
    else:
        return None
    return {"ok": True}


async def app(scope, receive, send):
    if scope["type"] != "http":
        return
    path = scope["path"]
    if path.startswith("/__sim/"):
        body, more = b"", True
        while more:
            message = await receive()
            body += message.get("body", b"")
            more = message.get("more_body", False)
        try:
            answer = control(path[len("/__sim/"):], json.loads(body or b"{}"))
            status = 200 if answer is not None else 404
        except Exception as error:  # made-up data, so the message may be shown
            answer, status = {"error": f"{type(error).__name__}: {error}"}, 500
        data = json.dumps(answer).encode()
        await send({"type": "http.response.start", "status": status,
                    "headers": [(b"content-type", b"application/json")]})
        await send({"type": "http.response.body", "body": data})
        return
    for key, value in scope["headers"]:
        if key == b"x-sim-now":
            CLOCK[0] = int(value)
    await real_server().app(scope, receive, send)


def watch_parent():
    sys.stdin.buffer.read()
    os._exit(0)


if __name__ == "__main__":
    (FOLDER / "app").mkdir(parents=True, exist_ok=True)
    threading.Thread(target=watch_parent, daemon=True).start()
    # The server's log lines go nowhere: serve() only adds its handler if there is none.
    HomeServer.LOG.addHandler(logging.NullHandler())
    HomeServer.LOG.propagate = False
    print("ready", flush=True)
    outer = real_server()
    outer.app = app  # the one above, which hands on to the server of the moment
    outer.serve(port=PORT)
