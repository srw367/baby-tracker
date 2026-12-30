"""Made-up records, items and versions for the tests."""

from dataclasses import asdict

from baby_server.decide import Item, Rules, Version

T0 = 1_796_000_000_000  # 2026-11-30, UTC ms
ENTRY = "00000001-0000-4000-8000-000000000001"
OTHER = "00000002-0000-4000-8000-000000000002"
PLACE = "00000003-0000-4000-8000-000000000003"
AUTHOR = "00000009-0000-4000-8000-000000000009"


def entry(**changes):
    record = {
        "id": ENTRY, "kind": "diaper", "schemaVersion": 4, "createdBy": AUTHOR, "createdAt": T0, "updatedAt": T0,
        "deleted": 0, "start": T0, "startZone": "America/New_York", "end": None, "endZone": None, "running": 0,
        "location": {"placeId": "home", "name": "Home"}, "comment": "", "details": {"type": "wet"},
    }
    return {**record, **changes}


def place(**changes):
    record = {"id": PLACE, "name": "Park", "schemaVersion": 4, "createdBy": AUTHOR, "createdAt": T0,
              "updatedAt": T0, "deleted": 0}
    return {**record, **changes}


def setting(key="homeZone", value="America/New_York", **changes):
    return {"key": key, "value": value, "schemaVersion": 4, "updatedAt": T0, **changes}


def item(record, base=None, seq=1, offer=False, table="entries"):
    line = {"table": table, "base": base, "seq": seq, "record": record}
    return {**line, "offer": True} if offer else line


def version(rev, record, phone_no="B", seq=1, base=None, was=None, beat=None, dropped=0, phone=None):
    # `phone` is the parent's phone, whatever number it sent under. In these tests phone 1 has the numbers "A...".
    phone = phone or (1 if phone_no.startswith("A") else 2)
    return {"rev": rev, "record": record, "phone_no": phone_no, "seq": seq, "base": base, "was": was,
            "beat": beat, "dropped": dropped, "phone": phone}


def decide(line, versions, phone_no, phone):
    """The server's rules on an `item` and on `version`s from above. The decision as a dict."""
    decision = Rules(Item(**line), [Version(**v) for v in versions], phone_no, phone).decide()
    return asdict(decision)


def stored_versions(db, table, record_id):
    """The versions of one record in the database, each as `version` makes them."""
    return [asdict(v) for v in db.versions(table, record_id)]
