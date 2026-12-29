"""store.py: versions are only added, revs only rise, a request is stored whole or not at all (5.3, 7)."""

import json
import sqlite3
import subprocess
import sys
import threading
import uuid
from pathlib import Path

import pytest

from baby_server import store
from builders import ENTRY, OTHER, T0, entry

SERVER = Path(__file__).parents[1]
HOUR = 3_600_000


def add(db, record, now_ms=T0, phone_no="A", seq=1, base=None, phone=1):
    with store.request(db):
        return store.add_version(db, "entries", record["id"], record, phone_no, seq, base, phone, now_ms)


def stored(db, record_id=ENTRY):
    return store.versions(db, "entries", record_id)


def lost(db, seen):
    with store.request(db):
        return store.has_lost_changes(db, seen)


def accept(db, phone_no, request_ids, phone=1):
    with store.request(db):
        return store.accept_request(db, phone_no, phone, request_ids)


def copy_database(db, target):
    """What the nightly backup does (section 8)."""
    other = sqlite3.connect(target)
    db.backup(other)
    other.close()


def read(path, sql):
    other = sqlite3.connect(path)
    rows = other.execute(sql).fetchall()
    other.close()
    return rows


def test_D_08_a_version_is_read_back_with_all_it_was_added_with(db):
    with store.request(db):
        rev = store.add_version(db, "entries", ENTRY, entry(), "A", 3, 50, 2, T0, was=40, beat=30, dropped=1)
    assert stored(db) == [{"rev": rev, "record": entry(), "phone_no": "A", "seq": 3, "base": 50, "was": 40,
                           "beat": 30, "dropped": 1, "phone": 2}]


def test_D_08_versions_are_read_oldest_first_and_for_one_table_and_id(db):
    add(db, entry(comment="1"))
    add(db, entry(id=OTHER))
    add(db, entry(comment="2"))
    assert [v["record"]["comment"] for v in stored(db)] == ["1", "2"]
    assert store.versions(db, "places", ENTRY) == []


@pytest.mark.parametrize("sql", ["UPDATE versions SET body = '{}'", "DELETE FROM versions"])
def test_D_05_the_database_refuses_to_change_or_remove_a_version(db, path, sql):
    add(db, entry())
    other = sqlite3.connect(path)
    with pytest.raises(sqlite3.DatabaseError):
        other.execute(sql)
    other.close()
    assert stored(db)[0]["record"] == entry()


def test_D_05_a_version_cannot_be_replaced(db):
    add(db, entry())
    with pytest.raises(sqlite3.DatabaseError):
        db.execute("INSERT OR REPLACE INTO versions SELECT rev, tbl, id, '{}', phone_no, seq, base, was, beat, "
                   "dropped, phone, at FROM versions")
    assert stored(db)[0]["record"] == entry()


def test_D_04_a_rev_is_the_server_time_when_that_is_ahead(db):
    assert [add(db, entry(), T0), add(db, entry(), T0 + 500)] == [T0, T0 + 500]


def test_D_04_revs_rise_within_one_millisecond(db):
    assert [add(db, entry()), add(db, entry()), add(db, entry())] == [T0, T0 + 1, T0 + 2]


def test_D_04_revs_rise_when_the_server_clock_is_set_back(db):
    add(db, entry(), T0)
    assert add(db, entry(), T0 - HOUR) == T0 + 1


def test_D_04_revs_rise_after_a_restart_with_a_clock_set_back(db, path):
    add(db, entry(), T0)
    db.close()
    assert add(store.open_store(path), entry(), T0 - HOUR) == T0 + 1


def test_D_04_the_server_time_of_a_version_is_kept_beside_its_rev(db, path):
    add(db, entry(), T0)
    add(db, entry(), T0 - HOUR)
    assert read(path, "SELECT rev, at FROM versions ORDER BY rev") == [(T0, T0), (T0 + 1, T0 - HOUR)]


def test_SYNC_11_after_a_restore_new_revs_are_above_the_lost_ones(db, tmp_path):
    add(db, entry(), T0)
    copy_database(db, tmp_path / "backup.sqlite")
    last_lost = add(db, entry(), T0 + HOUR)
    restored = store.open_store(tmp_path / "backup.sqlite")
    assert add(restored, entry(), T0 + 2 * HOUR) > last_lost


def test_SYNC_11_after_a_restore_and_a_clock_set_back_no_rev_is_used_twice(db, tmp_path):
    add(db, entry(), T0)
    copy_database(db, tmp_path / "backup.sqlite")
    last_lost = add(db, entry(), T0 + HOUR)
    restored = store.open_store(tmp_path / "backup.sqlite")
    assert lost(restored, last_lost)
    restored.close()
    restored = store.open_store(tmp_path / "backup.sqlite")
    assert add(restored, entry(), T0 - HOUR) == last_lost + 1


def test_D_04_a_phone_that_was_given_nothing_has_lost_nothing(db):
    assert not lost(db, 0)


def test_D_04_the_rev_of_any_version_is_not_lost(db):
    older = add(db, entry(), T0)
    add(db, entry(), T0 + 1)
    assert not lost(db, older)


def test_SYNC_11_an_empty_database_has_lost_what_a_phone_was_given(db):
    assert lost(db, T0)


def test_SYNC_11_a_rev_missing_below_the_newest_is_noticed_and_lowers_nothing(db):
    add(db, entry(), T0)
    add(db, entry(), T0 + 10)
    assert lost(db, T0 + 5)  # a write that a power cut dropped
    assert add(db, entry(), T0 - HOUR) == T0 + 11


def test_D_08_an_error_in_a_request_keeps_nothing(db):
    with pytest.raises(RuntimeError), store.request(db):
        store.accept_request(db, "A", 1, ["r1"])
        store.add_version(db, "entries", ENTRY, entry(), "A", 1, None, 1, T0)
        raise RuntimeError("made up")
    assert stored(db) == []
    assert accept(db, "A", ["r2"])  # "r1" was not saved


CRASH = """
import json, os, sys
from baby_server import store
db = store.open_store(sys.argv[1])
record = json.loads(sys.argv[2])
with store.request(db):
    store.accept_request(db, "A", 1, ["r1", "r2"])
    store.add_version(db, "entries", record["id"], record, "A", 1, None, 1, 1796000000000)
    if sys.argv[3] == "inside":
        os._exit(7)
os._exit(7)
"""


def crash(path, where):
    done = subprocess.run([sys.executable, "-c", CRASH, str(path), json.dumps(entry()), where], cwd=SERVER)
    assert done.returncode == 7


def test_D_08_a_crash_in_the_middle_of_a_request_keeps_nothing(db, path):
    accept(db, "A", ["r1"])
    crash(path, "inside")
    assert stored(db) == []
    assert accept(db, "A", ["r1"])  # "r2" was not saved


def test_D_08_a_crash_after_a_request_loses_nothing(db, path):
    crash(path, "after")
    assert [v["record"] for v in stored(db)] == [entry()]


def test_D_08_a_commit_waits_for_the_disk(db):
    assert db.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
    assert db.execute("PRAGMA synchronous").fetchone()[0] == 2  # FULL


def test_D_04_an_unknown_phone_number_is_accepted(db):
    assert accept(db, "A", ["r1"])


def test_SYNC_07_a_request_that_knows_the_last_accepted_id_is_accepted(db):
    accept(db, "A", ["r1"])
    assert accept(db, "A", ["r1", "r2", "r3"])  # r2 was never answered
    assert accept(db, "A", ["r3", "r4"])  # the last one of the list was saved


def test_SYNC_15_a_phone_restored_to_an_older_day_needs_a_new_number(db):
    accept(db, "A", ["r1"])
    accept(db, "A", ["r1", "r2"])
    assert not accept(db, "A", ["r1", "offline-1", "offline-2", "offline-3"])
    assert accept(db, "A", ["r2", "r5"])  # the saved id stayed


def test_SYNC_07_a_request_that_arrives_late_is_refused(db):
    accept(db, "A", ["r1"])
    accept(db, "A", ["r1", "r2"])
    assert not accept(db, "A", ["r1"])


def test_D_04_the_number_of_another_phone_is_refused(db):
    accept(db, "A", ["r1"], phone=1)
    assert not accept(db, "A", ["r1", "r2"], phone=2)


def test_D_04_request_ids_are_kept_per_phone_number(db):
    accept(db, "A", ["a1"], phone=1)
    accept(db, "B", ["b1"], phone=2)
    assert accept(db, "A", ["a1", "a2"], phone=1)
    assert not accept(db, "B", ["a2", "b2"], phone=2)


def test_D_08_request_ids_survive_a_restart(db, path):
    accept(db, "A", ["r1"])
    db.close()
    assert not accept(store.open_store(path), "A", ["r0"])


def columns(db, table):
    return [row[1] for row in db.execute(f"PRAGMA table_info({table})")]


def test_D_08_an_empty_file_gets_the_tables_of_the_design(db):
    assert columns(db, "versions") == ["rev", "tbl", "id", "body", "phone_no", "seq", "base", "was", "beat",
                                       "dropped", "phone", "at"]
    assert columns(db, "numbers") == ["phone_no", "phone", "last_request"]
    assert columns(db, "phones") == ["id", "name", "device_id", "token_hash", "code_hash", "code_until", "tries",
                                     "last_app", "last_seen", "revoked"]
    assert columns(db, "meta") == ["key", "value"]
    assert db.execute("PRAGMA user_version").fetchone()[0] == len(store.STEPS) > 0


def test_D_08_a_database_keeps_its_id_and_each_new_one_has_another(db, path, tmp_path):
    first = store.server_id(db)
    db.close()
    assert str(uuid.UUID(first)) == first
    assert store.server_id(store.open_store(path)) == first
    assert store.server_id(store.open_store(tmp_path / "other.sqlite")) != first


def user_version(path):
    return read(path, "PRAGMA user_version")[0][0]


def test_N_07_a_missing_step_runs_after_a_copy_of_the_file(db, path, tmp_path, monkeypatch):
    add(db, entry())
    db.close()
    old = user_version(path)
    monkeypatch.setattr(store, "STEPS", [*store.STEPS, ("CREATE TABLE extra (x)",)])

    new = store.open_store(path)

    assert [v["record"] for v in stored(new)] == [entry()]
    assert columns(new, "extra") == ["x"]
    assert user_version(path) == old + 1
    copies = [f for f in tmp_path.iterdir() if f != path and not f.name.endswith(("-wal", "-shm"))]
    assert [(user_version(f), read(f, "SELECT id FROM versions")) for f in copies] == [(old, [(ENTRY,)])]


def test_N_07_steps_that_fail_leave_the_database_as_it_was(db, path, monkeypatch):
    add(db, entry())
    db.close()
    old = user_version(path)
    monkeypatch.setattr(store, "STEPS", [*store.STEPS, ("CREATE TABLE extra (x)",), ("not SQL",)])
    with pytest.raises(sqlite3.DatabaseError):
        store.open_store(path)
    assert user_version(path) == old
    assert read(path, "SELECT name FROM sqlite_master WHERE name = 'extra'") == []


def test_N_07_a_database_newer_than_the_program_is_refused_and_not_touched(db, path):
    add(db, entry())
    newer = len(store.STEPS) + 1
    db.execute(f"PRAGMA user_version = {newer}")
    db.close()
    with pytest.raises(store.NewerDatabase):
        store.open_store(path)
    assert user_version(path) == newer


def second_connection(path, work):
    """A thread with its own connection; it starts `work(db)` when told to."""
    ready, go = threading.Event(), threading.Event()

    def run():
        db = store.open_store(path)
        ready.set()
        go.wait(5)
        work(db)
        db.close()

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    assert ready.wait(5)
    return thread, go


def test_D_08_a_second_writer_waits_and_then_sees_the_first(db, path):
    seen = []

    def work(other):
        with store.request(other):
            seen.extend(v["rev"] for v in store.versions(other, "entries", ENTRY))
            seen.append(store.add_version(other, "entries", ENTRY, entry(), "B", 1, None, 2, T0 - HOUR))

    thread, go = second_connection(path, work)
    with store.request(db):
        rev = store.add_version(db, "entries", ENTRY, entry(), "A", 1, None, 1, T0)
        go.set()
        thread.join(0.3)
        assert thread.is_alive()
    thread.join(5)
    assert seen == [rev, rev + 1]


def test_D_08_a_reader_sees_only_what_is_committed(db, path):
    seen = []
    thread, go = second_connection(path, lambda other: seen.append(stored(other)))
    with store.request(db):
        store.add_version(db, "entries", ENTRY, entry(), "A", 1, None, 1, T0)
        go.set()
        thread.join(5)
    assert seen == [[]]
