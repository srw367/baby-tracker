"""POST /api/sync: shapes, the reply table, repeats, pages, limits of numbers (sections 2 and 3)."""

import json

import pytest

from api_client import API, VERSION, uid
from baby_server.api import HomeServer, SyncRequest
from baby_server.decide import RecordCheck
from baby_server.store import Store
from builders import ENTRY, OTHER, PLACE, T0, entry, item, place, setting

REPLY_KEYS = {"server", "now", "appVersion", "backupAt", "results", "beaten", "records", "since", "more",
              "totals"}
YEAR = 365 * 24 * 3600 * 1000


def entries(first, count):
    return [item(entry(id=uid(number))) for number in range(first, first + count)]


def refused(reply, status, code):
    assert (reply.status, reply.json()) == (status, {"code": code})
    assert reply.headers["cache-control"] == "no-store"


# Shapes.

def test_D_02_the_first_sync_of_an_empty_server(server, phone):
    reply = phone.sync()
    assert set(reply) == REPLY_KEYS
    assert reply == {
        "server": server.server_id(), "now": T0, "appVersion": VERSION, "backupAt": None, "results": [],
        "beaten": [], "records": [], "since": 0, "more": False,
        "totals": {table: {"count": 0, "sum": 0} for table in ("entries", "places", "sharedSettings")},
    }


def test_D_02_a_reply_is_json_and_never_cached(phone):
    reply = phone.send(phone.body())
    assert reply.headers["content-type"].startswith("application/json")
    assert reply.headers["cache-control"] == "no-store"


def test_D_02_one_call_stores_and_returns_what_was_sent(phone):
    reply = phone.sync([item(entry(), seq=3)])
    assert reply["results"] == [{"table": "entries", "id": ENTRY, "outcome": "stored", "rev": T0, "seq": 3}]
    assert reply["records"] == [{"table": "entries", "rev": T0, "record": entry()}]
    assert reply["since"] == T0
    assert reply["totals"]["entries"] == {"count": 1, "sum": T0 % 2**31}


def test_D_02_results_are_in_the_order_of_push_with_a_setting_named_by_its_key(phone):
    push = [item(setting(), table="sharedSettings"), item(place(), table="places"), item(entry())]
    assert [r["id"] for r in phone.sync(push)["results"]] == ["homeZone", PLACE, ENTRY]


def test_SYNC_02_the_other_phone_gets_the_records(server, capsys, phone):
    phone.sync([item(entry())])
    other = server.connect(capsys, "android")
    assert [r["record"] for r in other.sync()["records"]] == [entry()]


def test_F_09_a_record_keeps_who_logged_it_even_when_another_phone_sends_it(server, capsys, phone):
    phone.sync([item(entry(createdBy=uid(77)))])
    other = server.connect(capsys, "android")
    assert other.sync()["records"][0]["record"]["createdBy"] == uid(77)


def test_D_10_a_night_across_the_spring_clock_change_reaches_the_other_phone(server, capsys, phone):
    # 2027-03-13 23:00 EST to 2027-03-14 07:00 EDT: 7 hours.
    night = entry(kind="sleep", start=1_805_000_400_000, end=1_805_025_600_000, endZone="America/Chicago",
                  details={"type": "night", "rating": 4, "settleMinutes": None})
    phone.sync([item(night)])
    other = server.connect(capsys, "android")
    assert other.sync()["records"][0]["record"] == night


def test_D_02_unknown_fields_of_a_request_and_of_an_item_are_ignored(phone):
    reply = phone.sync([{**item(entry()), "later": 1}], later={"a": 1})
    assert reply["results"][0]["outcome"] == "stored"


def test_D_02_unknown_fields_of_a_record_are_stored_and_returned(phone):
    record = entry(later="kept")
    assert phone.sync([item(record)])["records"][0]["record"] == record


def test_D_07_an_accepted_request_notes_the_app_version_and_the_time(server, phone):
    server.clock.now = T0 + 5000
    phone.sync(appVersion="0.3.9")
    assert server.rows("SELECT last_app, last_seen FROM phones") == [("0.3.9", T0 + 5000)]


# The reply table of section 2: one test per row. "No answer" is the phone's side only.
# 401 is in test_api_pair.py, 413 in test_api_limits.py, 503 in test_api_files.py.

def test_N_07_a_newer_data_version_gets_server_older_and_stores_nothing(server, phone):
    refused(phone.send(phone.body([item(entry())], schemaVersion=5)), 409, "server-older")
    assert server.version_count() == 0


def test_N_07_a_newer_protocol_gets_server_older(phone):
    refused(phone.send(phone.body(protocol=2, later=1)), 409, "server-older")


def test_N_07_an_older_protocol_gets_app_older_and_stores_nothing(server, phone):
    refused(phone.send(phone.body([item(entry())], protocol=0)), 409, "app-older")
    assert server.version_count() == 0


def test_N_07_an_older_app_is_taken_but_told_to_update_at_a_record_it_cannot_read(phone):
    phone.sync([item(entry(id=OTHER, schemaVersion=3)), item(entry())])
    reply = phone.sync([item(entry(id=uid(3), schemaVersion=3))], schemaVersion=3)
    assert reply["results"][0]["outcome"] == "stored"
    assert (reply["stop"], reply["more"]) == ("update-app", False)
    assert [r["record"]["id"] for r in reply["records"]] == [OTHER]


def test_SYNC_11_a_server_that_lost_changes_says_so_and_looks_at_nothing(server, phone):
    phone.sync([item(entry(id=OTHER))])
    reply = phone.sync([item(entry())], since=T0 - 5, seen=T0 - 5)
    assert (reply["stop"], reply["results"], reply["beaten"], reply["records"]) == ("lost-changes", [], [], [])
    assert (reply["since"], reply["more"]) == (T0 - 5, False)
    assert server.version_count() == 1


def test_SYNC_11_lost_changes_saves_the_request_id_and_raises_the_rev_counter(server, phone):
    seen = T0 + 60_000
    assert phone.sync(seen=seen)["stop"] == "lost-changes"
    assert server.rows("SELECT last_request FROM numbers") == [(phone.request_ids[-1],)]
    assert phone.sync([item(entry())], pull=False)["results"][0]["rev"] == seen + 1


def test_D_04_another_database_gets_other_server_and_stores_nothing(server, phone):
    refused(phone.send(phone.body([item(entry())], server=uid(5))), 409, "other-server")
    assert server.version_count() == 0


def test_SYNC_15_a_request_without_the_last_accepted_id_gets_new_number(server, phone):
    phone.sync()
    refused(phone.send(phone.body([item(entry())], requestIds=[uid(900)])), 409, "new-number")
    assert server.version_count() == 0


def test_SYNC_15_the_same_changes_under_a_new_phone_number_are_taken(phone):
    phone.sync()
    phone.phone_no, phone.request_ids = uid(103), []
    assert phone.sync([item(entry())])["results"][0]["outcome"] == "stored"


def test_D_04_the_phone_number_of_another_phone_gets_new_number(server, capsys, phone):
    phone.sync()
    other = server.connect(capsys, "android")
    data = other.body(phoneNo=phone.phone_no, requestIds=list(phone.request_ids))
    refused(other.send(data), 409, "new-number")


@pytest.mark.parametrize("data", [b"", b"{", b"\xff\xfe", b"[]", b"null", b'"sync"', b"[" * 100_000,
                                  b'{"since": ' + b"9" * 5000 + b"}"])
def test_D_02_a_body_that_is_no_request_is_bad_request(phone, data):
    refused(phone.send(data), 400, "bad-request")


@pytest.mark.parametrize("field", ["protocol", "schemaVersion", "appVersion", "server", "phoneNo",
                                   "requestIds", "since", "seen", "pull", "push"])
def test_D_02_every_field_of_the_request_must_be_there(phone, field):
    data = phone.body()
    del data[field]
    refused(phone.send(data), 400, "bad-request")


@pytest.mark.parametrize("field", ["table", "base", "seq", "record"])
def test_D_02_every_field_of_an_item_must_be_there(phone, field):
    line = item(entry())
    del line[field]
    refused(phone.send(phone.body([line])), 400, "bad-request")


@pytest.mark.parametrize("field, value", [
    ("protocol", "1"), ("protocol", True), ("schemaVersion", 0), ("schemaVersion", 4.5), ("pull", 1),
    ("server", "not-an-id"), ("phoneNo", "not-an-id"), ("requestIds", ["not-an-id"]), ("push", {}),
    ("since", "0"), ("since", -1), ("since", 1.5), ("since", 2**53), ("seen", -1), ("seen", True),
    ("seen", RecordCheck.LAST_TIME + 1), ("seen", 10**30),
])
def test_D_02_a_field_of_the_wrong_shape_is_bad_request(server, phone, field, value):
    refused(phone.send({**phone.body(), field: value}), 400, "bad-request")
    assert server.rows("SELECT * FROM numbers") == []


@pytest.mark.parametrize("depth, status", [(90, 200), (200, 400), (2990, 400)])
def test_D_08_a_value_nested_too_deeply_to_send_back_is_never_stored(server, phone, depth, status):
    body = json.dumps(phone.body([item(setting(value="HERE"), table="sharedSettings")]))
    # Put in as text: the test's own json module can't write the deepest of these either.
    reply = phone.send(body.replace('"HERE"', "[" * depth + "]" * depth).encode())
    assert reply.status == status
    assert server.version_count() == (status == 200)


def test_D_02_an_unknown_table_is_bad_request(phone):
    refused(phone.send(phone.body([item(entry(), table="phones")])), 400, "bad-request")


def test_D_02_the_same_record_twice_in_one_request_is_bad_request(server, phone):
    refused(phone.send(phone.body([item(entry()), item(entry(), seq=2)])), 400, "bad-request")
    assert server.version_count() == 0


def test_D_02_an_offer_without_a_base_is_bad_request(phone):
    refused(phone.send(phone.body([item(entry(), offer=True)])), 400, "bad-request")


def test_SYNC_11_an_offer_with_a_base_is_taken(phone):
    reply = phone.sync([item(entry(), base=T0 - 10, offer=True)], pull=False)
    assert reply["results"][0]["outcome"] == "stored"


def test_D_08_a_bad_record_is_refused_by_itself_with_status_200(phone):
    reply = phone.sync([item(entry(id=OTHER, start=5)), item(entry())])
    assert [r["outcome"] for r in reply["results"]] == ["refused", "stored"]
    assert reply["results"][0] == {"table": "entries", "id": OTHER, "outcome": "refused", "rev": None,
                                   "seq": 0, "code": "bad-record"}


def test_D_08_a_record_over_16000_bytes_is_refused_as_too_big(phone):
    reply = phone.sync([item(entry(details={"x": "a" * 16_000}))])
    assert reply["results"][0]["code"] == "too-big"


def test_D_08_a_full_server_refuses_with_full_and_status_200(phone, monkeypatch):
    monkeypatch.setitem(Store.MAX_IDS, "entries", 0)
    assert phone.sync([item(entry())])["results"][0]["code"] == "full"


@pytest.mark.parametrize("field, value", [("seq", -1), ("seq", 2**53), ("seq", "1"), ("base", -1),
                                          ("base", 1.5), ("base", "x")])
def test_D_08_a_bad_base_or_seq_refuses_that_item_only(phone, field, value):
    reply = phone.sync([{**item(entry(id=OTHER)), field: value}, item(entry())])
    assert [r["outcome"] for r in reply["results"]] == ["refused", "stored"]


def test_D_08_the_largest_base_and_seq_are_taken(phone):
    reply = phone.sync([item(entry(), base=2**53 - 1, seq=2**53 - 1)])
    assert reply["results"][0]["outcome"] == "stored"


# The order of the checks: of two faults, the one checked first is answered.
# Token before size and size before shape are in test_api_limits.py.

@pytest.mark.parametrize("changes, status, code", [
    ({"server": uid(5), "since": -1}, 400, "bad-request"),  # shape before server
    ({"server": uid(5), "protocol": 2}, 409, "other-server"),  # server before versions
    ({"schemaVersion": 5, "requestIds": [uid(900)]}, 409, "server-older"),  # versions before numbers
    ({"requestIds": [uid(900)], "seen": T0 - 5}, 409, "new-number"),  # numbers before seen
])
def test_D_04_the_checks_run_in_the_order_of_the_design(server, phone, changes, status, code):
    phone.sync()
    refused(phone.send({**phone.body(), **changes}), status, code)


# A newer or older app may send a new shape. It is told which of the two has to be updated.

@pytest.mark.parametrize("protocol, code", [(2, "server-older"), (0, "app-older")])
def test_N_07_another_protocol_in_a_new_shape_is_named(server, phone, protocol, code):
    refused(phone.send({"protocol": protocol, "changes": []}), 409, code)
    assert server.version_count() == 0


# Numbers and lists at their limits.

def test_D_02_200_records_are_taken(server, phone):
    assert len(phone.sync(entries(1000, SyncRequest.MAX_PUSH))["results"]) == 200


def test_D_02_201_records_are_bad_request(server, phone):
    refused(phone.send(phone.body(entries(1000, 201))), 400, "bad-request")
    assert server.version_count() == 0


@pytest.mark.parametrize("count, status", [(0, 400), (1, 200), (500, 200), (501, 400)])
def test_D_04_1_to_500_request_ids(phone, count, status):
    ids = [uid(number) for number in range(count)]
    assert phone.send({**phone.body(), "requestIds": ids}).status == status


@pytest.mark.parametrize("version", ["1", "a" * 40, "1.2.3-rc.1+build"])
def test_P_09_an_app_version_that_matches_the_pattern_is_taken(phone, version):
    assert phone.sync(appVersion=version)["appVersion"] == VERSION


@pytest.mark.parametrize("version", ["", "a" * 41, "1 2", "1.0\n", "<b>", "../1", 1, None])
def test_P_09_an_odd_app_version_is_bad_request(phone, version):
    refused(phone.send(phone.body(appVersion=version)), 400, "bad-request")


def test_D_04_the_largest_since_is_taken_and_comes_back(phone):
    assert phone.sync(since=2**53 - 1)["since"] == 2**53 - 1


def test_D_04_a_seen_far_ahead_of_the_server_clock_is_bad_request_and_writes_nothing(server, phone):
    refused(phone.send(phone.body(seen=T0 + YEAR)), 400, "bad-request")
    assert server.rows("SELECT value FROM meta WHERE key = 'rev'") == [("0",)]
    assert server.rows("SELECT * FROM numbers") == []


@pytest.mark.parametrize("ahead, status", [(HomeServer.SEEN_AHEAD_MS, 200), (HomeServer.SEEN_AHEAD_MS + 1, 400)])
def test_D_04_a_seen_up_to_a_day_ahead_of_the_server_clock_is_taken(phone, ahead, status):
    assert phone.send(phone.body(seen=T0 + ahead)).status == status


def test_D_04_a_rev_the_server_gave_out_is_taken_after_its_clock_was_set_back(server, phone):
    server.clock.now = T0 + YEAR
    rev = phone.sync([item(entry())])["since"]
    server.clock.now = T0
    assert "stop" not in phone.sync(since=rev, seen=rev)


def test_D_04_a_seen_up_to_the_rev_counter_is_taken_when_the_clock_once_ran_ahead(server, phone):
    server.clock.now = T0 + YEAR
    rev = phone.sync([item(entry())])["since"]
    server.clock.now = T0
    refused(phone.send(phone.body(seen=rev + 1)), 400, "bad-request")
    assert "stop" not in phone.sync(since=rev, seen=rev)


def test_D_02_repeating_seen_cannot_move_the_rev_counter_past_a_day_ahead(server, phone):
    seen = T0
    for _ in range(5):
        seen += HomeServer.SEEN_AHEAD_MS
        phone.send(phone.body(seen=seen))
    assert server.rows("SELECT value FROM meta WHERE key = 'rev'") == [(str(T0 + HomeServer.SEEN_AHEAD_MS),)]


# One transaction per request.

def test_D_08_a_request_that_fails_at_the_end_keeps_nothing(server, phone, monkeypatch):
    def fail(db):
        raise RuntimeError("made-up fault")

    with monkeypatch.context() as patch:
        patch.setattr(Store, "totals", fail)
        refused(phone.send(phone.body([item(entry())])), 500, "server-error")
    assert server.version_count() == 0
    assert server.rows("SELECT * FROM numbers") == []


# Repeats after a lost reply.

def test_SYNC_07_the_same_request_again_adds_nothing(server, phone):
    data = phone.body([item(entry())])
    phone.send(data)
    reply = phone.send(data)
    assert (reply.status, reply.json()["results"][0]["outcome"]) == (200, "same")
    assert server.version_count() == 1


def test_SYNC_07_the_repeat_with_a_new_request_id_adds_nothing(server, phone):
    phone.sync([item(entry())])  # the reply is lost
    assert phone.sync([item(entry())])["results"][0]["outcome"] == "same"
    assert server.version_count() == 1


def test_SYNC_07_a_request_that_arrives_late_changes_nothing(server, phone):
    late = phone.body([item(entry(comment="late"))])
    phone.sync()
    refused(phone.send(late), 409, "new-number")
    assert server.version_count() == 0


# Pages, since and the versions that were beaten.

def test_D_07_600_records_come_in_two_pages(phone):
    for first in (1000, 1200, 1400):
        phone.sync(entries(first, 200), pull=False)
    one = phone.sync()
    two = phone.sync(since=one["since"])
    assert (len(one["records"]), one["more"]) == (500, True)
    assert (len(two["records"]), two["more"]) == (100, False)
    assert one["since"] == one["records"][-1]["rev"]


def test_D_07_nothing_newer_leaves_since_as_sent(phone):
    since = phone.sync([item(entry())])["since"]
    reply = phone.sync(since=since)
    assert (reply["records"], reply["since"], reply["more"]) == ([], since, False)


def test_D_07_without_pull_no_records_come_and_since_stays(phone):
    reply = phone.sync([item(entry())], since=7, pull=False)
    assert (reply["records"], reply["since"], reply["more"]) == ([], 7, False)


def test_SYNC_03_a_replaced_version_is_listed_until_since_has_passed_it(server, capsys, phone):
    other = server.connect(capsys, "android")
    first = phone.sync([item(entry())])["since"]
    other.sync([item(entry(comment="theirs"), base=first)])
    mine = [item(entry(comment="mine"), base=first, seq=2)]
    beaten = [{"table": "entries", "id": ENTRY, "rev": first + 1, "record": entry(comment="theirs")}]
    assert phone.sync(mine, since=first)["beaten"] == beaten
    assert phone.sync(since=first)["beaten"] == beaten
    assert phone.sync(since=first + 2)["beaten"] == []


def test_D_02_sync_is_a_post(server):
    assert server.get(API + "sync").status == 405
