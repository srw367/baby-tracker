"""decide() against the reviewer's model (tests/model/decide.py) on random histories of one record."""

import random

import decide as model
from baby_server.decide import decide
from builders import T0, entry, item, place, setting, version

# The text field of each table stands for the model's value "d".
SHAPES = {"entries": (entry(), "comment"), "places": (place(), "name"), "sharedSettings": (setting(), "value")}
LETTERS = {"updatedAt": "u", "deleted": "x", "running": "r"}
ALL_ROWS = {"1", "2", "3a", "3b", "3c", "4", "6", "7", "8", "9", "10", "11"}
RULES = ("top", "phone", "base", "beat")  # the model's rules of section 4.1 and 5.3 that decide() has: all of them
PHONES = {"A": 1, "B": 2, "C": 1}  # phone 1 has had two numbers


def small(record, text):
    """A record in the model's words. A setting has no deleted and only an entry has running."""
    return {"d": record[text], **{letter: record[name] for name, letter in LETTERS.items() if name in record}}


def big(template, words, text):
    """The model's record written back into a record of ours."""
    full = {name: words[letter] for name, letter in LETTERS.items() if letter in words}
    return {**template, text: words["d"], **full}


def random_record(R, table, versions):
    template, text = SHAPES[table]
    if versions and R.random() < 0.6:
        record = dict(R.choice(versions)["record"])
        changes = R.choice([0, 0, 1, 2])
    else:
        record = dict(template)
        changes = 4
    names = [text, *[name for name in LETTERS if name in template]]
    for name in R.sample(names, min(changes, len(names))):
        if name == text:
            record[name] = R.choice("abc")
        elif name == "updatedAt":
            record[name] = T0 + R.randint(0, 2)
        else:
            record[name] = int(R.random() < 0.3)
    return record


def compare(R, rows):
    """One random history: both decide() on each item; what the model adds is what gets stored."""
    table = R.choice(list(SHAPES))
    text = SHAPES[table][1]
    versions = []
    rev = 100
    for _ in range(R.randint(1, 12)):
        phone_no = R.choice(["A", "A", "B", "B", "C"])
        phone = PHONES[phone_no]
        record = random_record(R, table, versions)
        revs = [v["rev"] for v in versions]
        base = R.choice([None, R.randint(1, rev + 100), *revs, *revs])
        seq = R.randint(1, 4)
        offer = base is not None and R.random() < 0.25

        oracle_versions = [{**v, "rec": small(v["record"], text), "no": v["phone_no"], "name": v["phone"]}
                           for v in versions]
        oracle_item = {"rec": small(record, text), "base": base, "seq": seq, "offer": offer}
        # True: rule 3b of the text.
        expected = model.decide(oracle_item, oracle_versions, phone_no, True, RULES, phone)
        rows.add(expected["row"])
        got = decide(item(record, base, seq, offer, table), versions, phone_no, phone)

        add = expected["add"]
        wanted_add = add and {"record": big(record, add["rec"], text), "was": add["was"], "beat": add["beat"],
                              "dropped": add["dropped"]}
        wanted_lost = expected["lost"] and big(record, expected["lost"], text)
        history = (table, versions, record, base, seq, offer, phone_no, expected["row"])
        assert (got["outcome"], got["add"], got["lost"]) == (expected["outcome"], wanted_add, wanted_lost), history

        if add:
            rev += R.randint(1, 50)
            versions.append(version(rev, wanted_add["record"], phone_no, seq, base, add["was"], add["beat"],
                                    add["dropped"], phone))


def test_D_04_random_histories_decide_as_the_model_does(times):
    R = random.Random(232)
    rows = set()
    for _ in range(20_000 * times):
        compare(R, rows)
    assert rows == ALL_ROWS  # the histories reached every row
