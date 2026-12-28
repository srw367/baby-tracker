# Design: the same event logged on both phones (D-12, #184)

Status: proposed, 2026-12-28. Nothing here is built yet. D-12 belongs to Phase 2; one small
part should go into storage version 4 before that is released (§5.3).

ADRs: [0058](../decisions/0058-when-two-entries-look-like-one-event.md) (the rule),
[0059](../decisions/0059-the-same-one-of-a-pair-always-stays.md) (removing),
[0060](../decisions/0060-keep-both-is-a-shared-setting-per-pair.md) (keeping both),
[0061](../decisions/0061-look-alike-flags-worked-out-on-read.md) (flags and screen).

All examples are made up.

## 1. Overview

```
import committed ─┐
sync pull ────────┴─> entries table ──read──> lookAlikes()          nothing stored
                                                  │ pairs
              Home line · Timeline rows · import result · Settings row
                                                  │ tap
                                         "Logged twice?" screen
                             Keep both │                    │ Keep only one
                  sharedSettings       │                    │ the record with the higher id is
                  notSame:<a>:<b>      ▼                    ▼ soft-deleted; Undo for 8 s
```

The app only ever shows pairs. Entries change through a parent's tap alone.

D-12 can be met as worded. No change to a requirement is proposed.

## 2. When two entries look like one event [D-12, D-03, D-10]

### 2.1 Both entries

- are valid, not deleted and **not running**;
- have the same kind (breast and bottle count as two kinds);
- have a different `createdBy`;
- have no "keep both" answer (§5.3);
- fit the row of their kind in §2.2.

Times are compared as UTC, so zone changes, daylight saving and midnight don't matter.

### 2.2 Per kind

| Kind | Time | Details that must fit | Not compared | Why |
| --- | --- | --- | --- | --- |
| Diaper | 10 min | Same type, or one is "both" | | Catch up's window. Wet and dirty can be two changes |
| Bottle | 10 min | Same milk | Amount | Breast milk, then a formula top-up is common. Amounts are often estimates |
| Breast feed | overlap | | Sides | A baby has one feed at a time |
| Sleep | overlap | | Nap or night, rating, minutes to settle | As above |
| Solids | 30 min | Same food (`foodKey`) | Amount, liking, reaction | One meal has several foods, one entry each. A meal takes a while |
| Medicine | 60 min | Same name (`medicineLabelKey`) | Dose, link | §2.4 |
| Temperature | 30 min | Same reading (within 0.06 °F); methods equal, or one not set | | Another number is another reading |
| Growth | 12 h | Every measure both have is equal (0.03 lb, 0.2 in), and they share at least one | | Often logged later that day. The margins only cover rounding between units |
| Outing | overlap | Same type | | A walk during a day out is real |

- **10, 30, 60 min, 12 h:** the starts differ by at most this, limit included.
- **Overlap:** the shared time is at least half of the shorter entry. A timer ending at 3:20:40
  and a feed typed from 3:20 share 40 seconds and are not a pair.
- Medicine compares names, because each phone gives an added product its own id.
- Place and comment never count. They are shown.

Shared with Catch up: the 10-minute constant moves from `catch-up-vm.ts` to
`domain/same-event.ts` and both use it. Catch up keeps its wider rule (any overlap, any
details, same phone too). It asks before saving, where one extra tap settles it.

### 2.3 Several look-alikes

Each entry is in **one shown pair at a time**, with its nearest look-alike: pairs are sorted by
the difference between their starts, then by ids, and taken in that order while both entries are
free. This gives the same pairs on both phones.

- **Three alike** (a, b, c): the nearest two are shown. After one is removed or both are kept,
  the next pair comes up.
- **Two real diapers on one phone, 8 minutes apart, and one on the other:** one question, not
  two. A second one only follows a "keep both".
- **One long sleep on one phone, three pieces on the other:** up to three questions, one after
  the other. The Timeline already says "Overlaps another sleep" for these.
- **Running timers** wait until they are stopped, because their end still moves. Two running
  timers show as two cards on Home. What sync does with them is for the sync design.

### 2.4 False alarms and misses

| | Costs |
| --- | --- |
| False alarm | One "Keep both", once, for both phones. Too many teach a parent to tap without reading |
| Miss | The event counts twice, as today. A parent can still delete one |

So the rule leans towards missing, except for medicine. There a pair matters most: it may be
one dose logged twice, or both parents may have given one. 60 minutes allows for a dose logged
late and from memory. The app gives no reason for the window and never mentions intervals or
limits.

A night on two phones:

| Phone A | Phone B | Flag |
| --- | --- | --- |
| 1:00–1:20 breast | 1:22 bottle, 2 oz formula | no, two kinds |
| 1:40–1:50 breast | 2:05–2:15 breast | no overlap |
| 2:20 wet | 2:23 wet | **yes** |
| 4:00–4:25 breast (timer) | 4:05–4:20 breast (typed) | **yes** |

Known misses: one medicine under two names, a food spelled two ways, one phone says wet and the
other dirty, and a phone clock that is off by more than the window.

### 2.5 "Different phones"

`createdBy` decides. Every valid entry has it, and import and sync keep it.

- **After a reinstall** the phone has a new id. An event logged before and again after it can be
  flagged. That is rare and harmless.
- **Safari and the installed app** on one iPhone store data separately, so they count as two
  phones.
- **An unknown id** is just another phone and shows as "Other phone".
- **The same event logged twice on one phone** isn't flagged. Catch up warns there.

## 3. Where a parent sees it [D-12, S-13, F-11, D-09, N-01]

| Place | What | Entries read |
| --- | --- | --- |
| **Home** | One button, 60 px, only while there are pairs. Medicine among them: near the top, right after the medicine and temperature tiles, `Medicine: one dose or two?`. Otherwise below Catch up: `2 events may be logged twice`. Second line in both: `Totals may count both.` | Last 7 days |
| **Timeline** | `May be logged twice` on both rows (instead of "Overlaps another sleep"), and a 60 px **Check** button below each | The day shown, plus 36 h before and 12 h after |
| **Import, "done"** | `3 events may be logged twice. Nothing was removed.` with **Check** and Done | All, after the import has been saved |
| **Settings, Data** | `Events that may be logged twice` opens the screen | All, when opened |

- For medicine the Timeline row says `One dose or two?`, never "logged twice".
- After a sync nothing pops up. Home and the Timeline read live and show it.
- On Home it comes with the same read as the totals, so it never appears late after opening. A
  pair that arrives while Home is open moves the buttons once, as a new timer card does.
- Phase 4 charts count both until a pair is settled, as Home does. The 7-day line covers recent
  days.

## 4. The screen "Logged twice?" [D-12, F-21, N-01, N-09]

Routes: `#/twice` goes through all pairs, medicine first, then newest first. `#/twice/<id>`
shows the pair of that entry and then returns to the Timeline.

```
 Back               Logged twice?              1 of 3
 These were logged on different phones, 3 min apart.
 Totals may count both until you choose.

 1   2:20 AM   Wet diaper
               This phone
 2   2:23 AM   Wet + dirty diaper
               Other phone · "rash cream"

 [ Keep only 1 · 2:20 AM ]
 [ Keep only 2 · 2:23 AM ]
 [ Keep both             ]
```

- The cards use the Timeline's row text (`rowVm`): title, details, place, parent, local time,
  comment. A date shows when the entry isn't on the first one's day. For overlapping entries the
  first line ends in "and overlap".
- Buttons are at the bottom, full width, at least 60 px. None is highlighted, so the app
  doesn't seem to recommend one.
- **Double taps.** The buttons are new elements for every pair and carry no `data-same`, so
  ADR 0050 ignores the later taps of a burst.
- **After a choice** the next pair shows, with a toast and Undo for 8 s: `1 entry removed.` or
  `Both kept.` After the last one: `Nothing left to check.` and Done.
- **Changed meanwhile:** nothing is written. `These entries changed. Look again.` and the
  current values show, or the next pair if this one is settled.
- **A write that fails:** `Couldn't save. Nothing was changed.`, and the pair stays.

### 4.1 Medicine

```
 Tylenol was logged on both phones, 12 min apart.
 Is this one dose or two?

 1   3:02 AM   Meds · Tylenol · 2.5 mL     This phone
 2   3:14 AM   Meds · Tylenol · 2.5 mL     Other phone

 [ One dose: keep only 1 · 3:02 AM ]
 [ One dose: keep only 2 · 3:14 AM ]
 [ Two doses: keep both            ]
```

- The buttons take no press for 800 ms after a pair comes up (`waitToBeRead`), so quick taps
  through diapers can't settle a dose.
- "One dose" asks once more, in the place of the buttons:
  `Remove this entry? Tylenol · 2.5 mL · 3:14 AM · Other phone` with **Remove entry** and
  **Back**. "Two doses" doesn't ask: it removes nothing and has Undo.
- Facts only. No text says "duplicate", "too much", "too soon" or "safe", and none mentions a
  dose limit or interval.

## 5. Settling [D-04, D-05, D-09, N-07, N-09]

### 5.1 Keep only one

**The record with the lower id always stays**, on both phones (ADR 0059). The parent's choice
decides which details it has.

```
keepOne({ a, b, keep })                             a.id < b.id, as shown, each with localSeq and rev
  one rw transaction:
    read a and b; missing, deleted, running, or localSeq/rev not as shown → ConflictError 'entry-changed'
    keep = b:  a takes b's start, end, zones, location, comment and details; validate; localSeq + 1, dirty
               (id, createdBy, createdAt and rev of a stay)
    b.deleted = 1; localSeq + 1, dirty
    undo slot: both records as they were, and their localSeq after this write
```

- A copied dose keeps `doseHistoryConfirmed` only under the existing rule (same medicine, name
  and dose), so it is never offered as a prefill unseen.
- **Undo** puts both back in one transaction, or refuses as today when one of them has changed.
- **Ordinary Delete.** `softDelete(id)` checks for an open pair in its transaction. If the
  entry is the lower one, it does `keepOne` with the other's details. The parent sees what they
  expect: the deleted entry is gone and the other is there. One change in the repository covers
  every edit screen.

### 5.2 Two parents, two choices

| Parent A | Parent B | After sync |
| --- | --- | --- |
| Keeps a | Keeps a | a |
| Keeps a's details | Keeps b's details | One entry. Its details: the later write (D-04) |
| Keeps both | Removes one | One entry. The deletion stands (D-05); the "keep both" record does nothing |
| Removes one | Edits the removed one | One entry; a deleted entry doesn't come back (SYNC-04) |
| Three alike, different pairs | | The lowest id is never removed, so at least one stays |

**Not covered:** B deletes an entry before their phone has received its twin, while A removes
the twin. Both are gone, each by a parent's own tap. With sync that takes the same few seconds
on both phones.

**Backups.** A removal is a normal tombstone, so today's import rules hold (export-import.md
§6): an older backup can't bring the entry back, and a newer one deletes it on the other phone
after the usual warning. Before sync, if both phones already hold a and A copied b's details
into it, B keeps its own version of a, as with every edit today.

### 5.3 Keep both, and the storage version

A shared setting per pair (ADR 0060):

```ts
// key: `notSame:${lowerId}:${higherId}`   value: true | null (null = undone)
```

- It is a normal setting: `rev`, `dirty`, `localSeq`, in the JSON backup, not in the CSV. It
  syncs without any code of its own.
- Undo of "Keep both" writes `null`.
- **Edited later:** the answer stays. It says these are two events, whatever their times.
- **Deleted later:** there is no pair any more. An Undo of that delete brings the entry back and
  the answer still holds.

**This needs a storage version.** A build that doesn't know the key refuses a backup holding
it. Version 4 isn't released, so the key should be reserved there now, as `baby` is:

| Reserved in version 4 | |
| --- | --- |
| `validateSharedSetting` | The key with two different ids, lower first; value `true` or `null` |
| Settings limits in the file and on the phone | 5,000 instead of 1,000 |
| Migration | none: no old data |

If version 4 goes out without this, the key needs version 5, with a second upgrade on both
phones and all conditions of data-model-and-storage.md §7.4.5 rule 7. Nothing else in this
design needs a storage change.

### 5.4 Linked temperature [F-21]

A medicine entry may point to the reading that is removed. The medicine entry isn't touched: a
silent write to it could overwrite a dose corrected on the other phone.

Instead, `linkedReading(id)` follows the link: when the reading is deleted, it looks for a live
temperature that fits §2.2. That one has the same value by the rule, so the medicine screen
goes on showing the right reading, at most 30 minutes apart in time. If none fits, it says
"Linked reading unavailable", as today. The CSV keeps the old id.

Removing one of two **medicine** entries keeps the link of the one that was picked.

## 6. Code [N-04, N-08, N-10]

| File | Change |
| --- | --- |
| `src/domain/same-event.ts` (new, pure) | `looksAlike(x, y)`, `findPairs(entries, kept)`, `DUPLICATE_WINDOW_MS` |
| `src/repo/entries.ts` | `lookAlikes(range?)`, `keepOne`, `keepBoth(pair, value)`, the Delete rule, `linkedReading`; the undo slot can hold a second record |
| `src/ui/view/twice-vm.ts`, `src/ui/screens/twice.ts` (new) | Texts and screen |
| `home.ts`, `timeline.ts` and its view model, `import.ts`, `settings.ts`, `router.ts`, `log-care.ts` | The entry points of §3, the route, the link |
| `src/ui/view/catch-up-vm.ts` | Imports the constant |

```ts
interface Shown { entry: Entry; localSeq: number }
interface Pair { a: Shown; b: Shown }                       // a.id < b.id
lookAlikes(range?: { from: UtcMs; to: UtcMs }): Promise<Pair[]>;
```

**Finding pairs.** Sort by start within each kind. Compare each entry with those after it until
the start is past its window or its end. Only entries of a pair found this way are validated in
full, which is the slow part. A damaged entry is skipped and never throws.

**Cost.** Home reads about 300 entries more, the Timeline about 100. Both use the `start` index.
A full scan runs only after an import or from Settings: one read and one pass over the history,
after the screen has painted. The target is 2 s for 15,000 entries on a phone, to be measured.
The screen keeps the list it found and re-reads only the pair it shows. At the end it looks once
more, for pairs that came up through a "keep both".

**Size.** About 3.5 kB gzip: rule 0.6, repository 0.9, screen and texts 1.4, entry points 0.6.
This is an estimate from similar files, not a measurement. The version 4 branch has under 1 kB
left of 125 kB, so the feature needs a larger budget. The reserved key (about 0.1 kB) fits.

**Privacy** [P-01, P-09]. No network, no new dependency. A `notSame` record holds two random
ids. Medicine names, foods, places and comments are text nodes in `<bdi>`.

## 7. What can be built when

| Part | Needs |
| --- | --- |
| Reserve the key and raise the limits (§5.3) | **Before version 4 is released** |
| Everything else in this design | Version 4. No server: it already works for an import |
| Undo of a synced removal, two running timers | The sync design |

By plan, the feature is built in Phase 2. Because it doesn't need the server, it can be the
first task there and be tested with imports.

**For the sync design:**

1. Undo of a removal must work although the entry has a `rev`; today `undoLast` refuses that.
2. A tombstone wins over a concurrent edit (SYNC-04), except an Undo by the parent who deleted.
3. Both writes of `keepOne` go in one push.
4. A pull calls `forgetUndo()` (ADR 0028). Undo of "Keep both" isn't in that slot and still
   works.
5. Two timers of one kind can be running after a sync.

**Other documents to update when it is built:** data-model-and-storage.md §2.5, §5.1, §6.2;
export-import.md §5.3, §5.5, §8.2; outings-and-growth.md §2.1 (the reserved key); timeline.md;
the D-12 row of vv-plan.md.

## 8. Tests

V = Vitest, P = Playwright, M = on the phones. The test-engineer may renumber cases that
collide with another branch.

### 8.1 The rule

| ID | Level | Case |
| --- | --- | --- |
| D-12.1 | V | Each kind of §2.2: at the limit a pair, 1 ms over it not. Overlap of exactly half the shorter a pair, just under not; 40 s at the edge not |
| D-12.2 | V | Details: wet and both yes, wet and dirty no; other milk no, other amount yes; other food no, other case or spacing yes; nap and night yes; outing and walk no |
| D-12.3 | V | Medicine: same name with two product ids yes, another dose yes, another name no |
| D-12.4 | V | Temperature: 38.5 °C and 101.3 °F yes, 101.1 and 101.3 °F no, ear and rectal no, ear and none yes. Growth: weight and the same weight with a height yes; weight only and height only no; 5.67 kg and 12.5 lb yes |
| D-12.5 | V | Same `createdBy`, deleted, running or damaged: never a pair, never a throw. A running sleep pairs once it is stopped |
| D-12.6 | V | Across midnight, two zones, and both daylight-saving nights: compared by UTC |
| D-12.7 | V | Three alike, two on one phone and one on the other, one sleep against three pieces: one pair per entry, the nearest, whatever the input order. The next one follows after keeping or removing |
| D-12.8 | V | The night of §2.4 gives exactly its two pairs |
| D-12.9 | V | 15,000 entries with 200 pairs: all found, and the number of comparisons stays close to linear |
| F-22.70 | V | Catch up's warnings are unchanged with the shared constant |

### 8.2 Settling

| ID | Level | Case |
| --- | --- | --- |
| D-12.20 | V | `keepOne`, a's details: only b changes, to a tombstone; a is byte-equal |
| D-12.21 | V | `keepOne`, b's details, for each kind: a has b's times, zones, place, comment and details, and keeps `id`, `createdBy`, `createdAt`, `rev`; b is a tombstone |
| D-12.22 | V | One Undo restores both records, also after a copy. Refused, with nothing changed, when either changed since |
| D-12.23 | V | Refused with nothing written when a or b was edited, deleted, started running or got another `rev` since it was shown. An error between the two writes leaves both as they were |
| D-12.24 | V | Two databases with the same pair, every combination of choices and of ordinary Delete, then each other's changes in both orders: at least one entry is live, and both databases agree on which |
| D-12.25 | V | The same with three alike and different pairs settled |
| D-12.26 | V | Delete of the lower entry of an open pair leaves the other's details; of the higher one, or after "keep both", it is an ordinary delete |
| D-12.27 | V | Keep both: no pair any more, also after an edit of either and after delete and Undo; Undo brings the pair back |
| D-12.28 | V | An older backup doesn't bring the removed entry back; a newer one removes it on the other phone; a second import changes nothing |
| D-12.29 | V | JSON round trip keeps "keep both"; the CSV has no trace of it. A phone's own `null` isn't overwritten by a file's `true` |
| D-12.30 | V | A copied dose isn't offered as a prefill until it is confirmed |
| F-21.60 | V | A link to a removed reading shows its twin; after the twin's value is edited, "unavailable". The medicine entry is byte-equal throughout |

### 8.3 Version 4

| ID | Level | Case |
| --- | --- | --- |
| N-07.120 | V | `notSame` accepts two different ids, lower first, with `true` or `null`. Refused: equal ids, wrong order, a bad id, `false`, text, an object |
| N-10.10 | V | 5,000 settings import; 5,001 are refused. With 1,200 kept pairs a medicine can still be added |

### 8.4 Screens

| ID | Level | Case |
| --- | --- | --- |
| D-12.40 | P | Import a backup with one event also logged here: the result names it, both entries are still there. Keep both, reload, import again: not flagged |
| D-12.41 | P | The same with Keep only 2: one row is left with its details; Undo brings both back |
| D-12.42 | P | Home: nothing without pairs; a diaper pair shows below Catch up, a medicine pair above the night card, also when it is over 24 h old and the tiles are hidden; "Totals may count both."; both go once settled. A pair 8 days old isn't there |
| D-12.43 | P | Timeline: both rows say it, also when the twin is on the day before; Check opens that pair and returns to the same day |
| D-12.44 | P | Medicine comes first and says one dose or two; no press counts for 800 ms; removing asks again with name, dose, time and phone; Back removes nothing |
| D-12.45 | P | A double tap on Keep both settles one pair, not the next |
| D-12.46 | P | The pair is edited in another tab while shown: nothing is written, the new values show |
| D-12.47 | V | No text of the feature contains "duplicate", "too much", "too soon", "safe" or "overdose" |
| D-12.48 | P | At 320, 375 and 390 px all buttons are at least 60 px tall; light and dark; a long medicine name wraps |
| P-09.S40 | P | A food, place, medicine name and comment holding HTML show as text; the console stays empty |

### 8.5 With sync, and on the phones

| ID | Level | Case |
| --- | --- | --- |
| D-12.60 | P | Two clients and the server: both offline, the same event on each, reconnect: both show the pair. Settled on one, it is gone on the other |
| D-12.61 | P | Both settle it differently while offline, reconnect in both orders: the same single entry on both |
| D-12.62 | P | Undo of a removal that was already synced: both entries are back on both phones |
| D-12.M1 | M | One-handed at night: find a pair from Home, settle it, undo it |
| D-12.M2 | M | Import with a made-up history of 15,000 entries: time until the pairs show, on both phones; Home still opens within 2 s |
| D-12.M3 | M | After two weeks of real use: how many pairs were kept, and how many removed |

## 9. Requirement trace

| Requirement | Where |
| --- | --- |
| D-12 | All; the rule §2, showing §3 and §4, choosing §5 |
| D-01, D-03 | §2.5, §5.1: normal local writes, `createdBy` |
| D-04, D-05 | §5.1, §5.2; D-12.20 to .28, .61 |
| D-09 | §3, §5.2, §5.3; D-12.28, .29, .40 |
| D-10, D-11 | §2.1, §4; D-12.6 |
| F-07, N-09 | §4, §5.1; D-12.22, .26, .27 |
| F-09 | §4, ADR 0059: the entry that stays keeps its own parent |
| F-21 | §4.1, §5.4; D-12.44, F-21.60 |
| F-22 | §2.2; F-22.70 |
| S-13 | §3: totals may count both, and Home says so |
| N-01, N-04, N-10 | §4, §6; D-12.9, .48, .M2, N-10.10 |
| N-07 | §5.3; N-07.120 |
| P-01, P-09 | §6; P-09.S40 |

## 10. Open questions for the PO

1. **Reserve "keep both" in the unreleased version now?** Recommended: yes. It avoids a second
   slow update on both phones later.
2. **App size limit from 125 to 130 kB** when this is built? Recommended: yes. Opening time
   stays under the 2 s of N-04, which D-12.M2 checks.
3. **Whose name shows after one of two is removed?** It can be the other parent's than on the
   entry that was picked. Recommended: accept it, since both logged the event.
4. **One hour for medicine.** The same medicine logged on both phones within an hour is asked
   about. Recommended: yes, and look at it again after two weeks of use.
