"""SQLite storage (docs/design/sync-and-server.md sections 5.3 and 7). The only file with SQL.

`db` is the connection from open_store. Everything a request does runs inside `with request(db):`.
"""

import sqlite3
from contextlib import AbstractContextManager

MAX_DB_BYTES = 200_000_000  # at this size nothing more is stored (code "full")
MAX_IDS = {"entries": 60_000, "places": 1_000, "sharedSettings": 1_000, "pair": 5_000}  # new ids (code "full")
STEPS: list[tuple[str, ...]] = []  # table steps, each a tuple of SQL statements; PRAGMA user_version counts them


class NewerDatabase(Exception):
    """The database was written by a newer program."""


def open_store(path) -> sqlite3.Connection:
    """Opens or creates the database and runs missing table steps, after a copy of a file that has data.

    `path` may be ":memory:".
    """
    raise NotImplementedError


def request(db: sqlite3.Connection) -> AbstractContextManager[None]:
    """One transaction (BEGIN IMMEDIATE): committed at the end, rolled back on any error."""
    raise NotImplementedError


def server_id(db: sqlite3.Connection) -> str:
    """The random id this database got when it was made."""
    raise NotImplementedError


def size_bytes(db: sqlite3.Connection) -> int:
    """The size of the database, the number compared with MAX_DB_BYTES."""
    raise NotImplementedError


def accept_request(db: sqlite3.Connection, phone_no: str, phone: int, request_ids: list[str]) -> bool:
    """Section 3.3. True saves request_ids[-1] for phone_no. False means "new-number" and saves nothing."""
    raise NotImplementedError


def has_lost_changes(db: sqlite3.Connection, seen: int) -> bool:
    """Section 5.3: seen is not 0 and no version has that rev. Then the rev counter is raised to seen."""
    raise NotImplementedError


def versions(db: sqlite3.Connection, table: str, record_id: str) -> list[dict]:
    """All versions of one record, oldest first: rev, record, phone_no, seq, base, was, beat, dropped, phone."""
    raise NotImplementedError


def add_version(db: sqlite3.Connection, table: str, record_id: str, record: dict, phone_no: str, seq: int,
                base: int | None, phone: int, now_ms: int, was: int | None = None, beat: int | None = None,
                dropped: int = 0) -> int:
    """Adds one row and returns its rev: the larger of the last rev + 1 and now_ms."""
    raise NotImplementedError


def push(db: sqlite3.Connection, items: list[dict], phone_no: str, phone: int, now_ms: int) -> list[dict]:
    """Checks, decides and stores the items one after the other. One result per item, in the same order:
    {"table", "id", "outcome", "rev", "seq", and only where they apply "code", "record", "lost"} (section 2).
    """
    raise NotImplementedError


def beaten(db: sqlite3.Connection, phone: int, since: int) -> list[dict]:
    """Section 4.1: {"table", "id", "rev", "record"} of each version this phone's edits newer than since replaced."""
    raise NotImplementedError


def changes(db: sqlite3.Connection, since: int, schema_version: int, limit: int = 500) -> dict:
    """{"records": [{"table", "rev", "record"}], "since", "more", "stop": None or "update-app"} (section 2)."""
    raise NotImplementedError


def totals(db: sqlite3.Connection) -> dict:
    """Per table {"count", "sum"}: the records and the sum of (newest rev mod 2^31) (section 3.4)."""
    raise NotImplementedError
