# Author: Sam Reed-Weidner
# Written: December 30, 2026
#
# Purpose: Which replaced versions every phone is told of (docs/design/sync-and-server.md section 4.5, ADR 0077)
#
# Modified:
#   SRW 12/30/26 - D-12.70 to D-12.72 and D-12.74

from __future__ import annotations

from pathlib import Path

import pytest

from api_client import Phone, Server, uid
from baby_server.decide import Item
from baby_server.store import Store
from builders import ENTRY, T0, entry, item, setting

FAR = 4_000_000_000_000  # ms, UTC: an offer's base far above every rev


def replaced(phone: Phone, since: int = 0) -> list[str]:
    """ Sync without sending anything.

        :param phone: The phone that asks
        :param since: The rev up to which it was told
        :return comments: The comment of each version it is told of
    """
    return [b["record"]["comment"] for b in phone.sync(since=since)["beaten"]]


def conflict(phone: Phone, other: Phone) -> int:
    """ Both edit one entry, and `phone` arrives last.

        :param phone: Its edit wins
        :param other: Its edit is replaced
        :return rev: The rev of the winning version
    """
    first = phone.sync([item(entry())])["since"]
    other.sync([item(entry(comment="theirs"), base=first)])
    return phone.sync([item(entry(comment="mine"), base=first, seq=2)])["results"][0]["rev"]


# ---- D-12.70 ----

def test_D_12_70_both_phones_are_told_until_their_since_has_passed_it(server: Server, capsys: pytest.CaptureFixture,
                                                                      phone: Phone) -> None:
    """ Also after a reply that was lost. """
    other = server.connect(capsys, "android")
    rev = conflict(phone, other)
    for one in (phone, other):
        assert replaced(one, rev - 1) == ["theirs"]
        assert replaced(one, rev - 1) == ["theirs"]  # the reply was lost
        assert replaced(one, rev) == []


# ---- D-12.71 ----

# Each pair: the version that is replaced, and what is sent over it, as changes to `entry()`.
SAME_VALUES = {
    "updatedAt": ({"comment": "x"}, {"comment": "x", "updatedAt": T0 + 1}),
    "deleted": ({"comment": "x"}, {"comment": "x", "deleted": 1}),
}


@pytest.mark.parametrize("offer", [False, True], ids=["row-11", "rule-3a"])
@pytest.mark.parametrize("differs", SAME_VALUES)
def test_D_12_71_a_version_replaced_by_the_same_values_is_not_told(db: Store, differs: str, offer: bool) -> None:
    """ Both rules note `beat`; a parent would have nothing to choose between. """
    old, new = SAME_VALUES[differs]
    with db.request():
        db.push([Item.from_json(item(entry()))], "A", 1, T0)
        db.push([Item.from_json(item(entry(**old), base=T0, seq=2))], "A", 1, T0)
        db.push([Item.from_json(item(entry(**new), base=FAR if offer else T0, offer=offer))], "B", 2, T0)
        assert db.versions("entries", ENTRY)[-1].beat == T0 + 1  # it was noted
        assert db.beaten(0) == ([], Store.NO_CUT)


# ---- D-12.72 ----

def test_D_12_72_a_conflict_of_one_phone_under_two_numbers_is_told_to_both(server: Server,
                                                                           capsys: pytest.CaptureFixture,
                                                                           phone: Phone) -> None:
    """ The server can't tell a new number from a phone restored to an older day. """
    other = server.connect(capsys, "android")
    first = phone.sync([item(entry())])["since"]
    phone.sync([item(entry(comment="old number"), base=first, seq=2)])
    phone.phone_no = uid(201)
    phone.sync([item(entry(comment="new number"), base=first)])
    assert replaced(phone) == replaced(other) == ["old number"]


# ---- D-12.74 ----

@pytest.mark.parametrize("value", [True, None])
def test_D_12_74_the_answer_to_a_question_is_accepted(phone: Phone, value: bool | None) -> None:
    """ The key is the entry's id with its last 12 digits replaced by the rev of the replaced version. """
    key = f"pair:gone:{ENTRY[:-12]}{T0:012x}"
    reply = phone.sync([item(setting(key, value), table="sharedSettings")])
    assert reply["results"][0]["outcome"] == "stored"


def test_D_12_74_N_07_older_conflicts_of_a_database_at_step_1_are_told_to_both(
        server: Server, path: Path, capsys: pytest.CaptureFixture, phone: Phone) -> None:
    """ No new table step: what was stored before is all that is needed. """
    other = server.connect(capsys, "android")
    conflict(phone, other)
    with Store(path).request():
        pass
    assert server.rows("PRAGMA user_version") == [(1,)]
    assert not list(path.parent.glob("*.before-step-*"))
    assert replaced(phone) == replaced(other) == ["theirs"]
