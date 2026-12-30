# Author: Sam Reed-Weidner
# Written: December 29, 2026
#
# Purpose: What happens to one record a phone sends (docs/design/sync-and-server.md sections 2, 4.1 and 5.3).
#          Nothing here reads or writes: the versions come in, a decision goes out.
#
# Modified:
#   SRW 12/30/26 - Rebuilt with dataclasses and classes, the rules unchanged

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import ClassVar


@dataclass(frozen=True)
class Item:
    """ One line of `push`: a record as a phone sends it. """

    table: str
    record: dict  # the app's own JSON, kept as it is; it can be anything until RecordCheck has passed it
    base: int | None  # the rev the phone last saw of this record, None if it saw none
    seq: int  # the phone's own number for this edit
    offer: bool = False  # "do you still have this?", after a server restore (section 5.3)

    @classmethod
    def from_json(cls, line: dict) -> Item:
        """ Take the fields of a line of the request. Unknown ones are ignored.

            :param line: The line, with its shape already checked
            :return item: The same as an Item
        """
        return cls(line["table"], line["record"], line["base"], line["seq"], line.get("offer", False))

    @property
    def record_id(self) -> str | None:
        """ The id to answer with, also for a record that is refused.

            :return record_id: The id or the setting's key, None if there is none that can be sent back
        """
        if not isinstance(self.record, dict):
            return None
        record_id = self.record.get("key" if self.table == "sharedSettings" else "id")
        if not isinstance(record_id, str):
            return None
        try:
            record_id.encode()
        except UnicodeEncodeError:  # half of a character: it could not be put into the reply
            return None
        return record_id


@dataclass(frozen=True)
class Version:
    """ One stored version of a record. """

    rev: int
    record: dict
    phone_no: str  # the number the sending phone had then; a phone gets a new one now and then (section 3.3)
    seq: int
    base: int | None
    was: int | None  # an offer's age: the rev it had before the restore
    beat: int | None  # the rev of the other phone's version that this one replaced
    dropped: int  # 1 if this is a deletion whose own values were not taken
    phone: int  # which parent's phone sent it, whatever its number


@dataclass(frozen=True)
class Addition:
    """ What a decision adds to the versions. The fields are those of Version. """

    record: dict
    was: int | None = None
    beat: int | None = None
    dropped: int = 0


@dataclass(frozen=True)
class Decision:
    """ What happens to one item. """

    outcome: str  # "stored", "same", "merged", "kept" or "refused"
    add: Addition | None = None
    lost: dict | None = None  # the sent record, if a parent must be told that it was not taken
    code: str | None = None  # why it is refused: "newer-stored"


class Rules:
    """ The table of section 4.1 and the offer rule of section 5.3, for one item. """

    def __init__(self, item: Item, versions: list[Version], phone_no: str, phone: int) -> None:
        """ Take the item and what the server has.

            :param item: The item, with its record already checked
            :param versions: All versions of this table and id, oldest first
            :param phone_no: The number of the phone that sent the item
            :param phone: The phone that sent it
        """
        self.item = item
        self.record = item.record
        self.versions = versions
        self.now = versions[-1] if versions else None  # the newest version
        self.phone_no = phone_no
        self.phone = phone

    def decide(self) -> Decision:
        """ Go through the rows. The first one that matches wins, so their order must not change.

            :return decision: What happens to the item
        """
        record, versions, now = self.record, self.versions, self.now
        base, seq = self.item.base, self.item.seq

        # Row 1: the server never saw it, so there is nothing it could overwrite.
        if now is None:
            return self._store(was=base if self.item.offer else None)

        # Row 2: it is the newest version already, for instance because a request was sent twice.
        if equal(record, now.record):
            return Decision("same")

        known = any(equal(record, v.record) for v in versions)
        # Row 3: "do you still have this?" after a server restore has its own rule.
        if self.item.offer:
            return self._decide_offer(known)

        mine = [v for v in versions if v.phone_no == self.phone_no]
        # The version the phone says it saw. None if it names none, or one this server doesn't have.
        base_record = next((v.record for v in versions if v.rev == base), None)
        # What the phone may not have seen. A rev this server doesn't have (lost, or another server's) proves nothing.
        newer = [v for v in versions if base_record is None or v.rev > base]

        # Row 4: a repeat. This phone already stored this edit or a later one, so it must not go on top again.
        if any(v.phone_no == self.phone_no and v.seq >= seq for v in newer):
            # An edit number can be stored with other values (a restored phone): those are listed unless some
            # version has them.
            values_taken = (any(v.seq == seq and not v.dropped for v in mine)
                            and any(same_values(record, v.record) for v in versions))
            return self._keep(lost=None if known or values_taken else record)

        # Row 5: an older app must not overwrite data that it can't fully read.
        if now.record["schemaVersion"] > record["schemaVersion"]:
            return Decision("refused", code="newer-stored")

        # Row 6: an ordinary edit. No other phone changed it since this phone saw it.
        if all(v.phone_no == self.phone_no for v in newer):
            return self._store()

        # Row 6 too: the phone's own change is on top, and what that one replaced is noted already.
        # Not if it deleted the entry, because the values under the deletion may be the other phone's.
        if now.phone_no == self.phone_no and not is_deleted(now.record):
            return self._store()

        # Row 7: two histories meet (first sync, old backup). Nobody knows which is newer: the server's stays.
        if base is None and not mine:
            if is_deleted(record):
                values_seen = any(same_values(record, v.record) for v in versions)
                return self._delete(lost=None if values_seen else record)
            return self._keep(lost=None if known else record)

        # For rows 8 and 9: has the phone left the values as they were when it last saw them?
        # Not so if a newer version is its own, under any number: an Undo then looks unchanged and is a real edit.
        own_newer = any(v.phone == self.phone for v in newer)
        unchanged = not own_newer and base_record is not None and same_values(record, base_record)

        # Row 8: the phone only deleted it. The deletion counts and the other phone's new values stay.
        if unchanged and is_deleted(record) and not is_deleted(base_record):
            return self._delete(lost=None)

        # Row 9: the phone changed nothing, so it must not undo the other phone's edit.
        if unchanged and is_deleted(record) == is_deleted(base_record):
            return self._keep(lost=None)

        # Row 10: an old copy must not restart a stopped timer.
        if is_running(record) and not is_running(now.record):
            return self._keep(lost=record)

        # Row 11: both changed it. The later arrival wins, and `beat` keeps track of what it replaced.
        return self._store(beat=now.rev)

    def _decide_offer(self, known: bool) -> Decision:
        """ Row 3, section 5.3. The age of a version is its `was`, or else its `rev`.

            :param known: Whether some version equals the offered record
            :return decision: What happens to the offer
        """
        base, now = self.item.base, self.now
        age = now.rev if now.was is None else now.was

        # 3a: the phone's copy is probably newer than the server's. What it replaces is noted, so that a parent is told.
        if age < base:
            return self._store(was=base, beat=now.rev)

        # 3b: a copy the server doesn't know and doesn't take is listed for a parent, never dropped silently.
        if not known:
            return self._keep(lost=self.record)

        # 3c: an older copy that the server has anyway.
        return self._keep(lost=None)

    # The three ways to answer (section 4.1).

    def _store(self, was: int | None = None, beat: int | None = None) -> Decision:
        """ Take the record's values. A deleted entry stays deleted.

            :param was: The offer's age
            :param beat: The rev of the version that is replaced, if a parent must be told
            :return decision: "stored"
        """
        record = self.record
        if self.now is not None and is_deleted(self.now.record):
            record = {**record, "deleted": 1}
        return Decision("stored", add=Addition(record, was=was, beat=beat))

    def _delete(self, lost: dict | None) -> Decision:
        """ Delete the newest version and change nothing else in it.

            :param lost: The sent record, if its values are not taken and a parent must be told
            :return decision: "merged"
        """
        deleted = {**self.now.record, "deleted": 1}
        return Decision("merged", add=Addition(deleted, dropped=0 if lost is None else 1), lost=lost)

    def _keep(self, lost: dict | None) -> Decision:
        """ Leave the server's values. A deletion still wins (D-05).

            :param lost: The sent record, if a parent must be told that it was not taken
            :return decision: "kept", or "merged" for a deletion
        """
        if is_deleted(self.record) and not is_deleted(self.now.record):
            return self._delete(lost)
        return Decision("kept", lost=lost)


class RecordCheck:
    """ Which records may be stored (section 2), and their limits.

        Only the frame is checked, never the details of a kind or the value of a setting (ADR 0066).
    """

    SCHEMA_VERSION: ClassVar[int] = 4  # the app's data version (src/domain/schema-version.ts)
    MAX_RECORD_BYTES: ClassVar[int] = 16_000  # UTF-8 bytes of the compact JSON
    COMMENT_MAX: ClassVar[int] = 1000  # characters
    NAME_MAX: ClassVar[int] = 80  # characters; also enough for ids and time zone names
    FIRST_TIME: ClassVar[int] = 1_577_836_800_000  # ms, UTC: 2020-01-01T00:00:00Z, included
    LAST_TIME: ClassVar[int] = 4_102_444_800_000  # ms, UTC: 2100-01-01T00:00:00Z, included

    ENTRY_KINDS: ClassVar[tuple[str, ...]] = (
        "diaper", "feed", "sleep", "solids", "medicine", "temperature", "growth", "outing")
    UUID: ClassVar[str] = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"
    PLACE_ID: ClassVar[str] = f"home|{UUID}"
    SETTING_KEY: ClassVar[str] = (f"homeZone|tempLocation|baby|(parentName|medicineProduct|pair:gone):{UUID}"
                                  f"|pair:(one|two|back):{UUID}:{UUID}")

    def check(self, table: str, record: object) -> str | None:
        """ Check one record.

            :param table: The table it is for
            :param record: What was sent, which can be anything
            :return code: None if it may be stored, else "bad-record" or "too-big"
        """
        frames = {"entries": self._is_entry, "places": self._is_place, "sharedSettings": self._is_setting}
        if table not in frames or not isinstance(record, dict):
            return "bad-record"
        try:
            size = len(to_json(record).encode())
        except (ValueError, RecursionError):  # NaN, half of a character, nested too deeply
            return "bad-record"
        if size > self.MAX_RECORD_BYTES:
            return "too-big"
        return None if frames[table](record) else "bad-record"

    def _is_entry(self, record: dict) -> bool:
        """ Whether the record has the frame of an entry.

            :param record: The record
            :return good: True if it does
        """
        location = record.get("location")
        return (
            matches(record.get("id"), self.UUID)
            and record.get("kind") in self.ENTRY_KINDS
            and self._is_data_version(record.get("schemaVersion"))
            and self._is_name(record.get("createdBy"))
            and self._is_time(record.get("createdAt"))
            and self._is_time(record.get("updatedAt"))
            and self._is_time(record.get("start"))
            and "end" in record and (record["end"] is None or self._is_time(record["end"]))
            and self._is_name(record.get("startZone"))
            and "endZone" in record and (record["endZone"] is None or self._is_name(record["endZone"]))
            and self._is_flag(record.get("deleted"))
            and self._is_flag(record.get("running"))
            and self._is_text(record.get("comment"), self.COMMENT_MAX)
            and isinstance(location, dict)
            and self._is_name(location.get("name"))
            and "placeId" in location and (location["placeId"] is None or self._is_name(location["placeId"]))
        )

    def _is_place(self, record: dict) -> bool:
        """ Whether the record has the frame of a place.

            :param record: The record
            :return good: True if it does
        """
        return (
            matches(record.get("id"), self.PLACE_ID)
            and self._is_name(record.get("name"))
            and self._is_data_version(record.get("schemaVersion"))
            and self._is_name(record.get("createdBy"))
            and self._is_time(record.get("createdAt"))
            and self._is_time(record.get("updatedAt"))
            and self._is_flag(record.get("deleted"))
            and not (record["id"] == "home" and record["deleted"] == 1)  # Home is permanent
        )

    def _is_setting(self, record: dict) -> bool:
        """ Whether the record has the frame of a shared setting.

            :param record: The record
            :return good: True if it does
        """
        return (
            matches(record.get("key"), self.SETTING_KEY)
            and "value" in record
            and "deleted" not in record  # a setting is never deleted
            and self._is_data_version(record.get("schemaVersion"))
            and self._is_time(record.get("updatedAt"))
        )

    def _is_text(self, value: object, longest: int) -> bool:
        """ Whether the value is a text of at most this length.

            :param value: The value
            :param longest: The most characters it may have
            :return good: True if it is
        """
        return isinstance(value, str) and len(value) <= longest

    def _is_name(self, value: object) -> bool:
        """ Whether the value is a text no longer than a name.

            :param value: The value
            :return good: True if it is
        """
        return self._is_text(value, self.NAME_MAX)

    # `type(...) is int` and not isinstance: in Python True is an int, and 1.0 == 1.

    def _is_data_version(self, value: object) -> bool:
        """ Whether the value is a data version this program knows.

            :param value: The value
            :return good: True if it is
        """
        return type(value) is int and 1 <= value <= self.SCHEMA_VERSION

    def _is_time(self, value: object) -> bool:
        """ Whether the value is a time from 2020 to 2100.

            :param value: The value
            :return good: True if it is
        """
        return type(value) is int and self.FIRST_TIME <= value <= self.LAST_TIME

    def _is_flag(self, value: object) -> bool:
        """ Whether the value is 0 or 1.

            :param value: The value
            :return good: True if it is
        """
        return type(value) is int and value in (0, 1)


def matches(value: object, pattern: str) -> bool:
    """ Whether the value is a text that matches as a whole.

        :param value: The value, which can be anything
        :param pattern: The regular expression
        :return good: True if it does
    """
    return isinstance(value, str) and re.fullmatch(pattern, value) is not None


def to_json(record: dict) -> str:
    """ Write the compact JSON that is measured and stored.

        :param record: The record. NaN and Infinity, which JSON does not have, raise ValueError
        :return text: The JSON
    """
    return json.dumps(record, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def equal(a: dict, b: dict) -> bool:
    """ Whether two records are the same JSON apart from rev and schemaVersion.

        :param a: One record
        :param b: The other
        :return same: True if they are
    """
    return _comparable(a) == _comparable(b)


def same_values(a: dict, b: dict) -> bool:
    """ Whether two records are equal also apart from updatedAt and deleted, because a delete changes updatedAt.

        :param a: One record
        :param b: The other
        :return same: True if they are
    """
    return _comparable(a, "updatedAt", "deleted") == _comparable(b, "updatedAt", "deleted")


def _comparable(record: dict, *also_ignored: str) -> str:
    """ Write a record so that two of them can be compared.

        :param record: The record
        :param also_ignored: Fields to leave out besides rev and schemaVersion
        :return text: Its JSON, without the ignored fields
    """
    # As text, because Python says True == 1. Sorted, because the order of the keys says nothing.
    ignored = ("rev", "schemaVersion", *also_ignored)
    return json.dumps({k: v for k, v in record.items() if k not in ignored}, sort_keys=True)


def is_deleted(record: dict) -> bool:
    """ Whether the record is deleted.

        :param record: The record. Settings have no `deleted`
        :return deleted: True if it is
    """
    return record.get("deleted", 0) == 1


def is_running(record: dict) -> bool:
    """ Whether the record is a running timer.

        :param record: The record. Only entries have `running`
        :return running: True if it is
    """
    return record.get("running", 0) == 1
