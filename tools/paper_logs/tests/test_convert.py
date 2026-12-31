# Author: Sam Reed-Weidner
# Written: 12/30/26
#
# Purpose: Tests of convert.py (issue #246: D-05, D-09, F-01, F-02, F-03, F-16). Made-up data only.
#
# Modified:
#   SRW 12/30/26 - First version
#   SRW 12/30/26 - Fixes after review (#246)
#   SRW 12/30/26 - Second fix round: row order, long nights, zero minutes, --24h, --zone, folders (#246)
#   SRW 12/31/26 - Place column, --corrects and --undo (#246: D-05, D-09, F-16)
#   SRW 12/31/26 - Older files refused, nothing replaced, ids checked against the entry (#246: D-05, D-09)

from __future__ import annotations

import importlib
import json
import os
import random
import re
import subprocess
import sys
from collections import Counter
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


class CountingIds(convert.EntryIds):
    """ Readable ids for the committed fixtures, which may hold only obviously made-up ones. Each new id of the real
    maker gets the next number, so the same row keeps the same readable id from one file to the next.
    """

    def __init__(self) -> None:
        """ Nothing numbered yet."""
        self.numbers: dict[str, int] = {}

    def make(self, content: str, number: int) -> str:
        """ Number the real id.

            :param content: What the entry stores
            :param number: 0 for the first such row, 1 for the second, and so on
            :return id: 00000001-0000-4000-8000-000000000001 and so on
        """
        real = super().make(content, number)
        count = self.numbers.setdefault(real, len(self.numbers) + 1)
        return f"{count:08d}-0000-4000-8000-{count:012d}"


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
    """ D-09: the Vitest test imports this file, so it must be what the script writes."""
    text = (FOLDER / "sample.csv").read_bytes().decode("utf-8-sig")
    result = convert.Converter(now=fixed_now, ids=CountingIds()).convert(text)
    assert result.problems == [] and result.warnings == []
    assert json.loads(result.backup) == json.loads(FIXTURE.read_text(encoding="utf-8"))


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

def test_d09_command_writes_next_to_the_table_and_never_overwrites(tmp_path: Path,
                                                                   capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: an existing file stays, and so does the table."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,wet\n", encoding="utf-8")
    out = tmp_path / "baby-tracker-paper-logs.json"
    assert convert.Command().run([str(table)]) == 0
    said = capsys.readouterr().out
    assert "wet: 1" in said and "1 entries from 12/01/2026 to 12/01/2026" in said
    out.write_text("keep", encoding="utf-8")
    assert convert.Command().run([str(table)]) == 1
    assert out.read_text(encoding="utf-8") == "keep"
    assert table.read_text(encoding="utf-8").startswith("Date")
    assert sorted(p.name for p in tmp_path.iterdir()) == [out.name, "logs.csv"]


@pytest.mark.parametrize("option", [["--force"], ["-o", "other.json"], ["--output", "other.json"]])
def test_d09_there_is_no_option_to_replace_or_place_a_file(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                                           option: list[str]) -> None:
    """ D-09: a file is the only record of an import; its name and folder are the script's own."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    with pytest.raises(SystemExit):
        convert.Command().run([str(table), *option])
    assert f"unrecognized arguments: {' '.join(option)}" in capsys.readouterr().err
    assert [p.name for p in tmp_path.iterdir()] == ["logs.csv"]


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
def test_d09_older_backup_is_named_and_kept(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                            content: bytes | None) -> None:
    """ D-09: after a failed run the old file must not be taken for this table."""
    table = tmp_path / "logs.csv"
    if content is not None:
        table.write_bytes(content)
    out = tmp_path / "baby-tracker-paper-logs.json"
    out.write_text("old", encoding="utf-8")
    assert convert.Command().run([str(table)]) == 1
    said = capsys.readouterr().out
    assert f"{out} is an older file" in said and "does not hold this table" in said
    assert out.read_text(encoding="utf-8") == "old"


def test_d09_no_older_file_is_claimed_when_there_is_none(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: a first run that fails leaves nothing to warn about."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,nap\n", encoding="utf-8")
    assert convert.Command().run([str(table)]) == 1
    assert "older file" not in capsys.readouterr().out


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


# ---- corrections and undo (D-05, D-09) ----

WET, DIRTY = "12/1/26,1:00 PM,,wet\n", "12/1/26,2:00 PM,,dirty\n"


def corrected(rows: str, old: str | None, head: str = HEAD) -> convert.Result:
    """ Convert a table as a correction of an earlier backup.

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


def test_d05_deleted_entries_stay_in_each_next_file() -> None:
    """ D-05: a later file alone still says what is deleted."""
    first = corrected(WET + DIRTY, None)
    third = corrected(WET, corrected(WET, first.backup).backup)
    assert [e["details"]["type"] for e in split(third.backup)[1]] == ["dirty"]
    assert third.changes == convert.Changes(new=0, unchanged=1, deleted=0)


def test_d05_a_row_back_in_an_earlier_form_gets_the_next_number() -> None:
    """ D-05: the app never brings back a deleted id."""
    first = corrected(WET, None)
    second = corrected(DIRTY, first.backup)
    third = corrected(WET, second.backup)
    again = corrected(WET, second.backup)
    assert third.backup == again.backup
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


def test_d05_undo_marks_every_entry_and_a_correction_after_it_brings_new_ids() -> None:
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


def spoiled(change: str) -> str:
    """ A backup of this script with one thing wrong.

        :param change: Which thing
        :return text: File content
    """
    file = json.loads(corrected(WET + DIRTY, None).backup)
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
    elif change == "no list":
        file["entries"] = {}
    elif change == "entry that is no object":
        file["entries"] = ["x"]
    return json.dumps(file)


SPOILED = ("exported by a phone", "one entry of a phone", "other format", "other schema version",
           "other schema version of an entry", "places", "settings", "bad id", "same id twice", "bad deleted",
           "other kind", "a field missing", "time in the future", "time that is no number", "no list",
           "entry that is no object")


@pytest.mark.parametrize("text", [
    "", "not json", "[]", "{}", "[" * 100_000, *(spoiled(change) for change in SPOILED),
], ids=["empty", "not json", "a list", "no format", "very deep", *SPOILED])
def test_d05_only_a_backup_of_this_script_is_taken(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                                   text: str) -> None:
    """ D-05: nothing of anyone else is ever marked as deleted."""
    old = tmp_path / "old.json"
    old.write_text(text, encoding="utf-8")
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    for args in (["--undo", str(old)], [str(table), "--corrects", str(old)]):
        assert convert.Command().run(args) == 1
        said = capsys.readouterr().out
        assert str(old) in said and "Nothing was written." in said
    assert sorted(p.name for p in tmp_path.iterdir()) == ["logs.csv", "old.json"]


@pytest.mark.parametrize("option", ["--corrects", "--undo"])
def test_d09_missing_old_file_is_explained(tmp_path: Path, capsys: pytest.CaptureFixture[str], option: str) -> None:
    """ D-09: a message, not a traceback."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    args = [option, str(tmp_path / "none.json")]
    assert convert.Command().run(args if option == "--undo" else [str(table), *args]) == 1
    assert "Can't open" in capsys.readouterr().out


def made(tmp_path: Path, rows: str) -> tuple[Path, Path]:
    """ A table and the backup of its first run.

        :param tmp_path: Folder
        :param rows: Lines below the header
        :return paths: Table and backup
    """
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + rows, encoding="utf-8")
    assert convert.Command().run([str(table)]) == 0
    return table, tmp_path / "baby-tracker-paper-logs.json"


def test_d09_corrections_go_into_numbered_files(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: every file is kept."""
    table, first = made(tmp_path, WET + DIRTY)
    before = first.read_bytes()
    table.write_text(HEAD + WET, encoding="utf-8")
    capsys.readouterr()
    assert convert.Command().run([str(table), "--corrects", str(first)]) == 0
    second = tmp_path / "baby-tracker-paper-logs-correction-1.json"
    said = capsys.readouterr().out
    assert "0 new, 1 unchanged, 1 to be deleted" in said and f"Wrote {second}" in said
    assert "--corrects" in said
    assert convert.Command().run([str(table), "--corrects", str(second)]) == 0
    assert (tmp_path / "baby-tracker-paper-logs-correction-2.json").exists()
    assert first.read_bytes() == before and len(split(second.read_text(encoding="utf-8"))[1]) == 1


@pytest.mark.parametrize("folder", [False, True], ids=["a file", "a folder"])
@pytest.mark.parametrize("mode", ["plain", "--undo"])
def test_d09_a_taken_name_is_left_alone(tmp_path: Path, capsys: pytest.CaptureFixture[str], mode: str,
                                        folder: bool) -> None:
    """ D-09: whatever has the name stays, and there is a message, not a traceback."""
    table, first = made(tmp_path, WET)
    if mode == "plain":
        first.unlink()
        out, args = first, [str(table)]
    else:
        out, args = tmp_path / "baby-tracker-undo-paper-logs.json", [mode, str(first)]
    if folder:
        out.mkdir()
    else:
        out.write_text("keep", encoding="utf-8")
    before = sorted(tmp_path.iterdir())
    capsys.readouterr()
    assert convert.Command().run(args) == 1
    said = capsys.readouterr().out
    assert f"{out} is already there. Nothing was written." in said and "only if it was never imported" in said
    assert sorted(tmp_path.iterdir()) == before
    assert out.is_dir() if folder else out.read_text(encoding="utf-8") == "keep"


def test_d09_a_correction_is_written_next_to_the_file_it_corrects(tmp_path: Path) -> None:
    """ D-09: so that all files of a table stay in one folder."""
    table, first = made(tmp_path, WET + DIRTY)
    (tmp_path / "files").mkdir()
    moved = first.rename(tmp_path / "files" / first.name)
    (moved.parent / "baby-tracker-paper-logs-correction-1.json").mkdir()  # the number is taken
    table.write_text(HEAD + WET, encoding="utf-8")
    assert convert.Command().run([str(table), "--corrects", str(moved)]) == 0
    assert (moved.parent / "baby-tracker-paper-logs-correction-2.json").is_file()
    assert sorted(p.name for p in tmp_path.iterdir()) == ["files", "logs.csv"]


@pytest.mark.parametrize("name", [
    "baby-tracker-paper-logs-correction-1.json", "baby-tracker-paper-logs-correction-12.json",
    "baby-tracker-undo-paper-logs.json", "baby-tracker-undo-paper-logs-correction-2.json",
    "baby-tracker-undo-undo-paper-logs.json", "Baby-Tracker-Paper-Logs-Correction-1.JSON"])
def test_d09_a_first_run_beside_a_later_file_names_corrects(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                                            name: str) -> None:
    """ D-09: the first backup was renamed or deleted, but a plain run would still bring the rows in twice."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    (tmp_path / name).write_text("by name only", encoding="utf-8")
    assert convert.Command().run([str(table)]) == 1
    said = capsys.readouterr().out
    assert f"{tmp_path / name} is already there. Nothing was written." in said and "--corrects and the newest" in said
    assert sorted(p.name for p in tmp_path.iterdir()) == sorted([name, "logs.csv"])


def test_d09_files_of_other_tables_do_not_stop_a_first_run(tmp_path: Path) -> None:
    """ D-09: only the names this script gives for this table count."""
    for name in ("baby-tracker-paper-log.json", "baby-tracker-paper-logs2.json", "baby-tracker-paper-logs-old.json",
                 "baby-tracker-undo-paper-logs2.json", "baby-tracker-export.json"):
        (tmp_path / name).write_text("other", encoding="utf-8")
    made(tmp_path, WET)


def test_d09_existing_backup_names_corrects(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-09: the parent is told the way to correct."""
    table, first = made(tmp_path, WET)
    before = first.read_bytes()
    capsys.readouterr()
    assert convert.Command().run([str(table)]) == 1
    said = capsys.readouterr().out
    assert "--corrects and the newest file" in said and "only if it was never imported" in said
    assert first.read_bytes() == before


def test_d05_undo_writes_a_file_of_its_own_next_to_the_old_one(tmp_path: Path,
                                                               capsys: pytest.CaptureFixture[str]) -> None:
    """ D-05: no table is needed, and the old file stays."""
    table, first = made(tmp_path, WET + DIRTY)
    before = first.read_bytes()
    table.unlink()
    capsys.readouterr()
    assert convert.Command().run(["--undo", str(first)]) == 0
    undo = tmp_path / "baby-tracker-undo-paper-logs.json"
    said = capsys.readouterr().out
    assert "2 entries will be deleted" in said and f"Wrote {undo}" in said
    assert first.read_bytes() == before
    assert len(split(undo.read_text(encoding="utf-8"))[1]) == 2
    assert convert.Command().run(["--undo", str(first)]) == 1
    assert first.read_bytes() == before
    (tmp_path / "elsewhere").mkdir()
    other = tmp_path / "elsewhere" / "mine.json"
    other.write_bytes(before)
    assert convert.Command().run(["--undo", str(other)]) == 0
    assert (other.parent / "baby-tracker-undo-mine.json").exists()


@pytest.mark.parametrize("args", [[], ["logs.csv", "--undo", "old.json"], ["--undo", "old.json", "--corrects", "x"],
                                  ["--corrects", "old.json"]])
def test_d09_table_and_options_that_do_not_go_together(tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                                       capsys: pytest.CaptureFixture[str], args: list[str]) -> None:
    """ D-09: nothing is guessed."""
    monkeypatch.chdir(tmp_path)
    assert convert.Command().run(args) == 1
    assert "--undo" in capsys.readouterr().out
    assert list(tmp_path.iterdir()) == []


# ---- the corrections fixture ----

CHAIN_HEAD = "Date,Time,End,What,Side,Amount (oz),Milk,Place,Comment\n"
# One row per thing that is tried. The last three are never changed by the corrections.
CHAIN_ROWS: dict[str, str] = {
    "time": "10/5/2026,8:00 AM,,wet,,,,,\n",
    "amount": "10/5/2026,9:00 AM,,bottle,,2.5,formula,Example place,\n",
    "comment": "10/5/2026,10:00 AM,11:00 AM,nap,,,,home,settled fast\n",
    "removed": "10/5/2026,12:00 PM,,breast,both,,,,\n",
    "twin": "10/5/2026,3:00 PM,,wet,,,,,\n",
    "other twin": "10/5/2026,3:00 PM,,wet,,,,,\n",
    "edited in the app": "10/5/2026,8:00 PM,5:00 AM,night,,,,,\n",
    "deleted in the app": "10/6/2026,7:00 AM,,dirty,,,,,\n",
    "odd place": '10/6/2026,8:00 AM,,both,,,,"  Example \u00a0 other\u200b place \U0001f469\u200d\U0001f37c ",\n',
}


def chain(ids: convert.EntryIds) -> dict[str, dict]:
    """ One table imported, corrected step by step, undone and imported again.

        :param ids: Id maker
        :return files: Backup per step
    """
    converter = convert.Converter(now=fixed_now, ids=ids)
    table = dict(CHAIN_ROWS)
    files: dict[str, str] = {}

    def step(name: str, rows: dict[str, str], old: str | None) -> None:
        """ Make one file.

            :param name: Name of the step
            :param rows: The table
            :param old: Step it corrects
        """
        earlier = None if old is None else convert.EarlierBackup(files[old], fixed_now(), ids)
        result = converter.convert(CHAIN_HEAD + "".join(rows.values()), earlier)
        assert result.problems == []
        files[name] = result.backup

    step("first", table, None)
    table["amount"] = table["amount"].replace(",2.5,", ",3,")
    step("amount", table, "first")
    table["time"] = table["time"].replace("8:00 AM", "8:15 AM")
    step("time", table, "amount")
    table["comment"] = table["comment"].replace("settled fast", "settled slowly")
    step("comment", table, "time")
    step("removed", {k: v for k, v in table.items() if k not in ("removed", "other twin")}, "comment")
    step("back", CHAIN_ROWS, "removed")
    files["undo"] = convert.Backup.undo(convert.EarlierBackup(files["back"], fixed_now(), ids),
                                        int(fixed_now().timestamp() * 1000))
    step("again", CHAIN_ROWS, "undo")
    return {name: json.loads(text) for name, text in files.items()}


def test_d05_corrections_still_make_the_committed_fixture() -> None:
    """ D-05: the Vitest test imports these files one after another."""
    assert chain(CountingIds()) == json.loads(CHAIN.read_text(encoding="utf-8"))


# ---- only the newest file is taken (D-05) ----

def write_chain(folder: Path) -> dict[str, Path]:
    """ The corrections chain as files, with the ids the script really makes.

        :param folder: Where they go
        :return paths: File per step
    """
    paths = {}
    for name, content in chain(convert.EntryIds()).items():
        paths[name] = folder / f"{name}.json"
        paths[name].write_text(json.dumps(content), encoding="utf-8")
    return paths


@pytest.mark.parametrize("step", ["first", "amount", "removed", "back", "undo"])
def test_d05_an_older_file_is_refused_and_the_newest_is_named(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                                              step: str) -> None:
    """ D-05: with an older file rows would be lost or come in twice."""
    paths = write_chain(tmp_path)
    table = tmp_path / "logs.csv"
    table.write_text(CHAIN_HEAD + "".join(CHAIN_ROWS.values()), encoding="utf-8")
    before = sorted(tmp_path.iterdir())
    for args in ([str(table), "--corrects", str(paths[step])], ["--undo", str(paths[step])]):
        assert convert.Command().run(args) == 1
        assert capsys.readouterr().out == (
            f'{paths[step]} is not the newest file: "{paths["again"]}" was made from it. Use that one, because with an '
            "older file rows can be lost or come in twice. Nothing was written.\n")
    assert sorted(tmp_path.iterdir()) == before


def test_d05_a_second_correction_from_the_first_file_is_refused(tmp_path: Path,
                                                               capsys: pytest.CaptureFixture[str]) -> None:
    """ D-05: also when the first correction was never imported; an undo file is a later one too."""
    table, first = made(tmp_path, WET + DIRTY)
    table.write_text(HEAD + WET, encoding="utf-8")
    assert convert.Command().run([str(table), "--corrects", str(first)]) == 0
    second = tmp_path / "baby-tracker-paper-logs-correction-1.json"
    capsys.readouterr()
    assert convert.Command().run([str(table), "--corrects", str(first)]) == 1
    assert f'"{second}" was made from it' in capsys.readouterr().out
    assert convert.Command().run(["--undo", str(second)]) == 0
    undo = tmp_path / "baby-tracker-undo-paper-logs-correction-1.json"
    capsys.readouterr()
    assert convert.Command().run([str(table), "--corrects", str(second)]) == 1
    assert f'"{undo}" was made from it' in capsys.readouterr().out
    assert convert.Command().run([str(table), "--corrects", str(undo)]) == 0


def test_d05_other_files_in_the_folder_are_passed_over(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-05: another table, the same table again and what can't be read are not later files."""
    table, first = made(tmp_path, WET + DIRTY)
    (tmp_path / "copy.json").write_bytes(first.read_bytes())
    (tmp_path / "other table.json").write_text(corrected(WET.replace("1:00", "1:30"), None).backup, encoding="utf-8")
    (tmp_path / "broken.json").write_bytes(b"\x93{")
    (tmp_path / "app export.json").write_text(spoiled("exported by a phone"), encoding="utf-8")
    (tmp_path / "folder.json").mkdir()
    table.write_text(HEAD + WET, encoding="utf-8")
    capsys.readouterr()
    assert convert.Command().run([str(table), "--corrects", str(first)]) == 0
    said = capsys.readouterr().out
    assert "newest" not in said and "other table" not in said and "broken" not in said


# ---- nothing half written (D-09) ----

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


@pytest.mark.parametrize("mode", ["plain", "--corrects", "--undo"])
def test_d09_a_failed_write_leaves_nothing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                           capsys: pytest.CaptureFixture[str], mode: str) -> None:
    """ D-09: no half file, no changed file and no temporary one."""
    table, first = made(tmp_path, WET + DIRTY)
    before = first.read_bytes()
    (tmp_path / "new").mkdir()
    fresh = tmp_path / "new" / "logs.csv"
    fresh.write_bytes(table.read_bytes())
    args = {"plain": [str(fresh)], "--corrects": [str(table), mode, str(first)], "--undo": [mode, str(first)]}[mode]
    real = Path.open

    def full(path: Path, mode: str = "r", *rest: object, **named: object) -> object:
        """ Open as usual, but give a full disk to whoever writes.

            :return file: The open file
        """
        file = real(path, mode, *rest, **named)
        return FullDisk(file) if mode in ("w", "x") else file

    monkeypatch.setattr(Path, "open", full)
    capsys.readouterr()
    assert convert.Command().run(args) == 1
    said = capsys.readouterr().out
    assert "Can't write" in said and "No space left on device. Nothing was written." in said
    assert first.read_bytes() == before
    assert sorted(p.name for p in tmp_path.iterdir()) == [first.name, "logs.csv", "new"]
    assert list(fresh.parent.iterdir()) == [fresh]


@pytest.mark.parametrize("hard_links", [True, False], ids=["hard links", "no hard links"])
@pytest.mark.parametrize("appears", [True, False], ids=["a file appears meanwhile", "nothing in the way"])
def test_d09_the_finished_file_never_replaces_another(tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                                      hard_links: bool, appears: bool) -> None:
    """ D-09: also on a disk without hard links, such as a USB stick."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    out = tmp_path / "baby-tracker-paper-logs.json"
    real = Path.hardlink_to

    def link(path: Path, target: Path) -> None:
        """ Stand in for the system: another program may write the file first, and the disk may refuse links.

            :param path: The new name
            :param target: The finished file
        """
        if appears:
            path.write_text("theirs", encoding="utf-8")
        if not hard_links:
            raise OSError(1, "Operation not permitted")
        real(path, target)

    monkeypatch.setattr(Path, "hardlink_to", link)
    # A rename on macOS would replace the file that appeared, unless the script looks first.
    monkeypatch.setattr(Path, "rename", Path.replace)
    assert convert.Command().run([str(table)]) == (1 if appears else 0)
    assert (out.read_text(encoding="utf-8") == "theirs") == appears
    assert sorted(p.name for p in tmp_path.iterdir()) == [out.name, "logs.csv"]


def test_d09_git_ignores_the_temporary_file() -> None:
    """ D-09: it holds real entries until it has its name."""
    ignored = (FOLDER.parents[1] / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert f"*{convert.Command.PART}" in ignored


# ---- time zone, wrong table, identical rows (D-05) ----

def test_d05_corrects_with_another_zone_is_refused_until_the_file_is_an_undo(
        tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-05: every row would count as changed."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + WET, encoding="utf-8")
    assert convert.Command().run([str(table), "--zone", "America/Chicago"]) == 0
    first = tmp_path / "baby-tracker-paper-logs.json"
    capsys.readouterr()
    assert convert.Command().run([str(table), "--corrects", str(first)]) == 1
    assert capsys.readouterr().out == (
        f"{first} was made with the time zone America/Chicago, and this run uses America/New_York. Run again with "
        "--zone America/Chicago. Nothing was written.\n")
    assert sorted(p.name for p in tmp_path.iterdir()) == [first.name, "logs.csv"]
    assert convert.Command().run(["--undo", str(first)]) == 0
    assert convert.Command().run([str(table), "--corrects", str(tmp_path / "baby-tracker-undo-paper-logs.json")]) == 0


@pytest.mark.parametrize(("rows", "warned"), [
    (WET.replace("1:00", "1:30"), True), (WET + WET.replace("1:00", "1:30"), False), (WET, False)])
def test_d05_nothing_unchanged_may_be_the_wrong_table(tmp_path: Path, capsys: pytest.CaptureFixture[str], rows: str,
                                                      warned: bool) -> None:
    """ D-05: importing the file would delete every entry of the old one."""
    table, first = made(tmp_path, WET + DIRTY)
    table.write_text(HEAD + rows, encoding="utf-8")
    capsys.readouterr()
    assert convert.Command().run([str(table), "--corrects", str(first)]) == 0
    warning = (f"Warning. Nothing in {first.name} is unchanged in this table. If this is not the table it was made "
               "from, don't import the new file: it deletes every entry of that one.")
    assert (warning in capsys.readouterr().out.splitlines()) == warned


def test_d05_nothing_unchanged_after_an_undo_is_no_warning() -> None:
    """ D-05: an undo file has no live entries."""
    undo = convert.Backup.undo(convert.EarlierBackup(corrected(WET, None).backup, fixed_now()), 1)
    assert corrected(WET, undo).changes.deleted == 0


@pytest.mark.parametrize(("before", "after", "says"), [
    (2, 1, "has 2 rows like this one (wet, 12/1/2026 1:00 PM) and the table now has 1"),
    (3, 2, "has 3 rows like this one (wet, 12/1/2026 1:00 PM) and the table now has 2"),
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
        assert found == [f"Line 3: The old file {says}. The script can't know which of them may have been deleted in "
                         "the app, so look there after the import."]


# ---- ids checked against the entry (D-05) ----

def edited(change: str) -> str:
    """ A backup of this script, edited by hand.

        :param change: What was edited
        :return text: File content
    """
    file = json.loads(corrected(WET + WET + DIRTY, None).backup)
    first = file["entries"][0]
    if change == "id of an app entry":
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
    return json.dumps(file)


@pytest.mark.parametrize("change", ["id of an app entry", "comment", "start", "place", "zone",
                                    "id of the earlier version"])
def test_d05_an_id_that_does_not_fit_its_entry_is_refused(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                                          change: str) -> None:
    """ D-05: an edited file can't delete an entry the script did not make."""
    old = tmp_path / "old.json"
    old.write_text(edited(change), encoding="utf-8")
    assert convert.Command().run(["--undo", str(old)]) == 1
    assert capsys.readouterr().out == (
        f"{old} can't be used. An id in it does not fit its entry: the file was changed by hand, or an earlier version "
        "of this script made it. Nothing was written.\n")
    assert [p.name for p in tmp_path.iterdir()] == ["old.json"]


@pytest.mark.parametrize("field", ["comment", "rev"])
def test_d09_broken_character_in_the_old_file_is_explained(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                                           field: str) -> None:
    """ D-09: half of an emoji can't be written, so it gets a message, not a traceback."""
    file = json.loads(corrected(WET, None).backup)
    file["entries"][0][field] = "\ud800"
    old = tmp_path / "old.json"
    old.write_text(json.dumps(file), encoding="utf-8")
    assert convert.Command().run(["--undo", str(old)]) == 1
    assert "broken character" in capsys.readouterr().out


def test_d05_undo_counts_only_the_live_entries(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """ D-05: an entry deleted by an earlier correction is not deleted again."""
    table, first = made(tmp_path, WET + DIRTY)
    table.write_text(HEAD + WET, encoding="utf-8")
    assert convert.Command().run([str(table), "--corrects", str(first)]) == 0
    capsys.readouterr()
    assert convert.Command().run(["--undo", str(tmp_path / "baby-tracker-paper-logs-correction-1.json")]) == 0
    assert capsys.readouterr().out.startswith("1 entries will be deleted")


# ---- printed commands can be pasted ----

@pytest.mark.parametrize(("folder", "quote"), [
    ("plain", '"'), ("my paper logs", '"'), ("parent's logs", '"'), ("logs $HOME", "'"), ("logs `x`", "'"),
    ("logs!", "'")])
def test_d09_paths_in_printed_commands_are_quoted(tmp_path: Path, capsys: pytest.CaptureFixture[str], folder: str,
                                                  quote: str) -> None:
    """ D-09: for PowerShell and a Mac terminal, where double quotes still change $, ` and !."""
    (tmp_path / folder).mkdir()
    table, first = made(tmp_path / folder, WET)
    capsys.readouterr()
    assert convert.Command().run(["--undo", str(first)]) == 0
    undo = first.with_name("baby-tracker-undo-paper-logs.json")
    assert f"--corrects {quote}{undo}{quote}" in capsys.readouterr().out


# ---- random chains (D-05) ----

POOL = [f"12/{day}/26,{hour}:00 PM,,{rest}\n" for day in (1, 2) for hour in (1, 2)
        for rest in ("wet", "dirty", "bottle,,3.5,formula", "breast,both", "bottle,,3,formula,again")]


def stored(entry: dict) -> str:
    """ What an entry says, without its id.

        :param entry: An entry
        :return content: One text
    """
    return convert.EntryIds().content(entry)


def test_d05_random_chains_leave_the_phone_as_the_table_is() -> None:
    """ D-05: tables changed at random, corrected by the newest file, some files never imported."""
    rng = random.Random(246)
    for _ in range(40):
        table = rng.choices(POOL, k=rng.randint(1, 8))
        newest = corrected("".join(table), None).backup
        files = [convert.EarlierBackup(newest, fixed_now())]
        phone: dict[str, dict] = {}
        for _ in range(8):
            if rng.random() < 0.15:
                newest = convert.Backup.undo(files[-1], 1)
                wanted = []
            else:
                for _ in range(rng.randint(0, 3)):
                    if len(table) > 1 and rng.random() < 0.5:
                        table.remove(rng.choice(table))
                    else:
                        table.insert(rng.randint(0, len(table)), rng.choice(POOL + table))
                newest = corrected("".join(table), newest).backup
                wanted = table
            files.append(convert.EarlierBackup(newest, fixed_now()))
            # Every earlier file is seen as older, unless it says the same.
            for old in files[:-1]:
                assert files[-1].made_from(old) or (files[-1].all_ids, files[-1].gone) == (old.all_ids, old.gone)
                assert not old.made_from(files[-1])
            if rng.random() < 0.7:  # the app never brings back an entry it has deleted
                for entry in json.loads(newest)["entries"]:
                    have = phone.setdefault(entry["id"], dict(entry))
                    have["deleted"] = max(have["deleted"], entry["deleted"])
                live = Counter(stored(e) for e in phone.values() if not e["deleted"])
                assert live == Counter(stored(e) for e in (entries(run("".join(wanted))) if wanted else []))
