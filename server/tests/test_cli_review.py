"""The findings of the two reviews of piece 7 (#256). Made-up data; see ops.py."""

import json
import os
import shlex
import shutil
import sqlite3
import stat
from contextlib import closing, contextmanager
from pathlib import Path
from types import SimpleNamespace

import pytest

import ops
from api_client import uid
from baby_server import backup, deploy, restore
from baby_server.store import Store
from builders import entry, item


@pytest.fixture
def tools(capsys, monkeypatch):
    return {"capsys": capsys, "monkeypatch": monkeypatch}


@pytest.fixture
def home(tmp_path):
    return ops.Home(tmp_path / "home")


@pytest.fixture
def ready(home, tools):
    ops.new_drive(home, **tools)
    return home


def restore_(home, tools, file=None):
    return ops.run(home, "restore", file or home.copies()[0], "--drive", home.drive, **tools)


def fail(*args, **kwargs):
    raise OSError("made-up fault")


def change(path, *statements):
    with closing(sqlite3.connect(path)) as db, db:
        for statement in statements:
            db.execute(statement)


def break_index(path):
    """Changes one key in an index: the table and the counts stay right, only `integrity_check` sees it."""
    with closing(sqlite3.connect(path)) as db:
        page = db.execute("SELECT rootpage FROM sqlite_master WHERE name = 'versions_key'").fetchone()[0]
        size = db.execute("PRAGMA page_size").fetchone()[0]
    data = bytearray(Path(path).read_bytes())
    at = data.index(uid(1001).encode(), (page - 1) * size, page * size)
    data[at + len(uid(1001)) - 1] ^= 1
    Path(path).write_bytes(data)


def readme():
    return (ops.SERVER / "README.md").read_text(encoding="utf-8")


def server_file(name):
    return (ops.SERVER / name).read_text(encoding="utf-8")


def copy_first(database, now):
    """Deploy's copy before an update. That step uses neither the release nor the link."""
    return deploy.Deploy(database, Path("unused"), Path("unused"), 8400, now, 0, None)._copy_database_first()


# S1: deploy runs as root.

def test_P_05_as_root_deploy_works_in_the_servers_folder_as_its_owner(home, monkeypatch):
    who, seen = {"uid": 0, "gid": 0}, []
    for name, value in {"geteuid": lambda: who["uid"], "getegid": lambda: who["gid"], "getgroups": lambda: [0],
                        "setgroups": lambda groups: None, "chown": lambda *words: None,
                        "seteuid": lambda value: who.update(uid=value),
                        "setegid": lambda value: who.update(gid=value)}.items():
        monkeypatch.setattr(os, name, value, raising=False)
    real = Path.stat
    monkeypatch.setattr(Path, "stat", lambda self, **kw: SimpleNamespace(st_uid=999, st_gid=998,
                        st_mode=real(self).st_mode) if self == home.db.parent else real(self, **kw))

    def noting(function):
        def wrapped(*words, **options):
            seen.append((who["uid"], who["gid"]))
            return function(*words, **options)
        return wrapped

    for owner, name in ((Path, "mkdir"), (Path, "unlink"), (backup, "copy_checked")):
        monkeypatch.setattr(owner, name, noting(getattr(owner, name)))
    for night in range(4):  # the fourth removes the first
        copy_first(home.db, ops.NIGHT + night * ops.DAY)
    assert seen and set(seen) == {(999, 998)}
    assert who == {"uid": 0, "gid": 0}


# S3 and the other things the README must say.

def test_P_05_the_readme_shows_how_to_cut_off_a_lost_phone_and_after_disconnect():
    text = readme()
    assert any("baby_server.cli" in line and "phones revoke" in line for line in text.splitlines())
    assert "Disconnect" in text


@pytest.mark.parametrize("words", ["new SD card", "umount /mnt/baby-backup", "DOES NOT ANSWER EITHER"])
def test_N_08_P_07_the_readme_covers_a_dead_card_a_replugged_drive_and_a_failed_update(words):
    assert words in readme()


# S4: a database must be exactly one of ours.

@pytest.mark.parametrize("statement", [
    "CREATE TRIGGER back_in AFTER UPDATE ON phones BEGIN UPDATE phones SET token_hash = 'x'; END",
    "CREATE VIEW extra AS SELECT 1", "CREATE TABLE extra (x)", "DROP TRIGGER versions_no_delete"])
def test_P_07_a_copy_whose_tables_are_not_exactly_ours_is_refused(ready, tools, statement):
    change(ready.copies()[0], statement)
    before = ready.db.read_bytes()
    restore_(ready, tools).refused()
    assert ready.db.read_bytes() == before and not backup.restore_unfinished(ready.db)


@pytest.mark.parametrize("statement", [
    "UPDATE meta SET value = 'x' WHERE key = 'rev'", "UPDATE meta SET value = '99999999999999' WHERE key = 'rev'",
    "UPDATE meta SET value = 'not an id' WHERE key = 'server'", "UPDATE meta SET value = x'00' WHERE key = 'server'",
    "DELETE FROM meta WHERE key = 'rev'", "INSERT INTO meta VALUES ('more', '1')"])
def test_P_07_check_refuses_a_meta_table_that_is_not_valid(home, tools, statement):
    change(home.db, statement)
    ops.run(home, "check", **tools).refused()


def test_P_07_check_refuses_a_file_larger_than_the_server_makes_them(home, tools, monkeypatch):
    monkeypatch.setattr(Store, "MAX_DB_BYTES", 1000)
    assert "larger" in ops.run(home, "check", **tools).refused().err


@pytest.mark.parametrize("statement", ["UPDATE meta SET value = 'x' WHERE key = 'rev'",
                                       "DELETE FROM meta WHERE key = 'server'", "CREATE TABLE extra (x)"])
def test_BKP_03_a_database_that_is_not_quite_right_still_gets_a_copy_on_the_sd_card(ready, tools, statement):
    change(ready.db, statement)
    before = ops.snapshot(ready.drive)
    for night in range(5):
        result = ops.backup(ready, now=ops.NIGHT + night * ops.DAY, **tools).refused()
        assert "SD card" in result.err
    assert ops.snapshot(ready.drive) == before
    assert len(ready.card_copies()) == 5, "copies that restore would refuse push no other copy out"


# S5: install.sh runs as root.

def test_P_05_install_runs_python_isolated_and_from_the_root_folder():
    lines = [line.strip() for line in server_file("install.sh").splitlines() if not line.strip().startswith("#")]
    python = [n for n, line in enumerate(lines) if "python" in line and " -m " in line]
    assert python and all(" -I " in lines[n] for n in python)
    assert lines.index("cd /") < python[0]


# C1: neither release answers after an update.

def test_N_06_N_07_deploy_prints_the_restore_line_when_no_release_answers(home, tools, tmp_path, monkeypatch):
    releases = []
    for name in ("old", "new"):
        for part in deploy.Deploy.NEEDED:
            (tmp_path / name / part).parent.mkdir(parents=True, exist_ok=True)
            (tmp_path / name / part).write_text("made up", encoding="utf-8")
        releases.append(tmp_path / name)
    try:
        os.symlink(releases[0], tmp_path / "current", target_is_directory=True)
    except OSError:
        pytest.skip("this computer may not make links; CI runs this on Linux")
    monkeypatch.setattr(deploy.Deploy, "_starts", lambda *words: False)
    before = home.bodies()
    result = ops.run(home, "deploy", releases[1], "--current", tmp_path / "current", "--port", 8400,
                     "--restart", "unused", **tools).refused()
    home.add("made up, after the update")
    line = next(line for line in result.err.splitlines() if "baby_server.cli" in line and " restore " in line)
    words = shlex.split(line)
    assert words[0] == "cd" and "sudo -u baby-server" in line
    ops.run(home, *words[words.index("baby_server.cli") + 3:], **tools).ok()
    assert home.bodies() == before


def test_P_07_restore_works_without_a_drive(ready, tools):
    ops.run(ready, "restore", ready.copies()[0], **tools).ok()


# C2: one virtual environment per release.

def test_N_06_each_release_brings_its_own_libraries():
    for path in (ops.SERVER / "systemd").glob("*.service"):
        assert "ExecStart=/opt/baby-server/current/venv/bin/python " in path.read_text(encoding="utf-8"), path.name
    text = server_file("install.sh")
    assert '-m venv "$target/venv"' in text
    # A half installed release never becomes `newest`, so running it again puts it right.
    assert text.index("pip install") < text.index("/opt/baby-server/newest")
    assert "/opt/baby-server/venv" not in text + readme()


# C3: SD copies of another database are not pruned.

def test_BKP_03_copies_of_another_database_on_the_card_are_left_alone(ready, tools):
    shutil.rmtree(ready.drive)
    for night in range(3):
        ops.backup(ready, now=ops.NIGHT + night * ops.DAY, **tools).refused()
    old = [p.name for p in ready.card_copies()]
    ready.sql("UPDATE meta SET value = ? WHERE key = 'server'", uid(999))
    for night in range(3, 8):
        ops.backup(ready, now=ops.NIGHT + night * ops.DAY, **tools).refused()
    names = [p.name for p in ready.card_copies()]
    assert set(old) <= set(names) and len(names) == 6


# C4: what an unfinished restore says.

def test_P_07_while_a_restore_is_unfinished_every_refusal_says_how_to_finish(ready, tools, monkeypatch):
    good = ready.copies()[0]
    with monkeypatch.context() as patch:
        patch.setattr(restore.Restore, "_set_aside", fail)
        first = restore_(ready, tools).refused()
    bad = ready.root / "bad.sqlite"
    bad.write_bytes(b"made up" * 100)
    for result in (first, restore_(ready, tools, file=bad).refused(), ops.backup(ready, **tools).refused(),
                   ops.run(ready, "phones", "list", **tools).refused()):
        assert "Nothing was changed" not in result.text
        assert "stays closed" in result.err and "sudo -u baby-server" in result.err
        assert "restore" in result.err and str(good) in result.err


# C5: what had no test.

def test_P_06_BKP_01_a_copy_with_a_broken_index_is_refused(ready, tools):
    break_index(ready.db)
    before = ops.snapshot(ready.drive)
    ops.backup(ready, **tools).refused()
    assert ops.snapshot(ready.drive) == before and not ready.card_copies()


def test_P_07_restore_refuses_a_copy_with_a_broken_index(ready, tools):
    break_index(ready.copies()[0])
    restore_(ready, tools).refused()


def test_P_07_the_wal_file_of_an_unreadable_database_is_moved_aside(ready, tools):
    wal = Path(f"{ready.db}-wal")
    ready.db.write_bytes(b"made up, no database " * 100)
    wal.write_bytes(b"made up, only in the wal file")
    restore_(ready, tools).ok()
    assert not wal.exists()
    aside = list((ready.db.parent / "set-aside").rglob(wal.name))
    assert [p.read_bytes() for p in aside] == [b"made up, only in the wal file"]


@pytest.mark.parametrize("call", ["sync", "pair"])
def test_P_07_a_request_already_under_way_saves_nothing_once_a_restore_began(home, app_files, monkeypatch, call):
    phone = home.phone()
    code = "ABCDEFGHJK"
    with closing(Store(home.db)) as store, store.request():
        store.set_code("iphone", ops.api.secret_hash(code), phone.home.clock.now + 60_000)
    before = home.sql("SELECT * FROM phones"), home.bodies()
    real = Store.request

    @contextmanager
    def request(store):
        with real(store):
            backup.restore_note(home.db).write_text("{}")  # the restore began after the request was let in
            yield

    monkeypatch.setattr(Store, "request", request)
    if call == "sync":
        reply = phone.send(phone.body([item(entry())]))
    else:
        reply = phone.home.pair(code, uid(1))
    assert reply.status == 503
    assert (home.sql("SELECT * FROM phones"), home.bodies()) == before


def test_P_06_BKP_01_a_copy_is_flushed_before_it_gets_its_name_and_its_folder_after(ready, tools, monkeypatch):
    events, real_fsync, real_replace = [], os.fsync, os.replace

    def fsync(handle):
        found = os.fstat(handle)
        events.append("folder" if stat.S_ISDIR(found.st_mode) else found.st_ino)
        real_fsync(handle)

    def replace(source, target):
        events.append((os.stat(source).st_ino, Path(target).name))
        real_replace(source, target)

    monkeypatch.setattr(os, "fsync", fsync)
    monkeypatch.setattr(os, "replace", replace)
    ops.backup(ready, **tools).ok()
    named = [n for n, event in enumerate(events) if isinstance(event, tuple)]
    assert len(named) == 2, "the copy and the status file"
    for n in named:
        assert events[n][0] in events[:n], f"{events[n][1]} got its name before it was on disk"
        if os.name == "posix":
            assert events[n + 1] == "folder"


# The smaller points.

def test_P_06_a_backup_time_from_a_clock_that_was_ahead_is_forgotten(ready, tools):
    status = backup.read_json(backup.status_file(ready.db))
    backup.status_file(ready.db).write_text(json.dumps({**status, "backupAt": ops.at("2031-01-01")}))
    shutil.rmtree(ready.drive)
    ops.backup(ready, **tools).refused()
    assert ready.phone().sync()["backupAt"] is None
    assert backup.read_json(backup.status_file(ready.db))["records"] == status["records"]


def test_N_07_deploy_keeps_its_new_copy_when_the_clock_is_behind(home):
    for night in range(3):
        copy_first(home.db, ops.NIGHT + night * ops.DAY)
    copy = copy_first(home.db, ops.NIGHT - 100 * ops.DAY)
    assert copy.is_file() and len(list(copy.parent.iterdir())) == 3


def test_P_06_new_drive_on_another_databases_drive_says_what_to_do(ready, tools):
    (ready.drive / ops.MARKER).write_text(uid(999), encoding="utf-8")
    err = ops.run(ready, "backup", "--drive", ready.drive, "--new-drive", **tools).refused().err
    assert "needs --new-drive" not in err and "another database" in err and ops.MARKER in err


def test_P_06_a_restore_during_a_backup_keeps_its_own_starting_point(ready, tools, monkeypatch):
    status = backup.status_file(ready.db)
    restored = {**backup.read_json(status), "records": 1, "highestRev": 1}
    real = backup.copy_checked

    def copy_and_meanwhile_restore(*words, **options):
        facts = real(*words, **options)
        status.write_text(json.dumps(restored))
        return facts

    with monkeypatch.context() as patch:
        patch.setattr(backup, "copy_checked", copy_and_meanwhile_restore)
        assert "again" in ops.backup(ready, **tools).refused().err
    assert backup.read_json(status) == restored
    ops.backup(ready, **tools).ok()
