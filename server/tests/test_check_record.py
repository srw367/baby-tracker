"""The server's checks of one record (section 2). It checks the frame, never the details of a kind."""

import json
import re
from pathlib import Path

import pytest

from baby_server.decide import RecordCheck
from builders import AUTHOR, ENTRY, OTHER, entry, place, setting

check_record = RecordCheck().check
YEAR_2020 = 1_577_836_800_000  # 2020-01-01T00:00:00Z
YEAR_2100 = 4_102_444_800_000  # 2100-01-01T00:00:00Z
APP_VERSION_FILE = Path(__file__).parents[2] / "src" / "domain" / "schema-version.ts"


def record_of(size):
    """An entry whose compact JSON is exactly `size` bytes."""
    empty = entry(details={"pad": ""})
    used = len(json.dumps(empty, ensure_ascii=False, separators=(",", ":")).encode())
    return entry(details={"pad": "a" * (size - used)})


@pytest.mark.parametrize("table, record", [
    ("entries", entry()),
    ("entries", entry(deleted=1, running=1)),
    ("entries", entry(end=YEAR_2020, endZone="Asia/Kolkata")),
    ("places", place()),
    ("places", place(deleted=1)),
    ("places", place(id="home", name="Home")),
    ("sharedSettings", setting()),
    ("sharedSettings", setting("tempLocation", None)),
    ("sharedSettings", setting("baby", {"birthDate": "2026-01-01", "sex": "female"})),
    ("sharedSettings", setting(f"parentName:{AUTHOR}", "Parent")),
    ("sharedSettings", setting(f"medicineProduct:{OTHER}", "Medicine")),
    ("sharedSettings", setting(f"pair:gone:{ENTRY}", True)),
    ("sharedSettings", setting(f"pair:one:{ENTRY}:{OTHER}", True)),
    ("sharedSettings", setting(f"pair:two:{ENTRY}:{OTHER}", True)),
    ("sharedSettings", setting(f"pair:back:{ENTRY}:{OTHER}", None)),
])
def test_D_08_a_record_of_each_known_form_is_accepted(table, record):
    assert check_record(table, record) is None


@pytest.mark.parametrize("kind", ["diaper", "feed", "sleep", "solids", "medicine", "temperature", "growth", "outing"])
def test_D_08_every_kind_of_entry_is_accepted(kind):
    assert check_record("entries", entry(kind=kind)) is None


def test_D_08_the_details_of_a_kind_are_not_checked():
    assert check_record("entries", entry(kind="sleep", details={"rating": 99, "new": [None]})) is None


@pytest.mark.parametrize("table, record", [
    ("entries", None),
    ("entries", "diaper"),
    ("entries", [entry()]),
    ("deviceMeta", entry()),
    ("entries", entry(kind="pumping")),
    ("entries", entry(id=ENTRY.replace("-4000-", "-1000-"))),
    ("entries", entry(id="0000000A-0000-4000-8000-000000000001")),
    ("entries", entry(id="home")),
    ("entries", entry(id=7)),
    ("places", place(id="park")),
    ("places", place(id="home", deleted=1)),
    ("sharedSettings", setting("units", "metric")),
    ("sharedSettings", setting("parentName:someone", "Parent")),
    ("sharedSettings", setting(f"pair:maybe:{ENTRY}", True)),
    ("sharedSettings", setting(f"pair:gone:{ENTRY}:{OTHER}", True)),
])
def test_D_08_an_unknown_table_kind_id_or_key_is_refused(table, record):
    assert check_record(table, record) == "bad-record"


@pytest.mark.parametrize("name", ["id", "kind", "schemaVersion", "createdAt", "updatedAt", "deleted", "start",
                                  "running", "endZone"])
def test_D_08_an_entry_with_a_frame_field_missing_is_refused(name):
    record = entry()
    del record[name]
    assert check_record("entries", record) == "bad-record"


def test_D_08_a_location_without_its_place_id_is_refused():
    assert check_record("entries", entry(location={"name": "Home"})) == "bad-record"


@pytest.mark.parametrize("value", [0, 1, None])
def test_D_05_a_setting_with_a_deleted_field_is_refused(value):
    assert check_record("sharedSettings", setting(deleted=value)) == "bad-record"


def test_N_07_the_apps_own_data_version_is_accepted():
    number = int(re.search(r"SCHEMA_VERSION = (\d+)", APP_VERSION_FILE.read_text()).group(1))
    assert check_record("entries", entry(schemaVersion=number)) is None
    assert check_record("entries", entry(schemaVersion=number + 1)) == "bad-record"


def test_N_07_data_version_1_is_accepted():
    assert check_record("entries", entry(schemaVersion=1)) is None


@pytest.mark.parametrize("number", [0, -1, 1.0, True, "4", None])
def test_N_07_a_data_version_that_is_not_1_or_more_is_refused(number):
    assert check_record("entries", entry(schemaVersion=number)) == "bad-record"


TIMES = [("entries", entry, "createdAt"), ("entries", entry, "updatedAt"), ("entries", entry, "start"),
         ("entries", entry, "end"), ("places", place, "createdAt"), ("places", place, "updatedAt"),
         ("sharedSettings", setting, "updatedAt")]


@pytest.mark.parametrize("table, make, name", TIMES)
def test_D_08_a_time_at_either_end_of_2020_to_2100_is_accepted(table, make, name):
    assert check_record(table, make(**{name: YEAR_2020})) is None
    assert check_record(table, make(**{name: YEAR_2100})) is None


@pytest.mark.parametrize("table, make, name", TIMES)
def test_D_08_a_time_just_outside_2020_to_2100_is_refused(table, make, name):
    assert check_record(table, make(**{name: YEAR_2020 - 1})) == "bad-record"
    assert check_record(table, make(**{name: YEAR_2100 + 1})) == "bad-record"


@pytest.mark.parametrize("value", [1_796_000_000_000.5, 1_796_000_000_000.0, "1796000000000", True])
def test_D_08_a_time_that_is_not_a_whole_number_is_refused(value):
    assert check_record("entries", entry(start=value)) == "bad-record"


@pytest.mark.parametrize("name", ["deleted", "running"])
@pytest.mark.parametrize("value", [2, -1, True, False, "0", None])
def test_D_05_a_flag_that_is_not_0_or_1_is_refused(name, value):
    assert check_record("entries", entry(**{name: value})) == "bad-record"


def test_D_08_the_longest_texts_the_app_writes_are_accepted():
    # Counted in characters: each of these takes 2 or 4 bytes.
    record = entry(comment="é" * 1000, location={"placeId": None, "name": "\U0001F333" * 80})
    assert check_record("entries", record) is None
    assert check_record("places", place(name="é" * 80)) is None


@pytest.mark.parametrize("table, record", [
    ("entries", entry(comment="a" * 1001)),
    ("entries", entry(location={"placeId": None, "name": "a" * 81})),
    ("places", place(name="a" * 81)),
])
def test_D_08_a_text_one_character_too_long_is_refused(table, record):
    assert check_record(table, record) == "bad-record"


@pytest.mark.parametrize("table, record", [
    ("entries", entry(comment=None)),
    ("entries", entry(location={"placeId": "home", "name": 5})),
    ("entries", entry(location="Home")),
    ("entries", entry(startZone=None)),
    ("entries", entry(endZone=3)),
    ("entries", entry(createdBy=9)),
    ("places", place(name=["Park"])),
    ("entries", entry(startZone="a" * 1000)),
])
def test_D_08_a_text_field_that_is_no_text_of_sane_length_is_refused(table, record):
    assert check_record(table, record) == "bad-record"


def test_D_08_a_record_of_16000_bytes_is_accepted():
    assert check_record("entries", record_of(16_000)) is None


def test_D_08_a_record_of_16001_bytes_is_too_big():
    assert check_record("entries", record_of(16_001)) == "too-big"


def test_D_08_the_size_is_counted_in_bytes_not_characters():
    assert check_record("entries", entry(details={"pad": "é" * 8_000})) == "too-big"


@pytest.mark.parametrize("value", [float("nan"), float("inf")])
def test_D_08_a_number_json_does_not_have_is_refused(value):
    assert check_record("entries", entry(details={"amount": value})) == "bad-record"
