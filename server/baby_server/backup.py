"""The nightly copy of the database (docs/design/sync-and-server.md section 8).

Also here, because restore.py and deploy.py need the same care: how to write a file so that a power cut
leaves either the old one or the whole new one, and never half of one.

On the drive:        baby-server-id.txt (the marker: which database the drive belongs to), baby-YYYY-MM-DD.sqlite
Beside the database: <name>.backup.json (when and what was last copied), card-copies/ (when the drive fails)
"""

import json
import os
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from . import store
from .decide import RecordCheck
from .store import DatabaseFile

SERVER, TEST_SERVER = "baby-server", "baby-server-test"
MARKER = "baby-server-id.txt"
DATED_COPIES = "baby-????-??-??.sqlite"
DRIVE_COPIES = 30
CARD_COPIES = 3

# What can go wrong with a file or a database. The messages of these name no data.
FILE_ERRORS = (OSError, sqlite3.Error, store.DamagedDatabase, store.ForeignDatabase, store.NewerDatabase)


class Problem(Exception):
    """A command could not be done. The message says what happened and how to go on."""


def server_name(database: Path) -> str:
    """Which server this database is: the name of its user and of its units.

    The real one and a TEST copy run the same code. It is told apart by the database's folder, /var/lib/<name>/,
    because every command is given it with --db: an environment variable or a setting would be missing from a line
    pasted by hand, and where the code lies says nothing about whose database it is working on.
    """
    return TEST_SERVER if database.absolute().parent.name == TEST_SERVER else SERVER


# Writing files safely.

def temporary_name(target: Path) -> Path:
    """Where a file is written before it gets its real name. No two runs use the same."""
    return target.with_name(f"{target.name}.{os.getpid()}.part")


def publish(temporary: Path, target: Path) -> None:
    """Gives a finished file its real name, in one step, with the file and the folder flushed to disk."""
    with open(temporary, "rb+") as file:
        os.fsync(file.fileno())
    os.replace(temporary, target)
    flush_folder(target.parent)


def remove_temporary(temporary: Path) -> None:
    """Removes a temporary database file of ours, with what SQLite may have put beside it."""
    for end in ("", "-journal", "-wal", "-shm"):
        Path(f"{temporary}{end}").unlink(missing_ok=True)


def flush_folder(folder: Path) -> None:
    """Flushes the folder's list of names to disk."""
    if os.name != "posix":  # Windows can't open a folder like this
        return
    handle = os.open(folder, os.O_RDONLY)
    try:
        os.fsync(handle)
    finally:
        os.close(handle)


def write_text(path: Path, text: str) -> None:
    temporary = temporary_name(path)
    temporary.write_text(text, encoding="utf-8")
    publish(temporary, path)


def read_json(path: Path) -> dict:
    """The object in the file, or {} if there is none that can be read."""
    try:
        data = json.loads(path.read_bytes())
    except (OSError, ValueError, RecursionError):
        return {}
    return data if isinstance(data, dict) else {}


def free_name(path: Path, taken=Path.exists) -> Path:
    """`path`, or `path-2`, `path-3` and so on: the first one that is not taken."""
    candidate, number = path, 1
    while taken(candidate):
        number += 1
        candidate = path.with_name(f"{path.name}-{number}")
    return candidate


# The files beside the database.

def status_file(database: Path) -> Path:
    return database.with_name(f"{database.name}.backup.json")


def restore_note(database: Path) -> Path:
    """While this file is there, a restore is not finished and the server does not open the database."""
    return database.with_name(f"{database.name}.restoring")


def restore_unfinished(database: Path) -> bool:
    return restore_note(database).exists()


def last_good_time(database: Path) -> int | None:
    """`backupAt`: when a copy last reached the drive, or None."""
    value = read_json(status_file(database)).get("backupAt")
    return value if type(value) is int and 0 <= value <= RecordCheck.LAST_TIME else None


# The copies.

def dated_copies(folder: Path) -> list[Path]:
    """The dated copies in a folder, oldest name first."""
    return sorted(folder.glob(DATED_COPIES))


def holds_less(new: dict, old: dict) -> bool:
    """Whether a copy has fewer records or a lower highest rev. The server only ever adds, so it shouldn't."""
    return new["records"] < old["records"] or new["highest_rev"] < old["highest_rev"]


def copy_checked(database: Path, target: Path, at_least: dict | None = None,
                 check=DatabaseFile.check) -> dict:
    """Copies the database to `target`. The name `target` only ever holds a whole, checked copy."""
    temporary = temporary_name(target)
    try:
        # Copy under a temporary name.
        DatabaseFile(database).copy_to(temporary)
        # Check what arrived, before it gets the name of a good copy.
        facts = check(DatabaseFile(temporary))
        if at_least and holds_less(facts, at_least):
            raise Problem("the database holds less than the last good copy")
        # A copy of the same day that holds more is kept beside the new one.
        if target.exists() and _holds_more(target, facts):
            os.replace(target, free_name(target.with_name(f"{target.name}.replaced")))
        publish(temporary, target)
    finally:
        remove_temporary(temporary)  # nothing to remove once it has its real name
    return facts


def _holds_more(copy: Path, facts: dict) -> bool:
    try:
        return holds_less(facts, DatabaseFile(copy).count_versions())
    except FILE_ERRORS:  # it can't be read, so there is nothing to keep
        return False


def remove_leftovers(folder: Path) -> None:
    """What an interrupted run left behind: only our own temporary files."""
    for leftover in folder.glob("baby-*.part*"):
        leftover.unlink(missing_ok=True)


def remove_all_but_newest(copies, keep: int, just_made: Path) -> None:
    """Keeps `keep` of the copies, by count, the newest by name. The one just made always stays, also if the
    clock is wrong.
    """
    others = sorted(copy for copy in copies if copy != just_made)
    for copy in others[:max(0, len(others) - (keep - 1))]:
        copy.unlink()
    flush_folder(just_made.parent)


# The command.

def run(database: Path, drive: Path, now_ms: int, new_drive: bool = False) -> str:
    """The `backup` command. Returns what to say, or raises Problem."""
    if restore_unfinished(database):
        raise Problem("A restore is not finished, so nothing was copied.")
    server = DatabaseFile(database).server_id()
    name = f"baby-{datetime.fromtimestamp(now_ms / 1000, UTC):%Y-%m-%d}.sqlite"
    status = read_json(status_file(database))
    # Copy to the drive, and to the SD card if that can't be done.
    try:
        _check_drive(drive, server, status, new_drive)
        remove_leftovers(drive)
        facts = copy_checked(database, drive / name, at_least=_last_good(status, server, drive))
    except (Problem, *FILE_ERRORS) as why:
        _forget_future_time(database, now_ms)
        card = _copy_to_card(database, name, server, _last_good(status, server))
        raise Problem(f"NO BACKUP ON THE DRIVE: {why}.\nA copy is on the SD card: {card}") from None
    # A restore that ran meanwhile has set a new starting point: this copy must not raise it again.
    if restore_unfinished(database) or read_json(status_file(database)) != status:
        raise Problem("A restore ran while this copy was made. Run `backup` again.")
    # Note it, so that the phones learn when the last good copy was made.
    status.update(backupAt=now_ms, server=server, records=facts["records"], highestRev=facts["highest_rev"])
    write_text(status_file(database), json.dumps(status))
    # Only now, with a good new copy, the old ones go.
    remove_all_but_newest(dated_copies(drive), DRIVE_COPIES, drive / name)
    return f"Backed up to {drive / name} ({facts['records']} versions)."


def _forget_future_time(database: Path, now_ms: int) -> None:
    """A time in the future is from a clock that was ahead. A good backup writes over it; after a failed one it
    must not stay, or it would look recent for a long time.
    """
    status = read_json(status_file(database))
    if type(status.get("backupAt")) is int and status["backupAt"] > now_ms:
        del status["backupAt"]
        write_text(status_file(database), json.dumps(status))


def _check_drive(drive: Path, server: str, status: dict, new_drive: bool) -> None:
    """Refuses anything but this database's own drive."""
    # A folder where no drive is mounted is on the SD card.
    if not os.path.ismount(drive):
        raise Problem(f"no drive is mounted at {drive}")
    marker = drive / MARKER
    found = marker.read_text(encoding="utf-8", errors="replace").strip() if marker.is_file() else None
    if found == server:
        return
    # `--new-drive` marks an empty drive. Copies without a marker could be anybody's, so they are left alone.
    if new_drive and found is None:
        if dated_copies(drive):
            raise Problem("the drive holds copies but no marker; move them into a folder on the drive first")
    # A restore gave the server a new id while the drive was away: it is still our drive.
    elif found not in status.get("earlierServers", []):
        if found is None:
            raise Problem("the drive has no marker (a new, empty drive needs --new-drive)")
        raise Problem(f"the drive is marked for another database, perhaps a test. To use it for this one, move "
                      f"{MARKER} and the copies into a folder on it, then run `backup --new-drive`")
    write_text(marker, f"{server}\n")


def _last_good(status: dict, server: str, drive: Path | None = None) -> dict | None:
    """What the next copy must at least hold: from the status file, or else from the newest readable copy."""
    records, highest = status.get("records"), status.get("highestRev")
    if status.get("server") == server and type(records) is int and type(highest) is int:
        return {"records": records, "highest_rev": highest}
    for copy in reversed(dated_copies(drive)) if drive else []:
        try:
            facts = DatabaseFile(copy).check()
        except FILE_ERRORS:
            continue
        if facts["server"] == server:
            return facts
    return None


def _copy_to_card(database: Path, name: str, server: str | None, last_good: dict | None) -> Path:
    """The fallback: the newest 3 copies in a folder beside the database."""
    folder = database.parent / "card-copies"
    try:
        folder.mkdir(mode=0o700, exist_ok=True)
        remove_leftovers(folder)
        facts = copy_checked(database, folder / name, check=DatabaseFile.count_versions)
        # A database that has lost something, or that `restore` would refuse, must not push older copies out.
        if not (last_good and holds_less(facts, last_good)) and _can_be_restored(folder / name):
            # Another database's copies are not ours to remove.
            ours = [copy for copy in dated_copies(folder) if _server_of(copy) == server]
            remove_all_but_newest(ours, CARD_COPIES, folder / name)
    except FILE_ERRORS as why:
        raise Problem(f"NO BACKUP AT ALL: not on the drive, and not on the SD card either ({why}). "
                      "Run `check` on the database.") from None
    return folder / name


def _can_be_restored(copy: Path) -> bool:
    try:
        DatabaseFile(copy).check()
    except FILE_ERRORS:
        return False
    return True


def _server_of(copy: Path) -> str | None:
    try:
        return DatabaseFile(copy).server_id()
    except FILE_ERRORS:
        return None
