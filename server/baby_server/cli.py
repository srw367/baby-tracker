# Author: Sam Reed-Weidner
# Written: December 29, 2026
#
# Purpose: The commands run on the Pi (docs/design/sync-and-server.md sections 6 to 8). Each only calls its module
#
#     python -m baby_server.cli --db PATH phones add NAME      prints a setup code, valid once for 15 minutes
#     python -m baby_server.cli --db PATH phones list
#     python -m baby_server.cli --db PATH phones revoke NAME
#     python -m baby_server.cli --db PATH check                is the database sound? changes nothing
#     python -m baby_server.cli --db PATH backup --drive FOLDER [--new-drive]
#     python -m baby_server.cli --db PATH restore COPY [--drive FOLDER]
#     python -m baby_server.cli --db PATH restore-test --drive FOLDER
#     python -m baby_server.cli --db PATH serve --app FOLDER [--version TEXT] [--port N]
#     python -m baby_server.cli --db PATH deploy RELEASE --current LINK --port N
#
# NAME is `iphone` or `android`. The code is 10 capital letters and digits. Of these commands only `phones add`
# makes a database that isn't there yet, and `restore` puts one in place.
#
# Exit status: 0 done, 1 not done, 2 the command line itself is wrong.
#
# What a command answers is printed. The log (applog.py, on stderr) has the steps, and one line for a failure.
#
# Modified:
#   SRW 12/30/26 - Rebuilt with the class CommandLine, the behaviour unchanged
#   SRW 12/30/26 - Starts the log, and logs a command that failed

from __future__ import annotations

import argparse
import os
import secrets
import sqlite3
import sys
from collections.abc import Callable
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path
from typing import ClassVar

from . import backup, restore
from .api import HomeServer, clock_ms, secret_hash
from .applog import AppLog
from .deploy import Deploy
from .store import DamagedDatabase, DatabaseFile, ForeignDatabase, NewerDatabase, Store


class CommandLine:
    """ One command: what was typed, and the clock. """

    PHONE_NAMES: ClassVar[tuple[str, ...]] = ("iphone", "android")
    CODE_MS: ClassVar[int] = 15 * 60 * 1000  # how long a setup code is valid
    CODE_LENGTH: ClassVar[int] = 10
    # Without 0, O, 1, I and L, which are easily taken for one another.
    CODE_LETTERS: ClassVar[str] = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

    def __init__(self, argv: list[str] | None, now_ms: Callable[[], int]) -> None:
        """ Read the command line. It ends the program with status 2 if that is wrong.

            :param argv: The words after the program's name, or None for those it was started with
            :param now_ms: The clock (ms, UTC)
        """
        self.now_ms = now_ms
        self.args = self._parser().parse_args(argv)

    def run(self) -> int:
        """ Do the command.

            :return status: The exit status
        """
        AppLog.start()
        try:
            if self._is_the_wrong_user():
                AppLog.error(f"{self.args.command} failed: run by the wrong user")
                return self._fail(f"Run this as the server's user (sudo -u {backup.ServerName.of(self.args.db)} ...), "
                                  "not as root: files made by root could not be used by the server.")
            self.args.run()
            return 0
        except backup.Problem as problem:
            message, failure = str(problem), problem
        except (DamagedDatabase, ForeignDatabase, NewerDatabase) as error:
            message, failure = str(error), error  # these messages name no data
        except (sqlite3.Error, OSError) as error:
            message = (f"The database could not be used ({type(error).__name__}). "
                       "Is the path right, and may this user write there?")
            failure = error
        # Never the message, which may name what was typed.
        AppLog.error(f"{self.args.command} failed: {AppLog.where(failure)}")
        # Whatever failed: while a restore is unfinished the server stays closed, and the parent must know.
        if backup.restore_unfinished(self.args.db):
            message += f"\n{restore.Restore.how_to_finish(self.args.db)}"
        return self._fail(message)

    def _is_the_wrong_user(self) -> bool:
        """ Whether root is at a database that belongs to somebody else. `deploy` needs root and takes care of
            this itself.

            :return wrong: True if the command must not run
        """
        if self.args.run == self._deploy or not hasattr(os, "geteuid") or os.geteuid() != 0:
            return False
        return self.args.db.parent.is_dir() and self.args.db.parent.stat().st_uid != 0

    def _parser(self) -> argparse.ArgumentParser:
        """ Describe the commands, their words and what runs for each.

            :return parser: The parser
        """
        parser = argparse.ArgumentParser(prog="baby_server.cli")
        parser.add_argument("--db", required=True, type=Path, help="the database file")
        commands = parser.add_subparsers(required=True)

        def command(group: argparse._SubParsersAction, name: str, run: Callable[[], None],
                    help_text: str, under: str = "") -> argparse.ArgumentParser:
            """ Add one command.

                :param group: Where it belongs
                :param name: What is typed
                :param run: What does it
                :param help_text: Its line in the help
                :param under: The word before it, for the log
                :return added: Its parser, for its own words
            """
            added = group.add_parser(name, help=help_text)
            added.set_defaults(run=run, command=f"{under} {name}".strip())
            return added

        phones = commands.add_parser("phones", help="connect and cut off phones").add_subparsers(required=True)
        added = command(phones, "add", self._phones_add, "print a setup code", under="phones")
        added.add_argument("name", choices=self.PHONE_NAMES)
        command(phones, "list", self._phones_list, "show the phones", under="phones")
        revoked = command(phones, "revoke", self._phones_revoke, "cut a phone off", under="phones")
        revoked.add_argument("name", choices=self.PHONE_NAMES)

        command(commands, "check", self._check, "is the database sound?")
        nightly = command(commands, "backup", self._backup, "copy the database to the drive")
        nightly.add_argument("--drive", required=True, type=Path)
        nightly.add_argument("--new-drive", action="store_true", help="mark an empty drive as this database's")
        back = command(commands, "restore", self._restore, "put a copy in place of the database")
        back.add_argument("copy", type=Path)
        back.add_argument("--drive", type=Path, help="the drive, to mark it again")
        trial = command(commands, "restore-test", self._restore_test, "can the newest copy be read?")
        trial.add_argument("--drive", required=True, type=Path)

        server = command(commands, "serve", self._serve, "run the server")
        server.add_argument("--app", required=True, type=Path, help="the folder with the app's files")
        server.add_argument("--version", help="default: version.txt beside the app folder")
        server.add_argument("--port", type=int, help="default: the socket that systemd holds")
        update = command(commands, "deploy", self._deploy, "switch to a new release")
        update.add_argument("release", type=Path)
        update.add_argument("--current", required=True, type=Path, help="the link to the running release")
        update.add_argument("--port", required=True, type=int)
        update.add_argument("--wait", type=float, default=30, help="seconds to wait for the server")
        update.add_argument("--restart", nargs=argparse.REMAINDER, help="instead of systemctl; last on the line")
        return parser

    # ---- the commands ----

    def _phones_add(self) -> None:
        """ Save a new setup code for the name and print it. The database gets only its hash. """
        self._refuse_during_restore()
        with closing(Store(self.args.db)) as store:
            code = "".join(secrets.choice(self.CODE_LETTERS) for _ in range(self.CODE_LENGTH))
            now = self.now_ms()
            with store.request():
                store.set_code(self.args.name, secret_hash(code), now + self.CODE_MS)
            print(f"Setup code for {self.args.name}: {code}\n"
                  "Type it in Settings on that phone within 15 minutes. It works once.")

    def _phones_list(self) -> None:
        """ Print one line per phone. Nothing secret, not even a hash. """
        self._refuse_during_restore()
        self._need_database()
        with closing(Store(self.args.db)) as store:
            now = self.now_ms()
            lines = []
            for phone in store.phones():
                state = "revoked" if phone.revoked else "connected" if phone.token_hash else "not connected"
                parts = [f"{phone.name:8} {state}"]
                if phone.code_hash and now < phone.code_until:
                    parts.append(f"setup code open until {self._time(phone.code_until)}")
                if phone.last_seen is not None:
                    parts.append(f"last sync {self._time(phone.last_seen)} with app {phone.last_app}")
                lines.append(", ".join(parts))
            print("\n".join(lines) or "No phones yet.")

    def _phones_revoke(self) -> None:
        """ Cut a phone off. """
        self._refuse_during_restore()
        self._need_database()
        with closing(Store(self.args.db)) as store:
            with store.request():
                found = store.revoke_phone(self.args.name)
        if not found:
            raise backup.Problem(f"{self.args.name} was never added.")
        print(f"{self.args.name} is revoked. Its token and any open setup code no longer work.")

    def _check(self) -> None:
        """ Say whether the database is sound. """
        self._need_database()
        facts = DatabaseFile(self.args.db).check()
        print(f"The database is sound ({facts.records} versions).")

    def _backup(self) -> None:
        """ Copy the database to the drive. """
        self._need_database()
        print(backup.NightlyBackup(self.args.db, self.args.drive, self.now_ms(), self.args.new_drive).run())

    def _restore(self) -> None:
        """ Put a copy in place of the database. """
        print(restore.Restore(self.args.db, self.args.copy, self.args.drive, self.now_ms()).run())

    def _restore_test(self) -> None:
        """ Try the newest copy on the drive. """
        print(restore.try_out(self.args.drive))

    def _serve(self) -> None:
        """ Run the server until it is stopped. """
        # Without --port, systemd must have handed over its socket, as file number 3.
        handed_over = os.environ.get("LISTEN_FDS") == "1" and os.environ.get("LISTEN_PID") == str(os.getpid())
        if self.args.port is None and not handed_over:
            raise backup.Problem("Without --port, serve needs the socket that systemd holds.")
        files = self.args.app.resolve()  # the release itself, also when `current` moves on
        if not (files / "index.html").is_file():
            raise backup.Problem(f"There is no app in {files}.")
        version = self.args.version or (files.parent / "version.txt").read_text(encoding="utf-8").strip()
        server = HomeServer(self.args.db, files, version=version, now_ms=self.now_ms)
        server.serve(port=self.args.port, fd=3 if self.args.port is None else None)

    def _deploy(self) -> None:
        """ Switch to a new release. """
        print(Deploy(self.args.db, self.args.release, self.args.current, self.args.port, self.now_ms(),
                     self.args.wait, self.args.restart).run())

    # ---- what the commands share ----

    def _need_database(self) -> None:
        """ Raise Problem if there is no database at the path. """
        # A mistyped path must not give an empty new database that looks as if the phones were gone.
        if not self.args.db.is_file():
            raise backup.Problem("There is no database at that path.")

    def _refuse_during_restore(self) -> None:
        """ Raise Problem while a restore is unfinished. """
        # While a restore is unfinished the database may be away, and `add` would make a new empty one.
        if backup.restore_unfinished(self.args.db):
            raise backup.Problem("A restore is not finished.")

    @staticmethod
    def _time(ms: int) -> str:
        """ Write a time for a person.

            :param ms: ms, UTC
            :return text: To the minute, in UTC
        """
        return datetime.fromtimestamp(ms / 1000, UTC).strftime("%Y-%m-%d %H:%M UTC")

    @staticmethod
    def _fail(message: str) -> int:
        """ Print why nothing was done.

            :param message: What to say
            :return status: 1
        """
        print(message, file=sys.stderr)
        return 1


def main(argv: list[str] | None = None, now_ms: Callable[[], int] = clock_ms) -> int:
    """ Run one command.

        :param argv: The words after the program's name, or None for those it was started with
        :param now_ms: The clock (ms, UTC)
        :return status: The exit status
    """
    # Whatever this program writes (database, copies, notes) only its own user can read.
    os.umask(0o077)
    return CommandLine(argv, now_ms).run()


if __name__ == "__main__":
    raise SystemExit(main())
