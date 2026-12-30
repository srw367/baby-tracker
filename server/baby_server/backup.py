# Author: Sam Reed-Weidner
# Written: December 30, 2026
#
# Purpose: The nightly copy of the database (docs/design/sync-and-server.md section 8)
#
# Also here, because restore.py and deploy.py need the same care: how to write a file so that a power cut
# leaves either the old one or the whole new one, and never half of one.
#
# On the drive:        baby-server-id.txt (the marker: which database the drive belongs to), baby-YYYY-MM-DD.sqlite
# Beside the database: <name>.backup.json (when and what was last copied), card-copies/ (when the drive fails)
#
# Modified:
#   SRW 12/30/26 - Rebuilt with the class NightlyBackup and the dataclass Facts, the behaviour unchanged
#   SRW 12/30/26 - Logs its steps

from __future__ import annotations

import json
import os
import sqlite3
from collections.abc import Callable, Iterable
from datetime import UTC, datetime
from pathlib import Path
from typing import ClassVar

from . import store
from .applog import AppLog
from .decide import RecordCheck
from .store import DatabaseFile, Facts


class Problem(Exception):
    """ A command could not be done. The message says what happened and how to go on. """

    # What can go wrong with a file or a database. The messages of these name no data.
    FILE_ERRORS: ClassVar[tuple[type[Exception], ...]] = (
        OSError, sqlite3.Error, store.DamagedDatabase, store.ForeignDatabase, store.NewerDatabase)


class ServerName:
    """ Which server a database is: the name of its user and of its units.

        The real one and a TEST copy run the same code. It is told apart by the database's folder, /var/lib/<name>/,
        because every command is given it with --db: an environment variable or a setting would be missing from a line
        pasted by hand, and where the code lies says nothing about whose database it is working on.
    """

    REAL: ClassVar[str] = "baby-server"
    TEST: ClassVar[str] = "baby-server-test"

    @classmethod
    def of(cls, database: Path) -> str:
        """ Work out whose database this is.

            :param database: The database file
            :return name: TEST if it lies in the TEST server's folder, otherwise REAL
        """
        return cls.TEST if database.absolute().parent.name == cls.TEST else cls.REAL

    @classmethod
    def other(cls, name: str) -> str:
        """ Give the name of the other server.

            :param name: REAL or TEST
            :return other: The one it is not
        """
        return cls.REAL if name == cls.TEST else cls.TEST


class NightlyBackup:
    """ One run of the `backup` command: the database, the drive and the time. """

    MARKER: ClassVar[str] = "baby-server-id.txt"
    DRIVE_COPIES: ClassVar[int] = 30
    CARD_COPIES: ClassVar[int] = 3

    def __init__(self, database: Path, drive: Path, now_ms: int, new_drive: bool = False) -> None:
        """ Take what the run works on. Nothing is read yet.

            :param database: The database file
            :param drive: The folder where the USB drive is mounted
            :param now_ms: The time (ms, UTC)
            :param new_drive: Whether an empty drive may be marked as this database's
        """
        self.database = database
        self.drive = drive
        self.now_ms = now_ms
        self.new_drive = new_drive
        # Both are read by `run`, before anything is copied.
        self.server: str | None = None
        self.status: dict[str, object] = {}

    def run(self) -> str:
        """ Copy the database to the drive, or else to the SD card. Raises Problem.

            :return message: What to say
        """
        if restore_unfinished(self.database):
            raise Problem("A restore is not finished, so nothing was copied.")
        self.server = DatabaseFile(self.database).server_id()
        name = f"baby-{datetime.fromtimestamp(self.now_ms / 1000, UTC):%Y-%m-%d}.sqlite"
        self.status = read_json(status_file(self.database))
        target = self.drive / name
        # Copy to the drive, and to the SD card if that can't be done.
        AppLog.info(f"backup: copying to the drive as {name}")
        try:
            self._check_drive()
            remove_leftovers(self.drive)
            facts = copy_checked(self.database, target, at_least=self._last_good(self.drive))
        except (Problem, *Problem.FILE_ERRORS) as why:
            AppLog.warning(f"backup: the drive can't be used ({AppLog.where(why)}), copying to the SD card")
            self._forget_future_time()
            card = self._copy_to_card(name, self._last_good())
            AppLog.info(f"backup: {name} is on the SD card")
            raise Problem(f"NO BACKUP ON THE DRIVE: {why}.\nA copy is on the SD card: {card}") from None
        AppLog.info(f"backup: the copy on the drive is sound, versions={facts.records}")
        # A restore that ran meanwhile has set a new starting point: this copy must not raise it again.
        if restore_unfinished(self.database) or read_json(status_file(self.database)) != self.status:
            raise Problem("A restore ran while this copy was made. Run `backup` again.")
        # Note it, so that the phones learn when the last good copy was made.
        self.status.update(backupAt=self.now_ms, server=self.server, **facts.status_counts())
        write_text(status_file(self.database), json.dumps(self.status))
        # Only now, with a good new copy, the old ones go.
        remove_all_but_newest(dated_copies(self.drive), self.DRIVE_COPIES, target)
        AppLog.info("backup: done")
        return f"Backed up to {target} ({facts.records} versions)."

    def _forget_future_time(self) -> None:
        """ Remove a backup time that lies ahead of now.

            A time in the future is from a clock that was ahead. A good backup writes over it; after a failed one it
            must not stay, or it would look recent for a long time.
        """
        status = read_json(status_file(self.database))
        if type(status.get("backupAt")) is int and status["backupAt"] > self.now_ms:
            del status["backupAt"]
            write_text(status_file(self.database), json.dumps(status))
            AppLog.warning("backup: removed a last backup time that lay in the future")

    def _check_drive(self) -> None:
        """ Refuse anything but this database's own drive, and mark a drive that is to become it. """
        # A folder where no drive is mounted is on the SD card.
        if not os.path.ismount(self.drive):
            raise Problem(f"no drive is mounted at {self.drive}")
        marker = self.drive / self.MARKER
        found = marker.read_text(encoding="utf-8", errors="replace").strip() if marker.is_file() else None
        if found == self.server:
            return
        # `--new-drive` marks an empty drive. Copies without a marker could be anybody's, so they are left alone.
        if self.new_drive and found is None:
            if dated_copies(self.drive):
                raise Problem("the drive holds copies but no marker; move them into a folder on the drive first")
        # A restore gave the server a new id while the drive was away: it is still our drive.
        elif found not in self.status.get("earlierServers", []):
            if found is None:
                raise Problem("the drive has no marker (a new, empty drive needs --new-drive)")
            raise Problem(f"the drive is marked for another database, perhaps a test. To use it for this one, move "
                          f"{self.MARKER} and the copies into a folder on it, then run `backup --new-drive`")
        write_text(marker, f"{self.server}\n")
        AppLog.info("backup: the drive is marked for this database")

    def _last_good(self, drive: Path | None = None) -> Facts | None:
        """ Find what the next copy must at least hold.

            :param drive: Where to look for a readable copy if the status file does not say
            :return facts: From the status file, or else from the newest readable copy, or None
        """
        noted = Facts.from_status(self.status, self.server)
        if noted is not None:
            return noted
        for copy in reversed(dated_copies(drive)) if drive else []:
            try:
                facts = DatabaseFile(copy).check()
            except Problem.FILE_ERRORS:
                continue
            if facts.server == self.server:
                return facts
        return None

    def _copy_to_card(self, name: str, last_good: Facts | None) -> Path:
        """ The fallback: the newest copies in a folder beside the database. Raises Problem.

            :param name: The file name of today's copy
            :param last_good: What the last good copy held, or None
            :return copy: The copy that was made
        """
        folder = self.database.parent / "card-copies"
        try:
            folder.mkdir(mode=0o700, exist_ok=True)
            remove_leftovers(folder)
            facts = copy_checked(self.database, folder / name, check=DatabaseFile.count_versions)
            # A database that has lost something, or that `restore` would refuse, must not push older copies out.
            if not (last_good and facts.holds_less(last_good)) and self._can_be_restored(folder / name):
                # Another database's copies are not ours to remove.
                ours = [copy for copy in dated_copies(folder) if self._server_of(copy) == self.server]
                remove_all_but_newest(ours, self.CARD_COPIES, folder / name)
            else:
                AppLog.warning("backup: the database has lost something or could not be restored, "
                               "so older copies on the SD card stay")
        except Problem.FILE_ERRORS as why:
            raise Problem(f"NO BACKUP AT ALL: not on the drive, and not on the SD card either ({why}). "
                          "Run `check` on the database.") from None
        return folder / name

    @staticmethod
    def _can_be_restored(copy: Path) -> bool:
        """ Whether `restore` would take the copy.

            :param copy: The copy
            :return good: True if it passes the whole check
        """
        try:
            DatabaseFile(copy).check()
        except Problem.FILE_ERRORS:
            return False
        return True

    @staticmethod
    def _server_of(copy: Path) -> str | None:
        """ Read whose copy it is.

            :param copy: The copy
            :return server_id: Its server id, or None if it can't be read
        """
        try:
            return DatabaseFile(copy).server_id()
        except Problem.FILE_ERRORS:
            return None


# ---- writing files safely ----

def temporary_name(target: Path) -> Path:
    """ Give the name under which a file is written before it gets its real one. No two runs use the same.

        :param target: The real name
        :return temporary: The name beside it
    """
    return target.with_name(f"{target.name}.{os.getpid()}.part")


def publish(temporary: Path, target: Path) -> None:
    """ Give a finished file its real name, in one step, with the file and the folder flushed to disk.

        :param temporary: The finished file
        :param target: Its real name
    """
    with open(temporary, "rb+") as file:
        os.fsync(file.fileno())
    os.replace(temporary, target)
    flush_folder(target.parent)


def remove_temporary(temporary: Path) -> None:
    """ Remove a temporary database file of ours, with what SQLite may have put beside it.

        :param temporary: The file
    """
    for end in ("", "-journal", "-wal", "-shm"):
        Path(f"{temporary}{end}").unlink(missing_ok=True)


def flush_folder(folder: Path) -> None:
    """ Flush the folder's list of names to disk.

        :param folder: The folder
    """
    if os.name != "posix":  # Windows can't open a folder like this
        return
    handle = os.open(folder, os.O_RDONLY)
    try:
        os.fsync(handle)
    finally:
        os.close(handle)


def write_text(path: Path, text: str) -> None:
    """ Write a text file so that it is there whole or not at all.

        :param path: The file
        :param text: What it holds
    """
    temporary = temporary_name(path)
    temporary.write_text(text, encoding="utf-8")
    publish(temporary, path)


def read_json(path: Path) -> dict[str, object]:
    """ Read a JSON object from a file.

        :param path: The file
        :return data: The object, or {} if there is none that can be read
    """
    try:
        data = json.loads(path.read_bytes())
    except (OSError, ValueError, RecursionError):
        return {}
    return data if isinstance(data, dict) else {}


def free_name(path: Path, taken: Callable[[Path], bool] = Path.exists) -> Path:
    """ Find a name that is not used yet: `path`, or `path-2`, `path-3` and so on.

        :param path: The name that is wanted
        :param taken: Tells whether a name is used
        :return free: The first one that is not
    """
    candidate, number = path, 1
    while taken(candidate):
        number += 1
        candidate = path.with_name(f"{path.name}-{number}")
    return candidate


# ---- the files beside the database ----

def status_file(database: Path) -> Path:
    """ Name the file that says when and what was last copied.

        :param database: The database file
        :return path: The file beside it
    """
    return database.with_name(f"{database.name}.backup.json")


def restore_note(database: Path) -> Path:
    """ Name the note of a restore. While it is there, the restore is not finished and the server does not open
        the database.

        :param database: The database file
        :return path: The file beside it
    """
    return database.with_name(f"{database.name}.restoring")


def restore_unfinished(database: Path) -> bool:
    """ Whether a restore of this database is not finished.

        :param database: The database file
        :return unfinished: True while the note is there
    """
    return restore_note(database).exists()


def last_good_time(database: Path) -> int | None:
    """ Read when a copy last reached the drive (`backupAt`).

        :param database: The database file
        :return time: ms, UTC, or None
    """
    value = read_json(status_file(database)).get("backupAt")
    return value if type(value) is int and 0 <= value <= RecordCheck.LAST_TIME else None


# ---- the copies ----

def dated_copies(folder: Path, pattern: str = "baby-????-??-??.sqlite") -> list[Path]:
    """ List the dated copies in a folder.

        :param folder: The folder
        :param pattern: What a dated copy is called
        :return copies: Oldest name first
    """
    return sorted(folder.glob(pattern))


def copy_checked(database: Path, target: Path, at_least: Facts | None = None,
                 check: Callable[[DatabaseFile], Facts] = DatabaseFile.check) -> Facts:
    """ Copy the database to `target`. That name only ever holds a whole, checked copy.

        :param database: The database file
        :param target: The name of the copy
        :param at_least: What the copy must at least hold, or None
        :param check: How the copy is checked, and counted
        :return facts: What `check` returns for the copy
    """
    temporary = temporary_name(target)
    try:
        # Copy under a temporary name.
        DatabaseFile(database).copy_to(temporary)
        # Check what arrived, before it gets the name of a good copy.
        facts = check(DatabaseFile(temporary))
        if at_least and facts.holds_less(at_least):
            raise Problem("the database holds less than the last good copy")
        # A copy of the same day that holds more is kept beside the new one.
        if target.exists() and _holds_more(target, facts):
            os.replace(target, free_name(target.with_name(f"{target.name}.replaced")))
        publish(temporary, target)
    finally:
        remove_temporary(temporary)  # nothing to remove once it has its real name
    return facts


def _holds_more(copy: Path, facts: Facts) -> bool:
    """ Whether the copy holds more than the facts say.

        :param copy: An earlier copy
        :param facts: What the new one holds
        :return more: False also if the earlier one can't be read
    """
    try:
        return facts.holds_less(DatabaseFile(copy).count_versions())
    except Problem.FILE_ERRORS:  # it can't be read, so there is nothing to keep
        return False


def remove_leftovers(folder: Path) -> None:
    """ Remove what an interrupted run left behind: only our own temporary files.

        :param folder: Where the copies are
    """
    for leftover in folder.glob("baby-*.part*"):
        leftover.unlink(missing_ok=True)


def remove_all_but_newest(copies: Iterable[Path], keep: int, just_made: Path) -> None:
    """ Keep so many of the copies, by count, the newest by name. The one just made always stays, also if the
        clock is wrong.

        :param copies: The copies, the one just made among them or not
        :param keep: How many stay
        :param just_made: The one that always stays
    """
    others = sorted(copy for copy in copies if copy != just_made)
    for copy in others[:max(0, len(others) - (keep - 1))]:
        copy.unlink()
    flush_folder(just_made.parent)
