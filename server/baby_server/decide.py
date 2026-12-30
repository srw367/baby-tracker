"""What happens to one record (docs/design/sync-and-server.md sections 2, 4.1 and 5.3). Pure: no I/O.

An item is one line of `push`: {"table", "base", "seq", "offer" (may be missing), "record"}.
A version is one stored row: {"rev", "record", "phone_no", "seq", "base", "was", "beat", "dropped", "phone"}.
"phone" says which parent's phone sent it; "phone_no" is the number that phone had then. A phone gets a new number now
and then (section 3.3).
"""

import json
import re

SCHEMA_VERSION = 4  # the app's data version (src/domain/schema-version.ts)

ENTRY_KINDS = ("diaper", "feed", "sleep", "solids", "medicine", "temperature", "growth", "outing")
MAX_RECORD_BYTES = 16_000
COMMENT_MAX = 1000  # characters
NAME_MAX = 80  # characters; also enough for ids and time zone names
FIRST_TIME = 1_577_836_800_000  # 2020-01-01T00:00:00Z in ms
LAST_TIME = 4_102_444_800_000  # 2100-01-01T00:00:00Z in ms

UUID = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"
PLACE_ID = f"home|{UUID}"
SETTING_KEY = (f"homeZone|tempLocation|baby|(parentName|medicineProduct|pair:gone):{UUID}"
               f"|pair:(one|two|back):{UUID}:{UUID}")


def to_json(record: dict) -> str:
    """The compact JSON that is measured and stored. Refuses NaN and Infinity, which JSON does not have."""
    return json.dumps(record, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def check_record(table: str, record: object) -> str | None:
    """None if the record may be stored, else the code "bad-record" or "too-big" (section 2).

    Size: the UTF-8 bytes of the compact JSON, at most 16,000. Texts, counted in characters: comment 1000,
    names 80. Times: 2020-01-01 to 2100-01-01 UTC in ms, both included.

    Only the frame is checked, never the details of a kind or the value of a setting (ADR 0066).
    """
    frames = {"entries": _is_entry, "places": _is_place, "sharedSettings": _is_setting}
    if table not in frames or not isinstance(record, dict):
        return "bad-record"
    try:
        size = len(to_json(record).encode())
    except (ValueError, RecursionError):  # NaN, half of a character, nested too deeply
        return "bad-record"
    if size > MAX_RECORD_BYTES:
        return "too-big"
    return None if frames[table](record) else "bad-record"


def _is_entry(record: dict) -> bool:
    location = record.get("location")
    return (
        _matches(record.get("id"), UUID)
        and record.get("kind") in ENTRY_KINDS
        and _is_data_version(record.get("schemaVersion"))
        and _is_text(record.get("createdBy"), NAME_MAX)
        and _is_time(record.get("createdAt"))
        and _is_time(record.get("updatedAt"))
        and _is_time(record.get("start"))
        and "end" in record and (record["end"] is None or _is_time(record["end"]))
        and _is_text(record.get("startZone"), NAME_MAX)
        and "endZone" in record and (record["endZone"] is None or _is_text(record["endZone"], NAME_MAX))
        and _is_flag(record.get("deleted"))
        and _is_flag(record.get("running"))
        and _is_text(record.get("comment"), COMMENT_MAX)
        and isinstance(location, dict)
        and _is_text(location.get("name"), NAME_MAX)
        and "placeId" in location and (location["placeId"] is None or _is_text(location["placeId"], NAME_MAX))
    )


def _is_place(record: dict) -> bool:
    return (
        _matches(record.get("id"), PLACE_ID)
        and _is_text(record.get("name"), NAME_MAX)
        and _is_data_version(record.get("schemaVersion"))
        and _is_text(record.get("createdBy"), NAME_MAX)
        and _is_time(record.get("createdAt"))
        and _is_time(record.get("updatedAt"))
        and _is_flag(record.get("deleted"))
        and not (record["id"] == "home" and record["deleted"] == 1)  # Home is permanent
    )


def _is_setting(record: dict) -> bool:
    return (
        _matches(record.get("key"), SETTING_KEY)
        and "value" in record
        and "deleted" not in record  # a setting is never deleted
        and _is_data_version(record.get("schemaVersion"))
        and _is_time(record.get("updatedAt"))
    )


def _matches(value: object, pattern: str) -> bool:
    return isinstance(value, str) and re.fullmatch(pattern, value) is not None


def _is_text(value: object, longest: int) -> bool:
    return isinstance(value, str) and len(value) <= longest


# `type(...) is int` and not isinstance: in Python True is an int, and 1.0 == 1.
def _is_data_version(value: object) -> bool:
    return type(value) is int and 1 <= value <= SCHEMA_VERSION


def _is_time(value: object) -> bool:
    return type(value) is int and FIRST_TIME <= value <= LAST_TIME


def _is_flag(value: object) -> bool:
    return type(value) is int and value in (0, 1)


def equal(a: dict, b: dict) -> bool:
    """The same JSON apart from rev and schemaVersion."""
    return _comparable(a) == _comparable(b)


def _same_values(a: dict, b: dict) -> bool:
    """Also apart from updatedAt and deleted, because a delete changes updatedAt."""
    return _comparable(a, "updatedAt", "deleted") == _comparable(b, "updatedAt", "deleted")


def _comparable(record: dict, *also_ignored: str) -> str:
    # As text, because Python says True == 1. Sorted, because the order of the keys says nothing.
    ignored = ("rev", "schemaVersion", *also_ignored)
    return json.dumps({k: v for k, v in record.items() if k not in ignored}, sort_keys=True)


def _is_deleted(record: dict) -> bool:
    return record.get("deleted", 0) == 1  # settings have no `deleted`


def _is_running(record: dict) -> bool:
    return record.get("running", 0) == 1  # only entries have `running`


def decide(item: dict, versions: list[dict], phone_no: str, phone: int) -> dict:
    """The table of section 4.1 and the offer rule of 5.3. `versions`: all of this table and id, oldest first.
    `phone_no` and `phone`: the number and the phone that sent the item.

    Returns {"outcome": "stored" | "same" | "merged" | "kept" | "refused",
             "add": None or {"record", "was", "beat", "dropped"},
             "lost": None or the sent record,
             "code": None or "newer-stored"}.

    The first row that matches wins, so the order of the rows must not change.
    """
    record, base, seq = item["record"], item["base"], item["seq"]
    offer = item.get("offer", False)

    # Row 1: the server never saw it, so there is nothing it could overwrite.
    if not versions:
        return _store(record, None, was=base if offer else None)

    now = versions[-1]
    # Row 2: it is the newest version already, for instance because a request was sent twice.
    if equal(record, now["record"]):
        return _answer("same")

    known = any(equal(record, v["record"]) for v in versions)
    # Row 3: "do you still have this?" after a server restore has its own rule.
    if offer:
        return _decide_offer(record, base, now, known)

    mine = [v for v in versions if v["phone_no"] == phone_no]
    # The version the phone says it saw. None if it names none, or one this server doesn't have.
    base_record = next((v["record"] for v in versions if v["rev"] == base), None)
    # What the phone may not have seen. A rev this server doesn't have (lost, or another server's) proves nothing.
    newer = [v for v in versions if base_record is None or v["rev"] > base]

    # Row 4: a repeat. This phone already stored this edit or a later one, so it must not go on top again.
    if any(v["phone_no"] == phone_no and v["seq"] >= seq for v in newer):
        # An edit number can be stored with other values (a restored phone): those are listed unless some version has them.
        values_taken = (any(v["seq"] == seq and not v["dropped"] for v in mine)
                        and any(_same_values(record, v["record"]) for v in versions))
        return _keep(record, now, lost=None if known or values_taken else record)

    # Row 5: an older app must not overwrite data that it can't fully read.
    if now["record"]["schemaVersion"] > record["schemaVersion"]:
        return _answer("refused", code="newer-stored")

    # Row 6: an ordinary edit. No other phone changed it since this phone saw it.
    if all(v["phone_no"] == phone_no for v in newer):
        return _store(record, now)

    # Row 6 too: the phone's own change is on top, and what that one replaced is noted already.
    # Not if it deleted the entry, because the values under the deletion may be the other phone's.
    if now["phone_no"] == phone_no and not _is_deleted(now["record"]):
        return _store(record, now)

    # Row 7: two histories meet (first sync, old backup). Nobody knows which is newer: the server's stays.
    if base is None and not mine:
        if _is_deleted(record):
            values_seen = any(_same_values(record, v["record"]) for v in versions)
            return _delete(now, lost=None if values_seen else record)
        return _keep(record, now, lost=None if known else record)

    # For rows 8 and 9: has the phone left the values as they were when it last saw them?
    # Not so if a newer version is its own, under any number: an Undo then looks unchanged and is a real edit.
    own_newer = any(v["phone"] == phone for v in newer)
    unchanged = not own_newer and base_record is not None and _same_values(record, base_record)

    # Row 8: the phone only deleted it. The deletion counts and the other phone's new values stay.
    if unchanged and _is_deleted(record) and not _is_deleted(base_record):
        return _delete(now, lost=None)

    # Row 9: the phone changed nothing, so it must not undo the other phone's edit.
    if unchanged and _is_deleted(record) == _is_deleted(base_record):
        return _keep(record, now, lost=None)

    # Row 10: an old copy must not restart a stopped timer.
    if _is_running(record) and not _is_running(now["record"]):
        return _keep(record, now, lost=record)

    # Row 11: both changed it. The later arrival wins, and `beat` keeps track of what it replaced.
    return _store(record, now, beat=now["rev"])


def _decide_offer(record: dict, base: int, now: dict, known: bool) -> dict:
    """Section 5.3, after rows 1 and 2. The age of a version is its `was`, or else its `rev`."""
    age = now["rev"] if now["was"] is None else now["was"]

    # 3a: the phone's copy is probably newer than the server's. What it replaces is noted, so that a parent is told.
    if age < base:
        return _store(record, now, was=base, beat=now["rev"])

    # 3b: a copy the server doesn't know and doesn't take is listed for a parent, never dropped silently.
    if not known:
        return _keep(record, now, lost=record)

    # 3c: an older copy that the server has anyway.
    return _keep(record, now, lost=None)


# The three ways to answer (section 4.1).

def _store(record: dict, now: dict | None, was: int | None = None, beat: int | None = None) -> dict:
    """Takes the record's values. A deleted entry stays deleted."""
    if now is not None and _is_deleted(now["record"]):
        record = {**record, "deleted": 1}
    return _answer("stored", add={"record": record, "was": was, "beat": beat, "dropped": 0})


def _delete(now: dict, lost: dict | None) -> dict:
    """Deletes the newest version and changes nothing else in it."""
    deleted = {**now["record"], "deleted": 1}
    dropped = 0 if lost is None else 1
    return _answer("merged", add={"record": deleted, "was": None, "beat": None, "dropped": dropped}, lost=lost)


def _keep(record: dict, now: dict, lost: dict | None) -> dict:
    """The server's values stay. A deletion still wins (D-05)."""
    if _is_deleted(record) and not _is_deleted(now["record"]):
        return _delete(now, lost)
    return _answer("kept", lost=lost)


def _answer(outcome: str, add: dict | None = None, lost: dict | None = None, code: str | None = None) -> dict:
    return {"outcome": outcome, "add": add, "lost": lost, "code": code}
