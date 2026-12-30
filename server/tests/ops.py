"""Helpers for the tests of backup, restore, the start command and deploy. All data is made up.

THE COMMANDS THESE TESTS ASSUME (all `python -m baby_server.cli --db PATH ...`; the design names the
first five, the rest is the simplest choice):

    check                               is the database sound? changes nothing. Exit 0 or 1
    backup --drive FOLDER [--new-drive] the nightly copy. `--new-drive` writes the marker on an empty drive
    restore FILE --drive FOLDER         puts the copy FILE in place of the database, then asks which phones
                                        to revoke: names (`iphone`, `android`) or `none`, on one line.
                                        The question contains the word "none". It reads standard input
    restore-test --drive FOLDER         reads the newest copy on the drive in a temporary folder
    serve --app FOLDER --version TEXT [--port N]
                                        without --port it uses the socket systemd holds (LISTEN_FDS)
    deploy RELEASE --current LINK --port N [--wait SECONDS] [--restart COMMAND ...]
                                        RELEASE holds `server/`, `app/` and `version.txt`; LINK is the
                                        `current` link; COMMAND (last on the line) restarts the service,
                                        default `systemctl restart baby-server`

Exit status: 0 done, 1 not done (argparse's own 2 never counts as a refusal).

Files:
    DRIVE/baby-server-id.txt            the marker: the database's `server` id
    DRIVE/baby-YYYY-MM-DD.sqlite        a copy, named by the UTC date
    anywhere under the database's folder, baby-YYYY-MM-DD.sqlite: the copy on the SD card
    server/systemd/*.socket|service|timer, server/host.env (ignored by git)
"""

import hashlib
import io
import os
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

from api_client import Phone, Server, call, uid
from baby_server import api, cli, store
from builders import T0, entry, item
from cli_runner import connect_with, mounted

SERVER = Path(__file__).resolve().parents[1]
RUNNER = SERVER / "tests" / "cli_runner.py"
DAY = 24 * 3600 * 1000
MARKER = "baby-server-id.txt"
TOKENS = {"iphone": "made-up-token-one", "android": "made-up-token-two"}


def at(text):
    """UTC ms of "2027-01-15 03:00"."""
    return int(datetime.fromisoformat(text).replace(tzinfo=UTC).timestamp() * 1000)


NIGHT = at("2027-01-15 08:00")


def date_of(ms):
    return datetime.fromtimestamp(ms / 1000, UTC).strftime("%Y-%m-%d")


class Home:
    """A database with both phones connected, a drive beside it, and nothing else."""

    def __init__(self, folder, entries=3):
        self.root = Path(folder)
        self.db = self.root / "data" / "baby.sqlite"
        self.drive = self.root / "drive"
        self.db.parent.mkdir(parents=True)
        self.drive.mkdir()
        with closing(store.open_store(self.db)) as db, store.request(db):
            for number, name in enumerate(TOKENS, 1):
                store.set_code(db, name, "made-up", T0)
                phone = next(p["id"] for p in store.phones(db) if p["name"] == name)
                store.connect_phone(db, phone, uid(number), api.secret_hash(TOKENS[name]))
        self.add(*(f"made-up entry {n}" for n in range(entries)))

    def add(self, *comments, size=0, db_path=None):
        """One new entry per comment, as the server stores a pushed one."""
        with closing(store.open_store(db_path or self.db)) as db, store.request(db):
            count = db.execute("SELECT COUNT(*) FROM versions").fetchone()[0]
            for n, comment in enumerate(comments, count + 1):
                record = entry(id=uid(1000 + n), comment=comment, details={"type": "wet", "pad": "x" * size})
                store.push(db, [item(record)], uid(101), 1, T0 + n)

    def sql(self, statement, *values, path=None):
        with closing(sqlite3.connect(path or self.db)) as db, db:
            return db.execute(statement, values).fetchall()

    def server_id(self, path=None):
        return self.sql("SELECT value FROM meta WHERE key = 'server'", path=path)[0][0]

    def counter(self):
        return int(self.sql("SELECT value FROM meta WHERE key = 'rev'")[0][0])

    def set_counter(self, value):
        self.sql("UPDATE meta SET value = ? WHERE key = 'rev'", str(value))

    def bodies(self, path=None):
        return [row[0] for row in self.sql("SELECT body FROM versions ORDER BY rev", path=path)]

    def revoked(self, name):
        return self.sql("SELECT token_hash IS NULL, revoked FROM phones WHERE name = ?", name)[0] == (1, 1)

    def revoke(self, name):
        with closing(store.open_store(self.db)) as db, store.request(db):
            store.revoke_phone(db, name)

    def marker(self):
        return (self.drive / MARKER).read_text(encoding="utf-8").strip()

    def copies(self):
        """The dated copies on the drive, oldest name first."""
        return sorted(self.drive.glob("baby-????-??-??.sqlite"))

    def card_copies(self):
        """The copies on the SD card: under the database's folder."""
        return sorted(self.db.parent.rglob("baby-????-??-??.sqlite"), key=lambda p: p.name)

    def health(self):
        """What a server started now answers to `health`. The database is let go of again."""
        opened, real = [], store.open_store

        def open_and_note(path):
            opened.append(real(path))
            return opened[-1]

        store.open_store = open_and_note
        try:
            app = api.create_app(self.db, self.root, version="0.0.0")
            return call(app, "GET", "/baby-tracker/api/health").status
        finally:
            store.open_store = real
            for connection in opened:
                connection.close()

    def phone(self, name="android"):
        """A connected phone on a server of its own. It keeps the database open."""
        server = Server(self.db, self.root)
        number = list(TOKENS).index(name) + 1
        return Phone(server, TOKENS[name], uid(number), self.server_id(), uid(100 + number))


class Result:
    def __init__(self, code, out, err):
        self.code, self.out, self.err = code, out, err
        self.text = out + err

    def ok(self):
        assert self.code == 0, f"exit {self.code}: {self.text[-600:]}"
        return self

    def refused(self):
        """The command understood what it was asked and could not do it."""
        assert self.code == 1, f"expected exit 1, got {self.code}: {self.text[-600:]}"
        return self


def run(home, *words, capsys, monkeypatch, answer="", now=NIGHT, mounts=None):
    """One command in this process, with the drive counting as mounted."""
    capsys.readouterr()
    with monkeypatch.context() as patch:
        patch.setattr(os.path, "ismount", mounted([home.drive] if mounts is None else mounts))
        patch.setattr(sys, "stdin", io.StringIO(answer))
        try:
            code = cli.main(["--db", str(home.db), *map(str, words)], now_ms=lambda: now)
        except SystemExit as exit_:
            code = exit_.code
        except EOFError:
            code = "stopped with EOFError"
    captured = capsys.readouterr()
    return Result(code, captured.out, captured.err)


def environment(home, **more):
    env = {**os.environ, "PYTHONPATH": os.pathsep.join([str(SERVER), str(SERVER / "tests")]),
           "PYTHONUNBUFFERED": "1", "PYTHONDONTWRITEBYTECODE": "1", "BT_MOUNTS": str(home.drive)}
    env.pop("BT_DIE_AT", None)
    env.update({key: str(value) for key, value in more.items()})
    return env


def command(home, *words):
    return [sys.executable, str(RUNNER), "--db", str(home.db), *map(str, words)]


def process(home, *words, answer="", timeout=60, umask=None, **env):
    """One command as a process of its own."""
    options = {} if umask is None else {"preexec_fn": lambda: os.umask(umask)}
    done = subprocess.run(command(home, *words), input=answer, capture_output=True, text=True, timeout=timeout,
                          env=environment(home, **env), **options)
    return Result(done.returncode, done.stdout, done.stderr)


def new_drive(home, capsys, monkeypatch, now=NIGHT - DAY):
    """Marks the drive; this also makes its first copy, dated the day before NIGHT."""
    run(home, "backup", "--drive", home.drive, "--new-drive", capsys=capsys, monkeypatch=monkeypatch, now=now).ok()


def backup(home, capsys, monkeypatch, now=NIGHT, **options):
    return run(home, "backup", "--drive", home.drive, capsys=capsys, monkeypatch=monkeypatch, now=now, **options)


def snapshot(folder):
    """Name and content hash of every file under the folder."""
    return {p.relative_to(folder).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(Path(folder).rglob("*")) if p.is_file()}


def assert_sound(path):
    """A complete database of this program. Read from a copy, so that the file itself is not touched."""
    with tempfile.TemporaryDirectory() as folder:
        copy = shutil.copy(path, Path(folder) / "copy.sqlite")
        with closing(sqlite3.connect(copy)) as db:
            assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)], path
            assert db.execute("SELECT value FROM meta WHERE key = 'server'").fetchone(), path
            db.execute("SELECT COUNT(*) FROM versions").fetchone()


def truncate(path):
    """Damages a database: cuts it off in the middle."""
    data = Path(path).read_bytes()
    Path(path).write_bytes(data[:len(data) // 2])


def copy_hook(monkeypatch, backup_):
    monkeypatch.setattr(sqlite3, "connect", connect_with(backup_))


def killed_at_each_step(template, words, answer="", limit=80):
    """Runs the command again and again from the same start, killed before step 1, 2, 3 and so on, and at
    last not at all. Returns [(Home as the kill left it)] and checks that the unharmed run succeeds.
    """
    from concurrent.futures import ThreadPoolExecutor

    from cli_runner import KILLED

    def attempt(number):
        folder = template.root.parent / f"killed-{number}"
        shutil.copytree(template.root, folder)
        home = Home.__new__(Home)
        home.root, home.db, home.drive = folder, folder / "data" / "baby.sqlite", folder / "drive"
        args = [home.root / w.relative_to(template.root) if isinstance(w, Path) else w for w in words]
        result = process(home, *args, answer=answer, BT_ROOT=home.root, BT_DIE_AT=number)
        return home, args, result

    cut = []
    with ThreadPoolExecutor(8) as pool:
        for first in range(1, limit, 8):
            for home, args, result in pool.map(attempt, range(first, first + 8)):
                if result.code != KILLED:
                    result.ok()
                    assert len(cut) >= 3, "the command took too few steps for this test to mean anything"
                    return cut
                cut.append((home, args))
    raise AssertionError(f"more than {limit} steps")


# Real servers on this PC.

def free_port():
    for port in range(8400, 8500):
        with socket.socket() as probe:
            try:
                probe.bind(("127.0.0.1", port))
            except OSError:
                continue
        return port
    raise AssertionError("no free port from 8400 to 8499")


def fetch(port, path):
    """(status, body) of a GET on 127.0.0.1; (None, b"") when nothing answers."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(f"http://127.0.0.1:{port}{path}", timeout=5) as reply:
            return reply.status, reply.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()
    except OSError:
        return None, b""


def health(port):
    return fetch(port, "/baby-tracker/api/health")[0]


def wait_for(condition, seconds=20):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if condition():
            return True
        time.sleep(0.05)
    return False


class Running:
    """`serve` as a process of its own."""

    def __init__(self, home, app_files, **env):
        self.port = free_port()
        self.process = subprocess.Popen(
            command(home, "serve", "--app", app_files, "--version", "0.4.0", "--port", self.port),
            env=environment(home, **env), stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def __enter__(self):
        wait_for(lambda: self.process.poll() is not None or health(self.port) is not None)
        if self.process.poll() is not None or health(self.port) is None:
            self.process.kill()
            raise AssertionError(f"serve did not start: {self.process.communicate()[1][-600:]}")
        return self

    def __exit__(self, *error):
        self.process.kill()
        self.process.communicate()


class Asking:
    """`restore` as a process of its own, stopped at its question about the phones."""

    def __init__(self, home, file):
        self.process = subprocess.Popen(
            command(home, "restore", file, "--drive", home.drive), env=environment(home),
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.said = bytearray()
        self.reader = threading.Thread(target=self._read, daemon=True)
        self.reader.start()

    def _read(self):
        while byte := self.process.stdout.read(1):
            self.said += byte

    def wait_for_question(self):
        asked = wait_for(lambda: b"none" in bytes(self.said).lower() or self.process.poll() is not None)
        assert asked and self.process.poll() is None, f"no question: {bytes(self.said)[-600:]!r}"

    def answer(self, line):
        self.process.stdin.write(f"{line}\n".encode())
        self.process.stdin.close()
        return self.process.wait(timeout=60)

    def __enter__(self):
        return self

    def __exit__(self, *error):
        if self.process.poll() is None:
            self.process.kill()
        self.process.wait()
