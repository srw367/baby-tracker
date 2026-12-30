"""store.py: versions are only added, revs only rise, a request is stored whole or not at all (5.3, 7)."""

import json
import os
import sqlite3
import subprocess
import sys
import threading
import uuid
from pathlib import Path

import pytest

from baby_server.decide import Addition, Item, RecordCheck
from baby_server.store import DamagedDatabase, ForeignDatabase, NewerDatabase, Store
from builders import ENTRY, OTHER, T0, entry, stored_versions

SERVER = Path(__file__).parents[1]
HOUR = 3_600_000


def add(db, record, now_ms=T0, phone_no="A", seq=1, base=None, phone=1):
    with db.request():
        return db.add_version(Item("entries", record, base, seq), Addition(record), phone_no, phone, now_ms)


def stored(db, record_id=ENTRY):
    return stored_versions(db, "entries", record_id)


def lost(db, seen):
    with db.request():
        return db.has_lost_changes(seen)


def accept(db, phone_no, request_ids, phone=1):
    with db.request():
        return db.accept_request(phone_no, phone, request_ids)


def copy_database(db, target):
    """What the nightly backup does (section 8)."""
    other = sqlite3.connect(target)
    db.connection.backup(other)
    other.close()


def read(path, sql):
    other = sqlite3.connect(path)
    rows = other.execute(sql).fetchall()
    other.close()
    return rows


def test_D_08_a_version_is_read_back_with_all_it_was_added_with(db):
    with db.request():
        rev = db.add_version(Item("entries", entry(), base=50, seq=3), Addition(entry(), was=40, beat=30, dropped=1),
                             "A", 2, T0)
    assert stored(db) == [{"rev": rev, "record": entry(), "phone_no": "A", "seq": 3, "base": 50, "was": 40,
                           "beat": 30, "dropped": 1, "phone": 2}]


def test_D_08_versions_are_read_oldest_first_and_for_one_table_and_id(db):
    add(db, entry(comment="1"))
    add(db, entry(id=OTHER))
    add(db, entry(comment="2"))
    assert [v["record"]["comment"] for v in stored(db)] == ["1", "2"]
    assert stored_versions(db, "places", ENTRY) == []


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
        db.connection.execute("INSERT OR REPLACE INTO versions SELECT rev, tbl, id, '{}', phone_no, seq, base, was, "
                              "beat, dropped, phone, at FROM versions")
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
    assert add(Store(path), entry(), T0 - HOUR) == T0 + 1


def test_D_04_the_server_time_of_a_version_is_kept_beside_its_rev(db, path):
    add(db, entry(), T0)
    add(db, entry(), T0 - HOUR)
    assert read(path, "SELECT rev, at FROM versions ORDER BY rev") == [(T0, T0), (T0 + 1, T0 - HOUR)]


def test_SYNC_11_after_a_restore_new_revs_are_above_the_lost_ones(db, tmp_path):
    add(db, entry(), T0)
    copy_database(db, tmp_path / "backup.sqlite")
    last_lost = add(db, entry(), T0 + HOUR)
    restored = Store(tmp_path / "backup.sqlite")
    assert add(restored, entry(), T0 + 2 * HOUR) > last_lost


def test_SYNC_11_after_a_restore_and_a_clock_set_back_no_rev_is_used_twice(db, tmp_path):
    add(db, entry(), T0)
    copy_database(db, tmp_path / "backup.sqlite")
    last_lost = add(db, entry(), T0 + HOUR)
    restored = Store(tmp_path / "backup.sqlite")
    assert lost(restored, last_lost)
    restored.close()
    restored = Store(tmp_path / "backup.sqlite")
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


@pytest.mark.parametrize("seen", [-1, RecordCheck.LAST_TIME + 1, 2**63 - 1, float(T0), float("nan"), True, False,
                                  "7", None])
def test_D_04_a_seen_that_no_rev_can_be_is_an_error_and_writes_nothing(db, seen):
    add(db, entry(), T0)
    before = list(db.connection.iterdump())
    with pytest.raises(ValueError):
        lost(db, seen)
    assert list(db.connection.iterdump()) == before
    assert add(db, entry(), T0 + HOUR) == T0 + HOUR


def test_D_04_the_highest_seen_allowed_still_lets_later_versions_be_added(db):
    assert lost(db, RecordCheck.LAST_TIME)
    assert add(db, entry()) == RecordCheck.LAST_TIME + 1


def test_D_08_an_error_in_a_request_keeps_nothing(db):
    with pytest.raises(RuntimeError), db.request():
        db.accept_request("A", 1, ["r1"])
        db.add_version(Item("entries", entry(), None, 1), Addition(entry()), "A", 1, T0)
        raise RuntimeError("made up")
    assert stored(db) == []
    assert accept(db, "A", ["r2"])  # "r1" was not saved


CRASH = """
import json, os, sys
from baby_server.decide import Addition, Item
from baby_server.store import Store
db = Store(sys.argv[1])
record = json.loads(sys.argv[2])
with db.request():
    db.accept_request("A", 1, ["r1", "r2"])
    db.add_version(Item("entries", record, None, 1), Addition(record), "A", 1, 1796000000000)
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
    assert db.connection.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
    assert db.connection.execute("PRAGMA synchronous").fetchone()[0] == 2  # FULL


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
    assert not accept(Store(path), "A", ["r0"])


def columns(db, table):
    return [row[1] for row in db.connection.execute(f"PRAGMA table_info({table})")]


def test_D_08_an_empty_file_gets_the_tables_of_the_design(db):
    assert columns(db, "versions") == ["rev", "tbl", "id", "body", "phone_no", "seq", "base", "was", "beat",
                                       "dropped", "phone", "at"]
    assert columns(db, "numbers") == ["phone_no", "phone", "last_request"]
    assert columns(db, "phones") == ["id", "name", "device_id", "token_hash", "code_hash", "code_until", "tries",
                                     "last_app", "last_seen", "revoked"]
    assert columns(db, "meta") == ["key", "value"]
    assert db.connection.execute("PRAGMA user_version").fetchone()[0] == len(Store.STEPS) > 0


def test_D_08_a_database_keeps_its_id_and_each_new_one_has_another(db, path, tmp_path):
    first = db.server_id()
    db.close()
    assert str(uuid.UUID(first)) == first
    assert Store(path).server_id() == first
    assert Store(tmp_path / "other.sqlite").server_id() != first


def user_version(path):
    return read(path, "PRAGMA user_version")[0][0]


def test_N_07_a_missing_step_runs_after_a_copy_of_the_file(db, path, tmp_path, monkeypatch):
    add(db, entry())
    db.close()
    old = user_version(path)
    monkeypatch.setattr(Store, "STEPS", [*Store.STEPS, ("CREATE TABLE extra (x)",)])

    new = Store(path)

    assert [v["record"] for v in stored(new)] == [entry()]
    assert columns(new, "extra") == ["x"]
    assert user_version(path) == old + 1
    copies = [f for f in tmp_path.iterdir() if f != path and not f.name.endswith(("-wal", "-shm"))]
    assert [(user_version(f), read(f, "SELECT id FROM versions")) for f in copies] == [(old, [(ENTRY,)])]


def test_N_07_steps_that_fail_leave_the_database_as_it_was(db, path, monkeypatch):
    add(db, entry())
    db.close()
    old = user_version(path)
    monkeypatch.setattr(Store, "STEPS", [*Store.STEPS, ("CREATE TABLE extra (x)",), ("not SQL",)])
    with pytest.raises(sqlite3.DatabaseError):
        Store(path)
    assert user_version(path) == old
    assert read(path, "SELECT name FROM sqlite_master WHERE name = 'extra'") == []


def test_N_07_a_database_newer_than_the_program_is_refused_and_not_touched(db, path):
    add(db, entry())
    newer = len(Store.STEPS) + 1
    db.connection.execute(f"PRAGMA user_version = {newer}")
    db.close()
    with pytest.raises(NewerDatabase):
        Store(path)
    assert user_version(path) == newer


def change_schema(path, *statements):
    """Damages a database on purpose, by editing SQLite's own list of tables and indexes."""
    other = sqlite3.connect(path, autocommit=True)
    other.execute("PRAGMA writable_schema = ON")
    for sql in statements:
        other.execute(sql)
    other.close()


def refused_as_damaged(path):
    with pytest.raises(DamagedDatabase) as error:
        Store(path)
    text = str(error.value)
    assert "damaged" in text
    assert ENTRY not in text and "made-up words" not in text
    assert error.value.__cause__ is None


def test_D_08_a_database_with_an_index_row_missing_is_refused(db, path):
    add(db, entry())
    db.close()
    keep = read(path, "SELECT type, name, tbl_name, rootpage, sql FROM sqlite_master WHERE name = 'versions_key'")[0]
    change_schema(path, "DELETE FROM sqlite_master WHERE name = 'versions_key'")
    other = Store(path, as_it_is="rw")  # opening it as usual would already refuse the file as it is now
    add(other, entry(comment="made-up words"))
    other.close()
    change_schema(path, "INSERT INTO sqlite_master VALUES ('{}', '{}', '{}', {}, '{}')".format(*keep))
    assert ("row 2 missing from index versions_key",) in read(path, "PRAGMA integrity_check")
    refused_as_damaged(path)


def test_D_08_a_database_whose_index_disagrees_with_its_table_is_refused(db, path):
    add(db, entry(comment="made-up words"))
    db.close()
    change_schema(path, "UPDATE sqlite_master SET sql = 'CREATE INDEX versions_key ON versions (tbl, phone_no, rev)'"
                        " WHERE name = 'versions_key'")
    refused_as_damaged(path)


@pytest.mark.parametrize("damage", [
    lambda whole: b"made-up words " * 400,  # not a database at all
    lambda whole: whole[:len(whole) // 2],  # cut off
], ids=["garbage", "cut-off"])
def test_D_08_a_file_that_is_no_sound_database_is_refused_and_not_touched(db, path, damage):
    add(db, entry(comment="made-up words"))
    db.close()
    content = damage(path.read_bytes())
    path.write_bytes(content)
    refused_as_damaged(path)
    assert path.read_bytes() == content


@pytest.mark.parametrize("table", ["notes", "meta"])
def test_N_07_another_programs_database_is_refused_and_not_touched(path, table):
    other = sqlite3.connect(path, autocommit=True)
    other.execute(f"CREATE TABLE {table} (x)")
    other.close()
    content = path.read_bytes()
    with pytest.raises(ForeignDatabase):
        Store(path)
    assert path.read_bytes() == content


def upgrade(path, monkeypatch):
    """Opens the database with one table step more. Returns where its copy belongs."""
    old = user_version(path)
    monkeypatch.setattr(Store, "STEPS", [*Store.STEPS, ("CREATE TABLE extra (x)",)])
    Store(path).close()
    return path.with_name(f"{path.name}.before-step-{old + 1}")


@pytest.mark.parametrize("leftover", ["", ".tmp"])
@pytest.mark.parametrize("damage", [
    lambda whole: b"made-up words " * 400,
    lambda whole: whole[:len(whole) // 2],
], ids=["garbage", "half-written"])
def test_N_07_a_broken_copy_from_an_earlier_start_does_not_block_the_next(db, path, monkeypatch, leftover, damage):
    add(db, entry())
    db.close()
    broken = path.with_name(f"{path.name}.before-step-{user_version(path) + 1}{leftover}")
    broken.write_bytes(damage(path.read_bytes()))

    copy = upgrade(path, monkeypatch)

    assert read(copy, "SELECT id FROM versions") == [(ENTRY,)]
    assert not copy.with_name(copy.name + ".tmp").exists()


def test_N_07_the_copy_gets_its_name_only_when_it_is_complete_and_on_disk(db, path, monkeypatch):
    add(db, entry())
    db.close()
    done = []
    fsync, replace = os.fsync, os.replace

    def watched_fsync(number):
        done.append("flushed")
        fsync(number)

    def watched_replace(source, target):
        assert not Path(target).exists()
        assert read(source, "SELECT id FROM versions") == [(ENTRY,)]
        done.append("renamed")
        replace(source, target)

    monkeypatch.setattr(os, "fsync", watched_fsync)
    monkeypatch.setattr(os, "replace", watched_replace)
    upgrade(path, monkeypatch)
    assert done == ["flushed", "renamed"]


def second_connection(path, work):
    """A thread with its own connection; it starts `work(db)` when told to."""
    ready, go = threading.Event(), threading.Event()

    def run():
        db = Store(path)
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
        with other.request():
            seen.extend(v["rev"] for v in stored_versions(other, "entries", ENTRY))
            seen.append(other.add_version(Item("entries", entry(), None, 1), Addition(entry()), "B", 2, T0 - HOUR))

    thread, go = second_connection(path, work)
    with db.request():
        rev = db.add_version(Item("entries", entry(), None, 1), Addition(entry()), "A", 1, T0)
        go.set()
        thread.join(0.3)
        assert thread.is_alive()
    thread.join(5)
    assert seen == [rev, rev + 1]


def test_D_08_a_reader_sees_only_what_is_committed(db, path):
    seen = []
    thread, go = second_connection(path, lambda other: seen.append(stored(other)))
    with db.request():
        db.add_version(Item("entries", entry(), None, 1), Addition(entry()), "A", 1, T0)
        go.set()
        thread.join(5)
    assert seen == [[]]
