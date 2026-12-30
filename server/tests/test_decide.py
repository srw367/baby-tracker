"""decide(), one named example for each row of section 4.1 and of the offer rule 5.3."""

from baby_server.decide import decide
from builders import T0, entry, item, place, setting, version


def rec(comment, **changes):
    return entry(comment=comment, **changes)


def run(record, versions, base=None, seq=1, offer=False, phone_no="A"):
    result = decide(item(record, base, seq, offer), versions, phone_no, 1)  # always sent by phone 1
    return result["outcome"], result["add"], result["lost"]


def added(record, was=None, beat=None, dropped=0):
    return {"record": record, "was": was, "beat": beat, "dropped": dropped}


def test_D_04_row_1_a_record_the_server_never_saw_is_stored():
    assert run(rec("new"), []) == ("stored", added(rec("new")), None)


def test_D_04_row_1_an_offer_the_server_never_saw_is_stored_with_its_age():
    assert run(rec("new"), [], base=500, offer=True) == ("stored", added(rec("new"), was=500), None)


def test_D_05_row_1_a_first_version_that_is_deleted_is_stored_deleted():
    assert run(rec("gone", deleted=1), []) == ("stored", added(rec("gone", deleted=1)), None)


def test_D_04_row_2_the_newest_version_again_adds_nothing():
    assert run(rec("a"), [version(100, rec("a"))], base=100) == ("same", None, None)


def test_D_04_row_2_rev_schema_version_and_key_order_are_ignored():
    sent = dict(reversed(list(rec("a", schemaVersion=3).items())))
    assert run({**sent, "rev": 7}, [version(100, rec("a"))])[0] == "same"


def test_D_04_row_2_true_is_not_the_number_1():
    stored = rec("a", details={"flag": 1})
    assert run(rec("a", details={"flag": True}), [version(100, stored)], base=100)[0] == "stored"


def test_D_04_row_2_an_offer_of_the_newest_version_adds_nothing():
    assert run(rec("a"), [version(100, rec("a"))], base=500, offer=True) == ("same", None, None)


def test_SYNC_07_row_4_a_repeat_after_the_other_phone_edited_is_not_listed():
    versions = [version(100, rec("a"), phone_no="A", seq=2), version(200, rec("b"), base=100)]
    assert run(rec("a"), versions, base=50, seq=2) == ("kept", None, None)


def test_D_04_row_4_an_older_edit_that_arrives_late_is_kept_and_listed():
    versions = [version(100, rec("start")), version(200, rec("second"), phone_no="A", seq=3, base=100)]
    assert run(rec("first"), versions, base=100, seq=2) == ("kept", None, rec("first"))


def test_SYNC_07_row_4_a_repeat_whose_values_were_taken_is_not_listed():
    # The stored version differs only because a deletion was added to it.
    versions = [version(100, rec("x", deleted=1)),
                version(200, rec("mine", deleted=1), phone_no="A", seq=2, base=100)]
    assert run(rec("mine"), versions, base=100, seq=2) == ("kept", None, None)


def test_SYNC_07_row_4_a_repeat_of_a_deletion_whose_values_were_dropped_is_listed_again():
    versions = [version(100, rec("now")),
                version(200, rec("now", deleted=1), phone_no="A", seq=2, base=50, dropped=1)]
    sent = rec("mine", deleted=1)
    assert run(sent, versions, base=50, seq=2) == ("kept", None, sent)


def test_D_05_row_4_a_deletion_wins_even_in_a_repeat():
    versions = [version(100, rec("start")), version(200, rec("second"), phone_no="A", seq=3, base=100)]
    sent = rec("first", deleted=1)
    assert run(sent, versions, base=100, seq=2) == ("merged", added(rec("second", deleted=1), dropped=1), sent)


def test_D_04_row_4_an_edit_number_used_before_the_base_is_not_a_repeat():
    versions = [version(100, rec("a"), phone_no="A", seq=5), version(200, rec("b"), base=100)]
    assert run(rec("new"), versions, base=200, seq=1) == ("stored", added(rec("new")), None)


def test_SYNC_07_row_4_with_no_base_any_earlier_rev_counts():
    versions = [version(100, rec("a"), phone_no="A", seq=1), version(200, rec("b"))]
    assert run(rec("a"), versions, base=None, seq=1) == ("kept", None, None)


def test_N_07_row_5_an_older_data_version_cannot_replace_a_newer_one():
    result = decide(item(rec("b", schemaVersion=3), base=100), [version(100, rec("a"))], "A", 1)
    assert result == {"outcome": "refused", "add": None, "lost": None, "code": "newer-stored"}


def test_D_04_row_6_an_edit_of_the_newest_version_is_stored():
    assert run(rec("new"), [version(100, rec("old"))], base=100) == ("stored", added(rec("new")), None)


def test_D_04_row_6_newer_versions_of_this_phone_alone_are_no_conflict():
    versions = [version(100, rec("old")), version(200, rec("a1"), phone_no="A", seq=2, base=100)]
    assert run(rec("a2"), versions, base=100, seq=3) == ("stored", added(rec("a2")), None)


def test_D_05_row_6_an_edit_of_a_deleted_entry_stays_deleted():
    outcome, add, _ = run(rec("new"), [version(100, rec("old", deleted=1))], base=100)
    assert (outcome, add) == ("stored", added(rec("new", deleted=1)))


def test_F_04_row_6_undo_of_stop_starts_the_timer_again():
    stopped = version(200, rec("", end=T0 + 60_000, endZone="America/New_York"), phone_no="A", seq=2, base=100)
    assert run(rec("", running=1), [stopped], base=200, seq=3) == ("stored", added(rec("", running=1)), None)


def test_SYNC_15_row_11_after_a_new_phone_number_the_old_edits_count_as_another_phones():
    versions = [version(100, rec("old")), version(200, rec("a1"), phone_no="A", seq=2, base=100)]
    result = run(rec("a2"), versions, base=100, seq=3, phone_no="A-new")
    assert result == ("stored", added(rec("a2"), beat=200), None)


def test_D_04_row_6_a_base_the_server_does_not_have_proves_nothing():
    # 500 is above every rev here: a rev the server lost, or one another server gave. Not an ordinary edit.
    versions = [version(100, rec("old")), version(200, rec("new"), base=100)]
    assert run(rec("mine"), versions, base=500) == ("stored", added(rec("mine"), beat=200), None)


def test_N_09_row_6_an_undo_of_stop_wins_over_this_phones_own_stop_after_the_other_phone_edited():
    # The reply to the Stop was lost, so the Undo still says base 100. The Stop already noted what it replaced.
    stopped = rec("", end=T0 + 60_000, endZone="America/New_York")
    versions = [version(100, rec("", running=1)), version(200, rec("theirs", running=1), base=100),
                version(300, stopped, phone_no="A", seq=2, base=100, beat=200)]
    result = run(rec("", running=1), versions, base=100, seq=3)
    assert result == ("stored", added(rec("", running=1)), None)


def test_D_05_row_6_this_phones_own_deletion_on_top_is_not_an_ordinary_edit():
    # The deleted version may hold the other phone's values, so what is replaced is noted (row 11).
    versions = [version(100, rec("old")), version(200, rec("theirs"), base=100),
                version(300, rec("theirs", deleted=1), phone_no="A", seq=2, base=100)]
    result = run(rec("mine"), versions, base=100, seq=3)
    assert result == ("stored", added(rec("mine", deleted=1), beat=300), None)


def test_N_09_row_9_after_a_new_phone_number_an_undo_is_still_a_real_edit():
    versions = [version(100, rec("old")), version(200, rec("typo"), phone_no="A", seq=2, base=100)]
    result = run(rec("old"), versions, base=100, seq=3, phone_no="A-new")
    assert result == ("stored", added(rec("old"), beat=200), None)


def test_D_05_row_8_after_a_new_phone_number_a_delete_of_the_old_values_is_a_real_edit():
    versions = [version(100, rec("old")), version(200, rec("typo"), phone_no="A", seq=2, base=100)]
    result = run(rec("old", deleted=1), versions, base=100, seq=3, phone_no="A-new")
    assert result == ("stored", added(rec("old", deleted=1), beat=200), None)


def test_D_04_row_7_two_histories_the_server_copy_stays_and_the_other_is_listed():
    assert run(rec("mine"), [version(100, rec("theirs"))]) == ("kept", None, rec("mine"))


def test_D_09_row_7_an_old_backup_the_server_has_seen_is_not_listed():
    versions = [version(100, rec("old")), version(200, rec("new"), base=100)]
    assert run(rec("old"), versions) == ("kept", None, None)


def test_D_05_row_7_a_deletion_with_unknown_values_is_taken_and_listed():
    sent = rec("mine", deleted=1)
    assert run(sent, [version(100, rec("theirs"))]) == ("merged", added(rec("theirs", deleted=1), dropped=1), sent)


def test_D_05_row_7_a_deletion_of_a_copy_the_server_had_is_not_listed():
    versions = [version(100, rec("old")), version(200, rec("new"), base=100)]
    result = run(rec("old", deleted=1, updatedAt=T0 + 5), versions)
    assert result == ("merged", added(rec("new", deleted=1)), None)


def test_SYNC_04_row_8_a_deletion_of_the_old_values_keeps_the_new_ones():
    versions = [version(100, rec("old")), version(200, rec("new"), base=100)]
    result = run(rec("old", deleted=1, updatedAt=T0 + 5), versions, base=100)
    assert result == ("merged", added(rec("new", deleted=1)), None)


def test_SYNC_04_row_11_a_deletion_that_also_changed_values_takes_them():
    versions = [version(100, rec("old")), version(200, rec("new"), base=100)]
    result = run(rec("mine", deleted=1), versions, base=100)
    assert result == ("stored", added(rec("mine", deleted=1), beat=200), None)


def test_SYNC_03_row_9_an_unchanged_copy_does_not_replace_an_edit():
    versions = [version(100, rec("old")), version(200, rec("new"), base=100)]
    assert run(rec("old", updatedAt=T0 + 9), versions, base=100) == ("kept", None, None)


def test_N_09_row_11_an_undo_after_a_lost_reply_is_a_real_edit():
    versions = [version(100, rec("old")),
                version(200, rec("typo"), phone_no="A", seq=2, base=100),
                version(300, rec("theirs"), base=100)]
    assert run(rec("old"), versions, base=100, seq=3) == ("stored", added(rec("old"), beat=300), None)


def test_D_04_row_11_a_base_the_server_does_not_have_is_a_change():
    versions = [version(100, rec("old")), version(200, rec("new"), base=100)]
    assert run(rec("old"), versions, base=99) == ("stored", added(rec("old"), beat=200), None)


def test_F_04_row_10_an_old_running_copy_does_not_restart_a_stopped_timer():
    stopped = rec("", end=T0 + 60_000, endZone="America/New_York")
    versions = [version(100, rec("", running=1)), version(200, stopped, base=100)]
    sent = rec("still going", running=1)
    assert run(sent, versions, base=100) == ("kept", None, sent)


def test_F_04_row_11_two_edits_of_a_running_timer_are_an_ordinary_conflict():
    versions = [version(100, rec("", running=1)), version(200, rec("theirs", running=1), base=100)]
    result = run(rec("mine", running=1), versions, base=100)
    assert result == ("stored", added(rec("mine", running=1), beat=200), None)


def test_SYNC_03_row_11_both_changed_it_and_the_later_arrival_wins():
    versions = [version(100, rec("old")), version(200, rec("first"), base=100)]
    assert run(rec("later"), versions, base=100) == ("stored", added(rec("later"), beat=200), None)


def test_SYNC_06_row_11_a_phone_clock_does_not_decide():
    fast = rec("fast clock", updatedAt=T0 + 600_000)
    versions = [version(100, rec("old")), version(200, fast, base=100)]
    assert run(rec("right clock"), versions, base=100)[0] == "stored"


def test_D_04_row_11_a_setting_without_deleted_or_running_follows_the_same_table():
    versions = [version(100, setting()), version(200, setting(value="Europe/London"), base=100)]
    result = run(setting(value="Asia/Tokyo"), versions, base=100)
    assert result == ("stored", added(setting(value="Asia/Tokyo"), beat=200), None)


def test_D_05_row_11_a_removed_place_stays_removed():
    versions = [version(100, place()), version(200, place(deleted=1), base=100)]
    result = run(place(name="Big park"), versions, base=100)
    assert result == ("stored", added(place(name="Big park", deleted=1), beat=200), None)


def test_BKP_02_offer_3a_a_newer_copy_than_the_servers_is_stored():
    result = run(rec("phone"), [version(100, rec("restored"))], base=500, offer=True)
    assert result == ("stored", added(rec("phone"), was=500, beat=100), None)


def test_SYNC_17_offer_3a_the_age_is_was_where_there_is_one():
    # Offered earlier: a high rev now, but an old age. It is this phone's own, and still no "repeat".
    offered = version(1000, rec("first offer"), phone_no="A", seq=5, base=50, was=50)
    result = run(rec("newer"), [offered], base=60, seq=1, offer=True)
    assert result == ("stored", added(rec("newer"), was=60, beat=1000), None)


def test_SYNC_17_offer_3b_an_equal_age_is_not_newer():
    offered = version(1000, rec("first offer"), was=500)
    assert run(rec("phone"), [offered], base=500, offer=True) == ("kept", None, rec("phone"))


def test_BKP_02_offer_3b_a_copy_the_server_never_had_is_listed():
    result = run(rec("phone"), [version(100, rec("server"))], base=50, offer=True)
    assert result == ("kept", None, rec("phone"))


def test_BKP_02_offer_3c_an_older_copy_the_server_has_is_dropped_quietly():
    versions = [version(100, rec("old")), version(200, rec("new"), base=100)]
    assert run(rec("old"), versions, base=100, offer=True) == ("kept", None, None)


def test_D_05_offer_3b_an_offered_deletion_always_wins():
    sent = rec("phone", deleted=1)
    result = run(sent, [version(100, rec("server"))], base=50, offer=True)
    assert result == ("merged", added(rec("server", deleted=1), dropped=1), sent)


def test_D_05_offer_3a_a_newer_offered_copy_never_brings_a_deleted_entry_back():
    result = run(rec("phone"), [version(100, rec("x", deleted=1))], base=500, offer=True)
    assert result == ("stored", added(rec("phone", deleted=1), was=500, beat=100), None)


def test_D_05_offer_an_unread_deletion_with_base_1_only_deletes():
    # The app sends the deletion of a row it can't read as an offer with base 1 (section 3.2): no values are taken.
    sent = rec("unreadable", deleted=1, details="?")
    for was in (None, 1):
        result = run(sent, [version(100, rec("server"), was=was)], base=1, offer=True)
        assert result == ("merged", added(rec("server", deleted=1), dropped=1), sent)


def test_D_09_row_4_a_repeat_of_a_stored_edit_number_with_values_no_version_has_is_listed():
    versions = [version(100, rec("start")), version(200, rec("second"), phone_no="A", seq=2, base=100)]
    assert run(rec("third"), versions, base=100, seq=2) == ("kept", None, rec("third"))
