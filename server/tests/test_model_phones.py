# Author: Sam Reed-Weidner
# Written: December 29, 2026
#
# Purpose: The model's histories against the real server
#
# Modified:
#   SRW 12/30/26 - Every phone is told the replaced versions: beaten takes no phone

"""The model's two phones against the real server: store.py and decide(), in place of the model's own server.

The model (tests/model) keeps its parents, phones, random histories and end conditions. Only `serve` is new. It turns
the model's small records into real ones and back, and keeps a copy of what is stored in the model's words, because the
end conditions read it. The model's decide() runs beside ours for the bookkeeping the check needs.
"""

import random
import sqlite3

import pytest

import model
from baby_server.decide import Item
from baby_server.store import Store
from builders import T0, entry, item, setting, stored_versions
from cases import CASES, CASES_245

ZONES = ["America/New_York", "America/Chicago", "Europe/London", "Asia/Tokyo"]
TABLES = {"e": "entries", "s": "sharedSettings", "p": "sharedSettings"}  # by the model id's first letter


def uid(number):
    return f"00000000-0000-4000-8000-{number:012}"


def real_id(i):
    if i.startswith("pair:"):
        return f"pair:gone:{uid(int(i[6:]))}"
    return "homeZone" if i == "s-zone" else uid(int(i[1:]))


def model_id(record_id):
    if record_id.startswith("pair:"):
        return f"pair:e{int(record_id[-12:])}"
    return "s-zone" if record_id == "homeZone" else f"e{int(record_id[-12:])}"


def to_real(i, rec):
    if i == "s-zone":
        return setting("homeZone", ZONES[rec["d"]], updatedAt=T0 + rec["u"])
    if i.startswith("pair:"):
        return setting(real_id(i), True, updatedAt=T0 + rec["u"])
    end = None if rec["r"] else T0 + 1
    return entry(id=real_id(i), updatedAt=T0 + rec["u"], deleted=rec["x"], running=rec["r"], end=end,
                 endZone=None if end is None else "America/New_York", comment=str(rec["c"]),
                 details={"amount": rec["d"]})


def unmarked(rec):
    """Without the model's bookkeeping."""
    return {k: v for k, v in rec.items() if k != "p"}


def from_real(record):
    """In the model's words, without its bookkeeping "p"."""
    u = record["updatedAt"] - T0
    if "key" in record:
        return {"d": ZONES.index(record["value"]) if record["key"] == "homeZone" else 1, "u": u}
    return {"d": record["details"]["amount"], "c": int(record["comment"]), "r": record["running"],
            "x": record["deleted"], "u": u}


class ServerWorld(model.World):
    def __init__(self, tabs=False):
        super().__init__(tuple(model.RULES), tabs)
        self.db = Store(":memory:")
        self.copy = sqlite3.connect(":memory:")

    def close(self):
        self.db.close()
        self.copy.close()

    def do(self, op):
        """The server's backup and restore are real ones."""
        if op[0] == "snap":
            self.db.connection.backup(self.copy)
        if op[0] == "srest" and self.snap:
            self.copy.backup(self.db.connection)
        super().do(op)

    def newest(self, i):
        return [v for v in self.V if v["id"] == i][-1]

    def one(self, it, phone, phone_no, number):
        """One pushed item. Returns the model's form of a result."""
        i = it["id"]
        table = TABLES[i[0]]
        versions = [v for v in self.V if v["id"] == i]
        expected = model.decide(it, versions, number, True, self.opt, phone - 1)
        self.rows[expected["row"]] += 1
        self.ghost(it, versions, expected)

        sent = item(to_real(i, it["rec"]), it["base"], it["seq"], it["offer"], table)
        [result] = self.db.push([Item(**sent)], phone_no, phone, self.now())
        assert result["outcome"] == expected["outcome"]

        new = stored_versions(self.db, table, real_id(i))[len(versions):]
        add = expected["add"]
        assert len(new) == (1 if add else 0)
        if add:
            rec = from_real(new[0]["record"])
            assert rec == unmarked(add["rec"])
            assert (new[0]["was"], new[0]["beat"], new[0]["dropped"]) == (add["was"], add["beat"], add["dropped"])
            edits = add["rec"]["p"]
            # A version replaced by the same values isn't told (section 4.5): the new one holds what it held.
            for v in self.V:
                if v["rev"] == add["beat"] and model.same_values(v["rec"], add["rec"]):
                    edits = edits | v["rec"]["p"]
            self.V.append(dict(rev=new[0]["rev"], id=i, no=number, seq=it["seq"], base=it["base"], name=phone - 1,
                               was=add["was"], beat=add["beat"], dropped=add["dropped"], rec=dict(rec, p=edits)))

        p = self.newest(i)["rec"]["p"]
        record = result.get("record")
        record = dict(from_real(record), p=p) if record else dict(it["rec"], p=p)
        assert (result.get("lost") is None) == (expected["lost"] is None)
        lost = result.get("lost") and dict(from_real(result["lost"]), p=it["rec"]["p"])
        return it, result["outcome"], result["rev"], record, result["seq"], lost

    def mirrored(self, rev, record):
        """A version the server sends out: it must be the one stored under that rev."""
        [version] = [v for v in self.V if v["rev"] == rev]
        assert from_real(record) == unmarked(version["rec"])
        return version

    def serve(self, m):
        phone = m["p"] + 1
        phone_no = uid(m["no"])
        with self.db.request():
            if not self.db.accept_request(phone_no, phone, [uid(n) for n in m["ids"]]):
                self.down.append(dict(m=m, code="new-number"))
                return
            if self.db.has_lost_changes(m["seen"]):
                self.down.append(dict(m=m, code="lost-changes"))
                return
            results = [self.one(it, phone, phone_no, m["no"]) for it in m["push"]]
            beaten = [self.mirrored(b["rev"], b["record"])["rec"] for b in self.db.beaten(m["since"])[0]]
            records, since = [], m["since"]
            if m["pull"]:
                page = self.db.changes(m["since"], 4, limit=model.PAGE)
                records = [self.mirrored(r["rev"], r["record"]) for r in page.records]
                records = [(v["id"], v["rev"], dict(v["rec"])) for v in records]
                since = page.since
            totals = self.db.totals().values()
        self.down.append(dict(m=m, code=None, results=results, beaten=beaten, records=records, since=since,
                              totals=(sum(t["count"] for t in totals), sum(t["sum"] for t in totals))))


# The histories of #245 that this server can be given. The others replace the whole server (another database, an older
# copy than the last one) or set its clock ahead, which only the model's own server does; tests/sim/ has those.
NOT_HERE = {"other", "newid", "sback", "skew"}
HERE_245 = [name for name, (_, ops) in CASES_245.items() if not NOT_HERE & {op[0] for op in ops}]


def faults(ops, tabs=False, rows=None):
    world = ServerWorld(tabs)
    for op in ops:
        world.do(op)
    found = world.end()
    if rows is not None:
        rows.update(world.rows)
    world.close()
    return found


@pytest.mark.parametrize("name", CASES)
def test_SYNC_03_a_history_from_a_review_finding_ends_without_a_fault(name):
    assert faults(CASES[name]) == []


@pytest.mark.parametrize("name", HERE_245)
def test_D_04_a_history_of_issue_245_ends_without_a_fault(name):
    assert faults(CASES_245[name][1], tabs=True) == []


# The letters are the model's features: server restored, phone restored, import and wiped phone, damaged row,
# tries that never arrive, connected again, home zone and pair records.
@pytest.mark.parametrize("features, tabs", [("", False), ("S", False), ("P", False), ("PO", False), ("ID", False),
                                            ("SPIDZ", False), ("SPIDOZ", False), ("SPIDOCZ", False),
                                            ("SPIDOCZ", True)])
def test_SYNC_02_random_histories_of_two_phones_end_without_a_fault(features, tabs, times):
    R = random.Random(232)
    for n in range(300 * times):
        ops = model.history(R, features)
        assert faults(ops, tabs) == [], (n, ops)
