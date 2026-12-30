"""The ways backup, restore, deploy and serve can fail that the other files don't try (piece 7). Made-up data."""

import json
import os
import shutil
import sqlite3
import subprocess
from contextlib import closing
from types import SimpleNamespace

import pytest

import ops
from baby_server import backup, deploy, restore
from baby_server.store import DatabaseFile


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


def unfinished(home):
    """What an interrupted restore leaves."""
    backup.restore_note(home.db).write_text('{"aside": "set-aside/made-up"}', encoding="utf-8")


def fail(error):
    def raise_(*args, **kwargs):
        raise error

    return raise_


def leftovers(folder):
    return [p.name for p in folder.rglob("*.part*")]


def test_P_06_a_copy_that_holds_more_is_kept_when_the_day_is_copied_again(ready, tools):
    old = ready.copies()[0]
    ready.add("lost by the restore")
    ops.backup(ready, **tools).ok()
    restore_(ready, tools, file=old).ok()
    ops.backup(ready, **tools).ok()  # the same day: the copy from before the restore must not be lost
    kept = ready.drive / "baby-2027-01-15.sqlite.replaced"
    assert "lost by the restore" in ready.bodies(kept)[-1]
    ops.backup(ready, **tools).ok()
    assert kept.is_file()


def test_P_06_without_a_status_file_the_newest_copy_on_the_drive_is_the_measure(ready, tools):
    backup.status_file(ready.db).unlink()
    ready.sql("UPDATE meta SET value = 'x' WHERE key = 'server'", path=ready.copies()[0])
    ops.backup(ready, **tools).ok()  # the only copy is another database's: nothing to measure against
    backup.status_file(ready.db).unlink()
    ops.truncate(ready.copies()[-1])  # unreadable: passed over
    ops.backup(ready, now=ops.NIGHT + ops.DAY, **tools).ok()
    assert len(ready.copies()) == 3


def test_P_06_a_damaged_copy_of_the_same_day_is_replaced(ready, tools):
    ops.backup(ready, **tools).ok()
    ops.truncate(ready.copies()[-1])
    ops.backup(ready, **tools).ok()
    ops.assert_sound(ready.copies()[-1])


def test_BKP_03_when_the_card_fails_too_it_says_that_there_is_no_backup_at_all(ready, tools):
    shutil.rmtree(ready.drive)
    (ready.db.parent / "card-copies").write_text("in the way", encoding="utf-8")
    result = ops.backup(ready, **tools).refused()
    assert "NO BACKUP AT ALL" in result.err


def test_BKP_03_an_sd_copy_of_a_database_that_lost_entries_pushes_no_older_copy_out(ready, tools):
    shutil.rmtree(ready.drive)
    for night in range(3):
        ops.backup(ready, now=ops.NIGHT + night * ops.DAY, **tools).refused()
    status = backup.read_json(backup.status_file(ready.db))
    backup.status_file(ready.db).write_text(json.dumps({**status, "records": 99}), encoding="utf-8")
    ops.backup(ready, now=ops.NIGHT + 3 * ops.DAY, **tools).refused()
    assert len(ready.card_copies()) == 4


def test_P_07_no_backup_while_a_restore_is_unfinished(ready, tools):
    unfinished(ready)
    before = ops.snapshot(ready.drive)
    ops.backup(ready, **tools).refused()
    assert ops.snapshot(ready.drive) == before


@pytest.mark.parametrize("words", [("add", "iphone"), ("list",), ("revoke", "iphone")])
def test_P_07_no_phone_command_while_a_restore_is_unfinished(ready, tools, words):
    unfinished(ready)
    ops.run(ready, "phones", *words, **tools).refused()


def test_P_07_the_database_itself_is_not_taken_as_a_copy(ready, tools):
    before = ready.db.read_bytes()
    restore_(ready, tools, file=ready.db).refused()
    assert ready.db.read_bytes() == before and not backup.restore_unfinished(ready.db)


def test_P_07_a_busy_database_stops_the_restore_and_it_can_be_run_again(ready, tools, monkeypatch):
    with monkeypatch.context() as patch:
        patch.setattr(DatabaseFile, "wait_for_writers", fail(sqlite3.OperationalError("database is locked")))
        result = restore_(ready, tools).refused()
    assert "again" in result.err and ready.health() == 503
    server = ready.server_id()
    restore_(ready, tools).ok()
    assert ready.server_id() == server, "a busy database is not an unreadable one"


def test_D_04_P_07_an_unreadable_note_gives_a_new_id(ready, tools):
    server = ready.server_id()
    backup.restore_note(ready.db).write_bytes(b"\xff{half")
    restore_(ready, tools).ok()
    assert ready.server_id() != server


@pytest.mark.parametrize("key,value", [("later", 1), ("records", None), ("counter", None)],
                         ids=["unknown key", "no records", "no counter"])
def test_P_07_a_note_of_another_release_never_keeps_the_server_closed(ready, tools, key, value):
    server, counter = ready.server_id(), ready.counter()
    old = {"server": server, "counter": counter, "records": 1, "highest_rev": 1, "tokens": {}}
    if value is None:
        del old[key]
    else:
        old[key] = value
    backup.restore_note(ready.db).write_text(json.dumps({"aside": "set-aside/made-up", "old": old}), encoding="utf-8")
    restore_(ready, tools).ok()
    assert ready.health() == 200
    # Without the counter a rev could be used twice under the old id.
    assert (ready.server_id() == server) == (key != "counter")


def test_P_07_the_note_stays_until_the_marker_and_the_status_file_are_written(ready, tools, monkeypatch):
    real = backup.write_text

    def stop_at_the_status_file(path, text):
        if path == backup.status_file(ready.db):
            raise OSError("made up: the power is cut")
        real(path, text)

    with monkeypatch.context() as patch:
        patch.setattr(backup, "write_text", stop_at_the_status_file)
        restore_(ready, tools).refused()
    assert backup.restore_note(ready.db).exists() and ready.health() == 503
    restore_(ready, tools).ok()
    assert ready.health() == 200


def test_P_07_a_move_that_keeps_failing_says_what_to_do_and_loses_nothing(ready, tools, monkeypatch):
    bodies = ready.bodies()
    with monkeypatch.context() as patch:
        patch.setattr(os, "rename", fail(PermissionError("in use")))
        patch.setattr(restore.Restore, "MOVE_TRIES", 2)
        result = restore_(ready, tools).refused()
    assert "restart" in result.err and ready.bodies() == bodies
    restore_(ready, tools).ok()


def test_P_07_a_file_that_is_gone_before_it_is_moved_is_no_fault(ready, tools, monkeypatch):
    real = os.rename

    def rename(source, target):
        if str(source).endswith("-wal"):  # SQLite removes it when the server closes the database
            os.remove(source)
        real(source, target)

    (ready.db.parent / f"{ready.db.name}-wal").write_bytes(b"")
    monkeypatch.setattr(os, "rename", rename)
    restore_(ready, tools).ok()


def test_P_07_an_error_in_the_middle_says_how_to_go_on(ready, tools, monkeypatch):
    with monkeypatch.context() as patch:
        patch.setattr(DatabaseFile, "adjust_restored", fail(sqlite3.OperationalError("disk I/O error")))
        result = restore_(ready, tools).refused()
    assert "stays closed" in result.err
    restore_(ready, tools).ok()


def test_P_07_a_marker_that_cannot_be_written_is_put_right_by_the_next_backup(ready, tools, monkeypatch):
    ready.sql("UPDATE meta SET value = ? WHERE key = 'server'", ops.uid(999))  # so the server gets a new id
    real = backup.write_text

    def write_text(path, text):
        if path.name == backup.NightlyBackup.MARKER:
            raise OSError("made-up fault")
        real(path, text)

    with monkeypatch.context() as patch:
        patch.setattr(backup, "write_text", write_text)
        assert "marker" in restore_(ready, tools).ok().out
    assert ready.marker() != ready.server_id()
    ops.backup(ready, **tools).ok()
    assert ready.marker() == ready.server_id()


def test_N_06_serve_refuses_a_folder_without_the_app(home, tools, tmp_path):
    result = ops.run(home, "serve", "--app", tmp_path, "--port", 8400, **tools).refused()
    assert "no app" in result.err


def test_P_05_root_is_refused_at_another_users_database(home, tools, monkeypatch):
    real = ops.Path.stat
    monkeypatch.setattr(os, "geteuid", lambda: 0, raising=False)
    monkeypatch.setattr(ops.Path, "stat", lambda self, **kw: SimpleNamespace(st_uid=999, st_mode=real(self).st_mode)
                        if self == home.db.parent else real(self, **kw))
    assert "sudo -u baby-server" in ops.run(home, "phones", "list", **tools).refused().err


# deploy. These don't need a link: they stop, or call the parts alone.

def release(folder):
    for name in deploy.Deploy.NEEDED:
        (folder / name).parent.mkdir(parents=True, exist_ok=True)
        (folder / name).write_text("made up", encoding="utf-8")
    return folder


def one_deploy(database, now=0, wait=0, restart=None):
    """A Deploy to call one of its steps on. That step uses neither the release nor the link."""
    return deploy.Deploy(database, ops.Path("unused"), ops.Path("unused"), 8400, now, wait, restart)


def deploy_(home, tools, folder, link, *more):
    return ops.run(home, "deploy", folder, "--current", link, "--port", 8400, *more, **tools)


def test_N_06_deploy_leaves_a_real_folder_in_the_links_place_alone(home, tools, tmp_path):
    (tmp_path / "current").mkdir()
    result = deploy_(home, tools, release(tmp_path / "new"), tmp_path / "current").refused()
    assert "not a link" in result.err and (tmp_path / "current").is_dir()


def test_P_07_no_deploy_while_a_restore_is_unfinished(ready, tools, tmp_path):
    unfinished(ready)
    result = deploy_(ready, tools, release(tmp_path / "new"), tmp_path / "current").refused()
    assert "restore" in result.err


@pytest.mark.parametrize("answer", ['{"AllowFunnel": {"made-up:443": true}}', "[]", "not JSON"])
def test_P_05_deploy_changes_nothing_unless_funnel_is_surely_off(home, tools, tmp_path, monkeypatch, answer):
    monkeypatch.setattr(shutil, "which", lambda name: name)
    monkeypatch.setattr(subprocess, "run", lambda *args, **kwargs: SimpleNamespace(stdout=answer))
    result = deploy_(home, tools, release(tmp_path / "new"), tmp_path / "current").refused()
    assert "Funnel" in result.err and not (tmp_path / "current").exists()


@pytest.mark.parametrize("which, answer", [(None, None), ("tailscale", ""), ("tailscale", '{"Web": {}}')])
def test_P_05_funnel_off_lets_the_deploy_go_on(monkeypatch, which, answer):
    monkeypatch.setattr(shutil, "which", lambda name: which)
    monkeypatch.setattr(subprocess, "run", lambda *args, **kwargs: SimpleNamespace(stdout=answer))
    deploy._refuse_if_funnel_is_on()


def test_N_06_a_restart_command_that_fails_or_is_missing_counts_as_not_started(home):
    assert not one_deploy(home.db, wait=1, restart=[ops.sys.executable, "-c", "raise SystemExit(1)"])._starts()
    assert not one_deploy(home.db, wait=1, restart=["no-such-command-made-up"])._starts()


def test_N_06_without_a_database_a_release_that_answers_503_has_started(home, monkeypatch):
    monkeypatch.setattr(deploy, "_health", lambda port: 503)
    nothing = [ops.sys.executable, "-c", ""]
    assert one_deploy(home.db.with_name("not-yet.sqlite"), restart=nothing)._starts()
    assert not one_deploy(home.db, restart=nothing)._starts(), "with a database, 503 is a fault"


@pytest.mark.parametrize("error, status", [(ConnectionRefusedError(), None),
                                           (ops.urllib.error.HTTPError("u", 503, "m", None, None), 503)])
def test_N_06_health_is_the_status_or_nothing(monkeypatch, error, status):
    opener = SimpleNamespace(open=fail(error))
    monkeypatch.setattr(ops.urllib.request, "build_opener", lambda *handlers: opener)
    assert deploy._health(8400) == status


def test_N_07_the_newest_3_copies_from_before_updates_are_kept(home):
    for n in range(5):
        one_deploy(home.db, ops.NIGHT + n * ops.DAY)._copy_database_first()
    names = sorted(p.name for p in (home.db.parent / "before-update").iterdir())
    assert len(names) == 3 and names[0].startswith("20270117")
    assert one_deploy(home.db.with_name("not-yet.sqlite"), ops.NIGHT)._copy_database_first() is None


def test_P_07_restore_test_fails_on_a_copy_that_lacks_a_table(ready, tools):
    with closing(sqlite3.connect(ready.copies()[0])) as db, db:
        db.execute("DROP TABLE phones")
    ops.run(ready, "restore-test", "--drive", ready.drive, **tools).refused()
    assert leftovers(ready.root) == []
