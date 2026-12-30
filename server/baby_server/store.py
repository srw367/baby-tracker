# Author: Sam Reed-Weidner
# Written: December 29, 2026
#
# Purpose: SQLite storage (docs/design/sync-and-server.md sections 5.3 and 7). The only file with SQL.
#
# Modified:
#   SRW 12/30/26 - Rebuilt with the classes Store and DatabaseFile, the SQL unchanged
#   SRW 12/30/26 - DatabaseFile returns the dataclass Facts
#   SRW 12/30/26 - beaten tells every phone, and leaves out versions replaced by the same values
#   SRW 12/30/26 - Logs table steps, a file it refuses and a full database

from __future__ import annotations

import json
import os
import re
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import closing, contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import ClassVar

from .applog import AppLog
from .decide import Addition, Item, RecordCheck, Rules, Version, equal, same_values, to_json


class NewerDatabase(Exception):
    """ The database was written by a newer program. """


class DamagedDatabase(Exception):
    """ The file is not a sound database. """


class ForeignDatabase(Exception):
    """ The database has tables that this program did not make. """


@dataclass(frozen=True)
class Phone:
    """ One row of `phones`: a name that was added, connected or not. """

    id: int
    name: str
    device_id: str | None
    token_hash: str | None  # None while the phone is not connected
    code_hash: str | None  # None without a setup code
    code_until: int | None  # ms, UTC
    tries: int | None  # wrong tries against the setup code
    last_app: str | None  # the app version of its last accepted request
    last_seen: int | None  # ms, UTC
    revoked: int | None  # 1 if it was cut off


@dataclass(frozen=True)
class Page:
    """ What a phone fetches in one reply. """

    records: list[dict]  # {"table", "rev", "record"} each, as they are sent
    since: int  # the rev from which the phone asks next time
    more: bool  # whether it should ask again at once
    stop: str | None = None  # why it gets no more: "update-app" or "lost-changes"


@dataclass(frozen=True)
class Facts:
    """ What `backup` and `restore` compare of one database. Where only the versions were counted, the server,
        the counter and the tokens are not read.
    """

    records: int  # versions
    highest_rev: int  # 0 without one
    server: str | None = None  # the server id
    counter: int | None = None  # the rev counter
    tokens: dict[str, str] = field(default_factory=dict)  # phone name -> hash of its token, connected phones only

    def holds_less(self, other: Facts) -> bool:
        """ Whether this has fewer records or a lower highest rev. The server only ever adds, so it shouldn't.

            :param other: What it is compared with
            :return less: True if it does
        """
        return self.records < other.records or self.highest_rev < other.highest_rev

    def status_counts(self) -> dict[str, int]:
        """ Give the counts as the backup's status file holds them.

            :return counts: {"records", "highestRev"}
        """
        return {"records": self.records, "highestRev": self.highest_rev}

    @classmethod
    def from_status(cls, status: dict[str, object], server: str | None) -> Facts | None:
        """ Read the counts from the backup's status file.

            :param status: What the file holds
            :param server: Whose counts are wanted
            :return facts: The counts, or None if the file has none of this server
        """
        records, highest = status.get("records"), status.get("highestRev")
        if status.get("server") == server and type(records) is int and type(highest) is int:
            return cls(records, highest, server)
        return None

    def to_note(self) -> dict[str, object]:
        """ Give the facts as the note of a restore holds them.

            :return note: {"server", "counter", "records", "highest_rev", "tokens"}
        """
        return {"server": self.server, "counter": self.counter, "records": self.records,
                "highest_rev": self.highest_rev, "tokens": self.tokens}

    @classmethod
    def from_note(cls, note: dict[str, object]) -> Facts:
        """ Read what `to_note` wrote, in this release or another: unknown keys are left out.

            :param note: The object
            :return facts: The facts
        """
        return cls(records=note.get("records", 0), highest_rev=note.get("highest_rev", 0), server=note.get("server"),
                   counter=note.get("counter"), tokens=note.get("tokens", {}))


class Store:
    """ The open database.

        Everything a request does runs inside `with store.request():`, so it is saved whole or not at all.
    """

    MAX_DB_BYTES: ClassVar[int] = 200_000_000  # at this size nothing more is stored (code "full")
    MAX_IDS: ClassVar[dict[str, int]] = {  # new ids (code "full")
        "entries": 60_000, "places": 1_000, "sharedSettings": 1_000, "pair": 5_000}
    NO_CUT: ClassVar[int] = 2**53 - 1  # above every rev: `beaten` was not cut short

    # Table steps, each a tuple of SQL statements; PRAGMA user_version counts them.
    # A step that has shipped is never edited, not even its spaces: `check` compares the text with the one in the file.
    # A change to the tables is a new step at the end.
    STEPS: ClassVar[tuple[tuple[str, ...], ...]] = (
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
    )

    # ---- opening ----

    def __init__(self, path: Path | str, as_it_is: str | None = None) -> None:
        """ Open or create the database, check it and run missing table steps, after a copy of a file that has data.

            :param path: The database file, or ":memory:"
            :param as_it_is: "ro" or "rw" only connects to a file that is there, to read it or also to write.
                Then nothing is checked, made or changed. For DatabaseFile
        """
        self.path = path
        # autocommit: transactions start and end only where request() says so.
        if as_it_is:
            uri = f"{Path(path).resolve().as_uri()}?mode={as_it_is}"
            self.connection = sqlite3.connect(uri, uri=True, autocommit=True)
            return
        self.connection = sqlite3.connect(path, autocommit=True)
        try:
            self._prepare()
        except BaseException:
            self.close()
            raise

    def close(self) -> None:
        """ Let go of the file. """
        self.connection.close()

    def check_sound(self) -> None:
        """ Read the whole file, also that every index agrees with its table. DamagedDatabase if anything is wrong. """
        # The error says nothing of what SQLite found, so that no data gets into a log.
        message = "the database file is damaged: restore it from a backup"
        try:
            found = self.connection.execute("PRAGMA integrity_check").fetchall()
        except sqlite3.OperationalError:  # for instance locked or unreadable, which is not damage
            raise
        except sqlite3.DatabaseError:
            found = None
        if found != [("ok",)]:
            AppLog.warning("the database file is damaged")
            raise DamagedDatabase(message)

    def steps_done(self) -> int:
        """ Read how many table steps the file has had.

            :return count: The number, 0 for a file without our tables
        """
        return self.connection.execute("PRAGMA user_version").fetchone()[0]

    def known_steps_done(self) -> int:
        """ Read how many table steps the file has had. NewerDatabase if this program has fewer.

            :return count: The number, 0 for a file without our tables
        """
        count = self.steps_done()
        if count > len(self.STEPS):
            AppLog.warning(f"the database is from a newer program, step={count}")
            raise NewerDatabase(f"the database is at step {count}, this program knows {len(self.STEPS)}")
        return count

    def _prepare(self) -> None:
        """ Check the file and bring its tables up to date. """
        # Everything is checked before anything is written to the file.
        self.check_sound()
        done = self.known_steps_done()
        if done == 0 and self.connection.execute("SELECT 1 FROM sqlite_master WHERE type = 'table'").fetchone():
            AppLog.warning("the database belongs to another program")
            raise ForeignDatabase("the database belongs to another program")
        # WAL with FULL: a commit returns only when the data is on disk.
        self.connection.execute("PRAGMA journal_mode = WAL").fetchone()
        self.connection.execute("PRAGMA synchronous = FULL")
        if done == len(self.STEPS):
            return
        if done > 0:
            self._copy_before_step(done + 1)
        self._run_steps()

    def _copy_before_step(self, step: int) -> None:
        """ Copy the database to `<path>.before-step-<step>`. That name only ever holds a complete copy.

            :param step: The number of the step that comes next
        """
        # One name per step, so a server that fails and restarts again and again does not fill the disk.
        name = f"{self.path}.before-step-{step}"
        temporary = f"{name}.tmp"
        # What an interrupted start left behind, also SQLite's own files, which it would apply to the new copy.
        for leftover in (temporary, f"{temporary}-journal", f"{temporary}-wal", f"{name}-journal", f"{name}-wal"):
            Path(leftover).unlink(missing_ok=True)
        AppLog.info(f"copying the database before table step {step}")
        with closing(sqlite3.connect(temporary)) as copy:
            self.connection.backup(copy)
        with open(temporary, "rb+") as file:
            os.fsync(file.fileno())  # on disk before it gets its name
        os.replace(temporary, name)

    def _run_steps(self) -> None:
        """ Run the missing table steps, all of them or none. """
        with self.request():
            done = self.steps_done()
            for number, step in enumerate(self.STEPS[done:], done + 1):
                AppLog.info(f"running table step {number}")
                for statement in step:
                    self.connection.execute(statement)
            self.connection.execute(f"PRAGMA user_version = {len(self.STEPS)}")  # PRAGMA takes no parameters
            self.connection.execute("INSERT OR IGNORE INTO meta VALUES (?, ?)", ("server", str(uuid.uuid4())))
            self.connection.execute("INSERT OR IGNORE INTO meta VALUES (?, ?)", ("rev", "0"))

    # ---- one request ----

    @contextmanager
    def request(self) -> Iterator[None]:
        """ One transaction (BEGIN IMMEDIATE): committed at the end, rolled back on any error. """
        # IMMEDIATE takes the write lock now, so nobody else writes between our reading and our writing.
        self.connection.execute("BEGIN IMMEDIATE")
        try:
            yield
            self.connection.execute("COMMIT")
        except BaseException:
            if self.connection.in_transaction:  # SQLite has already rolled back after some errors
                self.connection.execute("ROLLBACK")
            raise

    def accept_request(self, phone_no: str, phone: int, request_ids: list[str]) -> bool:
        """ Check that the phone is not an older copy of itself (section 3.3), and save its last request id.

            :param phone_no: The number the phone sends under
            :param phone: The phone
            :param request_ids: Its latest request ids, this request's last
            :return accepted: False means "new-number", and nothing is saved
        """
        row = self.connection.execute("SELECT phone, last_request FROM numbers WHERE phone_no = ?",
                                      (phone_no,)).fetchone()
        if row is not None:
            owner, last_accepted = row
            if owner != phone or last_accepted not in request_ids:
                return False
        self.connection.execute("INSERT INTO numbers VALUES (?, ?, ?)"
                                " ON CONFLICT (phone_no) DO UPDATE SET last_request = excluded.last_request",
                                (phone_no, phone, request_ids[-1]))
        return True

    # ---- the server's id, the rev counter and the size ----

    def server_id(self) -> str:
        """ Read the random id this database got when it was made.

            :return server_id: The id
        """
        return self._meta("server")

    def last_rev(self) -> int:
        """ Read the rev counter.

            :return rev: The last rev that was given out
        """
        return int(self._meta("rev"))

    def set_last_rev(self, rev: int) -> None:
        """ Set the rev counter.

            :param rev: The last rev that counts as given out
        """
        self.connection.execute("UPDATE meta SET value = ? WHERE key = ?", (str(rev), "rev"))

    def _meta(self, key: str) -> str:
        """ Read one value of `meta`.

            :param key: "server" or "rev"
            :return value: Its text
        """
        return self.connection.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()[0]

    def has_lost_changes(self, seen: int) -> bool:
        """ Whether the server lost a version that a phone has (section 5.3). Then the rev counter is raised to it.

            :param seen: The highest rev the phone was ever given, 0 if none
            :return lost: True if it is not 0 and no version has that rev
        """
        # Checked first: a huge number would become the rev counter, and no version could be added after it.
        if type(seen) is not int or not 0 <= seen <= RecordCheck.LAST_TIME:
            raise ValueError("seen is not a rev")
        if seen == 0 or self.connection.execute("SELECT 1 FROM versions WHERE rev = ?", (seen,)).fetchone():
            return False
        # So that no rev is used twice, even if the server's clock is behind.
        self.set_last_rev(max(seen, self.last_rev()))
        return True

    def size_bytes(self) -> int:
        """ Work out the size of the database.

            :return size: The number compared with MAX_DB_BYTES
        """
        pages = self.connection.execute("PRAGMA page_count").fetchone()[0]
        return pages * self.connection.execute("PRAGMA page_size").fetchone()[0]

    # ---- phones ----

    def phones(self) -> list[Phone]:
        """ Read the phones.

            :return phones: One per name that was ever added, by name
        """
        rows = self.connection.execute("SELECT id, name, device_id, token_hash, code_hash, code_until, tries,"
                                       " last_app, last_seen, revoked FROM phones ORDER BY name")
        return [Phone(*row) for row in rows]

    def set_code(self, name: str, code_hash: str, code_until: int) -> None:
        """ Save a new setup code for a name, in place of its old one. A token the name already has stays.

            :param name: The phone's name
            :param code_hash: The hash of the code
            :param code_until: When the code ends (ms, UTC)
        """
        self.connection.execute("INSERT INTO phones (name, code_hash, code_until, tries) VALUES (?, ?, ?, 0)"
                                " ON CONFLICT (name) DO UPDATE"
                                " SET code_hash = excluded.code_hash, code_until = excluded.code_until, tries = 0",
                                (name, code_hash, code_until))

    def count_try(self, phone: int, limit: int) -> None:
        """ Count one failed try against the phone's setup code.

            :param phone: The phone
            :param limit: At this many tries the code is void
        """
        self.connection.execute("UPDATE phones SET tries = tries + 1 WHERE id = ?", (phone,))
        self.connection.execute("UPDATE phones SET code_hash = NULL, code_until = NULL WHERE id = ? AND tries >= ?",
                                (phone, limit))

    def connect_phone(self, phone: int, device_id: str, token_hash: str) -> None:
        """ Give the phone its token and use its code up.

            :param phone: The phone
            :param device_id: The id it writes its records under
            :param token_hash: The hash of the token
        """
        # A device id belongs to one name. Only a revoked name can still have it here.
        self.connection.execute("UPDATE phones SET device_id = NULL WHERE device_id = ?", (device_id,))
        self.connection.execute("UPDATE phones SET device_id = ?, token_hash = ?, code_hash = NULL, code_until = NULL,"
                                " revoked = 0 WHERE id = ?", (device_id, token_hash, phone))

    def revoke_phone(self, name: str) -> bool:
        """ Take the phone's token and code away.

            :param name: The phone's name
            :return found: False if the name was never added
        """
        cursor = self.connection.execute("UPDATE phones SET token_hash = NULL, code_hash = NULL, code_until = NULL,"
                                         " revoked = 1 WHERE name = ?", (name,))
        return cursor.rowcount == 1

    def note_seen(self, phone: int, app_version: str, now_ms: int) -> None:
        """ Save the app and the time of the phone's last accepted request.

            :param phone: The phone
            :param app_version: The version of its app
            :param now_ms: The server's time (ms, UTC)
        """
        self.connection.execute("UPDATE phones SET last_app = ?, last_seen = ? WHERE id = ?",
                                (app_version, now_ms, phone))

    # ---- storing what a phone sends ----

    def push(self, items: list[Item], phone_no: str, phone: int, now_ms: int) -> list[dict]:
        """ Check, decide and store the items one after the other.

            The caller has checked the table and `offer` of each item; `base`, `seq` and the record are checked here.

            :param items: The items
            :param phone_no: The number the phone sends under
            :param phone: The phone
            :param now_ms: The server's time (ms, UTC)
            :return results: One per item, in the same order, as they are sent (section 2): {"table", "id", "outcome",
                "rev", "seq", and only where they apply "code", "record", "lost"}
        """
        results = [self._push_one(item, phone_no, phone, now_ms) for item in items]
        if any(result.get("code") == "full" for result in results):  # once, not for every record
            AppLog.warning("the database is full: not everything that was sent is stored")
        return results

    def _push_one(self, item: Item, phone_no: str, phone: int, now_ms: int) -> dict:
        """ Check, decide and store one item.

            :param item: The item
            :param phone_no: The number the phone sends under
            :param phone: The phone
            :param now_ms: The server's time (ms, UTC)
            :return result: As `push` describes it
        """
        numbers_are_good = is_count(item.seq) and (item.base is None or is_count(item.base))
        code = RecordCheck().check(item.table, item.record) if numbers_are_good else "bad-record"
        if code is not None:
            return self._refused(item, phone_no, code)

        history = self.versions(item.table, item.record_id)
        decision = Rules(item, history, phone_no, phone).decide()
        if decision.code is not None:
            return self._refused(item, phone_no, decision.code)
        # Only adding is refused when full: "same" and "kept" are still answered.
        if decision.add is not None and self._is_full(item, is_new=not history):
            return self._refused(item, phone_no, "full")

        if decision.add is None:
            newest, rev = history[-1].record, history[-1].rev
        else:
            newest = decision.add.record
            rev = self.add_version(item, decision.add, phone_no, phone, now_ms)

        result = {"table": item.table, "id": item.record_id, "outcome": decision.outcome, "rev": rev,
                  "seq": self._highest_seq(item, phone_no)}
        if not equal(newest, item.record):
            result["record"] = newest
        if decision.lost is not None:
            result["lost"] = decision.lost
        return result

    def _refused(self, item: Item, phone_no: str, code: str) -> dict:
        """ Make the result of an item that is not stored.

            :param item: The item
            :param phone_no: The number the phone sends under
            :param code: Why
            :return result: As `push` describes it
        """
        return {"table": item.table, "id": item.record_id, "outcome": "refused", "rev": None,
                "seq": self._highest_seq(item, phone_no), "code": code}

    def _highest_seq(self, item: Item, phone_no: str) -> int:
        """ Find the highest edit number stored for the item's record under this phone number.

            :param item: The item
            :param phone_no: The number the phone sends under
            :return seq: The edit number, or 0
        """
        sql = "SELECT MAX(seq) FROM versions WHERE tbl = ? AND id = ? AND phone_no = ?"
        return self.connection.execute(sql, (item.table, item.record_id, phone_no)).fetchone()[0] or 0

    def _is_full(self, item: Item, is_new: bool) -> bool:
        """ Whether the item can't be added because the database or its table is full.

            :param item: The item
            :param is_new: Whether the server has no version of its record yet
            :return full: True if it can't
        """
        if self.size_bytes() >= self.MAX_DB_BYTES:
            return True
        if not is_new:
            return False
        # The `pair:` records are settings with a cap of their own.
        is_pair = item.record_id.startswith("pair:")
        compare = "=" if is_pair else "!="  # count the pair records, or all the others
        sql = f"SELECT COUNT(DISTINCT id) FROM versions WHERE tbl = ? AND substr(id, 1, 5) {compare} 'pair:'"
        count = self.connection.execute(sql, (item.table,)).fetchone()[0]
        return count >= self.MAX_IDS["pair" if is_pair else item.table]

    def add_version(self, item: Item, add: Addition, phone_no: str, phone: int, now_ms: int) -> int:
        """ Add one row.

            :param item: The item it comes from: its table, id, `seq` and `base`
            :param add: What is stored
            :param phone_no: The number the phone sends under
            :param phone: The phone
            :param now_ms: The server's time (ms, UTC)
            :return rev: Its rev, the larger of the last rev + 1 and now_ms
        """
        rev = max(self.last_rev() + 1, now_ms)
        self.connection.execute(
            "INSERT INTO versions (rev, tbl, id, body, phone_no, seq, base, was, beat, dropped, phone, at)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (rev, item.table, item.record_id, to_json(add.record), phone_no, item.seq, item.base,
             add.was, add.beat, add.dropped, phone, now_ms))
        self.set_last_rev(rev)
        return rev

    # ---- reading what a phone is sent ----

    def versions(self, table: str, record_id: str) -> list[Version]:
        """ Read all versions of one record.

            :param table: Its table
            :param record_id: Its id or key
            :return versions: The versions, oldest first
        """
        rows = self.connection.execute(
            "SELECT rev, body, phone_no, seq, base, was, beat, dropped, phone FROM versions"
            " WHERE tbl = ? AND id = ? ORDER BY rev", (table, record_id))
        return [Version(rev, json.loads(body), *others) for rev, body, *others in rows]

    def beaten(self, since: int, max_bytes: int = NO_CUT) -> tuple[list[dict], int]:
        """ Read the versions that edits newer than `since` replaced, for every phone alike (sections 4.1 and 4.5).

            A version that was replaced by the same values is left out.

            :param since: The rev up to which the asking phone was told
            :param max_bytes: How much JSON they may be together; the oldest come first
            :return told: {"table", "id", "rev", "record"} of each, as they are sent
            :return cut: NO_CUT if they all fit. Otherwise the rev just before the first one that did not fit: the
                phone's `since` must not pass it, or that one would never be told
        """
        rows = self.connection.execute(
            "SELECT new.rev, new.body, old.tbl, old.id, old.rev, old.body FROM versions AS new"
            " JOIN versions AS old ON old.rev = new.beat"
            " WHERE new.rev > ? AND new.beat IS NOT NULL ORDER BY new.rev", (since,))
        told, size = [], 0
        for new_rev, new_body, table, record_id, rev, body in rows:
            record = json.loads(body)
            if same_values(json.loads(new_body), record):  # a parent would have nothing to choose between
                continue
            entry = {"table": table, "id": record_id, "rev": rev, "record": record}
            size += len(to_json(entry).encode()) + 1  # the comma
            if size > max_bytes:
                return told, new_rev - 1
            told.append(entry)
        return told, self.NO_CUT

    def changes(self, since: int, schema_version: int, limit: int = 500, cut: int = NO_CUT) -> Page:
        """ Read the newest version of each record that changed (section 2).

            :param since: The rev up to which the phone has everything
            :param schema_version: The app's data version. The page stops before a record that is newer
            :param limit: The most records in one page
            :param cut: From `beaten`: no record above it is fetched
            :return page: The records, oldest rev first
        """
        # One row more than the page holds tells whether there are more.
        rows = self.connection.execute(
            "SELECT tbl, rev, body FROM versions AS v WHERE rev > ? AND rev <= ?"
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
        if cut < self.NO_CUT and not more and stop is None:
            since, more = cut, True
        return Page(records, since, more, stop)

    def totals(self) -> dict[str, dict[str, int]]:
        """ Count the records, for the phone to compare with its own (section 3.4).

            :return totals: Per table {"count", "sum"}: the records and the sum of (newest rev mod 2^31)
        """
        result = {table: {"count": 0, "sum": 0} for table in ("entries", "places", "sharedSettings")}
        rows = self.connection.execute(
            "SELECT tbl, COUNT(*), SUM(newest % ?)"
            " FROM (SELECT tbl, MAX(rev) AS newest FROM versions GROUP BY tbl, id)"
            " GROUP BY tbl", (2**31,))
        for table, count, total in rows:
            result[table] = {"count": count, "sum": total}
        return result


@dataclass(frozen=True)
class DatabaseFile:
    """ A database file that is looked at without opening it as the server's store: a copy, or the database itself,
        which the server may have open. For backup, restore and deploy.
    """

    path: Path

    def has_tables(self) -> bool:
        """ Whether the file already has this program's tables. Only reads it.

            :return found: True if it does
        """
        with closing(Store(self.path, as_it_is="ro")) as store:
            return store.steps_done() > 0

    def check(self) -> Facts:
        """ Refuse a file that is not a sound database of exactly this program's shape. Only reads it.

            :return facts: What `facts` returns
        """
        if self.path.stat().st_size > 2 * Store.MAX_DB_BYTES:  # the server stops adding at MAX_DB_BYTES
            AppLog.warning("the database file is larger than the server ever makes it")
            raise ForeignDatabase("the file is larger than the server ever makes its database")
        with closing(Store(self.path, as_it_is="ro")) as store:
            store.check_sound()
            done = store.known_steps_done()
            # An extra trigger could undo what `restore` writes, and a missing one lets versions be changed.
            if done == 0 or _shape(store.connection) != _shape_after(Store.STEPS[:done]):
                AppLog.warning("the database's tables are not those of this program")
                raise ForeignDatabase("the file's tables are not those of this program")
            if not _is_valid_meta(dict(store.connection.execute("SELECT key, value FROM meta"))):
                AppLog.warning("the database's meta table is not valid")
                raise ForeignDatabase("the database's `meta` table is not valid")
            return self._facts(store)

    def facts(self) -> Facts:
        """ Read what `backup` and `restore` compare.

            :return facts: All of them
        """
        with closing(Store(self.path, as_it_is="ro")) as store:
            return self._facts(store)

    def _facts(self, store: Store) -> Facts:
        """ Read the facts through an open connection.

            :param store: The file, open
            :return facts: What `facts` returns
        """
        tokens = store.connection.execute("SELECT name, token_hash FROM phones"
                                          " WHERE token_hash IS NOT NULL AND revoked IS NOT 1 ORDER BY name")
        server, counter, count = store.server_id(), store.last_rev(), self._count(store)
        return Facts(count.records, count.highest_rev, server, counter, dict(tokens.fetchall()))

    def count_versions(self) -> Facts:
        """ Count the versions of a sound file, asking no more of it. For the copy on the SD card: a database that is
            not quite right still gets one.

            :return count: Only the records and the highest rev
        """
        with closing(Store(self.path, as_it_is="ro")) as store:
            store.check_sound()
            return self._count(store)

    def _count(self, store: Store) -> Facts:
        """ Count the versions through an open connection.

            :param store: The file, open
            :return count: Only the records and the highest rev
        """
        records, highest = store.connection.execute("SELECT COUNT(*), MAX(rev) FROM versions").fetchone()
        return Facts(records, highest or 0)

    def server_id(self) -> str | None:
        """ Read the server's id from a file that may lack it.

            :return server_id: The id, or None
        """
        with closing(Store(self.path, as_it_is="ro")) as store:
            row = store.connection.execute("SELECT value FROM meta WHERE key = 'server'").fetchone()
            return row[0] if row else None

    def read_every_record(self) -> None:
        """ Read every version the way a sync does. ValueError for one that can't be read. """
        with closing(Store(self.path, as_it_is="ro")) as store:
            for table, record_id in store.connection.execute("SELECT DISTINCT tbl, id FROM versions").fetchall():
                store.versions(table, record_id)
            store.totals()

    def copy_to(self, target: Path) -> None:
        """ Make a whole copy with SQLite's online backup, also of what is only in the -wal file. The server may go on.

            :param target: The file to write
        """
        with (closing(Store(self.path, as_it_is="ro")) as store,
              closing(sqlite3.connect(target, autocommit=True)) as copy):
            store.connection.backup(copy)
            # The copy is one file that stands for itself: reading it later makes no -wal file beside it.
            copy.execute("PRAGMA journal_mode = DELETE").fetchone()

    def wait_for_writers(self) -> None:
        """ Return once no request is being saved in the database. """
        with closing(Store(self.path, as_it_is="rw")) as store:
            store.connection.execute("BEGIN IMMEDIATE")  # waits up to 5 seconds for the write lock
            store.connection.execute("ROLLBACK")

    def adjust_restored(self, server: str, counter: int, tokens: dict[str, str]) -> None:
        """ Set the server id, the rev counter and the phones. For `restore`, on a copy that nobody else has open.

            :param server: The server id
            :param counter: The rev counter
            :param tokens: The hash of each connected phone's token in the database being replaced. A phone keeps its
                token only if it is the same one there
        """
        with closing(Store(self.path, as_it_is="rw")) as store, store.request():
            store.connection.execute("UPDATE meta SET value = ? WHERE key = 'server'", (server,))
            store.set_last_rev(counter)
            for phone in store.phones():
                if phone.token_hash != tokens.get(phone.name):
                    store.revoke_phone(phone.name)


def _shape(connection: sqlite3.Connection) -> list[tuple[str, str, str]]:
    """ Read every table, index, trigger and view, as it was written.

        :param connection: The open database
        :return shape: (type, name, SQL) of each
    """
    return connection.execute("SELECT type, name, sql FROM sqlite_master ORDER BY type, name").fetchall()


def _shape_after(steps: tuple[tuple[str, ...], ...]) -> list[tuple[str, str, str]]:
    """ Work out the shape a new database has after these table steps.

        :param steps: The steps
        :return shape: What `_shape` returns
    """
    with closing(sqlite3.connect(":memory:", autocommit=True)) as connection:
        for step in steps:
            for statement in step:
                connection.execute(statement)
        return _shape(connection)


def _is_valid_meta(meta: dict[str, str]) -> bool:
    """ Whether `meta` holds a server id and a rev counter, and nothing else.

        :param meta: The keys and values
        :return valid: True if it does
    """
    return (set(meta) == {"server", "rev"} and all(isinstance(value, str) for value in meta.values())
            and re.fullmatch(RecordCheck.UUID, meta["server"]) is not None
            and re.fullmatch("[0-9]{1,13}", meta["rev"]) is not None and int(meta["rev"]) <= RecordCheck.LAST_TIME)


def is_count(value: object, largest: int = 2**53 - 1) -> bool:
    """ Whether the value can be a `base`, a `seq` or a `since`.

        :param value: The value, which can be anything
        :param largest: The largest whole number the app can count to exactly
        :return good: True if it is a whole number from 0 to `largest`
    """
    # `type(...) is int`: in Python True is an int, and 1.0 == 1.
    return type(value) is int and 0 <= value <= largest
