# Author: Sam Reed-Weidner
# Written: December 30, 2026
#
# Purpose: Put a backup copy in place of the database, and try a copy out (design sections 5.3 and 8)
#
# The rule: nothing is deleted or overwritten. The database that is replaced is moved into set-aside/.
#
# While the note `<database>.restoring` is there, the server does not open the database. It is written before
# anything is touched and removed at the very end, so after a power cut the same command just runs again.
#
# Modified:
#   SRW 12/30/26 - Rebuilt with the class Restore, the behaviour unchanged
#   SRW 12/30/26 - Logs its steps

from __future__ import annotations

import json
import os
import shlex
import sys
import tempfile
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import ClassVar

from . import backup
from .applog import AppLog
from .backup import NightlyBackup, Problem, ServerName
from .store import DatabaseFile, Facts


class Restore:
    """ One run of the `restore` command: the database, the copy, the drive and the time. It asks nothing. """

    MOVE_TRIES: ClassVar[int] = 300  # a tenth of a second apart
    CODE: ClassVar[Path] = Path(__file__).resolve().parents[1]  # the `server/` folder this program is in

    def __init__(self, database: Path, copy: Path, drive: Path | None, now_ms: int) -> None:
        """ Take what the run works on. Nothing is read yet.

            :param database: The database file
            :param copy: The backup copy that takes its place
            :param drive: The folder where the USB drive is mounted, or None
            :param now_ms: The time (ms, UTC)
        """
        self.database = database
        self.copy = copy
        self.drive = drive
        self.now_ms = now_ms
        self.prepared = database.with_name(f"{database.name}.restored.part")  # the copy, until it takes over

    def run(self) -> str:
        """ Put the copy in place of the database. Raises Problem.

            :return message: What to say
        """
        # 1. Try the copy first. If it is no good, nothing has been touched.
        AppLog.info("restore: started")
        facts = self._prepare()
        AppLog.info(f"restore: the copy is sound, versions={facts.records}")
        # 2. From here on the server answers 503.
        aside, old = self._start()
        AppLog.info("restore: the note is written, the server stays closed")
        # 3. Move the database that is there aside, with its -wal and -shm files.
        self._set_aside(aside)
        AppLog.info("restore: nothing is left in the database's place")
        # 4. Put the copy in place. No phone gets in that the replaced database would not have let in.
        server, counter = self._identity(old, facts)
        DatabaseFile(self.prepared).adjust_restored(server, counter, old.tokens if old else {})
        backup.publish(self.prepared, self.database)
        AppLog.info("restore: the copy is in place")
        # 5. The drive and the next backup must know which database this is now.
        restored = DatabaseFile(self.database).facts()
        marked = self._mark_drive(server)
        self._note_new_start(restored, marked, [facts.server, old.server if old else None])
        # 6. The server may open the database again.
        backup.restore_note(self.database).unlink()
        backup.flush_folder(self.database.parent)
        AppLog.info("restore: finished, the server may open the database")
        return self._summary(old, restored, marked)

    @staticmethod
    def command_line(database: Path, copy: Path | str, drive: Path | str | None = None, code: Path = CODE) -> str:
        """ Write the `restore` command as it can be pasted on the Pi.

            :param database: The database file
            :param copy: The backup copy
            :param drive: The drive, or None
            :param code: The `server/` folder whose program is to run
            :return line: The command
        """
        words = [sys.executable, "-m", "baby_server.cli", "--db", str(database.absolute()), "restore", str(copy)]
        if drive:
            words += ["--drive", str(drive)]
        return f"cd {shlex.quote(str(code))} && sudo -u {ServerName.of(database)} {shlex.join(words)}"

    @classmethod
    def how_to_finish(cls, database: Path) -> str:
        """ Write what is added to every failure while a restore is unfinished.

            :param database: The database file
            :return message: What to run
        """
        note = backup.read_json(backup.restore_note(database))
        line = cls.command_line(database, note.get("copy", "THE-COPY"), note.get("drive"))
        return f"A restore is not finished, so the server stays closed. Finish it with:\n    {line}"

    def _prepare(self) -> Facts:
        """ Make a checked copy of the backup, under a temporary name beside the database. Raises Problem.

            :return facts: What the copy holds
        """
        unchanged = "" if backup.restore_unfinished(self.database) else " Nothing was changed."
        if not self.copy.is_file():
            raise Problem(f"There is no file {self.copy}.{unchanged}")
        if self.database.exists() and self.copy.samefile(self.database):
            raise Problem(f"That is the database itself, not a copy of it.{unchanged}")
        backup.remove_temporary(self.prepared)  # what an interrupted run left
        try:
            DatabaseFile(self.copy).copy_to(self.prepared)
            return DatabaseFile(self.prepared).check()
        except Problem.FILE_ERRORS as why:
            backup.remove_temporary(self.prepared)
            raise Problem(f"This copy is no good ({type(why).__name__}: {why}).{unchanged} "
                          "Choose another copy.") from None

    def _start(self) -> tuple[Path, Facts | None]:
        """ Write the note, or take over the one an interrupted run left.

            :return aside: The folder the replaced database goes to
            :return old: What the replaced database held, or None if it can't be read
        """
        note_file = backup.restore_note(self.database)
        note = backup.read_json(note_file)
        # An unreadable note: what was there before is unknown, which gives the server a new id.
        if note_file.exists() and not note:
            note["old"] = None
        note.setdefault("aside", f"set-aside/{datetime.fromtimestamp(self.now_ms / 1000, UTC):%Y%m%d-%H%M%S}")
        note.update(copy=str(self.copy.absolute()), drive=str(self.drive) if self.drive else None)
        backup.write_text(note_file, json.dumps(note))
        # Read the database once, before anything is moved. A second run must not take the copy for it.
        if "old" not in note:
            read = self._read_old()
            note["old"] = read.to_note() if read else None
            backup.write_text(note_file, json.dumps(note))
        old = Facts.from_note(note["old"]) if note["old"] else None
        return self.database.parent / note["aside"], old

    def _read_old(self) -> Facts | None:
        """ Read the id, rev counter and tokens of the database being replaced. Raises Problem if it is busy.

            :return facts: What it holds, or None if it can't be read
        """
        if not self.database.is_file():
            return None
        try:
            DatabaseFile(self.database).check()
            DatabaseFile(self.database).wait_for_writers()  # a request that was being saved is finished now
            return DatabaseFile(self.database).facts()
        except Problem.FILE_ERRORS as why:
            if "locked" in str(why):
                raise Problem("The database is busy. Wait a minute, then try again.") from None
            AppLog.warning(f"restore: the database being replaced can't be read ({AppLog.where(why)})")
            return None  # damaged, or something else altogether

    def _set_aside(self, folder: Path) -> None:
        """ Move the database and the files SQLite keeps beside it into `folder`, never onto a file.

            The database goes last. So after an interrupted move, `folder` lacks what is still to be moved, and the
            move is finished there. If it already has a file of one of these names (an earlier run got further and
            this one moves the copy it had put in place), the next folder is used: `folder-2`, `folder-3`.

            :param folder: Where they go
        """
        files = [Path(f"{self.database}{end}") for end in ("-wal", "-shm", "-journal", "")]
        present = [file for file in files if file.exists()]
        if not present:
            return
        aside = backup.free_name(folder, taken=lambda to: any((to / file.name).exists() for file in present))
        aside.mkdir(parents=True, exist_ok=True)
        for file in present:
            self._move(file, aside / file.name)
        for changed in (aside, aside.parent, self.database.parent):
            backup.flush_folder(changed)

    @classmethod
    def _move(cls, file: Path, target: Path) -> None:
        """ Rename. Only Windows refuses while the server has the file open, so wait for it to let go.

            :param file: The file
            :param target: Its new name
        """
        for _ in range(cls.MOVE_TRIES):
            try:
                os.rename(file, target)
                return
            except FileNotFoundError:  # SQLite removed it when the server closed the database
                return
            except PermissionError:
                time.sleep(0.1)
        raise Problem("The server still has the database open. "
                      f"Run `sudo systemctl restart {ServerName.of(file)}`.")

    @staticmethod
    def _identity(old: Facts | None, copy: Facts) -> tuple[str, int]:
        """ Decide which server id and rev counter the restored database gets (section 5.3).

            :param old: What the replaced database held, or None
            :param copy: What the copy holds
            :return server: The id
            :return counter: The rev counter
        """
        # The same server, read soundly: keep the id and the larger counter, so that no rev is used twice.
        if old and old.server == copy.server and old.counter is not None:
            return copy.server, max(old.counter, copy.counter)
        # In every other case a new id, so that an old id never comes back with a lower counter.
        return str(uuid.uuid4()), copy.counter

    def _mark_drive(self, server: str) -> bool:
        """ Write the server's id on the drive.

            :param server: The id
            :return marked: False if the drive is not there
        """
        if self.drive is None:
            return False
        if not os.path.ismount(self.drive):
            AppLog.warning("restore: no drive is mounted, so its marker was not written")
            return False
        try:
            backup.write_text(self.drive / NightlyBackup.MARKER, f"{server}\n")
        except OSError as error:
            AppLog.warning(f"restore: the drive's marker could not be written ({AppLog.where(error)})")
            return False
        return True

    def _note_new_start(self, restored: Facts, marked: bool, former: list[str | None]) -> None:
        """ Measure the next backup against the restored database. Nothing else may lower that.

            :param restored: What the restored database holds
            :param marked: Whether the drive has its id now
            :param former: The ids of the copy and of the replaced database
        """
        status = backup.read_json(backup.status_file(self.database))
        # A drive that was not there still has a former id. The next backup accepts it and puts it right.
        ids = {*status.get("earlierServers", []), *former, status.get("server")} - {None, restored.server}
        status.update(server=restored.server, **restored.status_counts(),
                      earlierServers=[] if marked else sorted(ids))
        backup.write_text(backup.status_file(self.database), json.dumps(status))

    def _summary(self, old: Facts | None, restored: Facts, marked: bool) -> str:
        """ Say what was done and what is to do now.

            :param old: What the replaced database held, or None
            :param restored: What the restored database holds
            :param marked: Whether the drive has its id now
            :return message: The lines
        """
        lines = ["Restored. The server is open again."]
        if old and old.server == restored.server:
            lines.append(f"Phones that are still connected: {', '.join(restored.tokens) or 'none'}. "
                         "Any other phone must be connected again (`phones add`). "
                         "Then open the app on each and wait for `Synced`.")
        else:
            lines.append("The server has a new id: BOTH phones must be connected again "
                         "(`phones add iphone`, `phones add android`).")
        if self.drive and not marked:  # without --drive (a line `deploy` printed) the marker was not asked for
            lines.append("The drive's marker could not be updated (is the drive plugged in?). "
                         "The next backup with the drive puts it right.")
        return "\n".join(lines)


def try_out(drive: Path) -> str:
    """ The weekly `restore-test` command: read the newest copy on the drive, in a temporary folder. Raises Problem.

        :param drive: The folder where the USB drive is mounted
        :return message: What to say
    """
    if not os.path.ismount(drive):
        raise Problem(f"No drive is mounted at {drive}, so there is no copy to test.")
    copies = backup.dated_copies(drive)
    if not copies:
        raise Problem(f"There is no copy on {drive} to test.")
    newest = copies[-1]
    AppLog.info(f"restore-test: reading {newest.name}")
    # The folder and what is in it are deleted at the end, also after an error.
    with tempfile.TemporaryDirectory() as folder:
        trial = Path(folder) / "trial.sqlite"
        try:
            DatabaseFile(newest).copy_to(trial)
            facts = DatabaseFile(trial).check()
            DatabaseFile(trial).read_every_record()
        except (*Problem.FILE_ERRORS, ValueError) as why:
            raise Problem(f"THE NEWEST COPY CANNOT BE READ: {newest.name} ({type(why).__name__}).") from None
    AppLog.info(f"restore-test: it can be read, versions={facts.records}")
    return f"{newest.name} can be read: {facts.records} versions."
