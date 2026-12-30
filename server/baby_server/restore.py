"""Puts a backup copy in place of the database, and tries a copy out (design sections 5.3 and 8).

The rule: nothing is deleted or overwritten. The database that is replaced is moved into set-aside/.

While the note `<database>.restoring` is there, the server does not open the database. It is written before
anything is touched and removed at the very end, so after a power cut the same command just runs again.
"""

import json
import os
import shlex
import sys
import tempfile
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path

from . import backup
from .backup import FILE_ERRORS, Problem
from .store import DatabaseFile

MOVE_TRIES = 300  # a tenth of a second apart
CODE = Path(__file__).resolve().parents[1]  # the `server/` folder this program is in


def run(database: Path, copy: Path, drive: Path | None, now_ms: int) -> str:
    """The `restore` command. It asks nothing."""
    # 1. Try the copy first. If it is no good, nothing has been touched.
    prepared = database.with_name(f"{database.name}.restored.part")
    facts = _prepare(copy, prepared, database)
    # 2. From here on the server answers 503.
    note = _start(database, copy, drive, now_ms)
    old = note["old"]
    # 3. Move the database that is there aside, with its -wal and -shm files.
    _set_aside(database, database.parent / note["aside"])
    # 4. Put the copy in place. No phone gets in that the replaced database would not have let in.
    server, counter = _identity(old, facts)
    DatabaseFile(prepared).adjust_restored(server, counter, old["tokens"] if old else {})
    backup.publish(prepared, database)
    # 5. The drive and the next backup must know which database this is now.
    restored = DatabaseFile(database).facts()
    marked = _mark_drive(drive, server)
    _note_new_start(database, restored, marked, [facts["server"], old["server"] if old else None])
    # 6. The server may open the database again.
    backup.restore_note(database).unlink()
    backup.flush_folder(database.parent)
    return _summary(old, restored, drive, marked)


def command_line(database: Path, copy, drive=None, code: Path = CODE) -> str:
    """The `restore` command as it can be pasted on the Pi."""
    words = [sys.executable, "-m", "baby_server.cli", "--db", str(database.absolute()), "restore", str(copy)]
    if drive:
        words += ["--drive", str(drive)]
    return f"cd {shlex.quote(str(code))} && sudo -u {backup.server_name(database)} {shlex.join(words)}"


def how_to_finish(database: Path) -> str:
    """What is added to every failure while a restore is unfinished."""
    note = backup.read_json(backup.restore_note(database))
    line = command_line(database, note.get("copy", "THE-COPY"), note.get("drive"))
    return f"A restore is not finished, so the server stays closed. Finish it with:\n    {line}"


def _prepare(copy: Path, prepared: Path, database: Path) -> dict:
    """A checked copy of the backup, under a temporary name beside the database."""
    unchanged = "" if backup.restore_unfinished(database) else " Nothing was changed."
    if not copy.is_file():
        raise Problem(f"There is no file {copy}.{unchanged}")
    if database.exists() and copy.samefile(database):
        raise Problem(f"That is the database itself, not a copy of it.{unchanged}")
    backup.remove_temporary(prepared)  # what an interrupted run left
    try:
        DatabaseFile(copy).copy_to(prepared)
        return DatabaseFile(prepared).check()
    except FILE_ERRORS as why:
        backup.remove_temporary(prepared)
        raise Problem(f"This copy is no good ({type(why).__name__}: {why}).{unchanged} "
                      "Choose another copy.") from None


def _start(database: Path, copy: Path, drive: Path | None, now_ms: int) -> dict:
    """Writes the note, or takes over the one an interrupted run left."""
    note_file = backup.restore_note(database)
    note = backup.read_json(note_file)
    # An unreadable note: what was there before is unknown, which gives the server a new id.
    if note_file.exists() and not note:
        note["old"] = None
    note.setdefault("aside", f"set-aside/{datetime.fromtimestamp(now_ms / 1000, UTC):%Y%m%d-%H%M%S}")
    note.update(copy=str(copy.absolute()), drive=str(drive) if drive else None)
    backup.write_text(note_file, json.dumps(note))
    # Read the database once, before anything is moved. A second run must not take the copy for it.
    if "old" not in note:
        note["old"] = _read_old(database)
        backup.write_text(note_file, json.dumps(note))
    return note


def _read_old(database: Path) -> dict | None:
    """Id, rev counter and tokens of the database being replaced, or None if it can't be read."""
    if not database.is_file():
        return None
    try:
        DatabaseFile(database).check()
        DatabaseFile(database).wait_for_writers()  # a request that was being saved is finished now
        return DatabaseFile(database).facts()
    except FILE_ERRORS as why:
        if "locked" in str(why):
            raise Problem("The database is busy. Wait a minute, then try again.") from None
        return None  # damaged, or something else altogether


def _set_aside(database: Path, folder: Path) -> None:
    """Moves the database and the files SQLite keeps beside it into `folder`, never onto a file.

    The database goes last. So after an interrupted move, `folder` lacks what is still to be moved, and the
    move is finished there. If it already has a file of one of these names (an earlier run got further and
    this one moves the copy it had put in place), the next folder is used: `folder-2`, `folder-3`.
    """
    files = [Path(f"{database}{end}") for end in ("-wal", "-shm", "-journal", "")]
    present = [file for file in files if file.exists()]
    if not present:
        return
    aside = backup.free_name(folder, taken=lambda to: any((to / file.name).exists() for file in present))
    aside.mkdir(parents=True, exist_ok=True)
    for file in present:
        _move(file, aside / file.name)
    for changed in (aside, aside.parent, database.parent):
        backup.flush_folder(changed)


def _move(file: Path, target: Path) -> None:
    """Renames. Only Windows refuses while the server has the file open, so wait for it to let go."""
    for _ in range(MOVE_TRIES):
        try:
            os.rename(file, target)
            return
        except FileNotFoundError:  # SQLite removed it when the server closed the database
            return
        except PermissionError:
            time.sleep(0.1)
    raise Problem("The server still has the database open. "
                  f"Run `sudo systemctl restart {backup.server_name(file)}`.")


def _identity(old: dict | None, copy: dict) -> tuple[str, int]:
    """Section 5.3: which server id and rev counter the restored database gets."""
    # The same server, read soundly: keep the id and the larger counter, so that no rev is used twice.
    if old and old["server"] == copy["server"]:
        return copy["server"], max(old["counter"], copy["counter"])
    # In every other case a new id, so that an old id never comes back with a lower counter.
    return str(uuid.uuid4()), copy["counter"]


def _mark_drive(drive: Path | None, server: str) -> bool:
    """Writes the server's id on the drive. False if the drive is not there."""
    if drive is None or not os.path.ismount(drive):
        return False
    try:
        backup.write_text(drive / backup.MARKER, f"{server}\n")
    except OSError:
        return False
    return True


def _note_new_start(database: Path, restored: dict, marked: bool, former: list[str | None]) -> None:
    """The next backup is measured against the restored database. Nothing else may lower that."""
    status = backup.read_json(backup.status_file(database))
    # A drive that was not there still has a former id. The next backup accepts it and puts it right.
    ids = {*status.get("earlierServers", []), *former, status.get("server")} - {None, restored["server"]}
    status.update(server=restored["server"], records=restored["records"], highestRev=restored["highest_rev"],
                  earlierServers=[] if marked else sorted(ids))
    backup.write_text(backup.status_file(database), json.dumps(status))


def _summary(old: dict | None, restored: dict, drive: Path | None, marked: bool) -> str:
    lines = ["Restored. The server is open again."]
    if old and old["server"] == restored["server"]:
        lines.append(f"Phones that are still connected: {', '.join(restored['tokens']) or 'none'}. "
                     "Any other phone must be connected again (`phones add`). "
                     "Then open the app on each and wait for `Synced`.")
    else:
        lines.append("The server has a new id: BOTH phones must be connected again "
                     "(`phones add iphone`, `phones add android`).")
    if drive and not marked:  # without --drive (a line `deploy` printed) the marker was not asked for
        lines.append("The drive's marker could not be updated (is the drive plugged in?). "
                     "The next backup with the drive puts it right.")
    return "\n".join(lines)


def try_out(drive: Path) -> str:
    """The `restore-test` command: reads the newest copy on the drive, in a temporary folder."""
    if not os.path.ismount(drive):
        raise Problem(f"No drive is mounted at {drive}, so there is no copy to test.")
    copies = backup.dated_copies(drive)
    if not copies:
        raise Problem(f"There is no copy on {drive} to test.")
    newest = copies[-1]
    # The folder and what is in it are deleted at the end, also after an error.
    with tempfile.TemporaryDirectory() as folder:
        trial = Path(folder) / "trial.sqlite"
        try:
            DatabaseFile(newest).copy_to(trial)
            facts = DatabaseFile(trial).check()
            DatabaseFile(trial).read_every_record()
        except (*FILE_ERRORS, ValueError) as why:
            raise Problem(f"THE NEWEST COPY CANNOT BE READ: {newest.name} ({type(why).__name__}).") from None
    return f"{newest.name} can be read: {facts['records']} versions."
