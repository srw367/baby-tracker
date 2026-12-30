"""Runs `baby_server.cli` as its own process, with the few things a PC can't show made up. Not a test.

Settings come from the environment:
    BT_MOUNTS   folders (os.pathsep between them) that count as mount points, as a plugged-in drive does
    BT_ROOT     with BT_DIE_AT=n: the process is killed just before its n-th step on files under this folder
    BT_SOCKETS  a file that gets one line per socket bind or connect

The program must ask `os.path.ismount` (or `Path.is_mount`) whether a folder is a mount point, and copy
the database with `sqlite3.Connection.backup` (SQLite's online backup, design section 8).
"""

import os
import sqlite3
import sys

KILLED = 77  # the exit status of a process that was killed on purpose

_real_ismount = os.path.ismount
_real_connect = sqlite3.connect


def mounted(folders):
    """An `os.path.ismount` for which the given folders are mount points."""
    names = {os.path.normcase(os.path.realpath(folder)) for folder in folders}
    return lambda path: os.path.normcase(os.path.realpath(path)) in names or _real_ismount(path)


def connect_with(backup):
    """A `sqlite3.connect` whose connections copy through `backup(real_backup, source, target, **options)`."""

    class Connection(sqlite3.Connection):
        def backup(self, target, **options):
            return backup(sqlite3.Connection.backup, self, target, **options)

        def execute(self, sql, *args):
            if sql.strip().upper().startswith("COMMIT"):
                _step()
            return super().execute(sql, *args)

    def connect(*args, **kwargs):
        kwargs.setdefault("factory", Connection)
        return _real_connect(*args, **kwargs)

    return connect


_steps = 0


def _step():
    """One step that a power cut could come before."""
    global _steps
    die_at = int(os.environ.get("BT_DIE_AT", "0"))
    if die_at:
        _steps += 1
        if _steps == die_at:
            os._exit(KILLED)


FILE_EVENTS = {"os.rename", "os.remove", "os.rmdir", "os.mkdir", "os.truncate", "os.chmod", "os.link",
               "os.symlink", "shutil.copyfile", "sqlite3.connect"}
WRITING = os.O_WRONLY | os.O_RDWR | os.O_CREAT


def _under_root(value):
    root = os.path.normcase(os.path.realpath(os.environ["BT_ROOT"]))
    if not isinstance(value, (str, bytes, os.PathLike)):
        return False
    name = os.fsdecode(value).removeprefix("file:")
    return root in os.path.normcase(os.path.realpath(name)) or os.path.basename(root) in name


def _audit(event, args):
    if event in ("socket.bind", "socket.connect") and os.environ.get("BT_SOCKETS"):
        with open(os.environ["BT_SOCKETS"], "a", encoding="utf-8") as log:
            log.write(f"{event} {args[1]!r}\n")
    if not os.environ.get("BT_DIE_AT"):
        return
    writes = event == "open" and isinstance(args[2], int) and args[2] & WRITING
    if (writes or event in FILE_EVENTS) and args and any(_under_root(value) for value in args[:2]):
        _step()


def _copy_in_two_halves(real_backup, source, target, **options):
    """Gives a kill the chance to leave half a copy behind."""
    calls = []

    def progress(status, remaining, total):
        if not calls and remaining:
            calls.append(1)
            _step()

    _step()
    options.update(pages=1, progress=progress)
    return real_backup(source, target, **options)


def main():
    mounts = os.environ.get("BT_MOUNTS")
    if mounts:
        os.path.ismount = mounted(mounts.split(os.pathsep))
    if os.environ.get("BT_DIE_AT"):
        sqlite3.connect = connect_with(_copy_in_two_halves)
    sys.addaudithook(_audit)
    from baby_server import cli
    raise SystemExit(cli.main(sys.argv[1:]))


if __name__ == "__main__":
    main()
