# Author: Sam Reed-Weidner
# Written: December 29, 2026
#
# Purpose: What a sync request does with its records
#
# Modified:
#   SRW 12/30/26 - Every phone is told the replaced versions: beaten takes no phone

"""push(), beaten(), changes() and totals(): what a sync request does with its records (sections 2 and 4)."""

from dataclasses import asdict

import pytest

from baby_server.decide import Item
from baby_server.store import Store
from builders import ENTRY, OTHER, PLACE, T0, entry, item, place, setting, stored_versions

A, B = ("A", 1), ("B", 2)  # phone_no, phones.id
THIRD = "00000004-0000-4000-8000-000000000004"


def push(db, phone, *items, now_ms=T0):
    with db.request():
        return db.push([Item(**i) for i in items], phone[0], phone[1], now_ms)


def send(db, phone, record, base=None, seq=1, offer=False, table="entries", now_ms=T0):
    return push(db, phone, item(record, base, seq, offer, table), now_ms=now_ms)[0]


def current(db, record_id=ENTRY, table="entries"):
    return stored_versions(db, table, record_id)[-1]["record"]


def count(db, record_id=ENTRY):
    return len(stored_versions(db, "entries", record_id))


def test_D_04_a_stored_record_answers_with_its_rev_and_edit_number(db):
    result = send(db, A, entry(), seq=4)
    assert result == {"table": "entries", "id": ENTRY, "outcome": "stored", "rev": T0, "seq": 4}


def test_D_04_a_version_keeps_the_phone_number_edit_number_and_base(db):
    send(db, A, entry())
    send(db, B, entry(comment="b"), base=T0, seq=7)
    last = stored_versions(db, "entries", ENTRY)[-1]
    assert (last["phone_no"], last["phone"], last["seq"], last["base"]) == ("B", 2, 7, T0)


def test_D_04_settings_and_places_are_stored_under_their_key_and_id(db):
    results = push(db, A, item(setting(), table="sharedSettings"), item(place(), table="places"))
    assert [(r["id"], r["outcome"]) for r in results] == [("homeZone", "stored"), (PLACE, "stored")]
    assert current(db, "homeZone", "sharedSettings") == setting()
    assert current(db, PLACE, "places") == place()


def test_SYNC_07_the_same_edit_sent_again_adds_nothing(db):
    send(db, A, entry())
    result = send(db, A, entry())
    assert result == {"table": "entries", "id": ENTRY, "outcome": "same", "rev": T0, "seq": 1}
    assert count(db) == 1


def test_D_04_a_kept_record_answers_with_the_newest_version_and_what_was_lost(db):
    send(db, A, entry(comment="first"))
    result = send(db, B, entry(comment="second"))
    assert result == {"table": "entries", "id": ENTRY, "outcome": "kept", "rev": T0, "seq": 0,
                      "record": entry(comment="first"), "lost": entry(comment="second")}


def test_D_04_the_edit_number_answered_is_the_highest_this_phone_stored(db):
    send(db, A, entry(comment="a"), seq=5)
    result = send(db, A, entry(comment="older"), seq=2)
    assert (result["outcome"], result["seq"]) == ("kept", 5)


def test_D_10_a_night_across_the_autumn_clock_change_comes_back_as_sent(db):
    # 2026-10-31 23:30 EDT to 2026-11-01 06:30 EST (8 hours), stopped on a phone set to another zone.
    night = entry(kind="sleep", start=1_793_503_800_000, startZone="America/New_York", end=1_793_532_600_000,
                  endZone="America/Chicago", comment="Lights off \U0001F319\nslept",
                  details={"type": "night", "rating": 4, "settleMinutes": None})
    send(db, A, night)
    assert current(db) == night


def test_D_08_one_bad_record_does_not_stop_the_good_ones(db):
    bad = entry(id=OTHER, start=5)
    results = push(db, A, item(entry()), item(bad), item(entry(id=THIRD)))
    assert [r["outcome"] for r in results] == ["stored", "refused", "stored"]
    assert (results[1]["code"], results[1]["rev"], results[1]["seq"]) == ("bad-record", None, 0)
    assert [count(db, ENTRY), count(db, OTHER), count(db, THIRD)] == [1, 0, 1]


def nested(depth):
    value = []
    for _ in range(depth):
        value = [value]
    return value


@pytest.mark.parametrize("bad", [
    None,
    "not a record",
    entry(id=None),
    entry(id=OTHER, comment="\ud800"),  # half of a character
    entry(id=OTHER, details={"deep": nested(7_000)}),
    entry(id=OTHER, details={"amount": float("nan")}),
], ids=["nothing", "text", "no-id", "half-character", "deeply-nested", "nan"])
def test_D_08_a_record_that_cannot_be_handled_does_not_stop_the_good_ones(db, bad):
    results = push(db, A, item(entry()), item(bad), item(entry(id=THIRD)))
    assert [results[0]["outcome"], results[2]["outcome"]] == ["stored", "stored"]
    assert [count(db, ENTRY), count(db, THIRD)] == [1, 1]


def test_D_08_a_record_that_is_too_big_is_refused_with_its_code(db):
    result = send(db, A, entry(details={"pad": "a" * 16_000}))
    assert (result["outcome"], result["code"], count(db)) == ("refused", "too-big", 0)


def test_N_07_an_edit_in_an_older_data_version_is_refused_as_newer_stored(db):
    send(db, A, entry())
    result = send(db, B, entry(schemaVersion=3, comment="old app"), base=T0)
    assert (result["outcome"], result["code"], result["rev"], count(db)) == ("refused", "newer-stored", None, 1)


def test_D_08_a_database_at_its_size_cap_stores_nothing_more(db, monkeypatch):
    monkeypatch.setattr(Store, "MAX_DB_BYTES", db.size_bytes())
    result = send(db, A, entry())
    assert (result["outcome"], result["code"], count(db)) == ("refused", "full", 0)


def test_D_08_a_database_just_below_its_size_cap_still_stores(db, monkeypatch):
    monkeypatch.setattr(Store, "MAX_DB_BYTES", db.size_bytes() + 1)
    assert send(db, A, entry())["outcome"] == "stored"


def test_D_08_a_full_database_still_answers_what_adds_nothing(db, monkeypatch):
    send(db, A, entry(comment="first"))
    monkeypatch.setattr(Store, "MAX_DB_BYTES", db.size_bytes())
    repeat = send(db, A, entry(comment="first"))
    other = send(db, B, entry(comment="second"))
    assert (repeat["outcome"], repeat["rev"]) == ("same", T0)
    assert (other["outcome"], other["lost"]) == ("kept", entry(comment="second"))
    assert count(db) == 1


def test_D_08_an_id_that_cannot_be_sent_back_is_answered_without_it(db):
    result = send(db, A, entry(id="\ud800"))
    assert (result["id"], result["outcome"], result["code"]) == (None, "refused", "bad-record")


def test_D_08_the_size_counted_grows_with_what_is_stored(db):
    before = db.size_bytes()
    push(db, A, *[item(entry(id=f"{n:08}-0000-4000-8000-{n:012}", details={"pad": "a" * 10_000}))
                  for n in range(1, 101)])
    assert db.size_bytes() - before >= 1_000_000


def test_D_08_the_caps_are_200_MB_and_the_apps_own_numbers_of_records(db):
    assert Store.MAX_DB_BYTES == 200_000_000
    assert Store.MAX_IDS == {"entries": 60_000, "places": 1_000, "sharedSettings": 1_000, "pair": 5_000}


def small_caps(monkeypatch, **caps):
    monkeypatch.setattr(Store, "MAX_IDS", {"entries": 9, "places": 9, "sharedSettings": 9, "pair": 9, **caps})


def test_D_08_a_new_record_over_its_tables_cap_is_refused_as_full(db, monkeypatch):
    small_caps(monkeypatch, entries=2)
    results = push(db, A, item(entry()), item(entry(id=OTHER)), item(entry(id=THIRD)),
                   item(place(), table="places"))
    assert [r.get("code") for r in results] == [None, None, "full", None]


def test_D_08_a_record_the_server_has_can_still_be_edited_at_the_cap(db, monkeypatch):
    small_caps(monkeypatch, entries=1)
    send(db, A, entry())
    assert send(db, A, entry(comment="edit"), base=T0, seq=2)["outcome"] == "stored"


def test_D_12_pair_records_have_their_own_cap(db, monkeypatch):
    small_caps(monkeypatch, sharedSettings=1, pair=1)
    keys = ["homeZone", f"pair:gone:{ENTRY}", f"pair:gone:{OTHER}", "tempLocation"]
    results = push(db, A, *[item(setting(key, None if key == "tempLocation" else True), table="sharedSettings")
                            for key in keys])
    assert [r.get("code") for r in results] == [None, None, "full", "full"]


def test_SYNC_03_both_edit_offline_the_one_that_arrives_last_is_on_both(db):
    send(db, A, entry())
    send(db, A, entry(comment="from A"), base=T0, seq=2)
    result = send(db, B, entry(comment="from B"), base=T0)

    assert result["outcome"] == "stored"
    assert current(db) == entry(comment="from B")
    with db.request():
        fetched = db.changes(T0 + 1, 4).records  # A has its own edit, rev T0 + 1
        told = db.beaten(T0)[0]
    assert [r["record"] for r in fetched] == [entry(comment="from B")]
    assert told == [{"table": "entries", "id": ENTRY, "rev": T0 + 1, "record": entry(comment="from A")}]


def test_SYNC_04_an_edit_after_a_delete_stays_deleted(db):
    send(db, A, entry())
    send(db, A, entry(deleted=1), base=T0, seq=2)
    send(db, B, entry(comment="edit"), base=T0)
    assert current(db) == entry(comment="edit", deleted=1)


def test_SYNC_04_a_delete_after_an_edit_deletes_and_keeps_the_edit(db):
    send(db, A, entry())
    send(db, B, entry(comment="edit"), base=T0)
    result = send(db, A, entry(deleted=1), base=T0, seq=2)
    assert result["outcome"] == "merged"
    assert result["record"] == entry(comment="edit", deleted=1)
    assert "lost" not in result


def test_SYNC_04_nothing_sent_later_brings_a_deleted_entry_back(db):
    send(db, A, entry())
    send(db, A, entry(deleted=1), base=T0, seq=2)
    send(db, B, entry(), base=T0)  # an old copy
    send(db, B, entry(comment="later"), base=T0, seq=2)
    send(db, B, entry(comment="offered"), base=T0 + 10**6, seq=3, offer=True)
    send(db, B, entry(comment="backup"), seq=4)
    assert [v["record"]["deleted"] for v in stored_versions(db, "entries", ENTRY)][1:].count(0) == 0


def test_SYNC_06_a_phone_clock_10_minutes_fast_changes_nothing(db):
    send(db, A, entry())
    send(db, B, entry(comment="fast", updatedAt=T0 + 600_000), base=T0)
    send(db, A, entry(comment="last"), base=T0, seq=2)
    assert current(db)["comment"] == "last"


def beaten(db, since):
    with db.request():
        return [b["record"]["comment"] for b in db.beaten(since)[0]]


def conflict(db):
    """B's edit replaces A's. Returns the rev of B's version."""
    send(db, A, entry(comment="start"))
    send(db, A, entry(comment="from A"), base=T0, seq=2)
    return send(db, B, entry(comment="from B"), base=T0)["rev"]


def test_D_12_a_beaten_version_is_listed_until_the_phone_has_fetched_past_it(db):
    rev = conflict(db)
    assert beaten(db, rev - 1) == ["from A"]
    assert beaten(db, rev - 1) == ["from A"]  # the reply was lost
    assert beaten(db, rev) == []


def test_D_12_the_notice_goes_by_the_phone_not_its_number(db):
    conflict(db)
    send(db, ("B-new", B[1]), entry(comment="unrelated", id=OTHER))
    assert beaten(db, 0) == ["from A"]


def changes(db, since=0, schema_version=4, **limit):
    with db.request():
        return asdict(db.changes(since, schema_version, **limit))


def test_D_04_an_empty_server_has_no_changes(db):
    assert changes(db, since=12) == {"records": [], "since": 12, "more": False, "stop": None}
    assert beaten(db, 0) == []


def test_D_04_changes_are_the_newest_version_of_each_record_by_rev(db):
    send(db, A, entry())  # T0
    send(db, A, place(), table="places")  # T0 + 1
    send(db, A, entry(comment="edit"), base=T0, seq=2)  # T0 + 2
    assert changes(db) == {"records": [{"table": "places", "rev": T0 + 1, "record": place()},
                                       {"table": "entries", "rev": T0 + 2, "record": entry(comment="edit")}],
                           "since": T0 + 2, "more": False, "stop": None}
    assert [r["rev"] for r in changes(db, since=T0 + 1)["records"]] == [T0 + 2]


def test_D_07_changes_come_in_pages(db):
    push(db, A, item(entry()), item(entry(id=OTHER)), item(entry(id=THIRD)))
    first = changes(db, limit=2)
    assert (len(first["records"]), first["since"], first["more"]) == (2, T0 + 1, True)
    second = changes(db, since=first["since"], limit=2)
    assert (len(second["records"]), second["since"], second["more"]) == (1, T0 + 2, False)


@pytest.mark.parametrize("stored, sent, more", [(500, 500, False), (501, 500, True)])
def test_D_07_one_reply_holds_at_most_500_records(db, stored, sent, more):
    push(db, A, *[item(entry(id=f"{n:08}-0000-4000-8000-{n:012}")) for n in range(1, stored + 1)])
    reply = changes(db)
    assert (len(reply["records"]), reply["more"]) == (sent, more)


def test_N_07_changes_end_before_the_first_record_the_app_cannot_read(db):
    send(db, A, entry(schemaVersion=3))
    send(db, A, entry(id=OTHER, schemaVersion=4))
    send(db, A, entry(id=THIRD, schemaVersion=3))
    reply = changes(db, schema_version=3)
    assert [r["rev"] for r in reply["records"]] == [T0]
    assert (reply["since"], reply["more"], reply["stop"]) == (T0, False, "update-app")


def totals(db):
    with db.request():
        return db.totals()


def test_D_07_the_totals_of_an_empty_server_are_zero(db):
    zero = {"count": 0, "sum": 0}
    assert totals(db) == {"entries": zero, "places": zero, "sharedSettings": zero}


def test_D_07_totals_count_each_record_once_with_its_newest_rev(db):
    # A rev of 2**31 + n counts as n.
    big = 2**31
    send(db, A, entry(), now_ms=big + 5)
    send(db, A, entry(id=OTHER), now_ms=big + 10)
    send(db, A, entry(deleted=1), base=big + 5, seq=2, now_ms=big + 20)  # deleted ones count too
    send(db, A, place(), table="places", now_ms=big + 30)
    assert totals(db) == {"entries": {"count": 2, "sum": 30}, "places": {"count": 1, "sum": 30},
                          "sharedSettings": {"count": 0, "sum": 0}}


@pytest.mark.parametrize("name, value", [
    *[(name, value) for name in ("base", "seq") for value in (-1, 2**53, 2**63, 1.0, True, "1")],
    ("seq", None),
])
def test_D_08_a_base_or_seq_that_is_no_whole_number_refuses_that_item_only(db, name, value):
    bad = {**item(entry(id=OTHER)), name: value}
    results = push(db, A, item(entry()), bad, item(entry(id=THIRD)))
    assert results[1] == {"table": "entries", "id": OTHER, "outcome": "refused", "rev": None, "seq": 0,
                          "code": "bad-record"}
    assert [results[0]["outcome"], results[2]["outcome"]] == ["stored", "stored"]
    assert [count(db, ENTRY), count(db, OTHER), count(db, THIRD)] == [1, 0, 1]


@pytest.mark.parametrize("name", ["base", "seq"])
@pytest.mark.parametrize("value", [0, 2**53 - 1])
def test_D_08_a_base_or_seq_at_either_end_is_stored(db, name, value):
    assert push(db, A, {**item(entry()), name: value})[0]["outcome"] == "stored"
