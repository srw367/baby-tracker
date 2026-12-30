"""SQLite storage (docs/design/sync-and-server.md sections 5.3 and 7). The only file with SQL.

`db` is the connection from open_store. Everything a request does runs inside `with request(db):`.
"""

import json
import os
import re
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import closing, contextmanager
from pathlib import Path

from .decide import LAST_TIME, UUID, check_record, decide, equal, to_json

MAX_DB_BYTES = 200_000_000  # at this size nothing more is stored (code "full")
MAX_IDS = {"entries": 60_000, "places": 1_000, "sharedSettings": 1_000, "pair": 5_000}  # new ids (code "full")
MAX_COUNT = 2**53 - 1  # the largest `base` or `seq`: the largest whole number the app can count to exactly
NO_CUT = MAX_COUNT  # above every rev: `beaten` was not cut short

# Table steps, each a tuple of SQL statements; PRAGMA user_version counts them.
# A step that has shipped is never edited: a change to the tables is a new step at the end.
STEPS: list[tuple[str, ...]] = [
    (
        """CREATE TABLE versions (
               rev INTEGER PRIMARY KEY, tbl TEXT NOT NULL, id TEXT NOT NULL,
               body TEXT NOT NULL,
               phone_no TEXT NOT NULL, seq INTEGER NOT NULL, base INTEGER,
               was INTEGER,
               beat INTEGER,
               dropped INTEGER NOT NULL,
               phone INTEGER NOT NULL, at INTEGER NOT NULL)""",
        "CREATE INDEX versions_key ON versions (tbl, id, rev)",
        "CREATE INDEX versions_beat ON versions (phone, rev) WHERE beat IS NOT NULL",
        "CREATE TABLE numbers (phone_no TEXT PRIMARY KEY, phone INTEGER NOT NULL, last_request TEXT NOT NULL)",
        """CREATE TABLE phones (id INTEGER PRIMARY KEY, name TEXT UNIQUE, device_id TEXT, token_hash TEXT,
               code_hash TEXT, code_until INTEGER, tries INTEGER, last_app TEXT, last_seen INTEGER,
               revoked INTEGER)""",
        "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)",
        # Versions are only ever added.
        """CREATE TRIGGER versions_no_update BEFORE UPDATE ON versions
           BEGIN SELECT RAISE(ABORT, 'versions are never changed'); END""",
        """CREATE TRIGGER versions_no_delete BEFORE DELETE ON versions
           BEGIN SELECT RAISE(ABORT, 'versions are never removed'); END""",
        # INSERT OR REPLACE would get around the two triggers above.
        """CREATE TRIGGER versions_no_replace BEFORE INSERT ON versions
           WHEN EXISTS (SELECT 1 FROM versions WHERE rev = NEW.rev)
           BEGIN SELECT RAISE(ABORT, 'versions are never replaced'); END""",
    ),
]


class NewerDatabase(Exception):
    """The database was written by a newer program."""


class DamagedDatabase(Exception):
    """The file is not a sound database."""


class ForeignDatabase(Exception):
    """The database has tables that this program did not make."""


def open_store(path) -> sqlite3.Connection:
    """Opens or creates the database and runs missing table steps, after a copy of a file that has data.

    `path` may be ":memory:".
    """
    # autocommit: transactions start and end only where request() says so.
    db = sqlite3.connect(path, autocommit=True)
    try:
        _prepare(db, path)
    except BaseException:
        db.close()
        raise
    return db


def has_tables(path) -> bool:
    """Whether the file at `path` already has this program's tables. Only reads it."""
    with closing(_open_existing(path)) as db:
        return _user_version(db) > 0


def _open_existing(path, mode: str = "ro") -> sqlite3.Connection:
    """Opens a file that is there: "ro" only reads it, "rw" can also write. Neither makes a new file."""
    return sqlite3.connect(f"{Path(path).resolve().as_uri()}?mode={mode}", uri=True, autocommit=True)


# For backup, restore and deploy, which work on files the server may have open.

def check_database(path) -> dict:
    """Refuses a file that is not a sound database of exactly this program's shape. Only reads it.
    Returns what read_facts does.
    """
    if Path(path).stat().st_size > 2 * MAX_DB_BYTES:  # the server stops adding at MAX_DB_BYTES
        raise ForeignDatabase("the file is larger than the server ever makes its database")
    with closing(_open_existing(path)) as db:
        _check_sound(db)
        version = _user_version(db)
        if version > len(STEPS):
            raise NewerDatabase(f"the database is at step {version}, this program knows {len(STEPS)}")
        # An extra trigger could undo what `restore` writes, and a missing one lets versions be changed.
        if version == 0 or _shape(db) != _shape_after(STEPS[:version]):
            raise ForeignDatabase("the file's tables are not those of this program")
        if not _is_valid_meta(dict(db.execute("SELECT key, value FROM meta"))):
            raise ForeignDatabase("the database's `meta` table is not valid")
        return _facts(db)


def _shape(db: sqlite3.Connection) -> list:
    """Every table, index, trigger and view, as it was written."""
    return db.execute("SELECT type, name, sql FROM sqlite_master ORDER BY type, name").fetchall()


def _shape_after(steps: list) -> list:
    with closing(sqlite3.connect(":memory:", autocommit=True)) as db:
        for step in steps:
            for statement in step:
                db.execute(statement)
        return _shape(db)


def _is_valid_meta(meta: dict) -> bool:
    """A server id and a rev counter, and nothing else."""
    return (set(meta) == {"server", "rev"} and all(isinstance(value, str) for value in meta.values())
            and re.fullmatch(UUID, meta["server"]) is not None
            and re.fullmatch("[0-9]{1,13}", meta["rev"]) is not None and int(meta["rev"]) <= LAST_TIME)


def count_versions(path) -> dict:
    """{"records", "highest_rev"} of a sound file, asking no more of it. For the copy on the SD card: a
    database that is not quite right still gets one.
    """
    with closing(_open_existing(path)) as db:
        _check_sound(db)
        records, highest = db.execute("SELECT COUNT(*), MAX(rev) FROM versions").fetchone()
        return {"records": records, "highest_rev": highest or 0}


def read_server_id(path) -> str | None:
    with closing(_open_existing(path)) as db:
        row = db.execute("SELECT value FROM meta WHERE key = 'server'").fetchone()
        return row[0] if row else None


def read_facts(path) -> dict:
    """What `backup` and `restore` compare: {"server", "counter", "records", "highest_rev",
    "tokens": {phone name: hash of its token}} for the phones that are connected.
    """
    with closing(_open_existing(path)) as db:
        return _facts(db)


def _facts(db: sqlite3.Connection) -> dict:
    records, highest = db.execute("SELECT COUNT(*), MAX(rev) FROM versions").fetchone()
    tokens = db.execute("SELECT name, token_hash FROM phones"
                        " WHERE token_hash IS NOT NULL AND revoked IS NOT 1 ORDER BY name").fetchall()
    return {"server": server_id(db), "counter": last_rev(db), "records": records, "highest_rev": highest or 0,
            "tokens": dict(tokens)}


def read_every_record(path) -> None:
    """Reads every version the way a sync does. Raises ValueError for one that can't be read."""
    with closing(_open_existing(path)) as db:
        for table, record_id in db.execute("SELECT DISTINCT tbl, id FROM versions").fetchall():
            versions(db, table, record_id)
        totals(db)


def copy_database(source, target) -> None:
    """A whole copy with SQLite's online backup, also of what is only in the -wal file. The server may go on."""
    with closing(_open_existing(source)) as db, closing(sqlite3.connect(target, autocommit=True)) as copy:
        db.backup(copy)
        # The copy is one file that stands for itself: reading it later makes no -wal file beside it.
        copy.execute("PRAGMA journal_mode = DELETE").fetchone()


def wait_for_writers(path) -> None:
    """Returns once no request is being saved in the database."""
    with closing(_open_existing(path, "rw")) as db:
        db.execute("BEGIN IMMEDIATE")  # waits up to 5 seconds for the write lock
        db.execute("ROLLBACK")


def adjust_restored(path, server: str, counter: int, tokens: dict) -> None:
    """For `restore`, on a copy that nobody else has open: the server id, the rev counter and the phones.
    A phone keeps its token only if `tokens`, from the database being replaced, holds the same one.
    """
    with closing(_open_existing(path, "rw")) as db, request(db):
        db.execute("UPDATE meta SET value = ? WHERE key = 'server'", (server,))
        _set_last_rev(db, counter)
        for phone in phones(db):
            if phone["token_hash"] != tokens.get(phone["name"]):
                revoke_phone(db, phone["name"])


def _prepare(db: sqlite3.Connection, path) -> None:
    # Everything is checked before anything is written to the file.
    _check_sound(db)
    version = _user_version(db)
    if version > len(STEPS):
        raise NewerDatabase(f"the database is at step {version}, this program knows {len(STEPS)}")
    if version == 0 and db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table'").fetchone():
        raise ForeignDatabase("the database belongs to another program")
    # WAL with FULL: a commit returns only when the data is on disk.
    db.execute("PRAGMA journal_mode = WAL").fetchone()
    db.execute("PRAGMA synchronous = FULL")
    if version == len(STEPS):
        return
    if version > 0:
        _copy_before_step(db, path, version + 1)
    _run_steps(db)


def _check_sound(db: sqlite3.Connection) -> None:
    """Reads the whole file, also that every index agrees with its table."""
    # The error says nothing of what SQLite found, so that no data gets into a log.
    message = "the database file is damaged: restore it from a backup"
    try:
        found = db.execute("PRAGMA integrity_check").fetchall()
    except sqlite3.OperationalError:  # for instance locked or unreadable, which is not damage
        raise
    except sqlite3.DatabaseError:
        raise DamagedDatabase(message) from None
    if found != [("ok",)]:
        raise DamagedDatabase(message)


def _copy_before_step(db: sqlite3.Connection, path, step: int) -> None:
    """Copies the database to `<path>.before-step-<step>`. That name only ever holds a complete copy."""
    # One name per step, so a server that fails and restarts again and again does not fill the disk.
    name = f"{path}.before-step-{step}"
    temporary = f"{name}.tmp"
    # What an interrupted start left behind, also SQLite's own files, which it would apply to the new copy.
    for leftover in (temporary, f"{temporary}-journal", f"{temporary}-wal", f"{name}-journal", f"{name}-wal"):
        Path(leftover).unlink(missing_ok=True)
    with closing(sqlite3.connect(temporary)) as copy:
        db.backup(copy)
    with open(temporary, "rb+") as file:
        os.fsync(file.fileno())  # on disk before it gets its name
    os.replace(temporary, name)


def _run_steps(db: sqlite3.Connection) -> None:
    with request(db):  # all missing steps or none
        for step in STEPS[_user_version(db):]:
            for statement in step:
                db.execute(statement)
        db.execute(f"PRAGMA user_version = {len(STEPS)}")  # PRAGMA takes no parameters
        db.execute("INSERT OR IGNORE INTO meta VALUES (?, ?)", ("server", str(uuid.uuid4())))
        db.execute("INSERT OR IGNORE INTO meta VALUES (?, ?)", ("rev", "0"))


def _user_version(db: sqlite3.Connection) -> int:
    return db.execute("PRAGMA user_version").fetchone()[0]


@contextmanager
def request(db: sqlite3.Connection) -> Iterator[None]:
    """One transaction (BEGIN IMMEDIATE): committed at the end, rolled back on any error."""
    # IMMEDIATE takes the write lock now, so nobody else writes between our reading and our writing.
    db.execute("BEGIN IMMEDIATE")
    try:
        yield
        db.execute("COMMIT")
    except BaseException:
        if db.in_transaction:  # SQLite has already rolled back after some errors
            db.execute("ROLLBACK")
        raise


def server_id(db: sqlite3.Connection) -> str:
    """The random id this database got when it was made."""
    return _meta(db, "server")


def _meta(db: sqlite3.Connection, key: str) -> str:
    return db.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()[0]


def last_rev(db: sqlite3.Connection) -> int:
    return int(_meta(db, "rev"))


def _set_last_rev(db: sqlite3.Connection, rev: int) -> None:
    db.execute("UPDATE meta SET value = ? WHERE key = ?", (str(rev), "rev"))


def size_bytes(db: sqlite3.Connection) -> int:
    """The size of the database, the number compared with MAX_DB_BYTES."""
    pages = db.execute("PRAGMA page_count").fetchone()[0]
    return pages * db.execute("PRAGMA page_size").fetchone()[0]


def phones(db: sqlite3.Connection) -> list[dict]:
    """The rows of `phones`, one per name that was ever added, by name."""
    cursor = db.cursor()
    cursor.row_factory = sqlite3.Row
    return [dict(row) for row in cursor.execute("SELECT * FROM phones ORDER BY name")]


def set_code(db: sqlite3.Connection, name: str, code_hash: str, code_until: int) -> None:
    """A new setup code for a name, in place of its old one. A token the name already has stays."""
    db.execute("INSERT INTO phones (name, code_hash, code_until, tries) VALUES (?, ?, ?, 0)"
               " ON CONFLICT (name) DO UPDATE"
               " SET code_hash = excluded.code_hash, code_until = excluded.code_until, tries = 0",
               (name, code_hash, code_until))


def count_try(db: sqlite3.Connection, phone: int, limit: int) -> None:
    """One failed try against the phone's setup code. At `limit` the code is void."""
    db.execute("UPDATE phones SET tries = tries + 1 WHERE id = ?", (phone,))
    db.execute("UPDATE phones SET code_hash = NULL, code_until = NULL WHERE id = ? AND tries >= ?", (phone, limit))


def connect_phone(db: sqlite3.Connection, phone: int, device_id: str, token_hash: str) -> None:
    """Gives the phone its token and uses its code up."""
    # A device id belongs to one name. Only a revoked name can still have it here.
    db.execute("UPDATE phones SET device_id = NULL WHERE device_id = ?", (device_id,))
    db.execute("UPDATE phones SET device_id = ?, token_hash = ?, code_hash = NULL, code_until = NULL, revoked = 0"
               " WHERE id = ?", (device_id, token_hash, phone))


def revoke_phone(db: sqlite3.Connection, name: str) -> bool:
    """Takes the phone's token and code away. False if the name was never added."""
    cursor = db.execute("UPDATE phones SET token_hash = NULL, code_hash = NULL, code_until = NULL, revoked = 1"
                        " WHERE name = ?", (name,))
    return cursor.rowcount == 1


def note_seen(db: sqlite3.Connection, phone: int, app_version: str, now_ms: int) -> None:
    """The app and the time of the phone's last accepted request."""
    db.execute("UPDATE phones SET last_app = ?, last_seen = ? WHERE id = ?", (app_version, now_ms, phone))


def accept_request(db: sqlite3.Connection, phone_no: str, phone: int, request_ids: list[str]) -> bool:
    """Section 3.3. True saves request_ids[-1] for phone_no. False means "new-number" and saves nothing."""
    row = db.execute("SELECT phone, last_request FROM numbers WHERE phone_no = ?", (phone_no,)).fetchone()
    if row is not None:
        owner, last_accepted = row
        if owner != phone or last_accepted not in request_ids:
            return False
    db.execute("INSERT INTO numbers VALUES (?, ?, ?)"
               " ON CONFLICT (phone_no) DO UPDATE SET last_request = excluded.last_request",
               (phone_no, phone, request_ids[-1]))
    return True


def has_lost_changes(db: sqlite3.Connection, seen: int) -> bool:
    """Section 5.3: seen is not 0 and no version has that rev. Then the rev counter is raised to seen."""
    # Checked first: a huge number would become the rev counter, and no version could be added after it.
    if type(seen) is not int or not 0 <= seen <= LAST_TIME:
        raise ValueError("seen is not a rev")
    if seen == 0 or db.execute("SELECT 1 FROM versions WHERE rev = ?", (seen,)).fetchone():
        return False
    # So that no rev is used twice, even if the server's clock is behind.
    _set_last_rev(db, max(seen, last_rev(db)))
    return True


def versions(db: sqlite3.Connection, table: str, record_id: str) -> list[dict]:
    """All versions of one record, oldest first: rev, record, phone_no, seq, base, was, beat, dropped, phone."""
    rows = db.execute("SELECT rev, body, phone_no, seq, base, was, beat, dropped, phone FROM versions"
                      " WHERE tbl = ? AND id = ? ORDER BY rev", (table, record_id))
    return [{"rev": rev, "record": json.loads(body), "phone_no": phone_no, "seq": seq, "base": base, "was": was,
             "beat": beat, "dropped": dropped, "phone": phone}
            for rev, body, phone_no, seq, base, was, beat, dropped, phone in rows]


def add_version(db: sqlite3.Connection, table: str, record_id: str, record: dict, phone_no: str, seq: int,
                base: int | None, phone: int, now_ms: int, was: int | None = None, beat: int | None = None,
                dropped: int = 0) -> int:
    """Adds one row and returns its rev: the larger of the last rev + 1 and now_ms."""
    rev = max(last_rev(db) + 1, now_ms)
    db.execute("INSERT INTO versions (rev, tbl, id, body, phone_no, seq, base, was, beat, dropped, phone, at)"
               " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
               (rev, table, record_id, to_json(record), phone_no, seq, base, was, beat, dropped, phone, now_ms))
    _set_last_rev(db, rev)
    return rev


def push(db: sqlite3.Connection, items: list[dict], phone_no: str, phone: int, now_ms: int) -> list[dict]:
    """Checks, decides and stores the items one after the other. One result per item, in the same order:
    {"table", "id", "outcome", "rev", "seq", and only where they apply "code", "record", "lost"} (section 2).

    The caller has checked the shape of each item (table, offer); `base`, `seq` and the record are checked here.
    """
    return [_push_one(db, item, phone_no, phone, now_ms) for item in items]


def _push_one(db: sqlite3.Connection, item: dict, phone_no: str, phone: int, now_ms: int) -> dict:
    table, record = item["table"], item["record"]
    record_id = sent_id(table, record)

    numbers_are_good = is_count(item["seq"]) and (item["base"] is None or is_count(item["base"]))
    code = check_record(table, record) if numbers_are_good else "bad-record"
    if code is not None:
        return _refused(db, table, record_id, phone_no, code)

    history = versions(db, table, record_id)
    answer = decide(item, history, phone_no, phone)
    if answer["code"] is not None:
        return _refused(db, table, record_id, phone_no, answer["code"])
    add = answer["add"]
    # Only adding is refused when full: "same" and "kept" are still answered.
    if add is not None and _is_full(db, table, record_id, is_new=not history):
        return _refused(db, table, record_id, phone_no, "full")

    if add is None:
        rev, newest = history[-1]["rev"], history[-1]["record"]
    else:
        newest = add["record"]
        rev = add_version(db, table, record_id, newest, phone_no, item["seq"], item["base"], phone, now_ms,
                          was=add["was"], beat=add["beat"], dropped=add["dropped"])

    result = {"table": table, "id": record_id, "outcome": answer["outcome"], "rev": rev,
              "seq": _highest_seq(db, table, record_id, phone_no)}
    if not equal(newest, record):
        result["record"] = newest
    if answer["lost"] is not None:
        result["lost"] = answer["lost"]
    return result


def is_count(value: object) -> bool:
    # `type(...) is int`: in Python True is an int, and 1.0 == 1.
    return type(value) is int and 0 <= value <= MAX_COUNT


def sent_id(table: str, record: object) -> str | None:
    """The id to answer with, also for a record that is refused. None if there is none that can be sent back."""
    if not isinstance(record, dict):
        return None
    record_id = record.get("key" if table == "sharedSettings" else "id")
    if not isinstance(record_id, str):
        return None
    try:
        record_id.encode()
    except UnicodeEncodeError:  # half of a character: it could not be put into the reply
        return None
    return record_id


def _refused(db: sqlite3.Connection, table: str, record_id: str | None, phone_no: str, code: str) -> dict:
    return {"table": table, "id": record_id, "outcome": "refused", "rev": None,
            "seq": _highest_seq(db, table, record_id, phone_no), "code": code}


def _highest_seq(db: sqlite3.Connection, table: str, record_id: str | None, phone_no: str) -> int:
    """The highest edit number stored for this record under this phone number, or 0."""
    sql = "SELECT MAX(seq) FROM versions WHERE tbl = ? AND id = ? AND phone_no = ?"
    return db.execute(sql, (table, record_id, phone_no)).fetchone()[0] or 0


def _is_full(db: sqlite3.Connection, table: str, record_id: str, is_new: bool) -> bool:
    if size_bytes(db) >= MAX_DB_BYTES:
        return True
    if not is_new:
        return False
    # The `pair:` records are settings with a cap of their own.
    is_pair = record_id.startswith("pair:")
    compare = "=" if is_pair else "!="  # count the pair records, or all the others
    sql = f"SELECT COUNT(DISTINCT id) FROM versions WHERE tbl = ? AND substr(id, 1, 5) {compare} 'pair:'"
    count = db.execute(sql, (table,)).fetchone()[0]
    return count >= MAX_IDS["pair" if is_pair else table]


def beaten(db: sqlite3.Connection, phone: int, since: int) -> list[dict]:
    """Section 4.1: {"table", "id", "rev", "record"} of each version this phone's edits newer than since replaced."""
    return beaten_page(db, phone, since)[0]


def beaten_page(db: sqlite3.Connection, phone: int, since: int, max_bytes: int = NO_CUT) -> tuple[list[dict], int]:
    """(The oldest of `beaten` that fit into max_bytes of JSON, cut).

    `cut` is NO_CUT if they all fit. Otherwise it is the rev just before the first one left out: the phone's
    `since` must not pass it, or that one would never be told.
    """
    # By phone, not phone number, so a new number loses no notice.
    rows = db.execute("SELECT new.rev, old.tbl, old.id, old.rev, old.body FROM versions AS new"
                      " JOIN versions AS old ON old.rev = new.beat"
                      " WHERE new.phone = ? AND new.rev > ? AND new.beat IS NOT NULL ORDER BY new.rev",
                      (phone, since))
    told, size = [], 0
    for new_rev, table, record_id, rev, body in rows:
        entry = {"table": table, "id": record_id, "rev": rev, "record": json.loads(body)}
        size += len(to_json(entry).encode()) + 1  # the comma
        if size > max_bytes:
            return told, new_rev - 1
        told.append(entry)
    return told, NO_CUT


def changes(db: sqlite3.Connection, since: int, schema_version: int, limit: int = 500, cut: int = NO_CUT) -> dict:
    """{"records": [{"table", "rev", "record"}], "since", "more", "stop": None or "update-app"} (section 2).

    `cut` is from beaten_page: no record above it is fetched.
    """
    # One row more than the page holds tells whether there are more.
    rows = db.execute("SELECT tbl, rev, body FROM versions AS v WHERE rev > ? AND rev <= ?"
                      " AND rev = (SELECT MAX(rev) FROM versions WHERE tbl = v.tbl AND id = v.id)"
                      " ORDER BY rev LIMIT ?", (since, cut, limit + 1)).fetchall()
    records, more, stop = [], len(rows) > limit, None
    for table, rev, body in rows[:limit]:
        record = json.loads(body)
        if record["schemaVersion"] > schema_version:
            # Stop before it, so that the app gets it after its update.
            more, stop = False, "update-app"
            break
        records.append({"table": table, "rev": rev, "record": record})
    if records:
        since = records[-1]["rev"]
    # `beaten` was cut and every record up to there is here: the phone moves on to the cut and asks again.
    if cut < NO_CUT and not more and stop is None:
        since, more = cut, True
    return {"records": records, "since": since, "more": more, "stop": stop}


def totals(db: sqlite3.Connection) -> dict:
    """Per table {"count", "sum"}: the records and the sum of (newest rev mod 2^31) (section 3.4)."""
    result = {table: {"count": 0, "sum": 0} for table in ("entries", "places", "sharedSettings")}
    rows = db.execute("SELECT tbl, COUNT(*), SUM(newest % ?)"
                      " FROM (SELECT tbl, MAX(rev) AS newest FROM versions GROUP BY tbl, id)"
                      " GROUP BY tbl", (2**31,))
    for table, count, total in rows:
        result[table] = {"count": count, "sum": total}
    return result
