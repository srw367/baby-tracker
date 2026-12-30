# Author: Sam Reed-Weidner
# Written: December 30, 2026
#
# Purpose: The cap on `beaten` (docs/design/sync-and-server.md sections 2, 4.1 and 4.5)
#
# Modified:
#   SRW 12/30/26 - D-12.73: the phone that sent nothing, and versions that are left out
#   SRW 12/30/26 - D-12.73: the oldest conflict comes first, not the oldest replaced version

"""`beaten` is capped so that a reply stays within the phone's limits (section 2), and nothing is lost (D-12)."""

import json

import pytest

from api_client import uid
from baby_server.decide import Item
from baby_server.store import Store
from builders import T0, entry, item

# Section 2: a reply is at most 17,600,000 bytes: 500 records and 200 results with `record` and `lost`,
# each of 16,000 bytes, "and 1,600,000 for `beaten` and the framing".
BEATEN_BYTES = 1_600_000
REPLY_BYTES = 17_600_000
ENTRIES, BATCH = 130, 60  # 130 records of 15,000 bytes are about 2,000,000
FAR = 4_000_000_000_000


def record(n, who):
    return entry(id=uid(2000 + n), comment=f"from {who}", details={"type": "wet", "pad": "x" * 15_000})


def batches(lines):
    return [lines[i:i + BATCH] for i in range(0, len(lines), BATCH)]


class Listener:
    """A phone that goes on as the app does: it asks again from `since` until there is no more."""

    def __init__(self, phone):
        self.phone, self.since, self.listed, self.sizes = phone, 0, set(), []

    def sync(self, push=(), **changes):
        reply = self.phone.send(self.phone.body(push, since=self.since, **changes))
        assert reply.status == 200, reply.body
        data = reply.json()
        self.sizes.append((len(json.dumps(data["beaten"], separators=(",", ":")).encode()), len(reply.body)))
        self.listed |= {(b["id"], b["record"]["comment"]) for b in data["beaten"]}
        self.since = data["since"]
        return data

    def fetch_the_rest(self):
        for _ in range(60):
            if not self.sync()["more"]:
                return
        raise AssertionError("the server never stops saying there is more")

    def check(self):
        assert max(size for size, _ in self.sizes) <= BEATEN_BYTES
        assert max(size for _, size in self.sizes) <= REPLY_BYTES
        missing = {(uid(2000 + n), "from the iPhone") for n in range(ENTRIES)} - self.listed
        assert not missing, f"{len(missing)} replaced versions were never told"


def two_histories(server, capsys):
    """The iPhone made and edited every entry. Returns both phones and each entry's first rev."""
    iphone = server.connect(capsys, "iphone")
    android = server.connect(capsys, "android")
    first = []
    for batch in batches([item(record(n, "start")) for n in range(ENTRIES)]):
        first += [r["rev"] for r in iphone.sync(batch, pull=False)["results"]]
    for batch in batches([item(record(n, "the iPhone"), base=first[n], seq=2) for n in range(ENTRIES)]):
        iphone.sync(batch, pull=False)
    return iphone, android, first


def test_D_12_beaten_is_capped_and_every_replaced_version_is_still_told(server, capsys):
    _, android, first = two_histories(server, capsys)
    # The replies to these are lost on the way, so the phone's `since` stays where it was.
    for batch in batches([item(record(n, "Android"), base=first[n]) for n in range(ENTRIES)]):
        assert android.send(android.body(batch)).status == 200
    listener = Listener(android)
    listener.fetch_the_rest()
    listener.check()


def test_D_12_BKP_02_what_offers_replace_is_all_told_although_offers_do_not_fetch(server, capsys):
    _, android, _ = two_histories(server, capsys)
    listener = Listener(android)
    for batch in batches([item(record(n, "Android"), base=FAR, offer=True) for n in range(ENTRIES)]):
        listener.sync(batch, pull=False)
    listener.fetch_the_rest()
    listener.check()


# ---- D-12.73 ----

def test_D_12_73_the_phone_that_sent_nothing_also_gets_all_in_several_replies(server, capsys):
    iphone, android, first = two_histories(server, capsys)
    for batch in batches([item(record(n, "Android"), base=first[n]) for n in range(ENTRIES)]):
        android.sync(batch, pull=False)
    listener = Listener(iphone)
    listener.fetch_the_rest()
    listener.check()
    assert sum(size > len("[]") for size, _ in listener.sizes) > 1


# S is replaced by the same values and so left out, D by other ones. Each version that would be told is 15,000 bytes
# and more, so 20,000 bytes hold one of them.
@pytest.mark.parametrize("order, told, cut_before", [
    ("SSSD", 1, None),
    ("DSSS", 1, None),
    ("DSSD", 1, 3),
    ("SDSDS", 1, 3),
])
def test_D_12_73_a_version_that_is_left_out_takes_no_room(db, order, told, cut_before):
    """`cut_before` is the place in `order` of the first version that did not fit."""
    with db.request():
        newest = []
        for n, kind in enumerate(order):
            old = record(n, "the iPhone")
            db.push([Item.from_json(item(record(n, "start")))], "A", 1, T0)
            base = db.versions("entries", old["id"])[-1].rev
            db.push([Item.from_json(item(old, base=base, seq=2))], "A", 1, T0)
            new = {**old, "updatedAt": T0 + 1} if kind == "S" else record(n, "Android")
            newest.append(db.push([Item.from_json(item(new, base=base))], "B", 2, T0)[0]["rev"])
        listed, cut = db.beaten(0, 20_000)
    assert len(listed) == told
    assert cut == (Store.NO_CUT if cut_before is None else newest[cut_before] - 1)


def test_D_12_73_the_cap_takes_them_in_the_order_of_the_conflicts(db):
    """The replaced versions were saved in the other order. 20,000 bytes hold one of them."""
    with db.request():
        olds = [record(0, "the iPhone"), record(1, "the iPhone")]
        bases = []
        for old in olds:
            db.push([Item.from_json(item(record(olds.index(old), "start")))], "A", 1, T0)
            bases.append(db.versions("entries", old["id"])[-1].rev)
            db.push([Item.from_json(item(old, base=bases[-1], seq=2))], "A", 1, T0)
        newest = {n: db.push([Item.from_json(item(record(n, "Android"), base=bases[n]))], "B", 2, T0)[0]["rev"]
                  for n in (1, 0)}
        listed, cut = db.beaten(0, 20_000)
    assert [b["id"] for b in listed] == [olds[1]["id"]]
    assert cut == newest[0] - 1
