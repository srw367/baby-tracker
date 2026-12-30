"""Switches the server to a new release, and back if it does not start (design section 7).

A release is one folder with `server/`, `app/` and `version.txt`. The link `current` points to the one that
runs. Releases are never changed or removed here.
"""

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

from . import backup, restore
from .backup import FILE_ERRORS, Problem

KEPT_COPIES = 3  # of the database as it was before an update
NEEDED = ("server/baby_server/cli.py", "app/index.html", "version.txt")


def run(database: Path, release: Path, link: Path, port: int, now_ms: int, wait: float,
        restart: list[str] | None) -> str:
    """The `deploy` command. Returns what to say, or raises Problem."""
    # 1. Look at everything before anything is changed.
    name = backup.server_name(database)
    release = release.resolve()
    # /opt/<name>/: never one server's database with the other's link or releases.
    other = backup.SERVER if name == backup.TEST_SERVER else backup.TEST_SERVER
    if link.absolute().parent.name == other or other in release.parts:
        raise Problem(f"{database} is not the database of {other}, where {link} or {release} is. "
                      "Nothing was changed.")
    missing = [part for part in NEEDED if not (release / part).is_file()]
    if missing:
        raise Problem(f"{release} is not a release: {', '.join(missing)} is missing. Nothing was changed.")
    if backup.restore_unfinished(database):
        raise Problem("A restore is not finished, so nothing was deployed.")
    if link.exists() and not link.is_symlink():
        raise Problem(f"{link} is not a link, so it is left alone. Nothing was changed.")
    if not restart:  # the real service on the Pi, not a stand-in
        _refuse_if_funnel_is_on()
        restart = ["systemctl", "restart", name]
    old = link.resolve() if link.is_symlink() else None
    # 2. Keep a copy of the database as the old release left it.
    copy = _copy_database_first(database, now_ms)
    # 3. Point `current` at the new release and restart.
    _point(link, release)
    if _starts(restart, port, wait, database):
        return f"Now running {release}."
    # 4. It did not start: go back.
    if old is None:
        raise Problem("The release does not start, and there is no earlier one. "
                      f"Look at `journalctl -u {name}`.")
    _point(link, old)
    runs = _starts(restart, port, wait, database)
    message = (f"The new release does not start. The old one, {old}, "
               f"{'runs again' if runs else 'DOES NOT ANSWER EITHER'}. "
               f"The database before the update is in {copy}. Look at `journalctl -u {name}`.")
    # The new release may have changed the database's layout. Its code knows both layouts, so it restores.
    if not runs and copy:
        line = restore.command_line(database, copy, code=release / "server")
        message += f"\nIf it did, put the database from before the update back with:\n    {line}"
    raise Problem(message)


def _refuse_if_funnel_is_on() -> None:
    """Funnel would open the Pi to the whole internet (design section 6). This only asks, it changes nothing."""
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


def _copy_database_first(database: Path, now_ms: int) -> Path | None:
    """A checked copy under before-update/, or None before there is a database."""
    if not database.is_file():
        return None
    folder = database.parent / "before-update"
    stamp = datetime.fromtimestamp(now_ms / 1000, UTC).strftime("%Y%m%d-%H%M%S")
    copy = folder / f"{stamp}.sqlite"
    try:
        with _as_owner_of(database.parent):
            folder.mkdir(mode=0o700, exist_ok=True)
            backup.copy_checked(database, copy)
            # The newest few are enough: the nightly copies are the backup.
            backup.remove_all_but_newest(folder.glob("*.sqlite"), KEPT_COPIES, copy)
    except FILE_ERRORS as why:
        raise Problem(f"The database could not be copied ({why}). Nothing was changed. "
                      "If it is damaged, restore it first.") from None
    return copy


@contextmanager
def _as_owner_of(folder: Path) -> Iterator[None]:
    """Deploy runs as root. Inside the server's folder it works as that folder's owner, so that a link put
    there by the service's user can't lead root to anybody else's files.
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
    """Changes the link in one step: it points to the old release or to the new one, never to nothing."""
    new = link.with_name(f"{link.name}.part")
    new.unlink(missing_ok=True)  # left by an interrupted deploy
    os.symlink(release, new, target_is_directory=True)
    if os.name == "nt" and link.is_symlink():  # Windows, only in tests, can't rename onto a link
        os.rmdir(link)
    os.replace(new, link)
    backup.flush_folder(link.parent)


def _starts(restart: list[str], port: int, wait: float, database: Path) -> bool:
    """Restarts the service and waits until it answers."""
    try:
        if subprocess.run(restart).returncode != 0:
            return False
    except OSError:  # the command is not there: the caller still has to go back
        return False
    # Before the first `phones add` there is no database, and the right answer is 503.
    wanted = 200 if database.is_file() else 503
    end = time.monotonic() + wait
    while True:
        if _health(port) == wanted:
            return True
        if time.monotonic() > end:
            return False
        time.sleep(0.2)


def _health(port: int) -> int | None:
    """The status of the server on this machine, or None if nothing answers. Never through a proxy."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(f"http://127.0.0.1:{port}/baby-tracker/api/health", timeout=5) as reply:
            return reply.status
    except urllib.error.HTTPError as error:
        return error.code
    except (OSError, http.client.HTTPException):
        return None
