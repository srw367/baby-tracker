"""`backup` (design section 8; P-06, BKP-01, BKP-03). The commands are listed in ops.py."""

import errno
import os
import sqlite3
import stat
from contextlib import closing

import pytest

import ops
from baby_server.store import Store

POSIX = pytest.mark.skipif(os.name != "posix", reason="Windows has no file modes; CI runs this on Linux")


@pytest.fixture
def home(tmp_path):
    return ops.Home(tmp_path / "home")


@pytest.fixture
def tools(capsys, monkeypatch):
    return {"capsys": capsys, "monkeypatch": monkeypatch}


@pytest.fixture
def ready(home, tools):
    """A marked drive with one good copy, from the night before NIGHT."""
    ops.new_drive(home, **tools)
    return home


def backup_at(home):
    return home.phone().sync()["backupAt"]


def assert_fell_back(home, result, drive_before):
    """The drive is as it was, a sound copy is on the SD card, and the command says that it failed."""
    result.refused()
    assert result.err.strip(), "it says why"
    assert ops.snapshot(home.drive) == drive_before
    assert [p.name for p in home.card_copies()] == [f"baby-{ops.date_of(ops.NIGHT)}.sqlite"]
    ops.assert_sound(home.card_copies()[0])
    assert home.bodies(home.card_copies()[0]) == home.bodies()


def test_P_06_BKP_01_three_nights_give_three_dated_readable_copies(ready, tools):
    for night in (0, 1):
        ready.add(f"night {night}")
        ops.backup(ready, now=ops.NIGHT + night * ops.DAY, **tools).ok()
    assert [p.name for p in ready.copies()] == [
        "baby-2027-01-14.sqlite", "baby-2027-01-15.sqlite", "baby-2027-01-16.sqlite"]
    for copy in ready.copies():
        ops.assert_sound(copy)
    assert ready.bodies(ready.copies()[-1]) == ready.bodies()
    assert ready.server_id(ready.copies()[-1]) == ready.server_id()
    assert not ready.card_copies(), "a good night puts nothing on the SD card"


def test_P_06_a_new_drive_is_marked_with_this_databases_server_id(home, tools):
    ops.new_drive(home, **tools)
    assert home.marker() == home.server_id()
    assert len(home.copies()) == 1


def test_P_06_new_drive_never_takes_over_another_databases_drive(ready, tools):
    (ready.drive / ops.MARKER).write_text("00000000-0000-4000-8000-00000000000f\n", encoding="utf-8")
    before = ops.snapshot(ready.drive)
    ops.run(ready, "backup", "--drive", ready.drive, "--new-drive", **tools).refused()
    assert ops.snapshot(ready.drive) == before


@pytest.mark.parametrize("when", ["2027-03-13 23:59:59.999", "2027-03-14 00:00:00", "2027-03-14 07:30",
                                  "2027-11-07 05:30", "2027-12-31 23:59:59.999", "2028-02-29 08:00"])
def test_BKP_01_the_name_is_the_utc_date_also_at_midnight_and_on_dst_nights(ready, tools, when):
    ops.backup(ready, now=ops.at(when), **tools).ok()
    assert (ready.drive / f"baby-{when[:10]}.sqlite").is_file()


def test_BKP_01_a_second_backup_on_one_day_keeps_one_good_copy_of_that_day(ready, tools):
    ops.backup(ready, **tools).ok()
    ready.add("later that day")
    ops.backup(ready, now=ops.NIGHT + 3600_000, **tools).ok()
    assert len(ready.copies()) == 2
    assert ready.bodies(ready.copies()[-1]) == ready.bodies()


def test_P_06_an_empty_database_is_backed_up_too(tmp_path, tools):
    home = ops.Home(tmp_path / "empty", entries=0)
    ops.new_drive(home, **tools)
    ops.backup(home, **tools).ok()
    assert len(home.copies()) == 2


def test_P_06_a_missing_database_is_refused_and_not_made(ready, tools):
    ready.db = ready.db.with_name("mistyped.sqlite")
    ops.backup(ready, **tools).refused()
    assert not ready.db.exists()


def test_BKP_03_a_missing_drive_gives_a_copy_on_the_sd_card(ready, tools):
    ready.drive.rename(ready.root / "unplugged")
    result = ops.backup(ready, **tools)
    result.refused()
    assert not ready.drive.exists(), "no folder is made where the drive should be"
    assert len(ready.card_copies()) == 1
    ops.assert_sound(ready.card_copies()[0])


def test_BKP_03_a_folder_that_is_not_a_mount_point_gets_nothing(ready, tools):
    before = ops.snapshot(ready.drive)
    assert_fell_back(ready, ops.backup(ready, mounts=[], **tools), before)


@pytest.mark.parametrize("marker", [None, "", "00000000-0000-4000-8000-00000000000f", "not an id"])
def test_P_06_a_drive_without_this_databases_marker_gets_nothing(ready, tools, marker):
    (ready.drive / ops.MARKER).unlink()
    if marker is not None:
        (ready.drive / ops.MARKER).write_text(marker, encoding="utf-8")
    before = ops.snapshot(ready.drive)
    assert_fell_back(ready, ops.backup(ready, **tools), before)


def full_drive(home):
    def fill_up(real_backup, source, target, **options):
        name = target.execute("PRAGMA database_list").fetchone()[2]
        if home.drive.resolve() in ops.Path(name).resolve().parents:
            raise sqlite3.OperationalError("database or disk is full")
        return real_backup(source, target, **options)

    return fill_up


def damaged_copy(home):
    def damage(real_backup, source, target, **options):
        real_backup(source, target, **options)
        name = target.execute("PRAGMA database_list").fetchone()[2]
        if home.drive.resolve() in ops.Path(name).resolve().parents:
            # A table that has lost its definition of where it starts: integrity_check can't pass.
            target.execute("PRAGMA writable_schema = ON")
            target.execute("UPDATE sqlite_master SET rootpage = 99999 WHERE name = 'versions'")
            target.commit()

    return damage


def no_space(home):
    def raise_(real_backup, source, target, **options):
        name = target.execute("PRAGMA database_list").fetchone()[2]
        if home.drive.resolve() in ops.Path(name).resolve().parents:
            raise OSError(errno.ENOSPC, "No space left on device")
        return real_backup(source, target, **options)

    return raise_


@pytest.mark.parametrize("fault", [full_drive, no_space, damaged_copy])
def test_BKP_03_a_full_drive_or_a_damaged_copy_leaves_the_drive_as_it_was(ready, tools, monkeypatch, fault):
    before = ops.snapshot(ready.drive)
    ready.add("not on the drive")
    ops.copy_hook(monkeypatch, fault(ready))
    assert_fell_back(ready, ops.backup(ready, **tools), before)


def same_id_database(home, entries, counter=None):
    """Puts another state of the same database in place: the same `server` id, `entries` entries."""
    server = home.server_id()
    other = ops.Home(home.root / "other", entries=entries)
    other.sql("UPDATE meta SET value = ? WHERE key = 'server'", server)
    if counter is not None:
        other.set_counter(counter)
    for suffix in ("", "-wal", "-shm"):
        ops.Path(f"{home.db}{suffix}").unlink(missing_ok=True)
    home.db.write_bytes(other.db.read_bytes())


def test_P_06_a_copy_with_fewer_records_than_the_last_good_one_is_not_taken(ready, tools):
    before = ops.snapshot(ready.drive)
    same_id_database(ready, entries=1, counter=ready.counter())
    assert_fell_back(ready, ops.backup(ready, **tools), before)


def test_P_06_a_copy_with_a_lower_highest_rev_than_the_last_good_one_is_not_taken(ready, tools):
    before = ops.snapshot(ready.drive)
    triggers = ready.sql("SELECT name, sql FROM sqlite_master WHERE type = 'trigger'")
    for name, _ in triggers:
        ready.sql(f"DROP TRIGGER {name}")
    ready.sql("UPDATE versions SET rev = rev - 10 WHERE rev = (SELECT MAX(rev) FROM versions)")
    for _, text in triggers:
        ready.sql(text)
    assert_fell_back(ready, ops.backup(ready, **tools), before)


def test_P_06_BKP_02_the_first_backup_after_a_restore_of_an_older_copy_succeeds(ready, tools):
    old = ready.copies()[0]
    ready.add("lost by the restore")
    ops.backup(ready, **tools).ok()
    ops.run(ready, "restore", old, "--drive", ready.drive, answer="none\n", **tools).ok()
    ops.backup(ready, now=ops.NIGHT + ops.DAY, **tools).ok()
    assert (ready.drive / "baby-2027-01-16.sqlite").is_file()


def test_P_06_entries_written_while_it_copies_give_a_whole_copy(tmp_path, tools, monkeypatch):
    home = ops.Home(tmp_path / "busy", entries=40)
    ops.new_drive(home, **tools)
    at_start = home.bodies()
    written = []

    def while_writing(real_backup, source, target, **options):
        def progress(status, remaining, total):
            if len(written) < 3:
                written.append(f"while copying {len(written)}")
                home.add(written[-1])

        return real_backup(source, target, pages=1, progress=progress)

    with closing(Store(home.db)) as running_server:  # holds its -wal file open
        ops.copy_hook(monkeypatch, while_writing)
        ops.backup(home, **tools).ok()
        running_server.connection.execute("SELECT 1")
    copy = home.copies()[-1]
    ops.assert_sound(copy)
    assert written, "the copy was not made with SQLite's online backup"
    assert home.bodies(copy)[:len(at_start)] == at_start
    highest = home.sql("SELECT MAX(rev) FROM versions", path=copy)[0][0]
    assert highest <= int(home.sql("SELECT value FROM meta WHERE key = 'rev'", path=copy)[0][0])


def test_P_06_it_takes_the_entries_that_are_only_in_the_wal_file(ready, tools):
    with closing(Store(ready.db)) as running_server:
        ready.add("only in the wal file")
        assert ops.Path(f"{ready.db}-wal").stat().st_size > 0
        ops.backup(ready, **tools).ok()
        running_server.connection.execute("SELECT 1")
    assert "only in the wal file" in ready.bodies(ready.copies()[-1])[-1]


def test_P_06_it_keeps_the_newest_30_by_count_not_by_date(ready, tools):
    (ready.drive / "holiday.txt").write_text("not ours", encoding="utf-8")
    nights = [ops.NIGHT + n * ops.DAY for n in range(28)]
    nights += [ops.NIGHT + (90 + n) * ops.DAY for n in range(4)]  # two months without the drive
    for night in nights:
        ops.backup(ready, now=night, **tools).ok()
    expected = sorted(f"baby-{ops.date_of(n)}.sqlite" for n in nights)[-30:]
    assert [p.name for p in ready.copies()] == expected
    assert (ready.drive / "holiday.txt").is_file() and ready.marker() == ready.server_id()


def test_P_06_a_failed_night_removes_none_of_the_30(ready, tools, monkeypatch):
    for n in range(29):
        ops.backup(ready, now=ops.NIGHT + n * ops.DAY, **tools).ok()
    before = ops.snapshot(ready.drive)
    ops.copy_hook(monkeypatch, damaged_copy(ready))
    ops.backup(ready, now=ops.NIGHT + 29 * ops.DAY, **tools).refused()
    assert ops.snapshot(ready.drive) == before


def test_BKP_03_a_week_without_the_drive_keeps_the_newest_3_on_the_sd_card(ready, tools):
    ready.drive.rename(ready.root / "unplugged")
    for n in range(7):
        ready.add(f"day {n}")
        ops.backup(ready, now=ops.NIGHT + n * ops.DAY, **tools).refused()
    assert [p.name for p in ready.card_copies()] == [
        "baby-2027-01-19.sqlite", "baby-2027-01-20.sqlite", "baby-2027-01-21.sqlite"]
    assert ready.bodies(ready.card_copies()[-1]) == ready.bodies()


def test_P_06_backupAt_is_null_until_a_backup_was_made(home):
    assert backup_at(home) is None


def test_P_06_backupAt_is_the_time_of_the_last_good_copy_on_the_drive(ready, tools):
    assert backup_at(ready) == ops.NIGHT - ops.DAY
    ops.backup(ready, **tools).ok()
    assert backup_at(ready) == ops.NIGHT


def test_BKP_03_a_failed_backup_and_the_sd_copy_leave_backupAt_as_it_was(ready, tools):
    ready.drive.rename(ready.root / "unplugged")
    ops.backup(ready, **tools).refused()
    assert len(ready.card_copies()) == 1
    assert backup_at(ready) == ops.NIGHT - ops.DAY


def test_P_06_a_damaged_status_file_gives_no_backup_time_and_sync_still_works(home, tools):
    before = set(home.db.parent.rglob("*"))
    ops.new_drive(home, **tools)
    status = [p for p in set(home.db.parent.rglob("*")) - before
              if p.is_file() and p.suffix != ".sqlite"
              and p.name not in {home.db.name + end for end in ("", "-wal", "-shm", "-journal")}]
    assert status, "the time of the copy is noted next to the database"
    for path in status:
        path.write_bytes(b"\xff{half")
    assert backup_at(home) is None


def test_P_06_BKP_01_killed_at_any_step_the_drive_holds_only_whole_copies(ready):
    good = ops.snapshot(ready.drive)
    old_time = ops.NIGHT - ops.DAY
    cut = ops.killed_at_each_step(ready, ["backup", "--drive", ready.drive])
    for home, _args in cut:
        for name, digest in good.items():
            assert ops.snapshot(home.drive).get(name) == digest, "the good copy was touched"
        for copy in home.copies():
            ops.assert_sound(copy)
            assert home.bodies(copy) == ready.bodies()
        if backup_at(home) != old_time:
            assert len(home.copies()) == 2, "backupAt names a copy that is not on the drive"
    # The next night works, and clears away what the kill left.
    for home, args in cut:
        ops.process(home, *args).ok()
        others = {p.name for p in home.drive.iterdir()} - {p.name for p in home.copies()}
        assert others == {ops.MARKER}


@POSIX
def test_P_05_copies_and_the_status_file_can_be_read_by_their_owner_only(ready, tools):
    old = os.umask(0)
    try:
        ops.backup(ready, **tools).ok()
        ready.drive.rename(ready.root / "unplugged")
        ops.backup(ready, now=ops.NIGHT + ops.DAY, **tools).refused()
    finally:
        os.umask(old)
    made = [p for p in ready.db.parent.rglob("*") if p.is_file()]
    made += list((ready.root / "unplugged").glob("baby-2027-01-15.sqlite"))
    assert ready.card_copies()
    for path in made:
        assert stat.S_IMODE(path.stat().st_mode) & 0o077 == 0, path
