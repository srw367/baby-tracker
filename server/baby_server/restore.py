"""Puts a backup copy in place of the database, and tries a copy out (design sections 5.3 and 8).

The rule: nothing is deleted or overwritten. The database that is replaced is moved into set-aside/.

While the note `<database>.restoring` is there, the server does not open the database. It is written before
anything is touched and removed at the very end, so after a power cut the same command just runs again.
"""

import json
import os
import sqlite3
import sys
import tempfile
import time
import uuid
from collections.abc import Callable
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

from . import backup, store
from .backup import FILE_ERRORS, Problem

MOVE_TRIES = 300  # a tenth of a second apart


def run(database: Path, copy: Path, drive: Path, now_ms: int, names: tuple[str, ...],
        phone_list: Callable[[sqlite3.Connection], str]) -> str:
    """The `restore` command. `names` are the phone names and `phone_list` shows the phones."""
    # 1. Try the copy first. If it is no good, nothing has been touched.
    prepared = database.with_name(f"{database.name}.restored.part")
    facts = _prepare(copy, prepared, database)
    # 2. From here on the server answers 503.
    note = _start(database, now_ms)
    old = note["old"]
    # 3. Move the database that is there aside, with its -wal and -shm files.
    _set_aside(database, database.parent / note["aside"])
    # 4. Put the copy in place, with the right server id and rev counter.
    server, counter = _identity(old, facts)
    store.set_server_and_counter(prepared, server, counter)
    backup.publish(prepared, database)
    # 5. The copy may still let a lost phone in: ask.
    _cut_off_phones(database, old, names, phone_list)
    # 6. The drive and the next backup must know which database this is now.
    marked = _mark_drive(drive, server)
    _note_new_start(database, server, marked, [facts["server"], old["server"] if old else None])
    # 7. The server may open the database again.
    backup.restore_note(database).unlink()
    backup.flush_folder(database.parent)
    return _summary(old, server, marked)


def _prepare(copy: Path, prepared: Path, database: Path) -> dict:
    """A checked copy of the backup, under a temporary name beside the database."""
    if not copy.is_file():
        raise Problem(f"There is no file {copy}. Nothing was changed.")
    if database.exists() and copy.samefile(database):
        raise Problem("That is the database itself, not a copy of it. Nothing was changed.")
    backup.remove_temporary(prepared)  # what an interrupted run left
    try:
        store.copy_database(copy, prepared)
        return store.check_database(prepared)
    except FILE_ERRORS as why:
        backup.remove_temporary(prepared)
        raise Problem(f"This copy is no good ({type(why).__name__}: {why}). Nothing was changed. "
                      "Choose another copy.") from None


def _start(database: Path, now_ms: int) -> dict:
    """Writes the note, or reads the one an interrupted run left."""
    note_file = backup.restore_note(database)
    stamp = datetime.fromtimestamp(now_ms / 1000, UTC).strftime("%Y%m%d-%H%M%S")
    new_note = {"aside": f"set-aside/{stamp}"}
    if note_file.exists():
        # An unreadable note: what was there before is unknown, which gives the server a new id.
        note = backup.read_json(note_file) or {**new_note, "old": None}
    else:
        note = new_note
    backup.write_text(note_file, json.dumps(note))
    # Read the database once, before anything is moved. A second run must not take the copy for it.
    if "old" not in note:
        note["old"] = _read_old(database)
        backup.write_text(note_file, json.dumps(note))
    return note


def _read_old(database: Path) -> dict | None:
    """Id, rev counter and cut-off phones of the database being replaced, or None if it can't be read."""
    if not database.is_file():
        return None
    try:
        store.check_database(database)
        store.wait_for_writers(database)  # a request that was being saved is finished now
        return store.read_facts(database)
    except FILE_ERRORS as why:
        if "locked" in str(why):
            raise Problem("The database is busy. Wait a minute, then run the same restore again.") from None
        return None  # damaged, or something else altogether


def _set_aside(database: Path, folder: Path) -> None:
    """Moves the database and its companion files into a folder where none of them is yet."""
    # The database itself goes last, so an interrupted move is finished into the same folder.
    files = [Path(f"{database}{end}") for end in ("-wal", "-shm", "-journal", "")]
    present = [file for file in files if file.exists()]
    if not present:
        return
    aside = backup.free_name(folder, taken=lambda f: any((f / file.name).exists() for file in present))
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
    raise Problem("The server still has the database open. Run `sudo systemctl restart baby-server`, "
                  "then the same restore again.")


def _identity(old: dict | None, copy: dict) -> tuple[str, int]:
    """Section 5.3: which server id and rev counter the restored database gets."""
    # The same server, read soundly: keep the id and the larger counter, so that no rev is used twice.
    if old and old["server"] == copy["server"]:
        return copy["server"], max(old["counter"], copy["counter"])
    # In every other case a new id, so that an old id never comes back with a lower counter.
    return str(uuid.uuid4()), copy["counter"]


def _cut_off_phones(database: Path, old: dict | None, names: tuple[str, ...],
                    phone_list: Callable[[sqlite3.Connection], str]) -> None:
    """Shows the phones of the restored database and revokes the ones named. Waits for an answer."""
    with closing(store.open_store(database)) as db:
        print("\nThe phones in this copy:")
        print(phone_list(db))
        if old and old["cut_off"]:
            print(f"Cut off in the database you are replacing: {' '.join(old['cut_off'])}")
        answer = _ask(names)
        with store.request(db):
            for name in answer:
                store.revoke_phone(db, name)


def _ask(names: tuple[str, ...]) -> list[str]:
    """Asks until the answer is one or more names, or "none"."""
    while True:
        print(f"\nA phone that was lost or cut off since this copy was made can get in again with it.\n"
              f"Which phones must be cut off? Type {' or '.join(names)} (or both, with a space), or none. "
              "Then press Enter.", flush=True)
        line = sys.stdin.readline()
        if not line:
            raise Problem("No answer, so the server stays closed. Run the same restore command again.")
        words = line.lower().split()
        if words == ["none"]:
            return []
        if words and all(word in names for word in words):
            return words


def _mark_drive(drive: Path, server: str) -> bool:
    """Writes the server's id on the drive. False if the drive is not there."""
    if not os.path.ismount(drive):
        return False
    try:
        backup.write_text(drive / backup.MARKER, f"{server}\n")
    except OSError:
        return False
    return True


def _note_new_start(database: Path, server: str, marked: bool, former: list[str | None]) -> None:
    """The next backup is measured against the restored database. Nothing else may lower that."""
    status = backup.read_json(backup.status_file(database))
    before = status.get("server")
    facts = store.read_facts(database)
    status.update(server=server, records=facts["records"], highestRev=facts["highest_rev"])
    # A drive that was not there still has a former id. The next backup accepts it and puts it right.
    if marked:
        status.pop("earlierServers", None)
    else:
        ids = {*status.get("earlierServers", []), *former, before} - {None, server}
        status["earlierServers"] = sorted(ids)
    backup.write_text(backup.status_file(database), json.dumps(status))


def _summary(old: dict | None, server: str, marked: bool) -> str:
    lines = ["\nRestored. The server is open again."]
    if old and old["server"] == server:
        lines.append("Open the app on both phones and wait for `Synced`. A phone that was connected after "
                     "this copy was made must be connected again.")
    else:
        lines.append("The server has a new id: BOTH phones must be connected again "
                     "(`phones add iphone`, `phones add android`).")
    if not marked:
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
            store.copy_database(newest, trial)
            facts = store.check_database(trial)
            store.read_every_record(trial)
        except (*FILE_ERRORS, ValueError) as why:
            raise Problem(f"THE NEWEST COPY CANNOT BE READ: {newest.name} ({type(why).__name__}).") from None
    return f"{newest.name} can be read: {facts['records']} versions."
