# Author: Sam Reed-Weidner
# Written: 12/30/26
#
# Purpose: Turn a typed table of old paper logs into a backup file the baby tracker app can import.
#          Nothing goes over the network. See README.md next to this file.
#
# Modified:
#   SRW 12/30/26 - First version (issue #246: D-09, F-01, F-02, F-03)
#   SRW 12/30/26 - Fixes after review: times, long naps, minute columns, quotes, messages (#246)
#   SRW 12/30/26 - Second fix round: row order, long nights, zero minutes, --24h, --zone, folders (#246)
#   SRW 12/31/26 - Place column, --corrects, --undo, row reader split (#246: D-05, D-09, F-16)
#   SRW 12/31/26 - Older files refused, nothing replaced, ids checked against the entry (#246: D-05, D-09)

from __future__ import annotations

import argparse
import contextlib
import csv
import hashlib
import io
import json
import re
import sys
import unicodedata
import uuid
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path
from typing import ClassVar
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError, available_timezones


class Refused(ValueError):
    """ A value or a table that can't be read. The message says what to write instead."""


@dataclass(frozen=True)
class Note:
    """ One problem or warning about the table."""

    line: int  # line in the table file; 0 = the table as a whole
    text: str

    def __str__(self) -> str:
        """ Put the line number in front.

            :return text: The note as printed
        """
        return f"Line {self.line}: {self.text}" if self.line else self.text


@dataclass(frozen=True)
class Record:
    """ One row of the table after it has been read."""

    line: int
    what: str  # one of CellReader.WHAT
    day: date  # local date the event started
    clock: time  # local time the event started
    start: int  # UTC ms
    comment: str
    place: str  # the name as the app stores it; "Home" for home
    until: time | None = None  # local time the event ended; sleeps only
    end: int | None = None  # UTC ms; sleeps only
    side: str | None = None  # left, right or both; breast only
    amount: Decimal | None = None  # oz; bottle only
    milk: str | None = None  # breast_milk or formula; bottle only


class CellReader:
    """ Reads the text of one cell. Anything that could mean two things is refused."""

    WHAT: tuple[str, ...] = ("wet", "dirty", "both", "bottle", "breast", "nap", "night")
    SIDES: ClassVar[dict[str, str]] = {"left": "left", "l": "left", "right": "right", "r": "right",
                                       "both": "both", "b": "both"}
    MILKS: ClassVar[dict[str, str]] = {"breastmilk": "breast_milk", "formula": "formula"}
    OZ_MIN: Decimal = Decimal("0.5")  # the app's smallest and largest bottle
    OZ_MAX: Decimal = Decimal(32)
    COMMENT_MAX: int = 1000
    # Invisible characters that set the text direction (bidirectional: left to right or right to left).
    # They are removed from comments, as in the app. Arabic or Hebrew letters stay.
    BIDI: frozenset[int] = frozenset((0x061C, 0x200E, 0x200F, *range(0x202A, 0x202F), *range(0x2066, 0x206A)))

    @staticmethod
    def word(text: str) -> str:
        """ Lower case without spaces or underscores, so 'Breast Milk' and 'breast_milk' are the same.

            :param text: Cell or column name
            :return word: The bare word
        """
        return re.sub(r"[\s_]+", "", text).lower()

    def what(self, text: str) -> str:
        """ Read the What column.

            :param text: Cell text
            :return what: One of WHAT
        """
        word = self.word(text)
        if word not in self.WHAT:
            found = f"'{text}' is not known" if text else "What is empty"
            raise Refused(f"{found}. Write one of: {', '.join(self.WHAT)}.")
        return word

    def day(self, text: str) -> date:
        """ Read a date written the US way (12/3/26, 12/03/2026) or as 2026-12-03.

            :param text: Cell text
            :return day: The date
        """
        us = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{2}|\d{4})", text)
        iso = re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})", text)
        try:
            if us:
                year = int(us[3]) + (2000 if len(us[3]) == 2 else 0)
                found = date(year, int(us[1]), int(us[2]))
            elif iso:
                found = date(int(iso[1]), int(iso[2]), int(iso[3]))
            else:
                raise ValueError
        except ValueError:
            raise Refused(f"Date '{text}' can't be read. Write it as month/day/year, like 12/3/2026.") from None
        if found.year < 2020 or found.year > 2099:
            raise Refused(f"Date '{text}' has a year the app can't hold. Write a year like 2026.")
        return found

    def clock(self, text: str, column: str = "Time", h24: bool = False) -> time:
        """ Read a time: 1:05 PM, 1:05pm or 13:05.

            :param text: Cell text
            :param column: Column name, for the message
            :param h24: True when the whole table uses the 24-hour clock
            :return clock: The time of day
        """
        match = re.fullmatch(r"(\d{1,2}):(\d{2})(?::00)?\s*([ap])?\.?(?(3)m\.?)", text, re.IGNORECASE)
        wrong = Refused(f"{column} '{text}' can't be read. Write it like 1:05 PM or 13:05.")
        if not match:
            raise wrong
        hour, minute, half = int(match[1]), int(match[2]), (match[3] or "").lower()
        if h24 and half:
            raise Refused(f"{column} '{text}' has AM or PM. --24h is for a table that uses the 24-hour clock "
                          "throughout. Write 24-hour times, or run without --24h.")
        if minute > 59 or hour > 23 or (half and not 1 <= hour <= 12):
            raise wrong
        if half:
            return time(hour % 12 + (12 if half == "p" else 0), minute)
        # 13:05 and 0:30 can only be the 24-hour clock. 1:05 could be either, and so could a typed 07:30.
        if not h24 and 1 <= hour <= 12:
            raise Refused(f"{column} '{text}' could be morning or evening. Write {text} AM or {text} PM.")
        return time(hour, minute)

    def side(self, text: str) -> str:
        """ Read the Side column of a breast feed.

            :param text: Cell text
            :return side: left, right or both
        """
        side = self.SIDES.get(self.word(text))
        if side is None:
            found = f"Side '{text}' is not known" if text else "A breast feed needs a Side"
            raise Refused(f"{found}. Write left, right or both.")
        return side

    def amount(self, text: str) -> Decimal:
        """ Read the ounces of a bottle.

            :param text: Cell text
            :return amount: Ounces
        """
        match = re.fullmatch(r"(\d+(?:\.\d*)?|\.\d+)\s*(?:oz)?", text, re.IGNORECASE)
        if not match:
            found = f"Amount '{text}' can't be read" if text else "A bottle needs an Amount"
            raise Refused(f"{found}. Write the ounces as a number, like 3.5.")
        value = Decimal(match[1])
        if not self.OZ_MIN <= value <= self.OZ_MAX or value != value.quantize(Decimal("0.01")):
            raise Refused(f"Amount '{text}' is not one the app takes. Write {self.OZ_MIN} to {self.OZ_MAX} oz, "
                          "with no more than two decimals.")
        return value

    def minutes(self, text: str, column: str) -> Decimal | None:
        """ Read the Left min or Right min column of an older table.

            :param text: Cell text
            :param column: Column name, for the message
            :return minutes: 0 or more, or None for an empty cell
        """
        if not text:
            return None
        if not re.fullmatch(r"\d+(?:\.\d*)?|\.\d+", text):
            raise Refused(f"{column} '{text}' is not a number of minutes. Write 0 or more, or leave it empty.")
        return Decimal(text)

    def milk(self, text: str) -> str:
        """ Read the Milk column of a bottle.

            :param text: Cell text
            :return milk: breast_milk or formula
        """
        milk = self.MILKS.get(self.word(text))
        if milk is None:
            found = f"Milk '{text}' is not known" if text else "A bottle needs a Milk"
            raise Refused(f"{found}. Write breast milk or formula.")
        return milk

    def comment(self, text: str) -> str:
        """ Clean a comment the way the app stores one; the app refuses a file with any other form.

            :param text: Cell text
            :return comment: The stored form
        """
        text = unicodedata.normalize("NFC", text).replace("\r\n", "\n").replace("\r", "\n")
        kept = []
        for char in text:
            category = unicodedata.category(char)
            if category in ("Cc", "Zl", "Zp") and char not in "\n\t":
                continue
            if category == "Cf" and (ord(char) in self.BIDI or 0xE0000 <= ord(char) <= 0xE007F):
                continue
            kept.append(char)
        clean = unicodedata.normalize("NFC", re.sub(r"^[\s\ufeff]+|[\s\ufeff]+$", "", "".join(kept)))
        # The app counts UTF-16 units, so an emoji is two.
        if len(clean.encode("utf-16-le")) // 2 > self.COMMENT_MAX:
            raise Refused(f"The Comment is too long. Keep it to {self.COMMENT_MAX} characters.")
        return clean


class Places:
    """ The Place column. The app compares places by name, so a typed place needs no entry in the app's list."""

    HOME: str = "Home"
    NAME_MAX: int = 80  # UTF-16 units, so an emoji is two
    JOINER: str = "\u200d"  # zero-width joiner: holds some emoji together, so it stays
    BLANK: str = "\u3164\u115f\u1160\uffa0\u2800"  # characters that look like nothing (Hangul fillers, blank braille)

    def read(self, text: str) -> str:
        """ Read one Place cell.

            :param text: Cell text
            :return name: The stored name; Home for an empty cell and for any spelling of home
        """
        name = self.clean(text)
        if not text or self.loose_key(name) == "home":
            return self.HOME
        visible = any(unicodedata.category(c)[0] not in "MZ" and unicodedata.category(c) not in ("Cc", "Cf")
                      and c not in self.BLANK for c in name)
        if not visible or len(name.encode("utf-16-le")) // 2 > self.NAME_MAX:
            raise Refused(f"Place '{text}' is not one the app takes. Write a name of 1 to {self.NAME_MAX} characters, "
                          "or leave it empty for Home.")
        return name

    def clean(self, text: str) -> str:
        """ Clean a name as the app's normalizePlaceName does (src/domain/text.ts); the app refuses any other form.

            :param text: Cell text
            :return name: One line, single spaces, no invisible characters
        """
        kept = []
        for char in unicodedata.normalize("NFC", text):
            category = unicodedata.category(char)
            if category in ("Cc", "Zl", "Zp"):
                kept.append(" ")
            elif category != "Cf" or char == self.JOINER:
                kept.append(char)
        return unicodedata.normalize("NFC", " ".join("".join(kept).split()))

    def loose_key(self, name: str) -> str:
        """ The app treats names that differ in capitals as one place (placeKey in src/domain/places.ts). Spaces are
        ignored here as well, to catch a typing slip.

            :param name: Stored name
            :return key: Never stored
        """
        return unicodedata.normalize("NFKC", name).lower().replace(" ", "")

    def location(self, name: str) -> dict[str, str | None]:
        """ The location of an entry.

            :param name: Stored name
            :return location: Home, or a typed place without an id
        """
        return {"placeId": "home" if name == self.HOME else None, "name": name}

    def counts(self, records: list[Record]) -> list[tuple[str, int]]:
        """ Count the rows of each place.

            :param records: Rows of the table
            :return counts: Home first, then in the order of the table
        """
        counts = Counter(record.place for record in records)
        return sorted(counts.items(), key=lambda item: item[0] != self.HOME)

    def warnings(self, records: list[Record]) -> list[Note]:
        """ Point out one place written two ways.

            :param records: Rows without problems
            :return warnings: One note per further spelling
        """
        first: dict[str, Record] = {}  # by loose key
        seen: set[str] = set()
        warnings = []
        for record in records:
            earlier = first.setdefault(self.loose_key(record.place), record)
            if record.place != earlier.place and record.place not in seen:
                warnings.append(Note(record.line, f"Place '{record.place}' here and '{earlier.place}' on line "
                                                  f"{earlier.line} look like one place written two ways. If it is one, "
                                                  "write it the same way on both."))
            seen.add(record.place)
        return warnings


class LocalZone:
    """ The time zone the paper log was written in."""

    def __init__(self, name: str = "America/New_York") -> None:
        """ Load the zone.

            :param name: IANA zone name, as Area/City
        """
        wrong = Refused(f"Python can't find the time zone '{name}'. Write it as Area/City, like America/Chicago. On "
                        "Windows the zone list comes from a package: py -3 -m pip install tzdata")
        # EST, UTC, Etc/GMT+5 and Factory load too, but name no place, so daylight saving would be lost.
        if "/" not in name or name.startswith("Etc/") or name not in available_timezones():
            raise wrong
        try:
            self.zone = ZoneInfo(name)
        except (ZoneInfoNotFoundError, ValueError, OSError):  # a listed zone whose data can't be read
            raise wrong from None
        self.name = name

    def instants(self, day: date, clock: time) -> list[int]:
        """ Find when the local clock read this time.

            :param day: Local date
            :param clock: Local time of day
            :return instants: UTC ms, earliest first; none on the spring night, two on the fall night
        """
        local = datetime.combine(day, clock)
        found = set()
        for fold in (0, 1):
            utc = local.replace(tzinfo=self.zone, fold=fold).astimezone(UTC)
            if utc.astimezone(self.zone).replace(tzinfo=None) == local:
                found.add(int(utc.timestamp()) * 1000)
        return sorted(found)


class Table:
    """ The CSV file: finds columns by name and hands out rows."""

    REQUIRED: tuple[str, ...] = ("date", "time", "what")
    OPTIONAL: tuple[str, ...] = ("end", "side", "amount", "milk", "place", "comment", "leftmin", "rightmin")
    UNITS: ClassVar[dict[str, str]] = {"amount(oz)": "amount"}

    def __init__(self, text: str) -> None:
        """ Read the header line.

            :param text: Whole file, with or without a byte order mark
        """
        text = text.removeprefix("\ufeff")
        head = text.lstrip("\r\n").split("\n", 1)[0]
        delimiter = ";" if ";" in head and "," not in head else ","
        self.reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter, strict=True)
        self.columns: list[str] = []

    def _column(self, name: str) -> str:
        """ Turn a header cell into a column key.

            :param name: Header cell
            :return key: Known column key, or '' for an empty header cell
        """
        key = CellReader.word(name)
        key = self.UNITS.get(key, key)
        if key and key not in self.REQUIRED + self.OPTIONAL:
            raise Refused(f"Column '{name.strip()}' is not known. Use: Date, Time, End, What, Side, Amount (oz), "
                          "Milk, Place, Comment.")
        return key

    def rows(self) -> list[tuple[int, int, dict[str, str], bool]]:
        """ Read all rows that are not blank.

            :return rows: First and last line, cells by column key, and True if cells stand outside the named columns
        """
        found = []
        end_of_last = 0
        try:
            for cells in self.reader:
                line, end_of_last = end_of_last + 1, self.reader.line_num
                cells = [cell.strip() for cell in cells]
                if not any(cells):
                    continue
                if not self.columns:
                    self.columns = [self._column(cell) for cell in cells]
                    self._check_header()
                    continue
                named = {key: cell for key, cell in zip(self.columns, cells, strict=False) if key}
                extra = any(cells[len(self.columns):]) or any(
                    cell for key, cell in zip(self.columns, cells, strict=False) if not key)
                found.append((line, end_of_last, named, extra))
        except csv.Error:
            raise Refused(f"Line {end_of_last + 1}: the file can't be read here. Look for a quote mark (\") with no "
                          "partner.") from None
        if not self.columns:
            raise Refused("The table is empty. The first line names the columns: Date, Time, What and so on.")
        return found

    def _check_header(self) -> None:
        """ Refuse a header with a column missing or named twice."""
        named = [key for key in self.columns if key]
        missing = [key.title() for key in self.REQUIRED if key not in named]
        if missing:
            raise Refused(f"The first line must name the columns. Missing: {', '.join(missing)}.")
        twice = [key for key, count in Counter(named).items() if count > 1]
        if twice:
            raise Refused(f"A column is named twice: {', '.join(twice)}. Keep one.")


class Findings:
    """ What is wrong or odd about one row."""

    def __init__(self, line: int) -> None:
        """ Nothing found yet.

            :param line: Line number in the file
        """
        self.line = line
        self.problems: list[Note] = []
        self.warnings: list[Note] = []

    def refuse(self, text: str) -> None:
        """ Keep a problem.

            :param text: What is wrong and what to write instead
        """
        self.problems.append(Note(self.line, text))

    def warn(self, text: str) -> None:
        """ Keep a warning.

            :param text: What looks odd
        """
        self.warnings.append(Note(self.line, text))

    def attempt(self, read: Callable[..., object], *args: object) -> object:
        """ Read one value, keeping the message if it is refused, so that every problem of a row is reported.

            :param read: Function that reads the value
            :param args: What it is given
            :return value: The value, or None
        """
        try:
            return read(*args)
        except Refused as error:
            self.refuse(str(error))
            return None


class RowReader:
    """ Turns the cells of one row into a Record."""

    def __init__(self, zone: LocalZone, h24: bool = False) -> None:
        """ Set up for one table.

            :param zone: Zone the times were written in
            :param h24: True when the table uses the 24-hour clock
        """
        self.zone = zone
        self.h24 = h24
        self.cells = CellReader()
        self.places = Places()

    def read(self, line: int, row: dict[str, str], extra: bool) -> tuple[Record | None, list[Note], list[Note]]:
        """ Read one row and collect everything wrong with it.

            :param line: Line number in the file
            :param row: Cells by column key
            :param extra: True if the row has cells outside the named columns
            :return result: The record (None if there is any problem), problems, warnings
        """
        found = Findings(line)
        if extra:
            found.refuse("There is text past the last column. Put quote marks around a comment that has a comma in it.")
        what = found.attempt(self.cells.what, row.get("what", ""))
        day = found.attempt(self.cells.day, row.get("date", ""))
        clock = found.attempt(self.cells.clock, row.get("time", ""), "Time", self.h24)
        comment = found.attempt(self.cells.comment, row.get("comment", ""))
        place = found.attempt(self.places.read, row.get("place", ""))
        start = None
        if day is not None and clock is not None:
            start = found.attempt(self._instant, day, clock, found)

        of_kind: dict[str, object] = {}  # the fields only this kind of row has
        if what in ("nap", "night"):
            of_kind = self._sleep(what, row, day, clock, start, found)
        elif what == "breast":
            of_kind = self._breast(what, row, found)
        elif what == "bottle":
            of_kind = self._bottle(what, row, found)
        elif what is not None:  # an unknown What says nothing about the other cells
            self._diaper(what, row, found)

        if found.problems:
            return None, found.problems, found.warnings
        return Record(line, what, day, clock, start, comment, place, **of_kind), found.problems, found.warnings

    def _diaper(self, what: str, row: dict[str, str], found: Findings) -> None:
        """ Check a diaper row, which has nothing of its own.

            :param what: wet, dirty or both
            :param row: Cells by column key
            :param found: Gets the problems
        """
        self._no_end(what, row, found)
        self._no_side(what, row, found)
        self._no_bottle(what, row, found)

    def _sleep(self, what: str, row: dict[str, str], day: date | None, clock: time | None, start: int | None,
               found: Findings) -> dict[str, object]:
        """ Read a nap or night row.

            :param what: nap or night
            :param row: Cells by column key
            :param day: Local date the sleep started, or None if it can't be read
            :param clock: Local start time, or None
            :param start: Start in UTC ms, or None
            :param found: Gets the problems and warnings
            :return fields: until and end
        """
        until = end = None
        if not row.get("end"):
            found.refuse("A sleep needs an End. Write the time it ended, or take the row out.")
        else:
            until = found.attempt(self.cells.clock, row["end"], "End", self.h24)
            if until is not None and start is not None:
                end = found.attempt(self._sleep_end, day, clock, start, until, found)
        self._no_side(what, row, found)
        self._no_bottle(what, row, found)
        return {"until": until, "end": end}

    def _breast(self, what: str, row: dict[str, str], found: Findings) -> dict[str, object]:
        """ Read a breast feed row.

            :param what: breast
            :param row: Cells by column key
            :param found: Gets the problems and warnings
            :return fields: side
        """
        self._no_end(what, row, found)
        side = found.attempt(self._breast_side, row, found)
        self._no_bottle(what, row, found)
        return {"side": side}

    def _bottle(self, what: str, row: dict[str, str], found: Findings) -> dict[str, object]:
        """ Read a bottle row.

            :param what: bottle
            :param row: Cells by column key
            :param found: Gets the problems
            :return fields: amount and milk
        """
        self._no_end(what, row, found)
        self._no_side(what, row, found)
        return {"amount": found.attempt(self.cells.amount, row.get("amount", "")),
                "milk": found.attempt(self.cells.milk, row.get("milk", ""))}

    def _no_end(self, what: str, row: dict[str, str], found: Findings) -> None:
        """ Refuse an End on a row that is not a sleep.

            :param what: The What value
            :param row: Cells by column key
            :param found: Gets the problem
        """
        if row.get("end"):
            found.refuse(f"Only nap and night have an End. Clear the End of this {what} row.")

    def _no_side(self, what: str, row: dict[str, str], found: Findings) -> None:
        """ Refuse a Side or minutes on a row that is not a breast feed.

            :param what: The What value
            :param row: Cells by column key
            :param found: Gets the problem
        """
        if row.get("side") or row.get("leftmin") or row.get("rightmin"):
            found.refuse(f"Only breast has a Side. Clear it on this {what} row.")

    def _no_bottle(self, what: str, row: dict[str, str], found: Findings) -> None:
        """ Refuse an Amount or Milk on a row that is not a bottle.

            :param what: The What value
            :param row: Cells by column key
            :param found: Gets the problem
        """
        if row.get("amount") or row.get("milk"):
            found.refuse(f"Only bottle has an Amount and Milk. Clear them on this {what} row, or change What to "
                         "bottle.")

    def _instant(self, day: date, clock: time, found: Findings) -> int:
        """ Turn a local time into UTC ms.

            :param day: Local date
            :param clock: Local time
            :param found: Gets a warning when the clock read this time twice
            :return instant: UTC ms, the first of two
        """
        instants = self.zone.instants(day, clock)
        said = f"{clock.strftime('%I:%M %p').lstrip('0')} on {day.month}/{day.day}/{day.year}"
        if not instants:
            raise Refused(f"There was no {said}: the clocks skipped it for daylight saving. "
                          "Write a time before 2:00 AM or from 3:00 AM.")
        if len(instants) > 1:
            found.warn(f"The clock read {said} twice (daylight saving ended). The first one is used.")
        return instants[0]

    def _sleep_end(self, day: date, clock: time, start: int, until: time, found: Findings) -> int:
        """ Find when a sleep ended. An End earlier than the Time is on the next day.

            :param day: Local date the sleep started
            :param clock: Local start time
            :param start: Start in UTC ms
            :param until: Local end time
            :param found: Gets a warning when the clock read the end twice
            :return end: UTC ms
        """
        if until == clock:
            raise Refused("End is the same as Time. Write the time the sleep ended.")
        end = self._instant(day + timedelta(days=1) if until < clock else day, until, found)
        if end <= start:
            raise Refused("End is not after Time. Check both times.")
        if end - start > 24 * 3_600_000:
            raise Refused("This sleep is over 24 hours long, which the app can't hold. Check Time and End.")
        return end

    def _breast_side(self, row: dict[str, str], found: Findings) -> str:
        """ Read the side of a breast feed, also from the Left min and Right min columns of an older table.

            :param row: Cells by column key
            :param found: Gets a warning when minutes are written, which are not imported
            :return side: left, right or both
        """
        minutes = {side: self.cells.minutes(row.get(f"{side}min", ""), f"{side.title()} min")
                   for side in ("left", "right")}
        disagrees = Refused("Side does not agree with Left min and Right min. Correct one of them.")
        timed = [side for side, value in minutes.items() if value]  # the sides with more than 0 minutes
        if not timed:  # the minutes say nothing, so Side must, and not a side with 0 minutes
            side = self.cells.side(row.get("side", ""))
            if any(minutes[one] == 0 for one in (minutes if side == "both" else (side,))):
                raise disagrees
            return side
        from_minutes = "both" if len(timed) == 2 else timed[0]
        if row.get("side") and self.cells.side(row["side"]) != from_minutes:
            raise disagrees
        found.warn(f"Left min and Right min only say which side. Side taken: {from_minutes}. "
                   "The minutes are not imported.")
        return from_minutes


class EntryIds:
    """ Makes an id from what an entry stores. So the same row gives the same id every time, and the id of an entry
    in a file can be computed again from the file.
    """

    CONTENT: tuple[str, ...] = ("kind", "start", "startZone", "end", "endZone", "location", "comment", "details")

    def content(self, entry: dict) -> str:
        """ What the row says, as it is stored: 3.5 and 3.50 are the same, another zone is another entry.

            :param entry: An entry, with or without its id
            :return content: One text for all of it
        """
        return json.dumps({key: entry[key] for key in self.CONTENT}, ensure_ascii=False, sort_keys=True)

    def make(self, content: str, number: int) -> str:
        """ Hash the content into an id of UUID v4 form.

            :param content: What the entry stores
            :param number: 0 for the first such row, 1 for the second, and so on
            :return id: UUID text
        """
        digest = hashlib.sha256(f"paper-log|{content}|{number}".encode()).digest()
        return str(uuid.UUID(bytes=digest[:16], version=4))


@dataclass(frozen=True)
class Changes:
    """ How a corrected table differs from the backup it corrects, in entries."""

    new: int
    unchanged: int
    deleted: int  # to be deleted by this file; entries already deleted before are not counted


class Backup:
    """ Builds the backup file the app imports (docs/design/export-import.md 2.1)."""

    FORMAT: str = "baby-tracker-export"
    SCHEMA_VERSION: int = 4  # the app's src/domain/schema-version.ts
    PAPER_LOG: str = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"  # made up: stands for "paper log" as the creator

    def __init__(self, zone_name: str, ids: EntryIds) -> None:
        """ Set up for one table.

            :param zone_name: Zone stored with each time
            :param ids: Id maker
        """
        self.zone_name = zone_name
        self.ids = ids
        self.places = Places()

    def build(self, records: list[Record], exported_at: int,
              earlier: EarlierBackup | None = None) -> tuple[str, Changes]:
        """ Write the whole file. With an earlier backup, its entries that the table no longer has are in the file
        too, marked as deleted, and so is everything that was deleted before.

            :param records: Rows of the table, without problems
            :param exported_at: UTC ms of this run
            :param earlier: The backup made from the table as it was last imported
            :return result: File content and what changed
        """
        old = [] if earlier is None else earlier.entries
        gone = frozenset() if earlier is None else earlier.gone
        before = {entry["id"] for entry in old} - gone
        entries = self._entries(records, gone)
        now = {entry["id"] for entry in entries}
        entries += [{**entry, "deleted": 1} for entry in old if entry["id"] not in now]
        changes = Changes(new=len(now - before), unchanged=len(now & before), deleted=len(before - now))
        return self.file(entries, exported_at), changes

    @classmethod
    def undo(cls, earlier: EarlierBackup, exported_at: int) -> str:
        """ Write a file that deletes every entry of an earlier backup.

            :param earlier: The backup to undo
            :param exported_at: UTC ms of this run
            :return text: File content
        """
        return cls.file([{**entry, "deleted": 1} for entry in earlier.entries], exported_at)

    @classmethod
    def file(cls, entries: list[dict], exported_at: int) -> str:
        """ Put entries into the app's file format.

            :param entries: Live and deleted entries
            :param exported_at: UTC ms of this run
            :return text: File content
        """
        file = {"format": cls.FORMAT, "schemaVersion": cls.SCHEMA_VERSION, "exportedAt": exported_at,
                "exportedBy": cls.PAPER_LOG, "appVersion": "paper-logs",
                "entries": sorted(entries, key=lambda entry: (entry["start"], entry["id"])), "places": [],
                "sharedSettings": []}
        return json.dumps(file, ensure_ascii=False, separators=(",", ":"))

    def _entries(self, records: list[Record], gone: frozenset[str]) -> list[dict[str, object]]:
        """ Build the entries of the table. Equal rows are numbered. A number whose id was deleted is passed over,
        because the app never brings back a deleted entry.

            :param records: Rows of the table
            :param gone: Ids deleted by earlier files
            :return entries: One per row
        """
        numbers: Counter[str] = Counter()  # next number to try, by content
        entries = []
        for record in records:
            entry = self.entry(record)
            content = self.ids.content(entry)
            number = numbers[content]
            while (entry_id := self.ids.make(content, number)) in gone:
                number += 1
            numbers[content] = number + 1
            entries.append({"id": entry_id, **entry})
        return entries

    def entry(self, record: Record) -> dict[str, object]:
        """ Build one entry with the app's fields, all but its id.

            :param record: One row
            :return entry: The entry
        """
        end = record.end
        if record.what in ("nap", "night"):
            kind, details = "sleep", {"type": record.what, "rating": None, "settleMinutes": None}
        elif record.what == "bottle":
            amount = record.amount
            value = int(amount) if amount == int(amount) else float(amount)
            kind, details = "feed", {"method": "bottle", "milk": record.milk, "amount": {"value": value, "unit": "oz"}}
        elif record.what == "breast":
            # The paper has no length, so each side starts and ends at the same moment.
            end = record.start
            sides = ("left", "right") if record.side == "both" else (record.side,)
            segments = [{"side": side, "start": record.start, "startZone": self.zone_name, "end": end,
                         "endZone": self.zone_name} for side in sides]
            kind, details = "feed", {"method": "breast", "segments": segments}
        else:
            kind, details = "diaper", {"type": record.what}
        made = record.start if record.end is None else record.end
        return {"kind": kind, "schemaVersion": self.SCHEMA_VERSION, "createdBy": self.PAPER_LOG,
                "createdAt": made, "updatedAt": made, "rev": None, "deleted": 0, "start": record.start,
                "startZone": self.zone_name, "end": end, "endZone": None if end is None else self.zone_name,
                "running": 0, "location": self.places.location(record.place), "comment": record.comment,
                "details": details}


class EarlierBackup:
    """ A backup this script wrote before, read for --corrects and --undo. Anything else is refused: its entries are
    marked as deleted, and that must never happen to an entry logged in the app.
    """

    FIELDS: frozenset[str] = frozenset(("id", "kind", "schemaVersion", "createdBy", "createdAt", "updatedAt", "rev",
                                        "deleted", "start", "startZone", "end", "endZone", "running", "location",
                                        "comment", "details"))
    KINDS: tuple[str, ...] = ("diaper", "feed", "sleep")

    def __init__(self, text: str, now: datetime, ids: EntryIds | None = None) -> None:
        """ Read and check the file.

            :param text: File content
            :param now: Time of this run
            :param ids: Id maker that made the file
        """
        try:
            file = json.loads(text)
            json.dumps(file, ensure_ascii=False).encode()  # fails on half of an emoji, which can't be written back
        except UnicodeEncodeError:
            raise Refused("It holds a broken character.") from None
        except (ValueError, RecursionError):
            file = None
        if not isinstance(file, dict) or file.get("format") != Backup.FORMAT:
            raise Refused("It is not a baby tracker backup.")
        if file.get("exportedBy") != Backup.PAPER_LOG:
            raise Refused("This script did not make it: it may be a backup exported from the app.")
        if file.get("schemaVersion") != Backup.SCHEMA_VERSION:
            raise Refused("It was made by another version of this script or of the app.")
        entries, exported_at = file.get("entries"), file.get("exportedAt")
        if (not isinstance(entries, list) or not entries or type(exported_at) is not int or file.get("places") != []
                or file.get("sharedSettings") != []):
            raise Refused("It holds something this script does not write.")
        latest = int(now.timestamp() * 1000) + 24 * 3_600_000  # the app refuses a time further ahead
        for entry in entries:
            self._check(entry, latest)
        self._check_ids(entries, ids or EntryIds())
        self.entries: list[dict] = entries
        self.exported_at: int = exported_at
        self.live = [entry for entry in entries if not entry["deleted"]]
        self.all_ids = frozenset(entry["id"] for entry in entries)
        self.gone = self.all_ids - {entry["id"] for entry in self.live}

    def made_from(self, old: EarlierBackup) -> bool:
        """ Tell a later file: every file holds all the ids of the one it was made from, the deleted ones too.

            :param old: Another backup
            :return later: True if this one holds all of it, and more entries or more deleted ones
        """
        return (self.all_ids >= old.all_ids and self.gone >= old.gone
                and (self.all_ids, self.gone) != (old.all_ids, old.gone))

    def _check_ids(self, entries: list[dict], ids: EntryIds) -> None:
        """ Refuse an id this script did not give. Otherwise an edited file could delete an entry logged in the app.
        Equal entries are numbered from 0 without a gap, so their ids are known.

            :param entries: Entries that passed _check
            :param ids: Id maker
        """
        found: dict[str, list[str]] = {}  # ids by content
        for entry in entries:
            found.setdefault(ids.content(entry), []).append(entry["id"])
        for content, given in found.items():
            if set(given) != {ids.make(content, number) for number in range(len(given))}:
                raise Refused("An id in it does not fit its entry: the file was changed by hand, or an earlier "
                              "version of this script made it.")

    def _check(self, entry: object, latest: int) -> None:
        """ Refuse an entry this script would not have written.

            :param entry: One entry of the file
            :param latest: Latest time the app takes, UTC ms
        """
        if (not isinstance(entry, dict) or set(entry) != self.FIELDS or entry["createdBy"] != Backup.PAPER_LOG
                or entry["schemaVersion"] != Backup.SCHEMA_VERSION or entry["kind"] not in self.KINDS):
            raise Refused("An entry in it was not made by this script.")
        flag = entry["deleted"]
        if not isinstance(entry["id"], str) or type(flag) is not int or flag not in (0, 1):
            raise Refused("An entry in it has a damaged id or deleted mark.")
        times = [entry["start"], entry["createdAt"], entry["updatedAt"]]
        if entry["end"] is not None:
            times.append(entry["end"])
        if not all(type(value) is int and value <= latest for value in times):
            raise Refused("A time in it is damaged or in the future. Check the computer's clock.")


@dataclass(frozen=True)
class Result:
    """ What a check of one table found."""

    records: list[Record]
    problems: list[Note]
    warnings: list[Note]
    backup: str | None  # None when there is a problem
    changes: Changes | None = None  # only for a correction


class Converter:
    """ Checks a table and, if nothing is wrong, makes the backup."""

    def __init__(self, zone_name: str = "America/New_York", h24: bool = False, ids: EntryIds | None = None,
                 now: Callable[[], datetime] = lambda: datetime.now(UTC)) -> None:
        """ Set up a converter.

            :param zone_name: Zone the times were written in
            :param h24: True when the table uses the 24-hour clock
            :param ids: Id maker; the default hashes all the cells of a row
            :param now: Clock, fixed in tests
        """
        self.zone = LocalZone(zone_name)
        self.rows = RowReader(self.zone, h24)
        self.ids = ids or EntryIds()
        self.now = now

    def convert(self, text: str, earlier: EarlierBackup | None = None) -> Result:
        """ Check every row, then build the backup.

            :param text: The CSV file
            :param earlier: The backup this table corrects, if any
            :return result: Records, problems, warnings and the backup
        """
        records: list[Record] = []
        problems: list[Note] = []
        warnings: list[Note] = []
        try:
            rows = Table(text).rows()
        except Refused as error:
            return Result([], [Note(0, str(error))], [], None)
        now = int(self.now().timestamp() * 1000)
        for line, last, row, extra in rows:
            if last > line:
                warnings.append(Note(line, f"This row runs from line {line} to line {last}. Check that a quote mark "
                                           "(\") has not swallowed other rows."))
            record, wrong, odd = self.rows.read(line, row, extra)
            problems += wrong
            warnings += odd
            if record is None:
                continue
            latest = record.start if record.end is None else record.end
            if latest > now + 24 * 3_600_000:
                problems.append(Note(line, "This is in the future, and the app refuses a time more than a day ahead. "
                                           "Check the Date."))
                continue
            if latest > now:
                warnings.append(Note(line, "This is in the future. Check the Date and Time."))
            records.append(record)
        if not rows:
            problems.append(Note(0, "The table has no rows."))
        warnings += self._warnings(records) + self.rows.places.warnings(records)
        if earlier is not None:
            warnings += self._fewer_of_identical(records, earlier)
        warnings.sort(key=lambda note: note.line)
        if problems:
            return Result(records, problems, warnings, None)
        backup, changes = Backup(self.zone.name, self.ids).build(records, now, earlier)
        return Result(records, problems, warnings, backup, None if earlier is None else changes)

    def _fewer_of_identical(self, records: list[Record], earlier: EarlierBackup) -> list[Note]:
        """ Point out identical rows of which the table now has fewer, but not none.

            :param records: Rows without problems
            :param earlier: The backup this table corrects
            :return warnings: One note per group, on its first row
        """
        before = Counter(self.ids.content(entry) for entry in earlier.live)
        backup = Backup(self.zone.name, self.ids)
        now: dict[str, list[Record]] = {}  # rows by content
        for record in records:
            now.setdefault(self.ids.content(backup.entry(record)), []).append(record)
        warnings = []
        for content, rows in now.items():
            if len(rows) < before[content]:
                first = rows[0]
                clock = first.clock.strftime("%I:%M %p").lstrip("0")
                said = f"{first.day.month}/{first.day.day}/{first.day.year} {clock}"
                warnings.append(Note(first.line, f"The old file has {before[content]} rows like this one "
                                                 f"({first.what}, {said}) and the table now has "
                                                 f"{len(rows)}. The script can't know which of them may have been "
                                                 "deleted in the app, so look there after the import."))
        return warnings

    def _warnings(self, records: list[Record]) -> list[Note]:
        """ Point out what is allowed but looks odd: rows out of order, long or overlapping sleeps, repeated rows.

            :param records: Rows without problems
            :return warnings: One note per finding
        """
        warnings: list[Note] = []
        for above, record in zip(records, records[1:], strict=False):
            if record.start < above.start:
                warnings.append(Note(record.line, f"This is earlier than line {above.line}. After midnight, write the "
                                                  "next day's date."))
        first: dict[tuple[date, time, str], int] = {}
        for record in records:
            key = (record.day, record.clock, record.what)
            if key in first:
                warnings.append(Note(record.line, f"Same date, time and What as line {first[key]}. Both are imported; "
                                                  "take one out if it was copied twice."))
            else:
                first[key] = record.line
        latest: Record | None = None  # the sleep that ends last so far
        for sleep in sorted((r for r in records if r.end is not None), key=lambda r: (r.start, r.line)):
            length = sleep.end - sleep.start
            nap = sleep.what == "nap"
            if (nap and length > 5 * 3_600_000) or (not nap and length >= 12 * 3_600_000):
                hours, minutes = divmod(length // 60_000, 60)
                warnings.append(Note(sleep.line, f"This {'nap' if nap else 'night sleep'} is {hours} hours {minutes} "
                                                 f"minute{'s' * (minutes != 1)} long. Check AM and PM in Time and "
                                                 "End."))
            if latest is not None and sleep.start < latest.end:
                warnings.append(Note(sleep.line, f"This sleep overlaps the sleep on line {latest.line}."))
            if latest is None or sleep.end > latest.end:
                latest = sleep
        return warnings


class Command:
    """ The command line: py -3 convert.py table.csv"""

    PART: str = ".paper-log-part"  # end of the temporary file's name; .gitignore has it

    def run(self, args: list[str] | None = None) -> int:
        """ Do what the command line asks.

            :param args: Command line arguments; None reads them from the system
            :return code: 0 when a file was written, 1 otherwise
        """
        if isinstance(sys.stdout, io.TextIOWrapper):
            sys.stdout.reconfigure(errors="backslashreplace")  # a redirected Windows output lacks most characters
        options = self._options(args)
        if options.undo is not None:
            return self._undo(options)
        if options.table is None:
            print("Give the CSV file of your table. To undo an import, give --undo and the backup file instead.")
            return 1
        return self._convert(options)

    def _convert(self, options: argparse.Namespace) -> int:
        """ Check the table, report, and write the backup.

            :param options: Parsed command line
            :return code: 0 when the backup was written
        """
        table: Path = options.table
        if table.is_dir() or not table.name:  # '.', '..' and a drive give no name for the backup
            print(f"'{table}' is not a CSV file. Give the path of the table itself.")
            return 1
        earlier = None
        if options.corrects is not None:
            earlier = self._earlier(options.corrects)
            if earlier is None:
                return 1
            others = sorted({entry["startZone"] for entry in earlier.live} - {options.zone})
            if others:
                print(f"{options.corrects} was made with the time zone {others[0]}, and this run uses {options.zone}. "
                      f"Run again with --zone {others[0]}. Nothing was written.")
                return 1
        out: Path = options.output or self._default_name(table, earlier is not None)
        result = self._check(options, earlier)
        if result is None:
            if out.exists() and not (table.exists() and out.samefile(table)):
                print(f"{out} is an older file that is still there. It does not hold this table.")
            return 1
        self._summary(result.records, options.zone)
        if result.changes is not None:
            self._changes(options.corrects, result.changes)
        code = self._write(out, result.backup, options, table)
        if code == 0:
            print("Keep this file, outside the repository folder. It is now the one to give to --corrects or --undo, "
                  "also if you never import it.")
        return code

    def _undo(self, options: argparse.Namespace) -> int:
        """ Write the file that deletes every entry of an earlier backup.

            :param options: Parsed command line
            :return code: 0 when the file was written
        """
        if options.table is not None or options.corrects is not None:
            print("--undo takes only the backup to undo: no table and no --corrects. Nothing was written.")
            return 1
        old: Path = options.undo
        earlier = self._earlier(old)
        if earlier is None:
            return 1
        out: Path = options.output or old.with_name(f"baby-tracker-undo-{old.stem.removeprefix('baby-tracker-')}.json")
        print(f"{len(earlier.live)} entries will be deleted when you import this file, with any changes made to them "
              "in the app.")
        print("Entries logged in the app are not touched.")
        code = self._write(out, Backup.undo(earlier, int(datetime.now(UTC).timestamp() * 1000)), options)
        if code == 0:
            print("Nothing is deleted until you import it. To bring the rows in again later, run your table with "
                  f"--corrects {self._quoted(out)}")
        return code

    def _earlier(self, path: Path) -> EarlierBackup | None:
        """ Read the backup given to --corrects or --undo, printing why it can't be used.

            :param path: The file
            :return earlier: The backup, or None
        """
        try:
            earlier = self._read(path)
        except OSError as error:
            print(f"Can't open {path}: {error.strerror}. Nothing was written.")
        except (Refused, UnicodeDecodeError) as error:
            reason = str(error) if isinstance(error, Refused) else "It is not a baby tracker backup."
            print(f"{path} can't be used. {reason} Nothing was written.")
        else:
            later = self._later(path, earlier)
            if later is None:
                return earlier
            print(f"{path} is not the newest file: {self._quoted(later)} was made from it. Use that one, because with "
                  "an older file rows can be lost or come in twice. Nothing was written.")
        return None

    def _read(self, path: Path) -> EarlierBackup:
        """ Read one backup of this script.

            :param path: The file
            :return backup: The backup; raises OSError or ValueError if it can't be used
        """
        return EarlierBackup(path.read_bytes().decode("utf-8-sig"), datetime.now(UTC))

    def _later(self, old: Path, earlier: EarlierBackup) -> Path | None:
        """ Look in the folder of the old file for files that were made from it.

            :param old: The file given
            :param earlier: Its content
            :return later: The last of the chain, or None
        """
        later = []
        for path in old.parent.glob("*.json", case_sensitive=False):
            try:
                other = self._read(path)
            except (OSError, ValueError):  # not a file this script can read, so none of its business
                continue
            if other.made_from(earlier):
                later.append((len(other.all_ids), len(other.gone), other.exported_at, path))
        return max(later)[-1] if later else None

    def _default_name(self, table: Path, correction: bool) -> Path:
        """ Name the backup after the table. A correction gets the next free number, so no earlier file is replaced.

            :param table: The table file
            :param correction: True with --corrects
            :return out: Path next to the table
        """
        name = f"baby-tracker-paper-{table.stem}"
        if not correction:
            return table.with_name(f"{name}.json")
        number = 1
        while (out := table.with_name(f"{name}-correction-{number}.json")).exists():
            number += 1
        return out

    def _check(self, options: argparse.Namespace, earlier: EarlierBackup | None) -> Result | None:
        """ Read and check the table, printing what is wrong or odd.

            :param options: Parsed command line
            :param earlier: The backup this table corrects, if any
            :return result: A result with a backup, or None
        """
        table: Path = options.table
        try:
            converter = Converter(options.zone, options.h24)
            text = table.read_bytes().decode("utf-8-sig")
        except Refused as error:
            print(error)
            return None
        except UnicodeDecodeError:
            print("The table is not saved as UTF-8. In Excel: Save As, then 'CSV UTF-8 (Comma delimited)'.")
            return None
        except OSError as error:
            print(f"Can't open {table}: {error.strerror}")
            return None
        result = converter.convert(text, earlier)
        for note in result.warnings:
            print(f"Warning. {note}")
        if result.problems:
            for note in result.problems:
                print(f"Problem. {note}")
            print(f"{len(result.problems)} problem(s). Nothing was written.")
            return None
        return result

    def _options(self, args: list[str] | None) -> argparse.Namespace:
        """ Read the command line.

            :param args: Arguments, or None
            :return options: Parsed options
        """
        parser = argparse.ArgumentParser(description="Turn a table of paper logs into a baby tracker backup file.")
        parser.add_argument("table", type=Path, nargs="?", help="CSV file")
        parser.add_argument("--corrects", type=Path, metavar="OLD.json",
                            help="the newest backup the script made: changed and removed rows are replaced")
        parser.add_argument("--undo", type=Path, metavar="OLD.json",
                            help="no table: write a file that deletes every entry of this backup")
        parser.add_argument("-o", "--output", type=Path, help="backup file to write (default: next to the table)")
        parser.add_argument("--zone", type=str.strip, default="America/New_York",
                            help="time zone of the paper log, as Area/City (default: Eastern)")
        parser.add_argument("--24h", dest="h24", action="store_true", help="times without AM or PM are 24-hour times")
        return parser.parse_args(args)

    def _summary(self, records: list[Record], zone_name: str) -> None:
        """ Print the counts per kind and place, the dates covered and the zone.

            :param records: Rows of the table
            :param zone_name: Zone the times were read in
        """
        counts = Counter(record.what for record in records)
        for what in CellReader.WHAT:
            if counts[what]:
                print(f"{what:>8}: {counts[what]}")
        print(f"{len(records)} rows of the table read.")  # without problems, every row is one entry
        days = [record.day for record in records]
        print(f"{len(records)} entries from {min(days):%m/%d/%Y} to {max(days):%m/%d/%Y}.")
        print("Entries per place:")
        for name, count in Places().counts(records):
            print(f"    {name}: {count}")
        print(f"Times read in the time zone {zone_name}.")

    def _changes(self, old: Path, changes: Changes) -> None:
        """ Say what a correction does.

            :param old: The backup that is corrected
            :param changes: Counts of entries
        """
        print(f"Compared with {old.name}: {changes.new} new, {changes.unchanged} unchanged, {changes.deleted} to be "
              "deleted.")
        print("A row you changed counts as one new entry and one to be deleted.")
        if changes.deleted and not changes.unchanged:
            print(f"Warning. Nothing in {old.name} is unchanged in this table. If this is not the table it was made "
                  "from, don't import the new file: it deletes every entry of that one.")

    def _write(self, out: Path, backup: str, options: argparse.Namespace, table: Path | None = None) -> int:
        """ Write the file whole or not at all, and never in place of another.

            :param out: Where it goes
            :param backup: File content
            :param options: Parsed command line
            :param table: The table file
            :return code: 0 when written
        """
        if table is not None and out.exists() and out.samefile(table):
            print("The backup can't be written over the table. Choose another name with -o.")
            return 1
        if out.is_dir():
            print(f"{out} is a folder. Give -o the name of a file. Nothing was written.")
            return 1
        part = out.with_name(f"{out.name}.{uuid.uuid4().hex[:8]}{self.PART}")
        try:
            with part.open("x", encoding="utf-8", newline="") as file:
                file.write(backup)
            self._move(part, out)
        except FileExistsError:
            if options.corrects is None and options.undo is None:
                print(f"{out} is already there. Nothing was written. To correct rows you already imported, run again "
                      "with --corrects and the newest file the script made. Delete that file yourself only if it was "
                      "never imported.")
            else:
                print(f"{out} is already there. Nothing was written. Choose another name with -o. Delete that file "
                      "yourself only if it was never imported.")
            return 1
        except OSError as error:
            print(f"Can't write {out}: {error.strerror}. Nothing was written.")
            return 1
        finally:
            with contextlib.suppress(OSError):
                part.unlink(missing_ok=True)
        print(f"Wrote {out}")
        return 0

    def _move(self, part: Path, out: Path) -> None:
        """ Give the finished file its name, without replacing a file that is there.

            :param part: The temporary file
            :param out: Its name from now on
        """
        try:
            out.hardlink_to(part)  # fails if the name is taken, on Windows and macOS
        except FileExistsError:
            raise
        except OSError:  # a disk without hard links, such as a USB stick
            if out.exists():
                raise FileExistsError from None
            part.rename(out)

    def _quoted(self, path: Path) -> str:
        """ Quote a path so that it can be pasted in PowerShell and in a Mac terminal.

            :param path: The path
            :return quoted: In double quotes; in single quotes if it has a sign that double quotes would change
        """
        text = str(path)
        if re.search(r'[$`!"\u201c-\u201e]', text):  # PowerShell takes curly double quotes as quotes too
            return "'" + text.replace("'", "''") + "'"
        return f'"{text}"'


if __name__ == "__main__":
    sys.exit(Command().run())
