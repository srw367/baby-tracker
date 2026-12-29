"""Commands run on the Pi. So far only the phones (docs/design/sync-and-server.md section 6).

    python -m baby_server.cli --db PATH phones add NAME      prints a setup code, valid once for 15 minutes
    python -m baby_server.cli --db PATH phones list
    python -m baby_server.cli --db PATH phones revoke NAME

NAME is `iphone` or `android`. The code is 10 capital letters and digits. Only `add` makes a database
that isn't there yet.
"""

import argparse
import secrets
import sqlite3
import sys
from collections.abc import Callable
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

from . import store
from .api import clock_ms, secret_hash

NAMES = ("iphone", "android")
CODE_MS = 15 * 60 * 1000
CODE_LENGTH = 10
# Without 0, O, 1, I and L, which are easily taken for one another.
CODE_LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"


def main(argv: list[str] | None = None, now_ms: Callable[[], int] = clock_ms) -> int:
    """Runs one command. Returns the exit status: 0, or another number for a name it does not know."""
    args = _parse(argv)
    # A mistyped path must not give an empty new database that looks as if the phones were gone.
    if args.command != "add" and not args.db.is_file():
        return _fail("There is no database at that path.")
    try:
        with closing(store.open_store(args.db)) as db:
            if args.command == "add":
                print(_add(db, args.name, now_ms()))
            elif args.command == "list":
                print(_list(db, now_ms()))
            else:
                with store.request(db):
                    found = store.revoke_phone(db, args.name)
                if not found:
                    return _fail(f"{args.name} was never added.")
                print(f"{args.name} is revoked. Its token and any open setup code no longer work.")
    except (store.DamagedDatabase, store.ForeignDatabase, store.NewerDatabase) as error:
        return _fail(str(error))  # these messages name no data
    except (sqlite3.Error, OSError) as error:
        return _fail(f"The database could not be used ({type(error).__name__}). "
                     "Is the path right, and may this user write there?")
    return 0


def _parse(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="baby_server.cli")
    parser.add_argument("--db", required=True, type=Path, help="the database file")
    groups = parser.add_subparsers(required=True)
    phones = groups.add_parser("phones", help="connect and cut off phones")
    commands = phones.add_subparsers(dest="command", required=True)
    commands.add_parser("add", help="print a setup code").add_argument("name", choices=NAMES)
    commands.add_parser("list", help="show the phones")
    commands.add_parser("revoke", help="cut a phone off").add_argument("name", choices=NAMES)
    return parser.parse_args(argv)


def _fail(message: str) -> int:
    print(message, file=sys.stderr)
    return 1


def _add(db: sqlite3.Connection, name: str, now: int) -> str:
    """Saves a new code for the name. The database gets only its hash; the code itself is only printed."""
    code = "".join(secrets.choice(CODE_LETTERS) for _ in range(CODE_LENGTH))
    with store.request(db):
        store.set_code(db, name, secret_hash(code), now + CODE_MS)
    return f"Setup code for {name}: {code}\nType it in Settings on that phone within 15 minutes. It works once."


def _list(db: sqlite3.Connection, now: int) -> str:
    """One line per phone. Nothing secret, not even a hash."""
    lines = []
    for phone in store.phones(db):
        state = "revoked" if phone["revoked"] else "connected" if phone["token_hash"] else "not connected"
        parts = [f"{phone['name']:8} {state}"]
        if phone["code_hash"] and now < phone["code_until"]:
            parts.append(f"setup code open until {_time(phone['code_until'])}")
        if phone["last_seen"] is not None:
            parts.append(f"last sync {_time(phone['last_seen'])} with app {phone['last_app']}")
        lines.append(", ".join(parts))
    return "\n".join(lines) or "No phones yet."


def _time(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, UTC).strftime("%Y-%m-%d %H:%M UTC")


if __name__ == "__main__":
    raise SystemExit(main())
