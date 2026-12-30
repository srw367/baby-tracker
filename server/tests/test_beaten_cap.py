"""`beaten` is capped so that a reply stays within the phone's limits (section 2), and nothing is lost (D-12)."""

import json

from api_client import uid
from builders import entry, item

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
    """The iPhone made and edited every entry. Returns the Android phone and each entry's first rev."""
    iphone = server.connect(capsys, "iphone")
    android = server.connect(capsys, "android")
    first = []
    for batch in batches([item(record(n, "start")) for n in range(ENTRIES)]):
        first += [r["rev"] for r in iphone.sync(batch, pull=False)["results"]]
    for batch in batches([item(record(n, "the iPhone"), base=first[n], seq=2) for n in range(ENTRIES)]):
        iphone.sync(batch, pull=False)
    return android, first


def test_D_12_beaten_is_capped_and_every_replaced_version_is_still_told(server, capsys):
    android, first = two_histories(server, capsys)
    # The replies to these are lost on the way, so the phone's `since` stays where it was.
    for batch in batches([item(record(n, "Android"), base=first[n]) for n in range(ENTRIES)]):
        assert android.send(android.body(batch)).status == 200
    listener = Listener(android)
    listener.fetch_the_rest()
    listener.check()


def test_D_12_BKP_02_what_offers_replace_is_all_told_although_offers_do_not_fetch(server, capsys):
    android, _ = two_histories(server, capsys)
    listener = Listener(android)
    for batch in batches([item(record(n, "Android"), base=FAR, offer=True) for n in range(ENTRIES)]):
        listener.sync(batch, pull=False)
    listener.fetch_the_rest()
    listener.check()
