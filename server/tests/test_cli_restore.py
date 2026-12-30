"""`restore`, `check` and `restore-test` (design sections 5.3 and 8; P-07, BKP-02, BKP-04). See ops.py."""

import os
import shutil
import sqlite3
import stat
import subprocess
import tempfile
import threading
from contextlib import closing

import pytest

import ops
from api_client import uid
from baby_server import backup
from baby_server.store import DatabaseFile, Store

ONLY_NOW = "made up, only in the current database"


@pytest.fixture
def tools(capsys, monkeypatch):
    return {"capsys": capsys, "monkeypatch": monkeypatch}


@pytest.fixture
def home(tmp_path, tools):
    """A backup on the drive; after it one more entry, and the iPhone was revoked."""
    home = ops.Home(tmp_path / "home")
    ops.new_drive(home, **tools)
    home.backup = home.copies()[0]
    home.in_backup = home.bodies()
    home.add(ONLY_NOW)
    home.revoke("iphone")
    return home


def restore(home, tools, file=None, **options):
    return ops.run(home, "restore", file or home.backup, "--drive", home.drive, **tools, **options)


def kept_somewhere(home, text=ONLY_NOW):
    """Whether a file beside the live database still has the text: moved aside, never deleted."""
    return any(text.encode() in path.read_bytes() for path in home.db.parent.rglob("*")
               if path.is_file() and path not in (home.db, ops.Path(f"{home.db}-wal")))


def test_P_07_BKP_02_the_data_is_the_backups(home, tools):
    backup_before = ops.snapshot(home.drive)[home.backup.name]
    restore(home, tools).ok()
    assert home.bodies() == home.in_backup
    assert home.health() == 200
    assert ops.snapshot(home.drive)[home.backup.name] == backup_before, "the backup is copied, not moved"


def test_P_07_the_old_database_is_moved_aside_never_deleted(home, tools):
    restore(home, tools).ok()
    assert kept_somewhere(home)


def test_P_07_a_second_restore_keeps_what_the_first_one_put_aside(home, tools):
    restore(home, tools).ok()
    home.add("made up, after the first restore")
    restore(home, tools).ok()
    assert kept_somewhere(home)
    assert kept_somewhere(home, "made up, after the first restore")


def test_P_07_after_a_power_cut_the_wal_file_is_moved_with_its_database(home, tools):
    kept = {}
    with closing(Store(home.db)):
        home.add("made up, still in the wal file")
        for suffix in ("", "-wal", "-shm"):
            kept[suffix] = ops.Path(f"{home.db}{suffix}").read_bytes()
    for suffix, data in kept.items():
        ops.Path(f"{home.db}{suffix}").write_bytes(data)
    restore(home, tools).ok()
    assert home.bodies() == home.in_backup, "the old wal file was applied to the restored database"
    assert kept_somewhere(home, "made up, still in the wal file")


def test_D_04_P_07_the_same_server_keeps_its_id_and_the_larger_rev_counter(home, tools):
    before, counter = home.server_id(), home.counter()
    restore(home, tools).ok()
    assert home.server_id() == before
    assert home.counter() == counter
    assert home.marker() == before


def test_D_04_P_07_the_backups_counter_is_kept_when_it_is_the_larger(home, tools):
    in_backup = int(home.sql("SELECT value FROM meta WHERE key = 'rev'", path=home.backup)[0][0])
    home.set_counter(5)
    restore(home, tools).ok()
    assert home.counter() == in_backup


def test_D_04_P_07_a_clock_that_once_ran_ahead_does_not_lock_the_phones_out(home, tools):
    home.set_counter(ops.at("2031-01-01"))
    restore(home, tools).ok()
    reply = home.phone().sync(seen=ops.at("2031-01-01"))
    assert reply["stop"] == "lost-changes"


def foreign(path):
    path.unlink()
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("CREATE TABLE notes (text TEXT)")
        db.execute("INSERT INTO notes VALUES (?)", (ONLY_NOW,))


def garbage(path):
    path.write_bytes(ONLY_NOW.encode() * 500)


def other_id(path):
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("UPDATE meta SET value = ? WHERE key = 'server'", (uid(999),))


@pytest.mark.parametrize("spoil", [foreign, garbage, other_id, ops.Path.unlink],
                         ids=["foreign", "unreadable", "other-id", "missing"])
def test_D_04_P_07_without_a_readable_file_of_the_same_server_the_server_gets_a_new_id(home, tools, spoil):
    old = home.server_id()
    spoil(home.db)
    result = restore(home, tools).ok()
    new = home.server_id()
    assert new not in (old, uid(999))
    assert home.marker() == new, "the drive's marker follows"
    assert home.revoked("iphone")
    assert home.revoked("android") == (spoil is not other_id), "unreadable: no token of the copy is trusted"
    assert "connect" in result.text.lower(), "it says that both phones must be connected again"
    assert home.bodies() == home.in_backup
    if spoil in (foreign, garbage):
        assert kept_somewhere(home)
    ops.backup(home, **tools).ok()


def test_P_07_without_the_drive_it_restores_the_sd_card_copy(home, tools):
    copy = shutil.copy(home.backup, home.db.parent / "card-copy.sqlite")
    shutil.rmtree(home.drive)
    result = restore(home, tools, file=ops.Path(copy)).ok()
    assert home.bodies() == home.in_backup
    assert "marker" in result.text.lower() or "drive" in result.text.lower(), "the marker could not be updated"


def damaged(home):
    ops.truncate(home.backup)


def not_ours(home):
    foreign(home.backup)


def empty_file(home):
    home.backup.write_bytes(b"")


def missing(home):
    home.backup.unlink()


def newer(home):
    home.sql("PRAGMA user_version = 99", path=home.backup)


@pytest.mark.parametrize("spoil", [damaged, not_ours, empty_file, missing, newer])
def test_P_07_a_backup_that_is_no_good_stops_everything(home, tools, spoil):
    spoil(home)
    bodies, server, counter, marker = home.bodies(), home.server_id(), home.counter(), home.marker()
    restore(home, tools).refused()
    assert (home.bodies(), home.server_id(), home.counter(), home.marker()) == (bodies, server, counter, marker)
    assert home.health() == 200, "the server goes on with its database"


def status(home, name):
    """What a phone with the made-up token of `name` is answered."""
    phone = home.phone(name)
    return phone.send(phone.body()).status


def test_P_07_BKP_04_a_phone_cut_off_since_the_copy_stays_out_without_a_question(home, tools):
    result = restore(home, tools).ok()  # nothing to read on standard input
    assert home.revoked("iphone") and not home.revoked("android")
    assert "android" in result.out
    assert (status(home, "iphone"), status(home, "android")) == (401, 200)


def test_P_07_BKP_04_a_lost_phones_token_does_not_come_back_with_a_new_phone_of_its_name(home, tools):
    home.sql("UPDATE phones SET token_hash = ?, revoked = 0 WHERE name = 'iphone'",
             ops.api.secret_hash("made-up-token-of-the-new-iphone"))
    restore(home, tools).ok()
    assert status(home, "iphone") == 401
    assert home.revoked("iphone") and not home.revoked("android")


def test_P_07_BKP_04_an_interrupted_restore_keeps_the_server_closed(home, tools, monkeypatch):
    def cut(*words):
        raise OSError("made-up fault")

    with monkeypatch.context() as patch:
        patch.setattr(DatabaseFile, "adjust_restored", cut)
        restore(home, tools).refused()
    assert home.health() == 503
    restore(home, tools).ok()
    assert home.health() == 200 and home.revoked("iphone")
    assert kept_somewhere(home)


def test_P_07_BKP_02_the_running_server_lets_go_and_answers_503_until_the_answer(home, app_files):
    home.sql("UPDATE phones SET token_hash = ?, revoked = 0 WHERE name = 'iphone'",
             ops.api.secret_hash(ops.TOKENS["iphone"]))
    stop = threading.Event()
    with ops.Running(home, app_files) as server:
        assert ops.health(server.port) == 200  # it holds the database now

        def knock():  # a phone, or anyone, keeps asking; Windows can't move a file that is open
            while os.name == "nt" and not stop.wait(0.1):
                ops.health(server.port)

        knocking = threading.Thread(target=knock)
        knocking.start()
        try:
            writer = sqlite3.connect(home.db, autocommit=True)
            writer.execute("BEGIN IMMEDIATE")  # restore waits for this, after it has closed the server
            restoring = subprocess.Popen(ops.command(home, "restore", home.backup, "--drive", home.drive),
                                         env=ops.environment(home), stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            try:
                assert ops.wait_for(lambda: backup.restore_unfinished(home.db))
                assert ops.health(server.port) == 503
                assert ops.fetch(server.port, "/baby-tracker/")[0] == 200, "the app's files are still served"
            finally:
                writer.execute("ROLLBACK")
                writer.close()
                said = restoring.communicate(timeout=60)[0]
            assert restoring.returncode == 0, said[-600:]
        finally:
            stop.set()
            knocking.join()
        assert ops.wait_for(lambda: ops.health(server.port) == 200), "the server opens the restored database"
        assert home.bodies() == home.in_backup
        assert server.process.poll() is None


def test_P_07_after_restore_the_server_writes_into_the_restored_file(home, tools, app_files):
    """The same server object before and after: it must not go on with the file that was moved aside."""
    home.sql("UPDATE phones SET token_hash = ?, revoked = 0 WHERE name = 'iphone'",
             ops.api.secret_hash(ops.TOKENS["iphone"]))
    with ops.Running(home, app_files) as server:
        assert ops.health(server.port) == 200
        stop = threading.Event()

        def knock():
            while os.name == "nt" and not stop.wait(0.1):
                ops.health(server.port)

        knocking = threading.Thread(target=knock)
        knocking.start()
        try:
            ops.process(home, "restore", home.backup, "--drive", home.drive).ok()
        finally:
            stop.set()
            knocking.join()
        assert ops.health(server.port) == 200
        phone = home.phone()
        phone.home = Over(server.port)
        record = ops.entry(id=uid(5000), comment="made up, after the restore")
        assert phone.sync([ops.item(record)])["results"][0]["outcome"] == "stored"
    assert "made up, after the restore" in home.bodies()[-1]


class Over:
    """Sends a Phone's requests to a real server."""

    def __init__(self, port):
        self.port = port

    def post(self, name, data, token=None, headers=None):
        import json
        import urllib.request

        from api_client import Reply
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/baby-tracker/api/{name}", data=json.dumps(data).encode(),
            headers={"content-type": "application/json", "authorization": f"Bearer {token}"})
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(request, timeout=10) as reply:
            return Reply(reply.status, dict(reply.headers), reply.read(), 0)


def test_P_07_BKP_02_killed_at_any_step_it_can_be_run_again(home):
    old_id, old_counter = home.server_id(), home.counter()
    cut = ops.killed_at_each_step(home, ["restore", home.backup, "--drive", home.drive])
    for left, args in cut:
        # Before anything else: the server never runs with the iPhone's token valid again, and never
        # with a new empty database.
        if left.health() == 200:
            assert left.revoked("iphone")
            assert left.bodies() in (home.bodies(), home.in_backup)
        ops.process(left, *args).ok()
        assert left.health() == 200
        assert left.bodies() == home.in_backup
        assert left.revoked("iphone")
        assert left.server_id() != old_id or left.counter() >= old_counter, "a rev could be used twice"
        assert left.marker() == left.server_id()
        assert kept_somewhere(left)


def test_P_07_check_accepts_a_sound_database_and_changes_nothing(home, tools):
    before = home.db.read_bytes()
    ops.run(home, "check", **tools).ok()
    assert home.db.read_bytes() == before


@pytest.mark.parametrize("spoil", [ops.truncate, foreign, garbage], ids=["damaged", "foreign", "unreadable"])
def test_P_07_check_refuses_what_is_no_sound_database(home, tools, spoil):
    spoil(home.db)
    before = home.db.read_bytes()
    ops.run(home, "check", **tools).refused()
    assert home.db.read_bytes() == before


def test_P_07_check_does_not_make_a_missing_database(home, tools):
    home.db = home.db.with_name("mistyped.sqlite")
    ops.run(home, "check", **tools).refused()
    assert not home.db.exists()


@pytest.fixture
def temporary(tmp_path, monkeypatch):
    """The folder where temporary files go, empty before."""
    folder = tmp_path / "temporary"
    folder.mkdir()
    for name in ("TMPDIR", "TEMP", "TMP"):
        monkeypatch.setenv(name, str(folder))
    monkeypatch.setattr(tempfile, "tempdir", str(folder))
    return folder


def test_P_07_restore_test_opens_no_port_and_leaves_no_copy(home, temporary, tmp_path):
    sockets = tmp_path / "sockets.log"
    drive, data = ops.snapshot(home.drive), home.bodies()
    ops.process(home, "restore-test", "--drive", home.drive, BT_SOCKETS=sockets).ok()
    assert not sockets.exists(), sockets.read_text()
    assert list(temporary.iterdir()) == []
    assert ops.snapshot(home.drive) == drive
    assert home.bodies() == data


def unreadable_record(path):
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO versions (rev, tbl, id, body, phone_no, seq, dropped, phone, at)"
                   " VALUES (4102000000000, 'entries', ?, '{half', ?, 1, 0, 1, 0)", (uid(7), uid(101)))


@pytest.mark.parametrize("spoil", [ops.truncate, unreadable_record], ids=["damaged", "unreadable-record"])
def test_P_07_restore_test_fails_on_a_bad_newest_copy_and_still_cleans_up(home, tools, temporary, spoil):
    ops.backup(home, **tools).ok()  # an older good copy stays on the drive
    spoil(home.copies()[-1])
    ops.run(home, "restore-test", "--drive", home.drive, **tools).refused()
    assert list(temporary.iterdir()) == []


def test_P_07_restore_test_takes_the_newest_copy(home, tools, temporary):
    ops.backup(home, **tools).ok()
    ops.truncate(home.copies()[0])
    ops.run(home, "restore-test", "--drive", home.drive, **tools).ok()


@pytest.mark.parametrize("state", ["empty", "gone", "not-mounted"])
def test_P_07_restore_test_without_a_copy_to_read_says_so(home, tools, temporary, state):
    mounts = None
    if state == "empty":
        home.backup.unlink()
    elif state == "gone":
        shutil.rmtree(home.drive)
    else:
        mounts = []
    ops.run(home, "restore-test", "--drive", home.drive, mounts=mounts, **tools).refused()
    assert list(temporary.iterdir()) == []


@pytest.mark.skipif(os.name != "posix", reason="Windows has no file modes; CI runs this on Linux")
def test_P_05_the_restored_and_the_moved_files_can_be_read_by_their_owner_only(home, tools):
    os.chmod(home.backup, 0o644)
    old = os.umask(0)
    try:
        restore(home, tools).ok()
    finally:
        os.umask(old)
    for path in home.db.parent.rglob("*"):
        if path.is_file() and path.name.startswith(home.db.name):
            assert stat.S_IMODE(path.stat().st_mode) & 0o077 == 0, path
