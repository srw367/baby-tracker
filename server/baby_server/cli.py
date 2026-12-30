"""The commands run on the Pi (docs/design/sync-and-server.md sections 6 to 8). Each only calls its module.

    python -m baby_server.cli --db PATH phones add NAME      prints a setup code, valid once for 15 minutes
    python -m baby_server.cli --db PATH phones list
    python -m baby_server.cli --db PATH phones revoke NAME
    python -m baby_server.cli --db PATH check                is the database sound? changes nothing
    python -m baby_server.cli --db PATH backup --drive FOLDER [--new-drive]
    python -m baby_server.cli --db PATH restore COPY [--drive FOLDER]
    python -m baby_server.cli --db PATH restore-test --drive FOLDER
    python -m baby_server.cli --db PATH serve --app FOLDER [--version TEXT] [--port N]
    python -m baby_server.cli --db PATH deploy RELEASE --current LINK --port N

NAME is `iphone` or `android`. The code is 10 capital letters and digits. Of these commands only `phones add`
makes a database that isn't there yet, and `restore` puts one in place.

Exit status: 0 done, 1 not done, 2 the command line itself is wrong.
"""

import argparse
import os
import secrets
import sqlite3
import sys
from collections.abc import Callable
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

from . import api, backup, deploy, restore, store
from .api import clock_ms, secret_hash

NAMES = ("iphone", "android")
CODE_MS = 15 * 60 * 1000
CODE_LENGTH = 10
# Without 0, O, 1, I and L, which are easily taken for one another.
CODE_LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"


def main(argv: list[str] | None = None, now_ms: Callable[[], int] = clock_ms) -> int:
    """Runs one command. Returns the exit status."""
    # Whatever this program writes (database, copies, notes) only its own user can read.
    os.umask(0o077)
    args = _parse(argv)
    try:
        if _is_the_wrong_user(args):
            return _fail(f"Run this as the server's user (sudo -u {backup.server_name(args.db)} ...), not as root: "
                         "files made by root could not be used by the server.")
        args.run(args, now_ms)
        return 0
    except backup.Problem as problem:
        message = str(problem)
    except (store.DamagedDatabase, store.ForeignDatabase, store.NewerDatabase) as error:
        message = str(error)  # these messages name no data
    except (sqlite3.Error, OSError) as error:
        message = (f"The database could not be used ({type(error).__name__}). "
                   "Is the path right, and may this user write there?")
    # Whatever failed: while a restore is unfinished the server stays closed, and the parent must know.
    if backup.restore_unfinished(args.db):
        message += f"\n{restore.how_to_finish(args.db)}"
    return _fail(message)


def _is_the_wrong_user(args: argparse.Namespace) -> bool:
    """Root, at a database that belongs to somebody else. `deploy` needs root and takes care of this itself."""
    if args.run is _deploy or not hasattr(os, "geteuid") or os.geteuid() != 0:
        return False
    return args.db.parent.is_dir() and args.db.parent.stat().st_uid != 0


def _parse(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="baby_server.cli")
    parser.add_argument("--db", required=True, type=Path, help="the database file")
    commands = parser.add_subparsers(required=True)

    def command(group, name: str, run, help_text: str) -> argparse.ArgumentParser:
        added = group.add_parser(name, help=help_text)
        added.set_defaults(run=run)
        return added

    phones = commands.add_parser("phones", help="connect and cut off phones").add_subparsers(required=True)
    command(phones, "add", _phones_add, "print a setup code").add_argument("name", choices=NAMES)
    command(phones, "list", _phones_list, "show the phones")
    command(phones, "revoke", _phones_revoke, "cut a phone off").add_argument("name", choices=NAMES)

    command(commands, "check", _check, "is the database sound?")
    nightly = command(commands, "backup", _backup, "copy the database to the drive")
    nightly.add_argument("--drive", required=True, type=Path)
    nightly.add_argument("--new-drive", action="store_true", help="mark an empty drive as this database's")
    back = command(commands, "restore", _restore, "put a copy in place of the database")
    back.add_argument("copy", type=Path)
    back.add_argument("--drive", type=Path, help="the drive, to mark it again")
    trial = command(commands, "restore-test", _restore_test, "can the newest copy be read?")
    trial.add_argument("--drive", required=True, type=Path)

    server = command(commands, "serve", _serve, "run the server")
    server.add_argument("--app", required=True, type=Path, help="the folder with the app's files")
    server.add_argument("--version", help="default: version.txt beside the app folder")
    server.add_argument("--port", type=int, help="default: the socket that systemd holds")
    update = command(commands, "deploy", _deploy, "switch to a new release")
    update.add_argument("release", type=Path)
    update.add_argument("--current", required=True, type=Path, help="the link to the running release")
    update.add_argument("--port", required=True, type=int)
    update.add_argument("--wait", type=float, default=30, help="seconds to wait for the server")
    update.add_argument("--restart", nargs=argparse.REMAINDER, help="instead of systemctl; last on the line")
    return parser.parse_args(argv)


# The commands.

def _phones_add(args: argparse.Namespace, now_ms: Callable[[], int]) -> None:
    _refuse_during_restore(args.db)
    with closing(store.open_store(args.db)) as db:
        print(_add(db, args.name, now_ms()))


def _phones_list(args: argparse.Namespace, now_ms: Callable[[], int]) -> None:
    _refuse_during_restore(args.db)
    _need_database(args.db)
    with closing(store.open_store(args.db)) as db:
        print(_list(db, now_ms()))


def _phones_revoke(args: argparse.Namespace, now_ms: Callable[[], int]) -> None:
    _refuse_during_restore(args.db)
    _need_database(args.db)
    with closing(store.open_store(args.db)) as db:
        with store.request(db):
            found = store.revoke_phone(db, args.name)
    if not found:
        raise backup.Problem(f"{args.name} was never added.")
    print(f"{args.name} is revoked. Its token and any open setup code no longer work.")


def _check(args: argparse.Namespace, now_ms: Callable[[], int]) -> None:
    _need_database(args.db)
    facts = store.check_database(args.db)
    print(f"The database is sound ({facts['records']} versions).")


def _backup(args: argparse.Namespace, now_ms: Callable[[], int]) -> None:
    _need_database(args.db)
    print(backup.run(args.db, args.drive, now_ms(), args.new_drive))


def _restore(args: argparse.Namespace, now_ms: Callable[[], int]) -> None:
    print(restore.run(args.db, args.copy, args.drive, now_ms()))


def _restore_test(args: argparse.Namespace, now_ms: Callable[[], int]) -> None:
    print(restore.try_out(args.drive))


def _serve(args: argparse.Namespace, now_ms: Callable[[], int]) -> None:
    # Without --port, systemd must have handed over its socket, as file number 3.
    handed_over = os.environ.get("LISTEN_FDS") == "1" and os.environ.get("LISTEN_PID") == str(os.getpid())
    if args.port is None and not handed_over:
        raise backup.Problem("Without --port, serve needs the socket that systemd holds.")
    files = args.app.resolve()  # the release itself, also when `current` moves on
    if not (files / "index.html").is_file():
        raise backup.Problem(f"There is no app in {files}.")
    version = args.version or (files.parent / "version.txt").read_text(encoding="utf-8").strip()
    app = api.create_app(args.db, files, version=version, now_ms=now_ms)
    api.serve(app, port=args.port, fd=3 if args.port is None else None)


def _deploy(args: argparse.Namespace, now_ms: Callable[[], int]) -> None:
    print(deploy.run(args.db, args.release, args.current, args.port, now_ms(), args.wait, args.restart))


def _need_database(database: Path) -> None:
    # A mistyped path must not give an empty new database that looks as if the phones were gone.
    if not database.is_file():
        raise backup.Problem("There is no database at that path.")


def _refuse_during_restore(database: Path) -> None:
    # While a restore is unfinished the database may be away, and `add` would make a new empty one.
    if backup.restore_unfinished(database):
        raise backup.Problem("A restore is not finished.")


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
