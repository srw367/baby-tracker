# Author: Sam Reed-Weidner
# Written: 12/30/26
#
# Purpose: Tests of convert.py (issue #246: D-09, F-01, F-02, F-03). Made-up data only.
#
# Modified:
#   SRW 12/30/26 - First version
#   SRW 12/30/26 - Fixes after review (#246)
#   SRW 12/30/26 - Second fix round: row order, long nights, zero minutes, --24h, --zone, folders (#246)

from __future__ import annotations

import importlib
import json
import os
import re
import subprocess
import sys
from datetime import UTC, date, datetime, time
from pathlib import Path
from zoneinfo import ZoneInfoNotFoundError

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

convert = importlib.import_module("convert")

FOLDER = Path(__file__).resolve().parents[1]
FIXTURE = FOLDER.parents[1] / "tests" / "fixtures" / "exports" / "paper-logs-sample.json"
HEAD = "Date,Time,End,What,Side,Amount (oz),Milk,Comment\n"


class CountingIds(convert.EntryIds):
    """ Readable ids for the committed fixture, which may hold only obviously made-up ones."""

    def __init__(self) -> None:
        """ Start at one."""
        self.count = 0

    def make(self, day: date, clock: time, what: str, number: int) -> str:
        """ Count up.

            :param day: Not used
            :param clock: Not used
            :param what: Not used
            :param number: Not used
            :return id: 00000001-0000-4000-8000-000000000001 and so on
        """
        self.count += 1
        return f"{self.count:08d}-0000-4000-8000-{self.count:012d}"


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
    assert entry["id"] == "5d6a470e-16a2-4914-b170-4ede2ea54b93"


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
    """ D-09: an existing file stays unless --force is given."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,wet\n", encoding="utf-8")
    out = tmp_path / "baby-tracker-paper-logs.json"
    assert convert.Command().run([str(table)]) == 0
    said = capsys.readouterr().out
    assert "wet: 1" in said and "1 entries from 12/01/2026 to 12/01/2026" in said
    out.write_text("keep", encoding="utf-8")
    assert convert.Command().run([str(table)]) == 1
    assert out.read_text(encoding="utf-8") == "keep"
    assert convert.Command().run([str(table), "--force"]) == 0
    assert json.loads(out.read_text(encoding="utf-8"))["format"] == "baby-tracker-export"
    assert convert.Command().run([str(table), "-o", str(table), "--force"]) == 1
    assert table.read_text(encoding="utf-8").startswith("Date")


@pytest.mark.parametrize("content", [(HEAD + "12/1/26,1:00 PM,,nap\n").encode(), b"Date,Time,What\n\x93,,\n", None])
def test_d09_command_writes_nothing_on_a_problem(tmp_path: Path, content: bytes | None) -> None:
    """ D-09: a problem row, a file that is not UTF-8 and a missing file."""
    table = tmp_path / "logs.csv"
    if content is not None:
        table.write_bytes(content)
    out = tmp_path / "out.json"
    assert convert.Command().run([str(table), "-o", str(out)]) == 1
    assert not out.exists()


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
    """ D-09: nor when -o names the table itself."""
    table = tmp_path / "logs.csv"
    table.write_text(HEAD + "12/1/26,1:00 PM,,nap\n", encoding="utf-8")
    assert convert.Command().run([str(table)]) == 1
    assert convert.Command().run([str(table), "-o", str(table)]) == 1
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
