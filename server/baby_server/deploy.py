# Author: Sam Reed-Weidner
# Written: December 30, 2026
#
# Purpose: Switch the server to a new release, and back if it does not start (design section 7)
#
# A release is one folder with `server/`, `app/` and `version.txt`. The link `current` points to the one that
# runs. Releases are never changed or removed here.
#
# Modified:
#   SRW 12/30/26 - Rebuilt with the class Deploy, the behaviour unchanged
#   SRW 12/30/26 - Logs its steps

from __future__ import annotations

import http.client
import json
import os
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import ClassVar

from . import backup
from .applog import AppLog
from .backup import Problem, ServerName
from .restore import Restore


class Deploy:
    """ One run of the `deploy` command. """

    KEPT_COPIES: ClassVar[int] = 3  # of the database as it was before an update
    NEEDED: ClassVar[tuple[str, ...]] = ("server/baby_server/cli.py", "app/index.html", "version.txt")

    def __init__(self, database: Path, release: Path, link: Path, port: int, now_ms: int, wait: float,
                 restart: list[str] | None) -> None:
        """ Take what the run works on. Nothing is read yet.

            :param database: The database file
            :param release: The folder of the new release
            :param link: The link to the running release
            :param port: The server's port on this machine
            :param now_ms: The time (ms, UTC)
            :param wait: Seconds to wait for the server
            :param restart: The command that restarts it, or None for systemctl
        """
        self.database = database
        self.release = release
        self.link = link
        self.port = port
        self.now_ms = now_ms
        self.wait = wait
        self.restart = restart

    def run(self) -> str:
        """ Switch to the new release, or go back to the old one. Raises Problem.

            :return message: What to say
        """
        # 1. Look at everything before anything is changed.
        name = ServerName.of(self.database)
        release = self.release.resolve()
        self._refuse_what_cannot_be_deployed(name, release)
        if not self.restart:  # the real service on the Pi, not a stand-in
            _refuse_if_funnel_is_on()
            self.restart = ["systemctl", "restart", name]
        old = self.link.resolve() if self.link.is_symlink() else None
        AppLog.info("deploy: the release and the database are fit")
        # 2. Keep a copy of the database as the old release left it.
        copy = self._copy_database_first()
        AppLog.info(f"deploy: the database is copied as {copy.name}" if copy else "deploy: no database to copy yet")
        # 3. Point `current` at the new release and restart.
        _point(self.link, release)
        AppLog.info("deploy: the new release is in place, restarting")
        if self._starts():
            AppLog.info("deploy: the new release answers")
            return f"Now running {release}."
        # 4. It did not start: go back.
        raise self._go_back(name, release, old, copy)

    def _refuse_what_cannot_be_deployed(self, name: str, release: Path) -> None:
        """ Raise Problem if the folders or the database are not fit for a deploy.

            :param name: The server whose database it is
            :param release: The new release, resolved
        """
        # /opt/<name>/: never one server's database with the other's link or releases.
        other = ServerName.other(name)
        if self.link.absolute().parent.name == other or other in release.parts:
            raise Problem(f"{self.database} is not the database of {other}, where {self.link} or {release} is. "
                          "Nothing was changed.")
        missing = [part for part in self.NEEDED if not (release / part).is_file()]
        if missing:
            raise Problem(f"{release} is not a release: {', '.join(missing)} is missing. Nothing was changed.")
        if backup.restore_unfinished(self.database):
            raise Problem("A restore is not finished, so nothing was deployed.")
        if self.link.exists() and not self.link.is_symlink():
            raise Problem(f"{self.link} is not a link, so it is left alone. Nothing was changed.")

    def _go_back(self, name: str, release: Path, old: Path | None, copy: Path | None) -> Problem:
        """ Point `current` at the old release again, and say what to do.

            :param name: The server whose database it is
            :param release: The release that does not start
            :param old: The release that ran before, or None
            :param copy: The database as it was before the update, or None
            :return problem: For the caller to raise
        """
        if old is None:
            AppLog.warning("deploy: the new release does not start, and there is no earlier one")
            return Problem("The release does not start, and there is no earlier one. "
                          f"Look at `journalctl -u {name}`.")
        AppLog.warning("deploy: the new release does not start, going back to the old one")
        _point(self.link, old)
        runs = self._starts()
        AppLog.info(f"deploy: the old release {'answers' if runs else 'does not answer'}")
        message = (f"The new release does not start. The old one, {old}, "
                   f"{'runs again' if runs else 'DOES NOT ANSWER EITHER'}. "
                   f"The database before the update is in {copy}. Look at `journalctl -u {name}`.")
        # The new release may have changed the database's layout. Its code knows both layouts, so it restores.
        if not runs and copy:
            line = Restore.command_line(self.database, copy, code=release / "server")
            message += f"\nIf it did, put the database from before the update back with:\n    {line}"
        return Problem(message)

    def _copy_database_first(self) -> Path | None:
        """ Make a checked copy under before-update/. Raises Problem.

            :return copy: The copy, or None before there is a database
        """
        if not self.database.is_file():
            return None
        folder = self.database.parent / "before-update"
        stamp = datetime.fromtimestamp(self.now_ms / 1000, UTC).strftime("%Y%m%d-%H%M%S")
        copy = folder / f"{stamp}.sqlite"
        try:
            with _as_owner_of(self.database.parent):
                folder.mkdir(mode=0o700, exist_ok=True)
                backup.copy_checked(self.database, copy)
                # The newest few are enough: the nightly copies are the backup.
                backup.remove_all_but_newest(folder.glob("*.sqlite"), self.KEPT_COPIES, copy)
        except Problem.FILE_ERRORS as why:
            raise Problem(f"The database could not be copied ({why}). Nothing was changed. "
                          "If it is damaged, restore it first.") from None
        return copy

    def _starts(self) -> bool:
        """ Restart the service and wait until it answers.

            :return started: False if it did not in time
        """
        try:
            if subprocess.run(self.restart).returncode != 0:
                return False
        except OSError:  # the command is not there: the caller still has to go back
            return False
        # Before the first `phones add` there is no database, and the right answer is 503.
        wanted = 200 if self.database.is_file() else 503
        end = time.monotonic() + self.wait
        while True:
            if _health(self.port) == wanted:
                return True
            if time.monotonic() > end:
                return False
            time.sleep(0.2)


def _refuse_if_funnel_is_on() -> None:
    """ Raise Problem unless Funnel, which would open the Pi to the whole internet (design section 6), is surely off.
        This only asks, it changes nothing.
    """
    if shutil.which("tailscale") is None:
        return
    try:
        asked = subprocess.run(["tailscale", "serve", "status", "--json"], capture_output=True, text=True,
                               check=True, timeout=20)
        funnel = any(json.loads(asked.stdout or "{}").get("AllowFunnel", {}).values())
    except (OSError, subprocess.SubprocessError, ValueError, AttributeError):
        raise Problem("Could not ask tailscale whether Funnel is off. Nothing was changed.") from None
    if funnel:
        raise Problem("Tailscale Funnel is on: something on this Pi is open to the internet. "
                      "Turn it off first. Nothing was changed.")


@contextmanager
def _as_owner_of(folder: Path) -> Iterator[None]:
    """ Work as the folder's owner. Deploy runs as root, and inside the server's folder a link put there by the
        service's user must not lead root to anybody else's files.

        :param folder: The server's folder
    """
    owner = folder.stat()
    if not hasattr(os, "geteuid") or os.geteuid() != 0 or owner.st_uid == 0:
        yield
        return
    group, groups = os.getegid(), os.getgroups()
    # The user last: changing the groups needs root.
    os.setgroups([])
    os.setegid(owner.st_gid)
    os.seteuid(owner.st_uid)
    try:
        yield
    finally:
        os.seteuid(0)
        os.setegid(group)
        os.setgroups(groups)


def _point(link: Path, release: Path) -> None:
    """ Change the link in one step: it points to the old release or to the new one, never to nothing.

        :param link: The `current` link
        :param release: Where it is to point
    """
    new = link.with_name(f"{link.name}.part")
    new.unlink(missing_ok=True)  # left by an interrupted deploy
    os.symlink(release, new, target_is_directory=True)
    if os.name == "nt" and link.is_symlink():  # Windows, only in tests, can't rename onto a link
        os.rmdir(link)
    os.replace(new, link)
    backup.flush_folder(link.parent)


def _health(port: int) -> int | None:
    """ Ask the server on this machine, never through a proxy.

        :param port: Its port
        :return status: The status of its answer, or None if nothing answers
    """
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(f"http://127.0.0.1:{port}/baby-tracker/api/health", timeout=5) as reply:
            return reply.status
    except urllib.error.HTTPError as error:
        return error.code
    except (OSError, http.client.HTTPException):
        return None
