# Author: Sam Reed-Weidner
# Written: 12/30/26
#
# Purpose: Tests of convert.py (issue #246: D-05, D-09, F-01, F-02, F-03, F-16). Made-up data only.
#
# Modified:
#   SRW 12/30/26 - First version
#   SRW 12/30/26 - Fixes after review (#246)
#   SRW 12/30/26 - Second fix round: row order, long nights, zero minutes, --24h, --zone, folders (#246)
#   SRW 12/31/26 - Place column, ids from the stored content (#246: D-05, D-09, F-16)
#   SRW 12/31/26 - One table, one backup file that is replaced on each run; --undo (#246: D-05, D-09)

from __future__ import annotations

import importlib
import json
import os
import random
import re
import subprocess
import sys
from collections import Counter
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from zoneinfo import ZoneInfoNotFoundError

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

convert = importlib.import_module("convert")

FOLDER = Path(__file__).resolve().parents[1]
FIXTURE = FOLDER.parents[1] / "tests" / "fixtures" / "exports" / "paper-logs-sample.json"
CHAIN = FIXTURE.with_name("paper-logs-corrections.json")
HEAD = "Date,Time,End,What,Side,Amount (oz),Milk,Comment\n"


def fixed_now() -> datetime:
    """ A clock that stands still.

        :return now: 2026-12-30 12:00 UTC
    """
    return datetime(2026, 12, 30, 12, tzinfo=UTC)


def run(rows: str, head: str = HEAD, **options: object) -> convert.Result:
    """ Convert a table given as text.

        :param rows: Lines below the header
        :param head: Header line
        :return result: What the check found
    """
    return convert.Converter(now=fixed_now, **options).convert(head + rows)


def entries(result: convert.Result) -> list[dict]:
    """ The entries of a result without problems.

        :param result: What the check found
        :return entries: Entries in the file
    """
    assert result.problems == []
    return json.loads(result.backup)["entries"]


def ms(*when: int) -> int:
    """ UTC ms of a UTC date and time.

        :return ms: Milliseconds
    """
    return int(datetime(*when, tzinfo=UTC).timestamp()) * 1000


# ---- the sample and the fixture ----

def test_d09_sample_still_makes_the_committed_fixture() -> None:
    """ D-09: the Vitest test imports this file, so it must be what the script writes. The committed fixtures may hold
    only obviously made-up ids, so they are numbered here; the sample is in time order, so the numbers follow its rows.
    """
    text = (FOLDER / "sample.csv").read_bytes().decode("utf-8-sig")
    result = convert.Converter(now=fixed_now).convert(text)
    assert result.problems == [] and result.warnings == []
    file = json.loads(result.backup)
    assert len({entry["id"] for entry in file["entries"]}) == len(file["entries"])
    for number, entry in enumerate(file["entries"], 1):
        entry["id"] = f"{number:08d}-0000-4000-8000-{number:012d}"
    assert file == json.loads(FIXTURE.read_text(encoding="utf-8"))


def test_d09_two_runs_differ_only_in_exported_at() -> None:
    """ D-09: the same table gives the same records."""
    text = (FOLDER / "sample.csv").read_bytes().decode("utf-8-sig")
    first = json.loads(convert.Converter(now=fixed_now).convert(text).backup)
    later = convert.Converter(now=lambda: datetime(2027, 1, 5, tzinfo=UTC)).convert(text)
    second = json.loads(later.backup)
    assert first.pop("exportedAt") != second.pop("exportedAt")
    assert first == second


def test_d09_ids_are_v4_form_unique_and_stable() -> None:
    """ D-09: equal rows get their own ids; reordering different rows keeps the ids."""
    wet, dirty = "12/1/26,1:00 PM,,wet\n", "12/1/26,1:00 PM,,dirty\n"
    ids = [e["id"] for e in entries(run(wet + wet + dirty))]
    assert len(set(ids)) == 3
    assert all(re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", i) for i in ids)
    assert sorted(ids) == sorted(e["id"] for e in entries(run(dirty + wet + wet)))


# ---- what each row becomes ----

@pytest.mark.parametrize("what", ["wet", "dirty", "both", "Wet", " DIRTY "])
def test_f01_diaper(what: str) -> None:
    """ F-01: a diaper row."""
    [entry] = entries(run(f"12/1/26,1:00 PM,,{what}\n"))
    assert entry["kind"] == "diaper"
    assert entry["details"] == {"type": what.strip().lower()}
    assert entry["start"] == entry["createdAt"] == entry["updatedAt"] == ms(2026, 12, 1, 18)
    assert (entry["end"], entry["endZone"], entry["rev"]) == (None, None, None)
    assert (entry["deleted"], entry["running"]) == (0, 0)
    assert entry["location"] == {"placeId": "home", "name": "Home"}
    assert entry["startZone"] == "America/New_York"


@pytest.mark.parametrize(("side", "sides"), [("L", ["left"]), ("right", ["right"]), ("B", ["left", "right"]),
                                             ("Both", ["left", "right"])])
def test_f03_breast_has_no_length(side: str, sides: list[str]) -> None:
    """ F-03: no minutes are invented."""
    [entry] = entries(run(f"12/1/26,1:00 PM,,breast,{side}\n"))
    assert entry["end"] == entry["start"]
    assert [s["side"] for s in entry["details"]["segments"]] == sides
    assert all(s["start"] == s["end"] == entry["start"] for s in entry["details"]["segments"])


@pytest.mark.parametrize(("amount", "milk", "value", "stored"), [
    ("4", "Breast Milk", 4, "breast_milk"), ("2.5 oz", "formula", 2.5, "formula"), (".5", "breastmilk", 0.5,
                                                                                   "breast_milk")])
def test_f03_bottle(amount: str, milk: str, value: float, stored: str) -> None:
    """ F-03: a bottle row."""
    [entry] = entries(run(f"12/1/26,1:00 PM,,bottle,,{amount},{milk}\n"))
    assert entry["details"] == {"method": "bottle", "milk": stored, "amount": {"value": value, "unit": "oz"}}


@pytest.mark.parametrize(("what", "start", "end", "hours"), [
    ("nap", "1:00 PM", "2:30 PM", 1.5), ("night", "8:00 PM", "5:00 AM", 9)])
def test_f02_sleep_and_next_day_end(what: str, start: str, end: str, hours: float) -> None:
    """ F-02: an End earlier than Time is the next day."""
    [entry] = entries(run(f"12/1/26,{start},{end},{what}\n"))
    assert entry["details"] == {"type": what, "rating": None, "settleMinutes": None}
    assert entry["end"] - entry["start"] == hours * 3_600_000
    assert entry["createdAt"] == entry["updatedAt"] == entry["end"]


# ---- reading the table ----

@pytest.mark.parametrize("day", ["12/3/26", "12/03/2026", "2026-12-03"])
@pytest.mark.parametrize("clock", ["1:05 PM", "1:05pm", "1:05 p.m.", "13:05", "1:05:00 PM"])
def test_d09_dates_and_times_as_excel_writes_them(day: str, clock: str) -> None:
    """ D-09: every accepted form is the same moment."""
    [entry] = entries(run(f"{day},{clock},,wet\n"))
    assert entry["start"] == ms(2026, 12, 3, 18, 5)


@pytest.mark.parametrize("text", [
    "\ufeff" + HEAD + "12/1/26,1:00 PM,,wet\n",
    "what; TIME ;Date\nwet;1:00 PM;12/1/26\n",
    "\nDate,Time,What\n\n,,\n12/1/26,1:00 PM,wet\n\n",
    "Date,Time,What,,\n12/1/26,1:00 PM,wet,,\n",
])
def test_d09_excel_csv_forms(text: str) -> None:
    """ D-09: byte order mark, semicolons, blank lines, any column order."""
    [entry] = entries(convert.Converter(now=fixed_now).convert(text))
    assert entry["start"] == ms(2026, 12, 1, 18)


@pytest.mark.parametrize(("clock", "hour"), [("07:30 AM", 12), ("7:30 AM", 12), ("12:30 AM", 5), ("12:30 PM", 17),
                                             ("0:30", 5), ("00:30", 5), ("13:30", 18)])
def test_d09_clock_forms(clock: str, hour: int) -> None:
    """ D-09: midnight, noon and the hours only the 24-hour clock has."""
    [entry] = entries(run(f"12/1/26,{clock},,wet\n"))
    assert entry["start"] == ms(2026, 12, 1, hour, 30)


def test_d09_24h_option() -> None:
    """ D-09: with --24h a time without AM or PM is a 24-hour time."""
    [entry] = entries(run("12/1/26,11:00,,wet\n", h24=True))
    assert entry["start"] == ms(2026, 12, 1, 16)


@pytest.mark.parametrize("clock", ["07:30", "01:00", "09:59", "10:00", "12:00", "12:59", "7:30"])
@pytest.mark.parametrize("row", ["12/1/26,{},,wet", "12/1/26,1:05 PM,{},nap"])
def test_d09_leading_zero_is_not_read_as_morning(row: str, clock: str) -> None:
    """ D-09: without --24h every hour from 1 to 12 needs AM or PM, in Time and End."""
    result = run(row.format(clock) + "\n")
    assert result.backup is None
    assert "morning or evening" in str(result.problems[0])


def test_d09_24h_option_takes_a_leading_zero() -> None:
    """ D-09: with --24h a leading zero is fine."""
    [entry] = entries(run("12/1/26,07:30,,wet\n", h24=True))
    assert entry["start"] == ms(2026, 12, 1, 12, 30)


def test_d09_other_zone() -> None:
    """ D-09: another zone is stored with the entry."""
    [entry] = entries(run("12/1/26,1:00 PM,,wet\n", zone_name="America/Chicago"))
    assert (entry["start"], entry["startZone"]) == (ms(2026, 12, 1, 19), "America/Chicago")


def test_d09_comment_is_stored_as_the_app_stores_it() -> None:
    """ D-09: trimmed, plain line ends, no invisible direction marks."""
    [entry] = entries(run('12/1/26,1:00 PM,,wet,,,,"  one, two\r\nthree\u202e "\n'))
    assert entry["comment"] == "one, two\nthree"


# ---- problems ----

@pytest.mark.parametrize(("row", "says"), [
    ("13/3/26,1:00 PM,,wet", "month/day/year"),
    ("3.12.26,1:00 PM,,wet", "month/day/year"),
    (",1:00 PM,,wet", "month/day/year"),
    ("12/1/2019,1:00 PM,,wet", "year"),
    ("12/1/26,1:05,,wet", "1:05 AM or 1:05 PM"),
    ("12/1/26,13:05 PM,,wet", "Time"),
    ("12/1/26,noon,,wet", "Time"),
    ("12/1/26,1:00 PM,,poop", "Write one of"),
    ("12/1/26,1:00 PM,,nap", "needs an End"),
    ("12/1/26,1:00 PM,1:00 PM,nap", "same as Time"),
    ("12/1/26,1:00 PM,2:00,nap", "AM or"),
    ("12/1/26,1:00 PM,2:00 PM,wet", "Only nap and night"),
    ("12/1/26,1:00 PM,2:00 PM,breast,L", "Only nap and night"),
    ("12/1/26,1:00 PM,,bottle,,,formula", "needs an Amount"),
    ("12/1/26,1:00 PM,,bottle,,3", "needs a Milk"),
    ("12/1/26,1:00 PM,,bottle,,40,formula", "0.5 to 32"),
    ("12/1/26,1:00 PM,,bottle,,1.255,formula", "two decimals"),
    ("12/1/26,1:00 PM,,bottle,,3,milk", "breast milk or formula"),
    ("12/1/26,1:00 PM,,breast", "needs a Side"),
    ("12/1/26,1:00 PM,,wet,L", "Only breast"),
    ("12/1/26,1:00 PM,,wet,,3", "Only bottle"),
    ("12/1/26,1:00 PM,,wet,,,,a,b", "past the last column"),
    ("12/1/26,1:00 PM,,wet,,,," + "x" * 1001, "too long"),
    ("1/5/27,1:00 PM,,wet", "future"),
])
def test_d09_problems_name_the_line(row: str, says: str) -> None:
    """ D-09: each problem has its line number and what to write; no file is made."""
    result = run("12/1/26,9:00 AM,,wet\n" + row + "\n")
    assert result.backup is None
    assert result.problems and result.problems[0].line == 3
    assert says in str(result.problems[0])


@pytest.mark.parametrize("head", ["", "Date,Time\n", "Date,Time,What,Amout\n", "Date,Time,What,date\n"])
def test_d09_bad_header(head: str) -> None:
    """ D-09: a missing, unknown or repeated column is a problem."""
    result = run("", head=head)
    assert result.backup is None and len(result.problems) == 1


def test_d09_every_problem_is_reported() -> None:
    """ D-09: not only the first."""
    result = run("x,y,,z\n12/1/26,1:00 PM,,bottle\n")
    assert [p.line for p in result.problems] == [2, 2, 2, 3, 3]


def test_d09_line_numbers_after_a_two_line_comment() -> None:
    """ D-09: lines are counted as in the file."""
    result = run('12/1/26,1:00 PM,,wet,,,,"a\nb"\n12/1/26,1:00 PM,,poop\n')
    assert [p.line for p in result.problems] == [4]


def test_f03_older_minute_columns_give_the_side_only() -> None:
    """ F-03: minutes in an older table say the side and nothing more."""
    result = run("12/1/26,1:00 PM,breast,10,5\n", head="Date,Time,What,Left min,Right min\n")
    [entry] = entries(result)
    assert [s["end"] - s["start"] for s in entry["details"]["segments"]] == [0, 0]
    assert "not imported" in str(result.warnings[0])


def test_d09_comment_is_composed_again_after_marks_are_dropped() -> None:
    """ D-09: an invisible mark between a letter and its accent must not leave them apart."""
    [entry] = entries(run("12/1/26,1:00 PM,,wet,,,,e\u200e\u0301\n"))
    assert entry["comment"] == "\u00e9"


def test_d09_id_of_a_known_row_never_changes() -> None:
    """ D-09: a changed id formula would double the whole log on a second import of the same table."""
    [entry] = entries(run("12/1/26,1:00 PM,,wet\n"))
    assert entry["id"] == "0b2c79a1-2bad-4fae-8b7c-4940985fda1f"


def test_d09_times_on_one_day_have_their_own_ids() -> None:
    """ D-09: the time is part of the id."""
    ids = [e["id"] for e in entries(run("12/1/26,1:00 PM,,wet\n12/1/26,1:01 PM,,wet\n12/1/26,2:00 PM,,wet\n"))]
    assert len(set(ids)) == 3


def test_d09_stray_text_after_a_quote_is_refused() -> None:
    """ D-09: the CSV reader is strict."""
    result = run('12/1/26,9:00 AM,,wet\n12/1/26,1:00 PM,,wet,,,,"a"b\n')
    assert result.backup is None
    assert "Line 3" in str(result.problems[0]) and "quote mark" in str(result.problems[0])


def test_d09_line_number_of_a_row_with_a_two_line_comment() -> None:
    """ D-09: the row's first line is named."""
    result = run('12/1/26,9:00 AM,,wet\n12/1/26,1:00 PM,,poop,,,,"a\nb"\n')
    assert [p.line for p in result.problems] == [3]


def test_d09_row_over_several_lines_is_warned() -> None:
    """ D-09: a stray quote mark can swallow rows."""
    result = run('12/1/26,9:00 AM,,wet,,,,"a\n12/1/26,10:00 AM,,wet\nb"\n12/1/26,1:00 PM,,wet\n')
    assert len(result.records) == 2
    [warning] = result.warnings
    assert warning.line == 2 and "from line 2 to line 4" in warning.text


# ---- older minute columns ----

MINUTES = "Date,Time,What,Side,Left min,Right min\n"


@pytest.mark.parametrize(("left", "right", "side"), [
    ("10", "0", "left"), ("0.0", "5", "right"), ("00", "2.5", "right"), ("12", "", "left"), ("3", "4", "both")])
def test_f03_minutes_name_the_chosen_side(left: str, right: str, side: str) -> None:
    """ F-03: zero means no feeding on that side, and the warning names the side taken."""
    result = run(f"12/1/26,1:00 PM,breast,,{left},{right}\n", head=MINUTES)
    [entry] = entries(result)
    assert [s["side"] for s in entry["details"]["segments"]] == (["left", "right"] if side == "both" else [side])
    assert f"Side taken: {side}." in result.warnings[0].text


@pytest.mark.parametrize("cell", ["-5", "x", "no", "10 min", "1:30", "nan", "-0"])
@pytest.mark.parametrize("cells", ["{},", ",{}", "10,{}"])
def test_f03_minutes_must_be_numbers(cells: str, cell: str) -> None:
    """ F-03: anything but an empty cell or a number of 0 or more is refused."""
    result = run(f"12/1/26,1:00 PM,breast,,{cells.format(cell)}\n", head=MINUTES)
    assert result.backup is None
    assert "number of minutes" in str(result.problems[0])


@pytest.mark.parametrize("zero", ["0", "0.0", "00"])
def test_f03_both_minutes_zero_need_a_side(zero: str) -> None:
    """ F-03: no side can be taken from two zeros."""
    result = run(f"12/1/26,1:00 PM,breast,,{zero},{zero}\n", head=MINUTES)
    assert result.backup is None and "needs a Side" in str(result.problems[0])


def test_f03_side_that_disagrees_with_minutes_is_refused() -> None:
    """ F-03: neither is guessed."""
    result = run("12/1/26,1:00 PM,breast,right,10,\n", head=MINUTES)
    assert result.backup is None and "does not agree" in str(result.problems[0])


# ---- daylight saving ----

def test_d09_spring_night_time_that_does_not_exist() -> None:
    """ D-09: 2:30 AM on 3/8/2026 was skipped."""
    result = run("3/8/26,2:30 AM,,wet\n")
    assert result.backup is None and "no 2:30 AM" in str(result.problems[0])


def test_f02_spring_night_sleep_is_an_hour_shorter() -> None:
    """ F-02: 10 PM to 6 AM over the spring change is 7 hours."""
    [entry] = entries(run("3/7/26,10:00 PM,6:00 AM,night\n"))
    assert entry["end"] - entry["start"] == 7 * 3_600_000


def test_d09_fall_night_takes_the_first_and_warns() -> None:
    """ D-09: 1:30 AM on 11/1/2026 happened twice."""
    result = run("11/1/26,1:30 AM,,wet\n")
    [entry] = entries(result)
    assert entry["start"] == ms(2026, 11, 1, 5, 30)
    assert "twice" in str(result.warnings[0])


def test_f02_fall_night_sleep_is_an_hour_longer() -> None:
    """ F-02: 10 PM to 6 AM over the fall change is 9 hours."""
    [entry] = entries(run("10/31/26,10:00 PM,6:00 AM,night\n"))
    assert entry["end"] - entry["start"] == 9 * 3_600_000


def test_f02_sleep_over_24_hours_is_a_problem() -> None:
    """ F-02: possible only over the fall night, and the app refuses it."""
    result = run("11/1/26,1:30 AM,1:00 AM,night\n")
    assert result.backup is None and "24 hours" in str(result.problems[0])


# ---- warnings ----

@pytest.mark.parametrize(("rows", "says"), [
    ("12/1/26,1:00 PM,3:00 PM,nap\n12/1/26,2:00 PM,4:00 PM,nap\n", "overlaps the sleep on line 2"),
    ("12/1/26,6:00 PM,9:00 AM,night\n", "15 hours 0 minutes"),
    ("12/1/26,1:00 PM,,wet\n12/1/26,1:00 PM,,wet\n", "as line 2"),
    ("12/31/26,1:00 AM,,wet\n", "future"),
])
def test_d09_warnings_do_not_stop_the_file(rows: str, says: str) -> None:
    """ D-09: odd rows are pointed out and imported."""
    result = run(rows)
    assert result.backup is not None
    assert any(says in str(w) for w in result.warnings)


@pytest.mark.parametrize(("end", "length"), [("6:01 PM", "5 hours 1 minute"), ("2:10 AM", "13 hours 10 minutes"),
                                             ("7:00 PM", "6 hours 0 minutes")])
def test_f02_long_nap_is_warned(end: str, length: str) -> None:
    """ F-02: a nap over 5 hours is often AM and PM mixed up."""
    result = run(f"12/1/26,1:00 PM,{end},nap\n")
    assert result.backup is not None
    [warning] = result.warnings
    assert f"This nap is {length} long" in warning.text and "AM and PM" in warning.text


@pytest.mark.parametrize("row", ["12/1/26,1:00 PM,6:00 PM,nap", "12/1/26,7:00 PM,6:59 AM,night"])
def test_f02_usual_lengths_are_not_warned(row: str) -> None:
    """ F-02: a nap of 5 hours and a night just under 12 pass quietly."""
    assert run(row + "\n").warnings == []


def test_f02_overlap_with_a_sleep_that_is_not_the_previous_one() -> None:
    """ F-02: a long sleep is remembered past a short one inside it."""
    result = run("12/1/26,1:00 PM,6:00 PM,night\n12/1/26,2:00 PM,3:00 PM,nap\n12/1/26,4:00 PM,5:00 PM,nap\n")
    assert [(w.line, w.text) for w in result.warnings] == [
        (3, "This sleep overlaps the sleep on line 2."), (4, "This sleep overlaps the sleep on line 2.")]


@pytest.mark.parametrize(("end", "length"), [("7:00 AM", "12 hours 0 minutes"), ("9:01 AM", "14 hours 1 minute")])
def test_f02_long_night_is_warned(end: str, length: str) -> None:
    """ F-02: a night of 12 hours or more is often AM and PM mixed up."""
    result = run(f"12/1/26,7:00 PM,{end},night\n")
    assert result.backup is not None
    [warning] = result.warnings
    assert warning.text == f"This night sleep is {length} long. Check AM and PM in Time and End."


def test_d09_row_earlier_than_the_row_above_is_warned() -> None:
    """ D-09: after midnight the date is often left as the evening's."""
    result = run("10/5/2026,11:30 PM,,wet\n10/5/2026,12:40 AM,,wet\n10/5/2026,12:50 AM,,wet\n")
    assert result.backup is not None
    assert [str(w) for w in result.warnings] == [
        "Line 3: This is earlier than line 2. After midnight, write the next day's date."]


def test_d09_equal_starts_are_not_called_earlier() -> None:
    """ D-09: two things at the same moment."""
    assert run("10/5/2026,11:30 PM,,wet\n10/5/2026,11:30 PM,,dirty\n").warnings == []


@pytest.mark.parametrize(("side", "left", "right"), [
    ("left", "0", ""), ("right", "", "0.0"), ("both", "0", ""), ("both", "", "00"), ("left", "0", "0"),
    ("both", "0", "0")])
def test_f03_side_with_typed_zero_minutes_is_refused(side: str, left: str, right: str) -> None:
    """ F-03: Side and a typed 0 say opposite things."""
    result = run(f"12/1/26,1:00 PM,breast,{side},{left},{right}\n", head=MINUTES)
    assert result.backup is None and "does not agree" in str(result.problems[0])


@pytest.mark.parametrize(("side", "left", "right"), [("left", "", "0"), ("right", "0", ""), ("both", "", "")])
def test_f03_zero_on_the_other_side_is_fine(side: str, left: str, right: str) -> None:
    """ F-03: a 0 for the side not named agrees with Side."""
    assert entries(run(f"12/1/26,1:00 PM,breast,{side},{left},{right}\n", head=MINUTES))


@pytest.mark.parametrize("clock", ["1:00 PM", "1:00am", "13:00 PM"])
@pytest.mark.parametrize("row", ["12/1/26,{},,wet", "12/1/26,13:05,{},nap"])
def test_d09_24h_option_refuses_am_and_pm(row: str, clock: str) -> None:
    """ D-09: a table with AM or PM does not use the 24-hour clock throughout."""
    result = run(row.format(clock) + "\n", h24=True)
    assert result.backup is None
    if not clock.startswith("13"):
        assert "24-hour clock throughout" in str(result.problems[0])


# ---- the command ----

def test_d09_command_writes_the_tables_one_backup_next_to_it(tmp_path: Path,
                                                             capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: the name follows the table, and the table stays as it was."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,wet\n", encoding="utf-8")
    assert convert.Command().run([str(table)]) == 0
    out = tmp_path / "baby-tracker-paper-logs.json"
    said = capsys.readouterr().out
    assert "wet: 1" in said and "1 rows of the table read. Dates from 12/01/2026 to 12/01/2026." in said
    assert "Since the last run" not in said
    assert said.endswith(
        f"Wrote {out}\n"
        "Import this file in the app: the app shows what it will add and delete before it does so.\n"
        "Keep it next to your table and don't delete it: the next run needs it.\n")
    assert table.read_text(encoding="utf-8") == HEAD + "12/1/26,1:00 PM,,wet\n"
    assert sorted(p.name for p in tmp_path.iterdir()) == [out.name, "logs.csv"]


@pytest.mark.parametrize("option", [["--corrects", "old.json"], ["--force"], ["-o", "other.json"]])
def test_d09_there_is_no_option_to_choose_or_place_a_file(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                                          option: list[str]) -> None:
    """ D-09: the table says which file it is, so no wrong one can be given."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    with pytest.raises(SystemExit):
        convert.Command().run([str(table), *option])
    assert f"unrecognized arguments: {' '.join(option)}" in capsys.readouterr().err
    assert [p.name for p in tmp_path.iterdir()] == ["logs.csv"]


@pytest.mark.parametrize("args", [[], ["--undo"]])
def test_d09_the_table_is_always_named(capsys: pytest.CaptureFixture[str], args: list[str]) -> None:
    """ D-09: nothing is guessed."""
    with pytest.raises(SystemExit):
        convert.Command().run(args)
    assert "required: table" in capsys.readouterr().err


@pytest.mark.parametrize("content", [(HEAD + "12/1/26,1:00 PM,,nap\n").encode(), b"Date,Time,What\n\x93,,\n", None])
def test_d09_command_writes_nothing_on_a_problem(tmp_path: Path, content: bytes | None) -> None:
    """ D-09: a problem row, a file that is not UTF-8 and a missing file."""
    table = tmp_path / "logs.csv"
    if content is not None:
        table.write_bytes(content)
    assert convert.Command().run([str(table)]) == 1
    assert not (tmp_path / "baby-tracker-paper-logs.json").exists()


def test_d09_missing_time_zone_data_is_explained(monkeypatch: pytest.MonkeyPatch) -> None:
    """ D-09: without tzdata on Windows the message says what to install."""

    def none(name: str) -> None:
        """ Stand in for a Python without zone data.

            :param name: Zone asked for
        """
        raise ZoneInfoNotFoundError(name)

    monkeypatch.setattr(convert, "ZoneInfo", none)
    with pytest.raises(convert.Refused, match="pip install tzdata"):
        convert.LocalZone()


def test_d09_command_counts_the_rows_read(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: the count shows rows lost to a quote mark."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,wet\n\n12/1/26,2:00 PM,,wet\n", encoding="utf-8")
    assert convert.Command().run([str(table)]) == 0
    assert "2 rows of the table read." in capsys.readouterr().out


@pytest.mark.parametrize("name", ["America", "", "x" * 300, "../x", "zone.tab", "Mars/Base"])
def test_d09_zone_that_cannot_be_loaded(tmp_path: Path, capsys: pytest.CaptureFixture[str], name: str) -> None:
    """ D-09: the message is about the time zone, not about the table."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,wet\n", encoding="utf-8")
    assert convert.Command().run([str(table), "--zone", name]) == 1
    said = capsys.readouterr().out
    assert "time zone" in said and "Can't open" not in said


def test_d09_unusual_character_prints_when_redirected(tmp_path: Path) -> None:
    """ D-09: a redirected Windows output can't hold every character."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,\U0001f600\n", encoding="utf-8")
    done = subprocess.run([sys.executable, str(FOLDER / "convert.py"), str(table)], capture_output=True,
                          env={**os.environ, "PYTHONIOENCODING": "cp1252"}, check=False, timeout=60)
    assert done.returncode == 1 and b"Traceback" not in done.stderr
    assert b"Problem. Line 2:" in done.stdout


@pytest.mark.parametrize("content", [(HEAD + "12/1/26,1:00 PM,,nap\n").encode(), b"Date,Time,What\n\x93,,\n", None])
def test_d09_a_failed_run_leaves_the_backup_and_says_so(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                                        content: bytes | None) -> None:
    """ D-09: after a failed run the old file must not be taken for this table."""
    table, out = made(tmp_path, WET)
    before = out.read_bytes()
    if content is None:
        table.unlink()
    else:
        table.write_bytes(content)
    capsys.readouterr()
    assert convert.Command().run([str(table)]) == 1
    assert f"{out} was not changed: it does not hold the table as it is now." in capsys.readouterr().out
    assert out.read_bytes() == before


def test_d09_no_backup_is_claimed_when_there_is_none(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: a first run that fails leaves nothing to warn about."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,nap\n", encoding="utf-8")
    assert convert.Command().run([str(table)]) == 1
    assert "was not changed" not in capsys.readouterr().out


@pytest.mark.parametrize("name", ["EST", "Factory", "UTC", "Etc/UTC", "Etc/GMT+5", "america/chicago", "GMT"])
def test_d09_zone_must_be_area_and_city(tmp_path: Path, capsys: pytest.CaptureFixture[str], name: str) -> None:
    """ D-09: a name without daylight saving or a place would shift times unnoticed."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,wet\n", encoding="utf-8")
    assert convert.Command().run([str(table), "--zone", name]) == 1
    said = capsys.readouterr().out
    assert "time zone" in said and "Area/City, like America/Chicago" in said


def test_d09_zone_is_stripped_and_printed(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: the summary says which zone the times were read in."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,wet\n", encoding="utf-8")
    assert convert.Command().run([str(table), "--zone", " America/Chicago "]) == 0
    assert "Times read in the time zone America/Chicago." in capsys.readouterr().out
    out = tmp_path / "baby-tracker-paper-logs.json"
    assert json.loads(out.read_text(encoding="utf-8"))["entries"][0]["startZone"] == "America/Chicago"


@pytest.mark.parametrize("table", ["folder", ".", "..", "", os.sep])
def test_d09_folder_as_table_is_explained(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                          monkeypatch: pytest.MonkeyPatch, table: str) -> None:
    """ D-09: a message, not a traceback."""
    (tmp_path / "folder").mkdir()
    monkeypatch.chdir(tmp_path)
    assert convert.Command().run([table]) == 1
    assert "is not a CSV file" in capsys.readouterr().out
    assert [p.name for p in tmp_path.iterdir()] == ["folder"]


# ---- places (F-16) ----

PLACES = "Date,Time,End,What,Side,Amount (oz),Milk,Place,Comment\n"
HOME = {"placeId": "home", "name": "Home"}


@pytest.mark.parametrize("head", [HEAD, PLACES])
def test_f16_no_place_column_or_an_empty_cell_is_home(head: str) -> None:
    """ F-16: as in the app, an entry without a place is at Home."""
    [entry] = entries(run("12/1/26,1:00 PM,,wet\n", head=head))
    assert entry["location"] == HOME


@pytest.mark.parametrize("cell", ["home", "HOME", " Home ", "Ho me", "H\u00a0OME", "\uff28\uff4f\uff4d\uff45"])
def test_f16_home_in_any_capitals_or_spacing(cell: str) -> None:
    """ F-16: every spelling of Home is Home."""
    [entry] = entries(run(f"12/1/26,1:00 PM,,wet,,,,{cell}\n", head=PLACES))
    assert entry["location"] == HOME


@pytest.mark.parametrize(("cell", "name"), [
    ("Example place", "Example place"),
    ('"  Example \t\u00a0 place  "', "Example place"),
    ('"Example\nplace"', "Example place"),
    ("Exam\u200bple\u202e place", "Example place"),
    ("Cafe\u0301 example", "Caf\u00e9 example"),
    ("Example \U0001f469\u200d\U0001f37c", "Example \U0001f469\u200d\U0001f37c"),
    ("x" * 80, "x" * 80),
    ("\U0001f37c" * 40, "\U0001f37c" * 40),
])
def test_f16_typed_place_is_cleaned_as_the_app_stores_a_name(cell: str, name: str) -> None:
    """ F-16: a typed place without an id, so nothing is added to the app's list."""
    result = run(f"12/1/26,1:00 PM,,wet,,,,{cell}\n", head=PLACES)
    [entry] = entries(result)
    assert entry["location"] == {"placeId": None, "name": name}
    assert json.loads(result.backup)["places"] == []


@pytest.mark.parametrize("cell", ["x" * 81, "\U0001f37c" * 41, "\u200b", "\u3164", "\u0301", "\u2800 \u2800"])
def test_f16_place_the_app_would_refuse_is_a_problem(cell: str) -> None:
    """ F-16: 1 to 80 UTF-16 units and at least one visible character."""
    result = run(f"12/1/26,1:00 PM,,wet,,,,{cell}\n", head=PLACES)
    assert result.backup is None
    assert result.problems[0].line == 2 and "Place" in result.problems[0].text


@pytest.mark.parametrize("cells", [
    ",wet", ",dirty", ",both", ",bottle,,3,formula", ",breast,L", "2:00 PM,nap", "2:00 PM,night"])
def test_f16_every_kind_of_row_has_a_place(cells: str) -> None:
    """ F-16: the Place column is for every kind."""
    end, what, *rest = cells.split(",")
    side, amount, milk = (rest + ["", "", ""])[:3]
    [entry] = entries(run(f"12/1/26,1:00 PM,{end},{what},{side},{amount},{milk},Example place\n", head=PLACES))
    assert entry["location"] == {"placeId": None, "name": "Example place"}


@pytest.mark.parametrize("other", ["example place", "EXAMPLE PLACE", "Exampleplace", "Exa mple place"])
def test_f16_two_spellings_of_a_place_give_one_warning(other: str) -> None:
    """ F-16: capitals or spaces differ, so a typing slip is likely."""
    rows = "".join(f"12/1/26,{hour}:00 PM,,wet,,,,{place}\n"
                   for hour, place in ((1, "Example place"), (2, other), (3, other), (4, "Example place")))
    result = run(rows, head=PLACES)
    assert result.backup is not None
    [warning] = result.warnings
    assert warning.line == 3 and "line 2" in warning.text
    assert f"'{other}'" in warning.text and "'Example place'" in warning.text


def test_f16_different_places_and_spellings_of_home_give_no_warning() -> None:
    """ F-16: Home is stored one way, and two places are two places."""
    rows = "".join(f"12/1/26,{hour}:00 PM,,wet,,,,{place}\n"
                   for hour, place in ((1, "home"), (2, "HOME"), (3, "Example place"), (4, "Example other place")))
    assert run(rows, head=PLACES).warnings == []


@pytest.mark.parametrize(("head", "rows", "lines"), [
    (HEAD, "12/1/26,1:00 PM,,wet\n12/1/26,2:00 PM,,wet\n", ["Home: 2"]),
    (PLACES, "12/1/26,1:00 PM,,wet,,,,Example place\n12/1/26,2:00 PM,,wet\n12/1/26,3:00 PM,,wet,,,,Example place\n",
     ["Home: 1", "Example place: 2"]),
])
def test_f16_summary_counts_the_entries_per_place(tmp_path: Path, capsys: pytest.CaptureFixture[str], head: str,
                                                  rows: str, lines: list[str]) -> None:
    """ F-16: a typing slip shows, and Home is counted too."""
    table = tmp_path / "logs.csv"
    table.write_text(head + rows, encoding="utf-8")
    assert convert.Command().run([str(table)]) == 0
    said = capsys.readouterr().out.splitlines()
    at = said.index("Entries per place:")
    assert [line.strip() for line in said[at + 1:at + 1 + len(lines)]] == lines


# ---- ids from all the cells ----

FULL = {"date": "12/1/26", "time": "1:00 PM", "end": "", "what": "bottle", "side": "", "amount": "3.5",
        "milk": "formula", "place": "Example place", "comment": "Example comment"}


def one_id(**changed: str) -> str:
    """ The id of the full bottle row with some cells changed.

        :return id: Id of the only entry
    """
    cells = {**FULL, **changed}
    head = ",".join("Amount (oz)" if key == "amount" else key for key in cells)
    [entry] = entries(run(",".join(cells.values()) + "\n", head=head + "\n"))
    return entry["id"]


@pytest.mark.parametrize("changed", [
    {"date": "12/2/26"}, {"time": "1:01 PM"}, {"amount": "3"}, {"milk": "breast milk"}, {"place": ""},
    {"place": "example place"}, {"comment": ""}, {"what": "wet", "amount": "", "milk": ""},
])
def test_d09_every_cell_that_matters_is_part_of_the_id(changed: dict[str, str]) -> None:
    """ D-09: a changed row is another entry."""
    assert one_id(**changed) != one_id()


@pytest.mark.parametrize("changed", [
    {"date": "2026-12-01"}, {"time": "13:00"}, {"amount": "3.50 oz"}, {"milk": "Formula"},
    {"place": " Example  place "}, {"comment": " Example comment "}, {"what": "Bottle"},
])
def test_d09_the_same_value_written_another_way_keeps_the_id(changed: dict[str, str]) -> None:
    """ D-09: the id is made from what was read, not from the characters typed."""
    assert one_id(**changed) == one_id()


def test_d09_end_side_and_zone_are_part_of_the_id() -> None:
    """ D-09: also the cells a bottle does not have, and the zone the times are read in."""
    ids = [entries(run(row, **options))[0]["id"] for row, options in (
        ("12/1/26,1:00 PM,2:00 PM,nap\n", {}), ("12/1/26,1:00 PM,2:30 PM,nap\n", {}),
        ("12/1/26,1:00 PM,,breast,L\n", {}), ("12/1/26,1:00 PM,,breast,R\n", {}),
        ("12/1/26,1:00 PM,,breast,R\n", {"zone_name": "America/Chicago"}))]
    assert len(set(ids)) == 5


# ---- what a new version of the file holds (D-05, D-09) ----

WET, DIRTY = "12/1/26,1:00 PM,,wet\n", "12/1/26,2:00 PM,,dirty\n"


def corrected(rows: str, old: str | None, head: str = HEAD) -> convert.Result:
    """ Convert a table as the next version of an earlier backup.

        :param rows: Lines below the header
        :param old: Text of the earlier backup, or None
        :return result: What the check found
    """
    earlier = None if old is None else convert.EarlierBackup(old, fixed_now())
    result = convert.Converter(now=fixed_now).convert(head + rows, earlier)
    assert result.problems == []
    return result


def split(text: str) -> tuple[list[dict], list[dict]]:
    """ The entries of a backup, live and deleted apart.

        :param text: Backup file
        :return entries: Live ones, deleted ones
    """
    found = json.loads(text)["entries"]
    return [e for e in found if not e["deleted"]], [e for e in found if e["deleted"]]


def test_d05_a_row_taken_out_is_carried_as_deleted_and_otherwise_as_it_was() -> None:
    """ D-05: the app takes it as a delete."""
    first = corrected(WET + DIRTY, None)
    second = corrected(WET, first.backup)
    live, deleted = split(second.backup)
    old = {e["details"]["type"]: e for e in entries(first)}
    assert live == [old["wet"]]
    assert deleted == [{**old["dirty"], "deleted": 1}]
    assert second.changes == convert.Changes(new=0, unchanged=1, deleted=1)


def test_d05_deleted_entries_stay_in_each_next_version() -> None:
    """ D-05: a later version alone still says what is deleted."""
    first = corrected(WET + DIRTY, None)
    third = corrected(WET, corrected(WET, first.backup).backup)
    assert [e["details"]["type"] for e in split(third.backup)[1]] == ["dirty"]
    assert third.changes == convert.Changes(new=0, unchanged=1, deleted=0)


def test_d05_a_row_back_in_an_earlier_form_gets_the_next_number() -> None:
    """ D-05: the app never brings back a deleted id."""
    first = corrected(WET, None)
    second = corrected(DIRTY, first.backup)
    third = corrected(WET, second.backup)
    [before], [now] = split(first.backup)[0], split(third.backup)[0]
    assert now["id"] != before["id"] and {**now, "id": before["id"]} == before
    assert {e["id"] for e in split(third.backup)[1]} == {before["id"], split(second.backup)[0][0]["id"]}
    assert third.changes == convert.Changes(new=1, unchanged=0, deleted=1)
    assert corrected(WET, third.backup).changes == convert.Changes(new=0, unchanged=1, deleted=0)


def test_d09_identical_rows_keep_their_numbers() -> None:
    """ D-09: one of two equal rows taken out and put back."""
    two = corrected(WET + WET, None)
    one = corrected(WET, two.backup)
    assert one.changes == convert.Changes(new=0, unchanged=1, deleted=1)
    back = corrected(WET + WET, one.backup)
    assert back.changes == convert.Changes(new=1, unchanged=1, deleted=0)
    assert len({e["id"] for e in json.loads(back.backup)["entries"]}) == 3
    assert corrected(WET + WET, back.backup).changes == convert.Changes(new=0, unchanged=2, deleted=0)


def test_d05_undo_marks_every_entry_and_a_run_after_it_brings_new_ids() -> None:
    """ D-05: the rows come in again as new entries."""
    first = corrected(WET + DIRTY, None)
    changed = corrected(WET, first.backup)
    undo = convert.Backup.undo(convert.EarlierBackup(changed.backup, fixed_now()), 123)
    live, deleted = split(undo)
    assert live == [] and len(deleted) == 2
    assert deleted == [{**e, "deleted": 1} for e in json.loads(changed.backup)["entries"]]
    assert json.loads(undo)["exportedAt"] == 123
    again = corrected(WET + DIRTY, undo)
    assert again.changes == convert.Changes(new=2, unchanged=0, deleted=0)
    assert not {e["id"] for e in split(again.backup)[0]} & {e["id"] for e in deleted}
    assert len(split(again.backup)[1]) == 2


def test_d09_an_older_entry_keeps_its_times_and_the_file_gets_the_time_of_this_run() -> None:
    """ D-09: createdAt and updatedAt as they were, exportedAt is now."""
    first = corrected(WET + DIRTY, None)
    later = convert.Converter(now=lambda: datetime(2027, 1, 5, tzinfo=UTC))
    second = later.convert(HEAD + WET, convert.EarlierBackup(first.backup, datetime(2027, 1, 5, tzinfo=UTC)))
    assert json.loads(second.backup)["exportedAt"] == ms(2027, 1, 5)
    [gone] = split(second.backup)[1]
    assert gone["createdAt"] == gone["updatedAt"] == ms(2026, 12, 1, 19)


# ---- one table, one backup file (D-05, D-09) ----

FIRST_RUN = ("No backup file for this table yet, so this is its first run. If you ran it before, put that file back "
             "first.")

def made(tmp_path: Path, rows: str, name: str = "logs") -> tuple[Path, Path]:
    """ A table and the backup of its first run.

        :param tmp_path: Folder
        :param rows: Lines below the header
        :param name: Name of the table
        :return paths: Table and backup
    """
    table = tmp_path / f"{name}.csv"
    table.write_text(HEAD + rows, encoding="utf-8")
    assert convert.Command().run([str(table)]) == 0
    return table, tmp_path / f"baby-tracker-paper-{name}.json"


def rerun(table: Path, rows: str) -> None:
    """ Change the table and run the same command again.

        :param table: The table
        :param rows: Its new lines below the header
    """
    table.write_text(HEAD + rows, encoding="utf-8")
    assert convert.Command().run([str(table)]) == 0


def test_d05_each_run_replaces_the_backup_with_every_entry_ever_made(tmp_path: Path,
                                                                     capsys: pytest.CaptureFixture[str]) -> None:
    """ D-05 D-09: one file, which is also the memory of what was there before."""
    table, out = made(tmp_path, WET + DIRTY)
    assert FIRST_RUN in capsys.readouterr().out.splitlines()
    first = {e["id"] for e in split(out.read_text(encoding="utf-8"))[0]}
    capsys.readouterr()
    rerun(table, WET + DIRTY.replace("2:00", "2:30"))
    said = capsys.readouterr().out
    assert FIRST_RUN not in said
    assert said.endswith(
        "Since the last run: 1 new, 1 unchanged, 1 deleted.\n"
        "A changed row counts as one new and one deleted.\n"
        f"Wrote {out}\n"
        "Import this file in the app: the app shows what it will add and delete before it does so.\n"
        "Keep it next to your table and don't delete it: the next run needs it.\n")
    live, deleted = split(out.read_text(encoding="utf-8"))
    assert len(live) == 2 and len(deleted) == 1 and first <= {e["id"] for e in live + deleted}
    assert sorted(p.name for p in tmp_path.iterdir()) == [out.name, "logs.csv"]


def test_d05_versions_that_were_never_imported_are_all_in_the_latest(tmp_path: Path) -> None:
    """ D-05: so nothing is lost when only the latest one reaches the app."""
    table, out = made(tmp_path, WET + DIRTY)
    seen: set[str] = set()
    for rows in (DIRTY, DIRTY + WET.replace("1:00", "1:30"), DIRTY):
        seen |= {e["id"] for e in json.loads(out.read_text(encoding="utf-8"))["entries"]}
        rerun(table, rows)
    live, deleted = split(out.read_text(encoding="utf-8"))
    assert [e["details"]["type"] for e in live] == ["dirty"]
    assert seen <= {e["id"] for e in live + deleted}


def test_d09_a_run_with_nothing_changed_says_so(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: the parent knows that the table was not saved, or that there is nothing to do."""
    table, _ = made(tmp_path, WET + DIRTY)
    capsys.readouterr()
    assert convert.Command().run([str(table)]) == 0
    said = capsys.readouterr().out
    assert "Since the last run: 0 new, 2 unchanged, 0 deleted.\nNothing changed since the last run.\n" in said
    assert "A changed row" not in said


def test_d05_two_tables_in_one_folder_never_touch_each_others_file(tmp_path: Path) -> None:
    """ D-05: the same rows, a similar name, corrections and undo."""
    one, first = made(tmp_path, WET + DIRTY, "logs")
    two, second = made(tmp_path, WET + DIRTY, "logs2")
    before = second.read_bytes()
    rerun(one, WET)
    assert convert.Command().run([str(one), "--undo"]) == 0
    rerun(one, DIRTY)
    assert second.read_bytes() == before
    before = first.read_bytes()
    rerun(two, DIRTY)
    assert convert.Command().run([str(two), "--undo"]) == 0
    assert first.read_bytes() == before


# ---- undo (D-05) ----

@pytest.mark.parametrize("table_now", [None, b"Date,Time,What\n\x93,,\n", b"not a table"],
                         ids=["gone", "not UTF-8", "not a table"])
def test_d05_undo_rewrites_the_same_file_without_reading_the_table(
        tmp_path: Path, capsys: pytest.CaptureFixture[str], table_now: bytes | None) -> None:
    """ D-05: also the entries an earlier correction deleted stay in it."""
    table, out = made(tmp_path, WET + DIRTY)
    rerun(table, WET)
    ids = {e["id"] for e in json.loads(out.read_text(encoding="utf-8"))["entries"]}
    if table_now is None:
        table.unlink()
    else:
        table.write_bytes(table_now)
    capsys.readouterr()
    assert convert.Command().run([str(table), "--undo"]) == 0
    assert capsys.readouterr().out == (
        "Since the last run: 0 new, 0 unchanged, 1 deleted.\n"
        "The file now marks every entry of this table as deleted, also ones you changed in the app. Entries logged "
        "in the app are not in it.\n"
        "To bring the rows in again, run your table without --undo and import once more.\n"
        f"Wrote {out}\n"
        "Import this file in the app: the app shows what it will add and delete before it does so.\n"
        "Keep it next to your table and don't delete it: the next run needs it.\n")
    live, deleted = split(out.read_text(encoding="utf-8"))
    assert live == [] and {e["id"] for e in deleted} == ids
    assert [p.name for p in tmp_path.iterdir() if p.suffix == ".json"] == [out.name]


def test_d05_a_run_after_undo_brings_the_rows_back_with_new_ids(tmp_path: Path) -> None:
    """ D-05: the app never brings back a deleted id."""
    table, out = made(tmp_path, WET + DIRTY)
    assert convert.Command().run([str(table), "--undo"]) == 0
    gone = {e["id"] for e in split(out.read_text(encoding="utf-8"))[1]}
    rerun(table, WET + DIRTY)
    live, deleted = split(out.read_text(encoding="utf-8"))
    assert len(live) == 2 and {e["id"] for e in deleted} == gone
    assert not {e["id"] for e in live} & gone


def test_d05_undo_twice_says_that_nothing_changed(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-05: the second file says the same."""
    table, out = made(tmp_path, WET)
    assert convert.Command().run([str(table), "--undo"]) == 0
    capsys.readouterr()
    assert convert.Command().run([str(table), "--undo"]) == 0
    assert "0 deleted.\nNothing changed since the last run.\n" in capsys.readouterr().out
    assert split(out.read_text(encoding="utf-8"))[0] == []


def test_d09_undo_without_a_backup_is_explained(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: a message, not a traceback, and nothing is made."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    assert convert.Command().run([str(table), "--undo"]) == 1
    assert capsys.readouterr().out == (
        f"There is no file {tmp_path / 'baby-tracker-paper-logs.json'}, so there is nothing to undo. Give the path of "
        "the table it was made from.\n")
    assert [p.name for p in tmp_path.iterdir()] == ["logs.csv"]


# ---- a file that must not be replaced (D-05, D-09) ----

def spoiled(change: str) -> str:
    """ A backup of this script with one thing wrong.

        :param change: Which thing
        :return text: File content
    """
    file = json.loads(corrected(WET + WET + DIRTY, None).backup)
    first = file["entries"][0]
    device = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    if change == "exported by a phone":
        file["exportedBy"] = device
    elif change == "one entry of a phone":
        first["createdBy"] = device
    elif change == "other format":
        file["format"] = "something"
    elif change == "other schema version":
        file["schemaVersion"] = 3
    elif change == "other schema version of an entry":
        first["schemaVersion"] = 3
    elif change == "places":
        file["places"] = [{}]
    elif change == "settings":
        file["sharedSettings"] = [{}]
    elif change == "bad id":
        first["id"] = "one"
    elif change == "same id twice":
        first["id"] = file["entries"][1]["id"]
    elif change == "bad deleted":
        first["deleted"] = True
    elif change == "other kind":
        first["kind"] = "medicine"
    elif change == "a field missing":
        del first["comment"]
    elif change == "time in the future":
        first["updatedAt"] = ms(2090, 1, 1)
    elif change == "time that is no number":
        first["start"] = "noon"
    elif change == "exportedAt that is no number":
        file["exportedAt"] = "today"
    elif change == "no list":
        file["entries"] = {}
    elif change == "entry that is no object":
        file["entries"] = ["x"]
    elif change == "id of an app entry":
        first["id"] = "99999999-9999-4999-8999-999999999999"
    elif change == "comment":
        first["comment"] = "something else"
    elif change == "start":
        first["start"] += 60_000
    elif change == "place":
        first["location"] = {"placeId": None, "name": "Example place"}
    elif change == "zone":
        first["startZone"] = "America/Chicago"
    elif change == "id of the earlier version":
        first["id"] = "c43d6c6a-4f25-40cf-849b-de575ba4c799"
    elif change == "broken character in a comment":
        first["comment"] = "\ud800"
    elif change == "broken character elsewhere":
        first["rev"] = "\ud800"
    return json.dumps(file)


SPOILED = ("exported by a phone", "one entry of a phone", "other format", "other schema version",
           "other schema version of an entry", "places", "settings", "bad id", "same id twice", "bad deleted",
           "other kind", "a field missing", "time in the future", "time that is no number", "no list",
           "exportedAt that is no number",
           "entry that is no object", "id of an app entry", "comment", "start", "place", "zone",
           "id of the earlier version", "broken character in a comment", "broken character elsewhere")


# Files that are not this script's: they are moved, never deleted.
FOREIGN = (b"", b"not json", b"[]", b"{}", b"[" * 100_000, b"\x93{",
           *(spoiled(change).encode() for change in ("exported by a phone", "other format")))


@pytest.mark.parametrize("content", [
    b"", b"not json", b"[]", b"{}", b"[" * 100_000, b"\x93{",
    *(spoiled(change).encode() for change in SPOILED),
], ids=["empty", "not json", "a list", "no format", "very deep", "not UTF-8", *SPOILED])
def test_d05_a_file_that_is_not_this_scripts_backup_is_never_replaced(
        tmp_path: Path, capsys: pytest.CaptureFixture[str], content: bytes) -> None:
    """ D-05: foreign, damaged and older-version files. Nothing of anyone else is ever marked as deleted."""
    out = tmp_path / "baby-tracker-paper-logs.json"
    out.write_bytes(content)
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    for args in ([str(table)], [str(table), "--undo"]):
        assert convert.Command().run(args) == 1
        said = capsys.readouterr().out
        assert said.startswith(f"{out} can't be used, and it is not replaced. ")
        advice = "Move it to another folder." if content in FOREIGN else "Delete it only if it was never imported."
        assert said.endswith(f" Nothing was written. {advice}\n")
        assert out.read_bytes() == content
    assert sorted(p.name for p in tmp_path.iterdir()) == [out.name, "logs.csv"]


@pytest.mark.parametrize(("change", "says"), [
    ("exported by a phone", "This script did not make it"),
    ("comment", "changed by hand, or an earlier version of this script made it"),
    ("other schema version", "another version of this script or of the app"),
    ("broken character elsewhere", "It holds a broken character."),
])
def test_d09_the_message_says_why_a_file_is_not_replaced(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                                         change: str, says: str) -> None:
    """ D-09: so that the parent can tell what happened."""
    (tmp_path / "baby-tracker-paper-logs.json").write_text(spoiled(change), encoding="utf-8")
    assert convert.Command().run([str(tmp_path / "logs.csv"), "--undo"]) == 1
    assert says in capsys.readouterr().out


def test_d09_a_backup_that_cannot_be_opened_is_left_alone(tmp_path: Path,
                                                          capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: it is not taken for a first run."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    out = tmp_path / "baby-tracker-paper-logs.json"
    out.mkdir()
    for args in ([str(table)], [str(table), "--undo"]):
        assert convert.Command().run(args) == 1
        said = capsys.readouterr().out
        assert said.startswith(f"Can't open {out}: ") and "Nothing was written." in said
    assert out.is_dir() and list(out.iterdir()) == []


# ---- the old file is replaced in one step or not at all (D-09) ----

class FullDisk:
    """ A file on a disk that fills up after a few characters."""

    def __init__(self, file: object) -> None:
        """ Wrap an open file.

            :param file: The real one
        """
        self.file = file

    def __enter__(self) -> FullDisk:
        """ Use in a with statement.

            :return self: This object
        """
        return self

    def __exit__(self, *error: object) -> None:
        """ Close the real file."""
        self.file.close()

    def write(self, text: str) -> None:
        """ Write a part and fail.

            :param text: What should be written
        """
        self.file.write(text[:40])
        raise OSError(28, "No space left on device")


def fill_the_disk(monkeypatch: pytest.MonkeyPatch) -> None:
    """ Every file opened for writing from now on fails after a few characters.

        :param monkeypatch: Pytest's patcher
    """
    real = Path.open

    def full(path: Path, mode: str = "r", *rest: object, **named: object) -> object:
        """ Open as usual, but give a full disk to whoever writes.

            :return file: The open file
        """
        file = real(path, mode, *rest, **named)
        return FullDisk(file) if mode in ("w", "x") else file

    monkeypatch.setattr(Path, "open", full)


def refuse_to_replace(monkeypatch: pytest.MonkeyPatch) -> None:
    """ The new file is written, but it can't take the old one's place: another program holds it, for example.

        :param monkeypatch: Pytest's patcher
    """

    def locked(path: Path, target: Path) -> None:
        """ Stand in for the system.

            :param path: The finished temporary file, whole and next to the backup
            :param target: The backup
        """
        assert path.parent == target.parent and path.name.endswith(convert.Command.PART)
        assert json.loads(path.read_text(encoding="utf-8"))["entries"]
        raise PermissionError(13, "Access is denied")

    monkeypatch.setattr(Path, "replace", locked)


@pytest.mark.parametrize("breaks", [fill_the_disk, refuse_to_replace])
@pytest.mark.parametrize("run_as", ["first", "later", "--undo"])
def test_d09_a_failure_leaves_the_old_file_whole(tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                                 capsys: pytest.CaptureFixture[str], run_as: str,
                                                 breaks: Callable[[pytest.MonkeyPatch], None]) -> None:
    """ D-09: no half file, no changed file and no temporary one."""
    table, out = made(tmp_path, WET + DIRTY)
    if run_as == "first":
        out.unlink()
    before = None if run_as == "first" else out.read_bytes()
    table.write_text(HEAD + WET, encoding="utf-8")
    breaks(monkeypatch)
    capsys.readouterr()
    assert convert.Command().run([str(table), *(["--undo"] if run_as == "--undo" else [])]) == 1
    said = capsys.readouterr().out
    assert f"Can't write {out}: " in said and "Wrote" not in said
    assert said.endswith(" Nothing was written. Close the program that has it open and run again.\n")
    assert "The file now marks" not in said and "To bring the rows in again" not in said
    assert (out.read_bytes() if out.exists() else None) == before
    assert sorted(p.name for p in tmp_path.iterdir()) == sorted(["logs.csv", *([out.name] if before else [])])


def test_d09_a_file_held_for_a_moment_is_replaced_on_a_later_try(tmp_path: Path,
                                                                 monkeypatch: pytest.MonkeyPatch) -> None:
    """ D-09: a virus scanner on Windows can hold a file that was just written."""
    table, out = made(tmp_path, WET + DIRTY)
    real = Path.replace
    tries = []

    def busy(path: Path, target: Path) -> Path:
        """ Refuse the first two tries.

            :param path: The finished temporary file
            :param target: The backup
            :return target: The backup
        """
        tries.append(path)
        if len(tries) < 3:
            raise PermissionError(13, "Access is denied")
        return real(path, target)

    monkeypatch.setattr(Path, "replace", busy)
    rerun(table, WET)
    assert len(tries) == 3 and len(split(out.read_text(encoding="utf-8"))[0]) == 1
    assert sorted(p.name for p in tmp_path.iterdir()) == [out.name, "logs.csv"]


def test_d09_git_ignores_the_temporary_file() -> None:
    """ D-09: it holds real entries until it has its name."""
    ignored = (FOLDER.parents[1] / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert f"*{convert.Command.PART}" in ignored


# ---- time zone, wrong table, identical rows (D-05) ----

def test_d05_another_zone_is_refused_until_an_undo(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-05: every row would count as changed."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    assert convert.Command().run([str(table), "--zone", "America/Chicago"]) == 0
    out = tmp_path / "baby-tracker-paper-logs.json"
    before = out.read_bytes()
    capsys.readouterr()
    assert convert.Command().run([str(table)]) == 1
    assert capsys.readouterr().out == (
        f"{out} was made with the time zone America/Chicago, and this run uses America/New_York. Run again with "
        "--zone America/Chicago. Nothing was written.\n")
    assert out.read_bytes() == before
    assert convert.Command().run([str(table), "--undo"]) == 0
    assert convert.Command().run([str(table)]) == 0
    [live] = split(out.read_text(encoding="utf-8"))[0]
    assert live["startZone"] == "America/New_York"


def refusal() -> str:
    """ What the script says when no row is unchanged.

        :return message: The printed line
    """
    return ("No row of this table is in its backup. This looks like another table under the same name. Nothing was "
            "written. If the table is right and every row changed, run it once with --undo and then again without.")


@pytest.mark.parametrize(("rows", "refused"), [
    (WET.replace("1:00", "1:30"), True), (WET.replace("1:00", "1:30") + DIRTY.replace("2:00", "2:30"), True),
    (WET + WET.replace("1:00", "1:30"), False), (WET, False)],
    ids=["another row", "all rows changed", "one kept", "one taken out"])
def test_d05_a_table_with_no_unchanged_row_is_refused(tmp_path: Path, capsys: pytest.CaptureFixture[str], rows: str,
                                                      refused: bool) -> None:
    """ D-05: it may be another table under the same name, and its file would delete every entry of the last run."""
    table, out = made(tmp_path, WET + DIRTY)
    before = out.read_bytes()
    table.write_text(HEAD + rows, encoding="utf-8")
    capsys.readouterr()
    assert convert.Command().run([str(table)]) == (1 if refused else 0)
    said = capsys.readouterr().out
    assert (refusal() in said.splitlines()) == refused
    if refused:
        assert "Since the last run" not in said and "Wrote" not in said
        assert out.read_bytes() == before
    assert sorted(p.name for p in tmp_path.iterdir()) == [out.name, "logs.csv"]


def test_d05_a_table_of_one_changed_row_gets_through_by_undo(tmp_path: Path,
                                                             capsys: pytest.CaptureFixture[str]) -> None:
    """ D-05: the way out the message names works, and the old entry is deleted by the file."""
    table, out = made(tmp_path, WET)
    [old] = split(out.read_text(encoding="utf-8"))[0]
    table.write_text(HEAD + WET.replace("1:00", "1:30"), encoding="utf-8")
    assert convert.Command().run([str(table)]) == 1
    assert convert.Command().run([str(table), "--undo"]) == 0
    capsys.readouterr()
    assert convert.Command().run([str(table)]) == 0
    assert "Since the last run: 1 new, 0 unchanged, 0 deleted." in capsys.readouterr().out
    live, deleted = split(out.read_text(encoding="utf-8"))
    assert [e["start"] for e in live] == [ms(2026, 12, 1, 18, 30)]
    assert deleted == [{**old, "deleted": 1}]


def test_d05_after_an_undo_a_table_of_other_rows_is_taken(tmp_path: Path) -> None:
    """ D-05: after an undo there is nothing live to compare with."""
    table, out = made(tmp_path, WET)
    assert convert.Command().run([str(table), "--undo"]) == 0
    rerun(table, DIRTY)
    assert [e["details"]["type"] for e in split(out.read_text(encoding="utf-8"))[0]] == ["dirty"]


@pytest.mark.parametrize(("before", "after", "says"), [
    (2, 1, "there were 2 rows like this one (wet, 12/1/2026 1:00 PM) and the table now has 1"),
    (3, 2, "there were 3 rows like this one (wet, 12/1/2026 1:00 PM) and the table now has 2"),
    (2, 2, None), (2, 3, None), (2, 0, None), (1, 1, None),
])
def test_d05_some_of_identical_rows_taken_out_is_warned(before: int, after: int, says: str | None) -> None:
    """ D-05: the script can't know which of them was deleted in the app."""
    first = corrected(WET * before + DIRTY, None)
    result = corrected(DIRTY + WET * after, first.backup)
    found = [str(note) for note in result.warnings if "like this one" in note.text]
    if says is None:
        assert found == []
    else:
        assert found == [f"Line 3: At the last run {says}. The script can't know which of them may have been deleted "
                         "in the app, so look there after the import."]


def test_d05_after_an_undo_one_identical_row_fewer_is_not_warned() -> None:
    """ D-05: what an undo deleted is not counted as a row of the last run."""
    first = corrected(WET * 2 + DIRTY, None)
    undo = convert.Backup.undo(convert.EarlierBackup(first.backup, fixed_now()), 123)
    result = corrected(WET + DIRTY, undo)
    assert result.problems == [] and result.warnings == []


# ---- a long random chain of one table (D-05, D-09) ----

# Made-up rows, one per kind, at different times. Columns as in PLACES.
POOL = [f"12/{day}/26,{rest}\n" for day in (1, 2, 3) for rest in (
    "7:00 AM,,wet,,,,,", "8:00 AM,,dirty,,,,Example place,", "9:00 AM,,bottle,,3.5,formula,,",
    "10:00 AM,11:00 AM,nap,,,,,", "12:00 PM,,breast,both,,,,", "9:00 PM,5:00 AM,night,,,,,")]
OPERATIONS = ("add", "change", "remove", "duplicate", "earlier", "undo")


def altered(table: list[str], history: list[list[str]], operation: str, rng: random.Random) -> list[str]:
    """ The table after one thing a parent does to it.

        :param table: Rows now
        :param history: Rows of every version so far
        :param operation: One of OPERATIONS, but undo
        :param rng: Seeded source of choices
        :return table: New rows
    """
    rows = list(table)
    at = rng.randrange(len(rows))
    if operation == "add":
        rows.insert(at, rng.choice([row for row in POOL if row not in rows]))
    elif operation == "change":
        rows[at] = rows[at].rstrip("\n") + rng.choice("abc") + "\n"  # the comment is the last cell
    elif operation == "remove" and len(rows) > 1:
        del rows[at]
    elif operation == "duplicate":
        rows.insert(at, rows[at])
    elif operation == "earlier":
        rows = list(rng.choice(history))
    return rows


def chain(folder: Path) -> dict:
    """ Run the command on one table, changed again and again, and keep what each version of the file holds. The
    ids are renumbered in the order they appear, because the fixture guard accepts only obviously made-up ones.

        :param folder: An empty folder
        :return chain: The fixture: the file's frame, every entry once, and per version which of them it holds
    """
    rng = random.Random(246)
    table = folder / "logs.csv"
    out = folder / "baby-tracker-paper-logs.json"
    rows = POOL[:5]
    history = [rows]
    operations = list(OPERATIONS) * 5
    rng.shuffle(operations)
    numbers: dict[str, int] = {}  # number of each real id
    found: list[dict] = []  # every entry once, in the order of the numbers
    steps: list[dict] = []
    before: dict[str, dict] = {}  # entries of the previous version by real id
    for operation in ("first", *operations):
        if operation not in ("first", "undo"):
            rows = altered(rows, history, operation, rng)
            history.append(rows)
        table.write_text(PLACES + "".join(rows), encoding="utf-8")
        assert convert.Command().run([str(table), *(["--undo"] if operation == "undo" else [])]) == 0
        file = json.loads(out.read_text(encoding="utf-8"))
        now = {entry["id"]: entry for entry in file["entries"]}
        # Nothing is ever lost or brought back, and a deleted entry is carried as it was.
        assert before.keys() <= now.keys()
        for entry_id, entry in before.items():
            if entry["deleted"]:
                assert now[entry_id] == entry
            else:
                assert {**now[entry_id], "deleted": 0} == entry
        before = now
        # The live entries are the table, or nothing after an undo.
        wanted = [] if operation == "undo" else entries(run("".join(rows), head=PLACES))
        content = convert.EntryIds().content
        assert Counter(content(e) for e in now.values() if not e["deleted"]) == Counter(content(e) for e in wanted)
        for entry in file["entries"]:
            if entry["id"] not in numbers:
                count = numbers[entry["id"]] = len(numbers) + 1
                found.append({**entry, "id": f"{count:08d}-0000-4000-8000-{count:012d}", "deleted": 0})
        live = sorted(numbers[entry_id] for entry_id, entry in now.items() if not entry["deleted"])
        assert len(now) == len(numbers)
        steps.append({"operation": operation, "made": len(numbers), "live": live})
    frame = {key: value for key, value in file.items() if key not in ("entries", "exportedAt")}
    return {"file": {**frame, "exportedAt": int(fixed_now().timestamp() * 1000)}, "entries": found, "steps": steps}


def test_d05_a_random_chain_still_makes_the_committed_fixture(tmp_path: Path) -> None:
    """ D-05 D-09: the Vitest test imports these versions with the app's own import. CHAIN_FIXTURE=write renews it."""
    made_now = chain(tmp_path)
    assert {step["operation"] for step in made_now["steps"]} == {"first", *OPERATIONS}
    if os.environ.get("CHAIN_FIXTURE") == "write":
        CHAIN.write_text(json.dumps(made_now, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8",
                         newline="")
    assert made_now == json.loads(CHAIN.read_text(encoding="utf-8"))
