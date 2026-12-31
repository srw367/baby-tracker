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

from __future__ import annotations

import argparse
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
    end: int | None  # UTC ms; sleeps only
    side: str | None  # left, right or both; breast only
    amount: Decimal | None  # oz; bottle only
    milk: str | None  # breast_milk or formula; bottle only
    comment: str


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
    OPTIONAL: tuple[str, ...] = ("end", "side", "amount", "milk", "comment", "leftmin", "rightmin")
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
                          "Milk, Comment.")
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

    def read(self, line: int, row: dict[str, str], extra: bool) -> tuple[Record | None, list[Note], list[Note]]:
        """ Read one row and collect everything wrong with it.

            :param line: Line number in the file
            :param row: Cells by column key
            :param extra: True if the row has cells outside the named columns
            :return result: The record (None if there is any problem), problems, warnings
        """
        problems: list[Note] = []
        warnings: list[Note] = []

        def attempt(read: Callable[[], object]) -> object:
            """ Read one value, keeping the message if it is refused.

                :param read: Function that reads the value
                :return value: The value, or None
            """
            try:
                return read()
            except Refused as error:
                problems.append(Note(line, str(error)))
                return None

        if extra:
            problems.append(Note(line, "There is text past the last column. Put quote marks around a comment "
                                       "that has a comma in it."))
        what = attempt(lambda: self.cells.what(row.get("what", "")))
        day = attempt(lambda: self.cells.day(row.get("date", "")))
        clock = attempt(lambda: self.cells.clock(row.get("time", ""), h24=self.h24))
        comment = attempt(lambda: self.cells.comment(row.get("comment", "")))
        start = end = side = amount = milk = None
        if day is not None and clock is not None:
            start = attempt(lambda: self._instant(line, day, clock, warnings))

        if what in ("nap", "night"):
            if not row.get("end"):
                problems.append(Note(line, "A sleep needs an End. Write the time it ended, or take the row out."))
            else:
                until = attempt(lambda: self.cells.clock(row["end"], "End", self.h24))
                if until is not None and clock is not None and start is not None:
                    end = attempt(lambda: self._sleep_end(line, day, clock, start, until, warnings))
        elif row.get("end") and what is not None:
            problems.append(Note(line, f"Only nap and night have an End. Clear the End of this {what} row."))

        if what == "breast":
            side = attempt(lambda: self._breast_side(line, row, warnings))
        elif what is not None and (row.get("side") or row.get("leftmin") or row.get("rightmin")):
            problems.append(Note(line, f"Only breast has a Side. Clear it on this {what} row."))

        if what == "bottle":
            amount = attempt(lambda: self.cells.amount(row.get("amount", "")))
            milk = attempt(lambda: self.cells.milk(row.get("milk", "")))
        elif what is not None and (row.get("amount") or row.get("milk")):
            problems.append(Note(line, f"Only bottle has an Amount and Milk. Clear them on this {what} row, "
                                       "or change What to bottle."))

        if problems:
            return None, problems, warnings
        return Record(line, what, day, clock, start, end, side, amount, milk, comment), problems, warnings

    def _instant(self, line: int, day: date, clock: time, warnings: list[Note]) -> int:
        """ Turn a local time into UTC ms.

            :param line: Line number in the file
            :param day: Local date
            :param clock: Local time
            :param warnings: Gets a warning when the clock read this time twice
            :return instant: UTC ms, the first of two
        """
        found = self.zone.instants(day, clock)
        said = f"{clock.strftime('%I:%M %p').lstrip('0')} on {day.month}/{day.day}/{day.year}"
        if not found:
            raise Refused(f"There was no {said}: the clocks skipped it for daylight saving. "
                          "Write a time before 2:00 AM or from 3:00 AM.")
        if len(found) > 1:
            warnings.append(Note(line, f"The clock read {said} twice (daylight saving ended). The first one is used."))
        return found[0]

    def _sleep_end(self, line: int, day: date, clock: time, start: int, until: time, warnings: list[Note]) -> int:
        """ Find when a sleep ended. An End earlier than the Time is on the next day.

            :param line: Line number in the file
            :param day: Local date the sleep started
            :param clock: Local start time
            :param start: Start in UTC ms
            :param until: Local end time
            :param warnings: Gets a warning when the clock read the end twice
            :return end: UTC ms
        """
        if until == clock:
            raise Refused("End is the same as Time. Write the time the sleep ended.")
        end = self._instant(line, day + timedelta(days=1) if until < clock else day, until, warnings)
        if end <= start:
            raise Refused("End is not after Time. Check both times.")
        if end - start > 24 * 3_600_000:
            raise Refused("This sleep is over 24 hours long, which the app can't hold. Check Time and End.")
        return end

    def _breast_side(self, line: int, row: dict[str, str], warnings: list[Note]) -> str:
        """ Read the side of a breast feed, also from the Left min and Right min columns of an older table.

            :param line: Line number in the file
            :param row: Cells by column key
            :param warnings: Gets a warning when minutes are written, which are not imported
            :return side: left, right or both
        """
        minutes = {side: self.cells.minutes(row.get(f"{side}min", ""), f"{side.title()} min")
                   for side in ("left", "right")}
        left, right = (bool(value) for value in minutes.values())
        from_minutes = "both" if left and right else "left" if left else "right" if right else None
        written = self.cells.side(row.get("side", "")) if row.get("side") or from_minutes is None else None
        zero = any(value == 0 and written in (side, "both") for side, value in minutes.items())
        if zero or (written and from_minutes and written != from_minutes):
            raise Refused("Side does not agree with Left min and Right min. Correct one of them.")
        if from_minutes is None:
            return written
        warnings.append(Note(line, f"Left min and Right min only say which side. Side taken: {from_minutes}. "
                                   "The minutes are not imported."))
        return from_minutes


class EntryIds:
    """ Makes the same id for the same row every time, so importing a table twice adds nothing."""

    def make(self, day: date, clock: time, what: str, number: int) -> str:
        """ Hash the date, time and kind into an id of UUID v4 form.

            :param day: Local date
            :param clock: Local time
            :param what: The What value
            :param number: 0 for the first such row, 1 for the second, and so on
            :return id: UUID text
        """
        name = f"paper-log|{day.isoformat()}|{clock:%H:%M}|{what}|{number}"
        digest = hashlib.sha256(name.encode("utf-8")).digest()
        return str(uuid.UUID(bytes=digest[:16], version=4))


class Backup:
    """ Builds the backup file the app imports (docs/design/export-import.md 2.1)."""

    SCHEMA_VERSION: int = 4  # the app's src/domain/schema-version.ts
    PAPER_LOG: str = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"  # made up: stands for "paper log" as the creator

    def __init__(self, zone_name: str, ids: EntryIds) -> None:
        """ Set up for one table.

            :param zone_name: Zone stored with each time
            :param ids: Id maker
        """
        self.zone_name = zone_name
        self.ids = ids

    def build(self, records: list[Record], exported_at: int) -> str:
        """ Write the whole file as JSON text.

            :param records: Rows of the table, without problems
            :param exported_at: UTC ms of this run
            :return text: File content
        """
        seen: Counter[tuple[date, time, str]] = Counter()
        entries = []
        for record in records:
            key = (record.day, record.clock, record.what)
            entries.append(self._entry(record, self.ids.make(*key, seen[key])))
            seen[key] += 1
        entries.sort(key=lambda entry: (entry["start"], entry["id"]))
        file = {"format": "baby-tracker-export", "schemaVersion": self.SCHEMA_VERSION, "exportedAt": exported_at,
                "exportedBy": self.PAPER_LOG, "appVersion": "paper-logs", "entries": entries, "places": [],
                "sharedSettings": []}
        return json.dumps(file, ensure_ascii=False, separators=(",", ":"))

    def _entry(self, record: Record, entry_id: str) -> dict[str, object]:
        """ Build one entry with the app's fields.

            :param record: One row
            :param entry_id: Its id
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
        return {"id": entry_id, "kind": kind, "schemaVersion": self.SCHEMA_VERSION, "createdBy": self.PAPER_LOG,
                "createdAt": made, "updatedAt": made, "rev": None, "deleted": 0, "start": record.start,
                "startZone": self.zone_name, "end": end, "endZone": None if end is None else self.zone_name,
                "running": 0, "location": {"placeId": "home", "name": "Home"}, "comment": record.comment,
                "details": details}


@dataclass(frozen=True)
class Result:
    """ What a check of one table found."""

    records: list[Record]
    problems: list[Note]
    warnings: list[Note]
    backup: str | None  # None when there is a problem


class Converter:
    """ Checks a table and, if nothing is wrong, makes the backup."""

    def __init__(self, zone_name: str = "America/New_York", h24: bool = False, ids: EntryIds | None = None,
                 now: Callable[[], datetime] = lambda: datetime.now(UTC)) -> None:
        """ Set up a converter.

            :param zone_name: Zone the times were written in
            :param h24: True when the table uses the 24-hour clock
            :param ids: Id maker; the default hashes date, time and kind
            :param now: Clock, fixed in tests
        """
        self.zone = LocalZone(zone_name)
        self.rows = RowReader(self.zone, h24)
        self.ids = ids or EntryIds()
        self.now = now

    def convert(self, text: str) -> Result:
        """ Check every row, then build the backup.

            :param text: The CSV file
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
        warnings += self._warnings(records)
        warnings.sort(key=lambda note: note.line)
        backup = None if problems else Backup(self.zone.name, self.ids).build(records, now)
        return Result(records, problems, warnings, backup)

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

    def run(self, args: list[str] | None = None) -> int:
        """ Check the table, report, and write the backup.

            :param args: Command line arguments; None reads them from the system
            :return code: 0 when the backup was written, 1 otherwise
        """
        if isinstance(sys.stdout, io.TextIOWrapper):
            sys.stdout.reconfigure(errors="backslashreplace")  # a redirected Windows output lacks most characters
        options = self._options(args)
        table: Path = options.table
        if table.is_dir() or not table.name:  # '.', '..' and a drive give no name for the backup
            print(f"'{table}' is not a CSV file. Give the path of the table itself.")
            return 1
        out: Path = options.output or table.with_name(f"baby-tracker-paper-{table.stem}.json")
        result = self._check(options)
        if result is None:
            if out.exists() and not (table.exists() and out.samefile(table)):
                print(f"{out} is an older file that is still there. It does not hold this table.")
            return 1
        self._summary(result.records, options.zone)
        return self._write(table, out, result.backup, options.force)

    def _check(self, options: argparse.Namespace) -> Result | None:
        """ Read and check the table, printing what is wrong or odd.

            :param options: Parsed command line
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
        result = converter.convert(text)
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
        parser.add_argument("table", type=Path, help="CSV file")
        parser.add_argument("-o", "--output", type=Path, help="backup file to write (default: next to the table)")
        parser.add_argument("--force", action="store_true", help="replace the backup file if it exists")
        parser.add_argument("--zone", type=str.strip, default="America/New_York",
                            help="time zone of the paper log, as Area/City (default: Eastern)")
        parser.add_argument("--24h", dest="h24", action="store_true", help="times without AM or PM are 24-hour times")
        return parser.parse_args(args)

    def _summary(self, records: list[Record], zone_name: str) -> None:
        """ Print the counts per kind, the dates covered and the zone.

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
        print(f"Times read in the time zone {zone_name}.")

    def _write(self, table: Path, out: Path, backup: str, force: bool) -> int:
        """ Write the backup without replacing anything by accident.

            :param table: The table file, which is never written over
            :param out: Where the backup goes
            :param backup: File content
            :param force: True to replace an existing backup
            :return code: 0 when written
        """
        if out.exists() and out.samefile(table):
            print("The backup can't be written over the table. Choose another name with -o.")
            return 1
        try:
            with out.open("w" if force else "x", encoding="utf-8", newline="") as file:
                file.write(backup)
        except FileExistsError:
            print(f"{out} is already there. Nothing was written. Add --force to replace it.")
            return 1
        except OSError as error:
            print(f"Can't write {out}: {error.strerror}")
            return 1
        print(f"Wrote {out}")
        return 0


if __name__ == "__main__":
    sys.exit(Command().run())
