# Author: Sam Reed-Weidner
# Written: December 30, 2026
#
# Purpose: Tests for what the commands write into the log: their steps and failures, and nothing of the data
#
# Modified:

from __future__ import annotations

import io
import os
import re
import subprocess
import sys
from contextlib import closing

import pytest
import uvicorn

import ops
from api_client import uid
from baby_server import backup, deploy
from baby_server.applog import AppLog
from baby_server.decide import Item
from baby_server.deploy import Deploy
from baby_server.store import Store
from builders import T0, entry, item

LOG_LINE = re.compile(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d,\d{3} (INFO|WARNING|ERROR) +\w+\.\w+: (.*)")
# Put into the database, the names of files and what is typed. None of it belongs into the log.
SECRET = "made-up-secret-7Q"


# ---- what the tests share ----


@pytest.fixture
def home(tmp_path):
    made = ops.Home(tmp_path / SECRET)
    made.add(SECRET)
    return made


@pytest.fixture
def tools(capsys, monkeypatch):
    return {"capsys": capsys, "monkeypatch": monkeypatch}


def logged(result):
    """(level, message) of the log's lines among what went to stderr."""
    return [match.groups() for line in result.err.splitlines() if (match := LOG_LINE.fullmatch(line))]


def assert_nothing_private(home, result):
    text = "\n".join(message for _, message in logged(result))
    private = [SECRET, "made-up entry", *ops.TOKENS.values(), home.server_id(), str(home.root), "Traceback"]
    private += [row[0] for row in home.sql("SELECT id FROM versions")]
    private += [value for row in home.sql("SELECT token_hash, code_hash, device_id FROM phones") for value in row
                if value]
    assert [value for value in private if value in text] == []


def steps(result, level="INFO"):
    return [message for found, message in logged(result) if found == level]


# ---- each command ----


def test_P_09_P_06_a_backup_logs_its_steps_and_nothing_of_the_data(home, tools):
    result = ops.run(home, "backup", "--drive", home.drive, "--new-drive", **tools).ok()
    assert steps(result) == ["backup: copying to the drive as baby-2027-01-15.sqlite",
                             "backup: the drive is marked for this database",
                             "backup: the copy on the drive is sound, versions=4", "backup: done"]
    assert_nothing_private(home, result)


def test_P_09_BKP_03_without_the_drive_the_log_warns_and_names_the_card_copy(home, tools):
    result = ops.run(home, "backup", "--drive", home.drive, mounts=[], **tools).refused()
    assert re.fullmatch(r"backup: the drive can't be used \(Problem at backup\.py:\d+\), copying to the SD card",
                        steps(result, "WARNING")[0])
    assert "backup: baby-2027-01-15.sqlite is on the SD card" in steps(result)
    [failed] = steps(result, "ERROR")
    assert re.fullmatch(r"backup failed: Problem at backup\.py:\d+", failed)
    assert_nothing_private(home, result)


def test_P_09_P_07_a_restore_and_its_trial_log_their_steps(home, tools):
    ops.new_drive(home, tools["capsys"], tools["monkeypatch"])
    trial = ops.run(home, "restore-test", "--drive", home.drive, **tools).ok()
    assert steps(trial) == ["restore-test: reading baby-2027-01-14.sqlite",
                            "restore-test: it can be read, versions=4"]
    result = ops.run(home, "restore", home.copies()[0], "--drive", home.drive, **tools).ok()
    assert steps(result) == ["restore: started", "restore: the copy is sound, versions=4",
                             "restore: the note is written, the server stays closed",
                             "restore: nothing is left in the database's place", "restore: the copy is in place",
                             "restore: finished, the server may open the database"]
    assert_nothing_private(home, trial)
    assert_nothing_private(home, result)


def test_P_09_P_07_a_restore_over_a_damaged_database_warns(home, tools):
    ops.new_drive(home, tools["capsys"], tools["monkeypatch"])
    ops.truncate(home.db)
    result = ops.run(home, "restore", home.copies()[0], "--drive", home.drive, mounts=[], **tools).ok()
    warnings = steps(result, "WARNING")
    assert any(line.startswith("restore: the database being replaced can't be read (") for line in warnings)
    assert "restore: no drive is mounted, so its marker was not written" in warnings


@pytest.mark.parametrize("words", [
    ("check",), ("phones", "list"), ("phones", "revoke", "iphone"), ("phones", "add", "iphone"),
])
def test_P_09_a_command_that_works_logs_no_failure_and_no_data(home, tools, words):
    result = ops.run(home, *words, **tools).ok()
    assert logged(result) == []
    assert_nothing_private(home, result)


@pytest.mark.parametrize("words, command", [
    (("restore", f"no-{SECRET}"), "restore"), (("restore-test", "--drive", SECRET), "restore-test"),
    (("serve", "--app", SECRET, "--port", "8400"), "serve"),
    (("deploy", SECRET, "--current", "current", "--port", "8400"), "deploy"),
])
def test_P_09_a_command_that_fails_logs_one_line_without_the_message(home, tools, words, command):
    result = ops.run(home, *words, **tools).refused()
    [(level, message)] = [line for line in logged(result) if line[1] != "restore: started"]
    assert level == "ERROR" and re.fullmatch(rf"{command} failed: Problem at \w+\.py:\d+", message)
    assert SECRET in result.err  # the answer itself is printed as before
    assert_nothing_private(home, result)


def test_P_09_D_08_a_damaged_file_is_warned_of(home, tools):
    ops.truncate(home.db)
    result = ops.run(home, "check", **tools).refused()
    assert steps(result, "WARNING") == ["the database file is damaged"]
    assert re.fullmatch(r"check failed: DamagedDatabase at store\.py:\d+", steps(result, "ERROR")[0])


def test_P_09_N_07_table_steps_and_the_copy_before_one_are_logged(tmp_path, monkeypatch, capsys):
    AppLog.start()
    Store(tmp_path / "baby.sqlite").close()
    monkeypatch.setattr(Store, "STEPS", (*Store.STEPS, ("CREATE TABLE made_up (x)",)))
    Store(tmp_path / "baby.sqlite").close()
    assert [match[2] for line in capsys.readouterr().err.splitlines() if (match := LOG_LINE.fullmatch(line))] == [
        "running table step 1", "copying the database before table step 2", "running table step 2"]


@pytest.mark.parametrize("starts, told", [
    (True, [("INFO", "deploy: the new release answers")]),
    (False, [("WARNING", "deploy: the new release does not start, and there is no earlier one")]),
])
def test_P_09_N_06_a_deploy_logs_its_steps(home, tools, tmp_path, monkeypatch, starts, told):
    release = tmp_path / SECRET / "release"
    for part in Deploy.NEEDED:
        (release / part).parent.mkdir(parents=True, exist_ok=True)
        (release / part).write_text(SECRET, encoding="utf-8")
    # No link and no service: only what is logged is looked at here.
    monkeypatch.setattr(deploy, "_point", lambda link, to: None)
    monkeypatch.setattr(Deploy, "_starts", lambda self: starts)
    result = ops.run(home, "deploy", release, "--current", tmp_path / "current", "--port", "8400",
                     "--restart", "none", **tools)
    assert result.code == (0 if starts else 1)
    lines = [line for line in logged(result) if line[0] != "ERROR"]
    assert lines == [("INFO", "deploy: the release and the database are fit"),
                     ("INFO", "deploy: the database is copied as 20270115-080000.sqlite"),
                     ("INFO", "deploy: the new release is in place, restarting"), *told]
    assert len(steps(result, "ERROR")) == (0 if starts else 1)
    assert_nothing_private(home, result)


def test_P_09_the_serve_command_logs_its_start_and_nothing_of_the_data(home, app_files, tools, monkeypatch):
    monkeypatch.setattr(uvicorn, "run", lambda app, **options: None)
    result = ops.run(home, "serve", "--app", app_files, "--version", "0.4.0", "--port", "8400", **tools).ok()
    assert logged(result) == [("INFO", "server starting version=0.4.0")]
    assert_nothing_private(home, result)


def test_P_09_a_full_database_is_warned_of_once_for_all_that_was_sent(home, monkeypatch, capsys):
    monkeypatch.setattr(Store, "MAX_DB_BYTES", 1)
    AppLog.start()
    records = [item(entry(id=uid(number), comment=SECRET)) for number in (1, 2)]
    with closing(Store(home.db)) as store, store.request():
        assert [result["code"] for result in store.push([Item(**line) for line in records], uid(101), 1, T0)] == [
            "full", "full"]
    written = capsys.readouterr().err
    assert written.count("the database is full: not everything that was sent is stored") == 1
    assert written.count("\n") == 1 and SECRET not in written


# ---- a log that can't be written ----


def test_P_06_a_closed_stderr_stops_no_backup(home, monkeypatch):
    closed = io.StringIO()
    closed.close()
    with monkeypatch.context() as patch:
        patch.setattr(os.path, "ismount", ops.mounted([home.drive]))
        patch.setattr(sys, "stderr", closed)
        code = ops.cli.main(["--db", str(home.db), "backup", "--drive", str(home.drive), "--new-drive"],
                            now_ms=lambda: T0)
    assert code == 0 and len(home.copies()) == 1 and not backup.restore_unfinished(home.db)


@pytest.mark.parametrize("command", ["backup", "restore"])
def test_P_06_P_07_a_broken_pipe_for_the_log_stops_nothing(home, tools, command):
    ops.new_drive(home, tools["capsys"], tools["monkeypatch"])
    words = ["backup", "--drive", home.drive] if command == "backup" else ["restore", home.copies()[0]]
    reading, writing = os.pipe()
    os.close(reading)  # nobody will ever read what is written
    try:
        done = subprocess.run(ops.command(home, *words), stdout=subprocess.PIPE, stderr=writing, text=True,
                              timeout=60, env=ops.environment(home))
    finally:
        os.close(writing)
    assert done.returncode == 0, done.returncode
    assert ("Backed up to" if command == "backup" else "Restored.") in done.stdout
