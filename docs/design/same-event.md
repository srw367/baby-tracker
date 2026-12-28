# Design: the same event logged on both phones (D-12, #184)

Status: proposed, 2026-12-28, second version after the security review. Nothing here is built.
D-12 belongs to Phase 2. One small part must be in the **first version 4 build that goes on any
phone, the parents' trial included** (§6).

ADRs: [0058](../decisions/0058-when-two-entries-look-like-one-event.md) (the rule),
[0059](../decisions/0059-removing-one-of-a-pair-is-a-plain-delete.md) (removing and bringing back),
[0060](../decisions/0060-keep-both-is-a-shared-setting-per-pair.md) (what is stored),
[0061](../decisions/0061-look-alike-flags-worked-out-on-read.md) (flags and screen).

All examples are made up.

## 1. Overview

```
import committed ─┐
sync pull ────────┴─> entries, deleted ones too ──read──> findQuestions()
                                                              │
                        "Logged twice?" (both live)  ─────────┼───── "Deleted" (both deleted, or the
                                 │                            │       parents answered differently)
                 Keep only one   │   Keep both                │ Bring back   │  Leave deleted
                 ────────────────┼─────────────               │ ─────────────┼───────────────
                 other entry:    │   pair:two = true          │ a copy under │  pair:gone = true
                 deleted = 1     │                            │ a new id     │
                 pair:one = true │                            │ pair:gone    │
```

- **Keep only one** soft-deletes the other entry. The entry that stays isn't touched.
- An ordinary **Delete** works as it does today and knows nothing about pairs.
- No value ever moves from one entry to another.
- If both entries of an event end up deleted, the app **notices and asks**.

D-12 can be met as worded. No change to a requirement is proposed.

**The rule this design keeps:** no real event disappears without a parent being told, and no
rejected dose survives as the kept one. §5.4 shows why it holds, §5.5 where it doesn't.

## 2. When two entries look like one event [D-12, D-03, D-10]

### 2.1 `looksAlike(x, y)`

Both are valid and **not running**, have the same kind (breast and bottle count as two kinds),
and fit the row below. Times are compared as UTC, so zone changes, daylight saving and midnight
don't matter. `deleted` isn't part of it, because a deleted entry keeps all its values (D-05).

| Kind | Time | Details that must fit | Not compared | Why |
| --- | --- | --- | --- | --- |
| Diaper | 10 min | Same type, or one is "both" | | Catch up's window. Wet and dirty can be two changes |
| Bottle | 10 min | Same milk | Amount | Breast milk, then a formula top-up is common. Amounts are often estimates |
| Breast feed | overlap | | Sides | A baby has one feed at a time |
| Sleep | overlap | | Nap or night, rating, minutes to settle | As above |
| Solids | 30 min | Same food (`foodKey`) | Amount, liking, reaction | One meal has several foods, one entry each |
| Medicine | 60 min | Same name (`medicineLabelKey`) | Dose, link | §2.4 |
| Temperature | 30 min | Same reading (within 0.06 °F); methods equal, or one not set | | Another number is another reading |
| Growth | 12 h | Every measure both have is equal (0.03 lb, 0.2 in), and they share at least one | | Often logged later that day |
| Outing | overlap | Same type | | A walk during a day out is real |

- **10, 30, 60 min, 12 h:** the starts differ by at most this, limit included.
- **Overlap:** the shared time is at least half of the shorter entry.
- Medicine compares names, because each phone gives an added product its own id.
- Place and comment never count. They are shown.

Catch up takes the 10-minute constant from the same file and keeps its own wider rule (F-22).

### 2.2 The two questions

"Different phones" means a different `createdBy`. The `pair:` records are in §5.1.

**Logged twice?** x and y are live, look alike, come from different phones, and

- have no `pair:two` record;
- neither is **already matched** with the other's phone (§2.3).

**Deleted** has two cases:

1. **Both gone.** x and y are deleted, look alike, come from different phones, and neither has a
   `pair:gone` record. It isn't asked when a live entry z looks like both and has a `pair:one`
   record with x or y: a parent has said that z is this event.
2. **Answered differently.** x is deleted, y is live, the pair has both `pair:two` and
   `pair:one`, and x has no `pair:gone`. One parent kept both, the other removed x. One phone
   can't write both records, because a pair is never asked about again after an answer.

Each entry is in **one shown pair at a time**: pairs are sorted by the difference between their
starts, then by ids, and taken in that order while both entries are free. Both phones get the
same pairs.

### 2.3 No second question after a removal

One phone logs an event once. So once b has replaced an entry of phone A (`pair:one`, that entry
is deleted), b isn't compared with other entries of phone A any more. This holds for the kinds
with a time window. Overlapping kinds still ask, because a baby can't sleep or feed twice at
once.

Two real diapers on A (a1 2:20, a2 2:28) and one of them also on B (b 2:21):

| Choice | Left | Next question |
| --- | --- | --- |
| Keep a1 | a1, a2 | none |
| Keep b | b, a2 | none: b is matched with A |
| Keep both | a1, a2, b | b and a2, since b wasn't a1 |

The count is also right if the app paired b with the wrong one of the two.

### 2.4 False alarms and misses

A false alarm costs one "Keep both", for both phones. A miss counts twice, as today. So the rule
leans towards missing, except for medicine, where a pair may be one dose logged twice or two
doses given. 60 minutes allows for a dose logged late and from memory. The app gives no reason
for the window and never mentions intervals or limits.

| Phone A | Phone B | Flag |
| --- | --- | --- |
| 1:00–1:20 breast | 1:22 bottle, 2 oz formula | no, two kinds |
| 1:40–1:50 breast | 2:05–2:15 breast | no overlap |
| 2:20 wet | 2:23 wet | **yes** |
| 4:00–4:25 breast (timer) | 4:05–4:20 breast (typed) | **yes** |

Known misses: one medicine under two names, a food spelled two ways, wet on one phone and dirty
on the other, a phone clock that is off by more than the window, and an event logged twice on
one phone (Catch up warns there).

After a reinstall the phone has a new id, and Safari and the installed app on one iPhone store
data separately. Both count as another phone. That can cause a false alarm and nothing worse.

Two running timers show as two cards on Home; they are compared once stopped.

## 3. Where a parent sees it [D-12, S-13, F-11, D-09, N-01]

| Place | Logged twice? | Deleted | Entries read |
| --- | --- | --- | --- |
| **Home**, one 60 px button, only while there is a question | `2 events may be logged twice`, second line `Totals may count both.` | `1 deleted event to check` | Last 7 days |
| **Home, medicine:** near the top, after the medicine and temperature tiles | `Medicine: one dose or two?` | `Medicine: deleted entry to check` | Same read |
| **Timeline** | `May be logged twice` (medicine: `One dose or two?`) on both rows and a 60 px **Check** button | not shown | The day, plus 36 h before and 12 h after |
| **Import, "done"** | `3 events may be logged twice. Nothing was removed.` | `1 deleted event to check.` | All |
| **Settings, Data:** `Events to check` | listed | listed | All |

- With both sorts, Home says `3 events to check`.
- **How long:** Home asks until a parent answers or the entry is 7 days old. After that the
  question stays in Settings, without an end. Import looks at everything.
- After a sync nothing pops up. Home and the Timeline read live.

## 4. The screen [D-12, F-21, N-01, N-09]

Routes: `#/twice` goes through all questions, medicine first, then newest first. `#/twice/<id>`
shows the one with that entry and returns to the Timeline.

```
 Back               Logged twice?              1 of 3      Back                 Deleted                 2 of 3
 These were logged on different phones, 3 min apart.       These looked like one event, 3 min apart.
 Totals may count both until you choose.                   Both entries are deleted.

 1   2:20 AM   Wet diaper                                  1   2:20 AM   Wet diaper
               This phone                                                This phone
 2   2:23 AM   Wet + dirty diaper                          2   2:23 AM   Wet + dirty diaper
               Other phone · "rash cream"                                Other phone · "rash cream"
                                                           Also logged then: 2:28 AM Wet diaper
 [ Keep only 1 · 2:20 AM ]                                 [ Bring back 1 · 2:20 AM ]
 [ Keep only 2 · 2:23 AM ]                                 [ Bring back 2 · 2:23 AM ]
 [ Keep both             ]                                 [ Leave both deleted     ]
```

- **Also logged then / Also deleted:** other entries that look like one of the two, live or
  deleted, at most three. With three alike, nothing is left out of the parent's sight.
- **Answered differently:** `One of you kept both. The other removed 2.` with
  `Bring back 2 · 2:23 AM` and `Leave it deleted`.
- Cards use the Timeline's row text (`rowVm`). A date shows when the days differ.
- Buttons are full width, at least 60 px, at the bottom. None is highlighted.
- **Double taps:** new elements per question, no `data-same` (ADR 0050).
- After an answer: the next question, and a toast with Undo for 8 s: `1 entry removed.`,
  `Both kept.`, `Entry is back.`, `Left deleted.`
- **Changed meanwhile:** nothing is written. `These entries changed. Look again.`
- **A write that fails:** `Couldn't save. Nothing was changed.`

### 4.1 Medicine

```
 Tylenol was logged on both phones, 12 min apart.          Tylenol was logged on both phones, 12 min apart.
 Is this one dose or two?                                  Both entries are deleted.

 1   3:02 AM   Meds · Tylenol · 2.5 mL   This phone        1   3:02 AM   Meds · Tylenol · 2.5 mL   This phone
 2   3:14 AM   Meds · Tylenol · 5 mL     Other phone       2   3:14 AM   Meds · Tylenol · 5 mL     Other phone

 [ One dose: keep only 1 · 3:02 AM ]                       [ Bring back 1 · 3:02 AM ]
 [ One dose: keep only 2 · 3:14 AM ]                       [ Bring back 2 · 3:14 AM ]
 [ Two doses: keep both            ]                       [ Leave both deleted     ]
```

- The buttons take no press for 800 ms (`waitToBeRead`).
- "One dose" and "Leave deleted" ask once more in place of the buttons, with name, dose, time
  and phone: `Remove this entry? Tylenol · 5 mL · 3:14 AM · Other phone`.
- Facts only. No text says "duplicate", "too much", "too soon" or "safe", and none mentions a
  limit or an interval.

## 5. Settling [D-04, D-05, D-09, N-09]

### 5.1 The writes

Three kinds of shared setting, each with the value `true`, or `null` after an Undo:

| Key | Written by | Means |
| --- | --- | --- |
| `pair:two:<lower id>:<higher id>` | Keep both | Two events |
| `pair:one:<lower id>:<higher id>` | Keep only one | One event; one entry was removed for the other |
| `pair:gone:<id>` | Bring back, Leave deleted | A parent has seen that this entry is deleted |

Each answer has its own key, so two different answers never overwrite each other, in an import
or in a sync. That is what makes "answered differently" visible.

```
keepOne(pair, keepId)      check localSeq, rev, live, not running of both; else 'entry-changed'
                           other.deleted = 1;  pair:one = true
keepBoth(pair)             same check;  pair:two = true
bringBack(question, id)    same check on the deleted entry
                           add a copy of the entry under nextId(id);  pair:gone:<id> = true
                           answered differently: also pair:two for the copy and the live entry
leaveDeleted(question)     pair:gone = true for each deleted entry shown
```

Each is one rw transaction and has one Undo: the entry write is reversed as today, and the
records just written become `null`. Undo of Bring back deletes the copy and marks the copy as
`gone`, so the first question comes back once and not twice.

### 5.2 Bringing back makes a copy

An entry can't simply become live again. In `decide()` (`src/io/merge.ts`) a deleted record in a
file always deletes a live one on the phone, so the next backup from the other phone would
delete it again. After a sync, `restore` refuses a deletion that has a `rev`, and SYNC-04 says a
deleted entry never reappears.

So the deleted entry stays deleted and an exact copy is added: same times, zones, details,
place, comment, `createdBy`, `createdAt` and `updatedAt`, with `deleted: 0` and `rev: null`. It
keeps its author (F-09). A copied dose isn't offered as a prefill until it is confirmed again
(`doseHistoryConfirmed` is not copied).

`nextId(id)` adds 1 to the last 12 hex digits, and again while that id holds a deleted entry. It
stays a valid UUIDv4. If both parents bring back the same entry before their phones exchange
anything, both make the **same** record, and nothing is counted twice.

### 5.3 End states

A logged a (2.5 mL), B logged b (5 mL). `†` is deleted, a′ is the copy of a. "Both ways" means
that each backup was made before the other was imported. Traced by reading `decide()` in the
version 4 code; tests D-12.24 to .29 must confirm it.

| # | What happens | Phone A | Phone B | Told |
| --- | --- | --- | --- | --- |
| 1 | B keeps b. A, which has only a, imports | b, a† | b, a† | A: "1 entry on this phone will be deleted" |
| 2 | B deletes a with an ordinary Delete. A imports | b, a† | b, a† | as 1 |
| 3 | A restores an older backup (a and b live), then a newer one (a†, b) | b, a† | | as 1 |
| 4 | As 3, the newer one first | b, a† | | a stays deleted |
| 5 | A deletes a, B removes b. **One import**, into A | a†, b† | a, b† | A is asked |
| 6 | As 5, **both ways** | a†, b† | a†, b† | both are asked |
| 7 | A keeps a, B keeps b, both ways | a†, b† | a†, b† | both are asked |
| 8 | After 6, A brings back a. B imports, then A imports from B | a′ | a′ | B's question goes away |
| 9 | After 6, both bring back a, then both ways | a′ | a′ | |
| 10 | After 6, A brings back a and B brings back b, both ways | a′, b′ | a′, b′ | "Logged twice?" on both |
| 11 | A keeps both, B keeps b, both ways | b, a† | b, a† | both: "One of you kept both" |
| 12 | A keeps both, then deletes a. B keeps a. Both ways | a†, b† | a†, b† | both are asked |
| 13 | Three alike from three ids. A deletes a. B keeps b over c, then a over b. Both ways | all † | all † | both are asked; the third entry is on the "Also deleted" line |
| 14 | Three alike, one phone: b over a, then c over b | c | c after an import | not asked if c looks like both a and b, else asked |
| 15 | Finding 9: a1, a2, b. A keeps a1, B keeps b. Both ways | a2, a1†, b† | same | asked; a2 on the "Also logged" line |
| 16 | A keeps a, then **Undo**. B keeps b. Both ways | b, a† | b, a† | |
| 17 | As 16, but A's backup was made before the Undo | b, a† | a†, b† | B is asked. A gets b† and any copy with B's next backup |
| 18 | A and B both undo | a, b | a, b | "Logged twice?" again |
| 19 | A corrects a, B keeps b. Both ways | b, a† | b, a† | A: "1 entry … will be deleted". The correction is lost |
| 20 | A corrects b, B keeps b. Both ways | b as A has it | b as B has it | "1 record differs". As with every edit until there is a sync |

**With sync, in either order,** both phones get column A of "both ways" for every row, because
a deletion always wins (D-05, SYNC-04). Row 20 ends with the later edit on both (D-04). Row 17
can't happen, but Undo then has to follow §7, point 1.

### 5.4 Why the rule holds

1. **A deletion is final and spreads.** Import: a deleted record in the file deletes a live one
   (`tombstone`), and a live record in the file never revives a deleted one (`local-deleted`).
   Sync: SYNC-04. So after an exchange, what is deleted is everything that either parent
   deleted, in whatever order the files came.
2. **No rejected dose survives.** A rejected entry is deleted, so point 1 removes it everywhere.
   No values are copied into another entry. It returns only if a parent taps Bring back and
   sees its dose.
3. **No event disappears unseen.** Take one logged as a and b. If one is live, the event is
   there. If both are deleted, the app asks, whoever deleted them and in whatever way. It keeps
   quiet in two cases: a parent has already answered, or has said that a live entry z is this
   event.
4. **A second real event** (§2.3) is asked about when the parents disagreed (row 11).

### 5.5 Not covered

| Case | Likely? |
| --- | --- |
| The two don't look alike (wet and dirty, a time corrected past the window), and each parent deletes their own | Rare. Needs a miss of §2.4 and two deletions |
| A keeps both. B, not knowing yet, removes one with an ordinary **Delete** instead of this screen. An import warns A of the deletion; a sync doesn't | Rare with sync: only while a phone is offline |
| A corrects an entry that B removes (row 19). The event stays, the correction is lost. After a sync nobody is told | Rare; §7, point 4 |
| "Keep only one" undone on one phone while the other parent answers differently: `null` can hide that they disagreed | Very rare |
| An event more than 7 days old when a phone syncs shows only in Settings | Rare; §7, point 5 |

**An unneeded question** comes up when a parent really wants both entries gone, or deletes both
and logs the event again. The app can't tell this from the bad case. It costs one tap.

### 5.6 Linked temperature [F-21]

The medicine entry isn't changed (ADR 0035). `linkedReading(id)` follows the link; if that
reading is deleted, it shows a live one that `looksAlike`, which has the same value by the rule.
This also finds a copy. If there is none: "Linked reading unavailable", as today.

## 6. To reserve in version 4 [N-07, N-10, D-09]

A build that doesn't know a key refuses the whole backup. So **all of this has to be in the first
version 4 build on any phone**, the trial build too. If a version 4 without it has been on a
phone, the keys need version 5.

| # | File | Change |
| --- | --- | --- |
| 1 | `domain/validate.ts` | `validateSharedSetting` accepts exactly `pair:two:<id>:<id>` and `pair:one:<id>:<id>` (two UUIDv4, the first one lower as text) and `pair:gone:<id>`. Value `true` or `null`; anything else is `bad-value` |
| 2 | `io/limits.ts` | New `PAIR_SETTINGS_MAX = 5_000`. `TOTAL_SETTINGS_MAX` stays 1,000 and counts only the **other** settings. `IMPORT_MAX_SETTINGS = 6_000`, the sum |
| 3 | `repo/backup.ts`, `io/merge.ts` | `readLocals` counts `pair:` rows on their own (key range, no read of the rows). New `pair:` records beyond 5,000 on the phone are `skipped`, with the new reason `pair-limit`. They never refuse the file |
| 4 | `io/merge.ts` | A `pair:` record with the same value is `unchanged`, whatever its `updatedAt`. Otherwise two equal answers would show as "1 record differs" |
| 5 | `io/merge.ts`, `ui/view/import-vm.ts` | `SettingChange` `{ what: 'pairAnswers'; count }`: new `pair:` records with the value `true`. Text: `12 answers about events logged twice are added` |
| 6 | `repo/care-history.ts` | `addProduct` counts the other settings only |

**Not needed:** no migration step, no index, no new field on entries, no change to the CSV, no
screen. `rebuildSetting` and the export already pass the records through.

**Why the limits hold.** A phone has at most 1,000 other settings and 5,000 pair records, so its
own backup is within 6,000. Pair records never count towards the limit for medicines. A record
skipped at the limit only means that a question is asked again. At the limit, Keep only one
still removes the entry, without its `pair:one`; the other answers say `Couldn't save`. At three
pairs a day that is more than four years away.

About 0.3 kB gzip (estimate).

## 7. What can be built when

The reservation goes into version 4. The rest needs only version 4 and works with imports, so it
can be the first task of Phase 2.

**For the sync design:**

1. Undo of a deletion that is already synced: use the copy of §5.2. Deletions then stay final on
   the server. Today `undoLast` and `restore` refuse this.
2. The entry and the `pair:` records of one answer go in one push.
3. The server accepts an entry whose `createdBy` isn't the phone that sends it, and the same new
   id from both phones.
4. Tell the parent when a pull deletes an entry that has an unsent edit.
5. When a pull brings entries older than 7 days, run the full search once, as after an import.
6. Two timers of one kind can be running after a sync.

**Other documents to update when it is built:** data-model-and-storage.md §2.5, §5.1, §6.2;
export-import.md §5.3, §5.5, §6, §8.2; outings-and-growth.md §2.1 (with the reservation);
timeline.md; the D-12 row of vv-plan.md.

## 8. Code, cost and size [N-04, N-08, N-10]

| File | Change |
| --- | --- |
| `src/domain/same-event.ts` (new, pure) | `looksAlike`, `findQuestions(entries, answers)`, `nextId`, the shared constant |
| `src/repo/entries.ts` | `questions(range?)`, the four writes of §5.1, `linkedReading`; the undo slot also holds the setting keys |
| `src/ui/view/twice-vm.ts`, `src/ui/screens/twice.ts` (new) | Texts and the screen |
| `home.ts`, `timeline.ts` and its view model, `import.ts`, `settings.ts`, `router.ts`, `log-care.ts` | Entry points, route, link |

```ts
interface Shown { entry: Entry; localSeq: number }
interface Question { ask: 'twice' | 'gone' | 'differs'; a: Shown; b: Shown; nearby: Entry[] } // a.id < b.id
questions(range?: { from: UtcMs; to: UtcMs }): Promise<Question[]>;
```

**A bounded search.** Entries are sorted by start within each kind, newest first.

| Bound | Value | Why it is enough |
| --- | --- | --- |
| Rows read for Home and for the Timeline | the newest 1,000 of the range | A busy week on two phones is about 400, deleted ones included |
| Entries each one is compared with | the 20 before it of its kind | A night has a handful |
| Look-alikes kept | 2,000, then the search ends | The rest is found once these are settled |

60,000 equal starts then cost at most 1.2 million cheap comparisons in the full search and
20,000 on Home, instead of 1.8 billion. The `pair:` records are fetched by key for the
look-alikes found, so the table is never read whole. Only entries in a found pair are validated
in full. A damaged entry is skipped and never throws.

The full search runs after an import and from Settings only, after the screen has painted.
Target: 2 s for 15,000 entries on a phone, to be measured.

**Size:** about 3.5 kB gzip, as before: rule 0.8, repository 0.8, screen and texts 1.4, entry
points 0.5. Copying details and the special Delete are gone; the "Deleted" question is new. This
is an estimate, not a measurement. The version 4 branch has under 1 kB left of 125 kB: the
reservation fits, the feature doesn't.

**Privacy** [P-01, P-09]. No network, no new dependency. A `pair:` record holds random ids only.
Names, foods, places and comments are text nodes in `<bdi>`.

## 9. Tests

V = Vitest, P = Playwright, M = on the phones. The test-engineer may renumber cases that collide
with another branch.

### 9.1 With the reservation, in version 4

| ID | Level | Case |
| --- | --- | --- |
| N-07.120 | V | The three keys with `true` and `null` are valid. Refused: equal ids, wrong order, a bad or missing id, an unknown word, `false`, text, an object |
| N-07.121 | V | JSON round trip keeps them; the CSV has no trace of them |
| N-10.10 | V | With 5,000 pair records a medicine can still be added, and the phone's own backup imports on an empty phone and on itself |
| N-10.11 | V | 4,999 on the phone and 3 new ones in the file: 1 added, 2 skipped, the entries imported. 1,001 other settings are still refused |
| D-09.90 | V | Same value, other `updatedAt`: unchanged and not in "differs". The phone's `null` stays against `true` |
| D-09.91 | P | The preview counts the answers that will be added, and has no such line at 0 |

### 9.2 The rule

| ID | Level | Case |
| --- | --- | --- |
| D-12.1 | V | Each kind: at the limit alike, 1 ms over it not. Overlap of exactly half the shorter alike, just under not |
| D-12.2 | V | Details: wet and both yes, wet and dirty no; other milk no, other amount yes; other food no; nap and night yes; outing and walk no |
| D-12.3 | V | Medicine: same name with two product ids yes, another dose yes, another name no |
| D-12.4 | V | Temperature and growth: the same value in two units yes, another value no; ear and rectal no, ear and none yes; weight only and height only no |
| D-12.5 | V | Same `createdBy`, running or damaged: no question, no throw |
| D-12.6 | V | Midnight, two zones, both daylight-saving nights |
| D-12.7 | V | One pair per entry, the nearest, whatever the input order |
| D-12.8 | V | §2.3: the three choices; one long sleep against three pieces still asks |
| D-12.9 | V | 60,000 equal starts: at most 20 comparisons per entry, at most 2,000 look-alikes. 15,000 normal entries with 200 pairs: all found |
| F-22.70 | V | Catch up's warnings are unchanged |

### 9.3 Settling

| ID | Level | Case |
| --- | --- | --- |
| D-12.20 | V | Keep only one: the other is deleted, the kept one is byte-equal, `pair:one` is set. All or nothing when a write fails |
| D-12.21 | V | Ordinary Delete of one of a pair: an ordinary delete, no `pair:` record |
| D-12.22 | V | One Undo for each of the four answers; refused, with nothing changed, when an entry changed since |
| D-12.23 | V | Each answer is refused when an entry was edited, deleted or got another `rev` since it was shown |
| D-12.24 | V | **Every row of §5.3 with the real import code:** entries, doses, authors and questions on both databases |
| D-12.25 | V | **Generated:** two databases, 2 to 4 look-alikes, random answers, Deletes, Undos and imports in any order, then both ways. Every event has a live entry or a question, or a parent answered it; no rejected entry is live without Bring back |
| D-12.26 | V | Bring back: the copy equals the original except id, `deleted` and `rev`. A dose isn't a prefill until confirmed |
| D-12.27 | V | `nextId`: valid UUIDv4, the last digits wrap, a deleted copy is skipped. Same pick on both phones: one entry |
| D-12.28 | V | After Bring back, an older and a newer backup from the other phone leave the copy live |
| D-12.29 | V | Row 11: asked with both records present, not after an answer |
| D-12.30 | V | Undo and log again on one phone, then its twin is removed: no "Deleted" question |
| F-21.60 | V | A link to a removed reading shows its look-alike or copy; the medicine entry is byte-equal |

### 9.4 Screens

| ID | Level | Case |
| --- | --- | --- |
| D-12.40 | P | Import a backup with an event also logged here: named in the result, both still there. Keep both, reload, import again: not asked |
| D-12.41 | P | Keep only 2: one row is left; Undo brings both back |
| D-12.42 | P | Home: nothing without a question; each text of §3; medicine near the top. 8 days old: only in Settings |
| D-12.43 | P | Timeline: both rows say it, also with the twin on the day before; Check returns to the same day |
| D-12.44 | P | Medicine comes first; no press counts for 800 ms; removing and leaving deleted ask again; Back writes nothing |
| D-12.45 | P | A double tap settles one question, not the next |
| D-12.46 | P | Edited in another tab while shown: nothing is written, the new values show |
| D-12.47 | V | No text contains "duplicate", "too much", "too soon", "safe" or "overdose" |
| D-12.48 | P | At 320, 375 and 390 px all buttons are at least 60 px tall; light and dark; long names wrap |
| D-12.49 | P | Row 6 through the import screen: asked on "done" and on Home; Bring back 2 shows its dose and phone; the Timeline has it once |
| D-12.50 | P | "Also logged then" and "Also deleted" name the third entry |
| P-09.S40 | P | HTML in a food, place, medicine name and comment shows as text; the console stays empty |

### 9.5 With sync, and on the phones

| ID | Level | Case |
| --- | --- | --- |
| D-12.60 | P | Both offline, same event on each, reconnect: both ask. Settled on one, gone on the other |
| D-12.61 | P | Rows 6, 7, 11 and 12 with two clients and the server, reconnecting in both orders |
| D-12.62 | P | Undo of a removal that was already synced: both events are there on both phones |
| D-12.M1 | M | One-handed at night: find a question from Home, settle it, undo it |
| D-12.M2 | M | 15,000 made-up entries: time of the full search; Home still opens within 2 s |
| D-12.M3 | M | After two weeks: how many pairs were kept, how many removed, how many "Deleted" questions were needed |

## 10. Requirement trace

| Requirement | Where |
| --- | --- |
| D-12 | All |
| D-01, D-03 | §2.2, §5.2: local writes; the copy's id is a UUIDv4 |
| D-04, D-05 | §5; D-12.20 to .30, .61 |
| D-09 | §5.3, §6; D-12.24, .25, .28, D-09.90, .91 |
| D-10, D-11 | §2.1, §4; D-12.6 |
| F-07, N-09 | §4, §5.1; D-12.21, .22 |
| F-09 | §5.2: every entry and copy keeps its author; D-12.26 |
| F-21 | §4.1, §5.6; D-12.44, F-21.60 |
| F-22 | §2.1; F-22.70 |
| S-13 | §3 |
| N-01, N-04, N-10 | §4, §6, §8; D-12.9, .48, .M2, N-10.10, .11 |
| N-07 | §6; N-07.120, .121 |
| P-01, P-09 | §8; P-09.S40 |

## 11. Security review findings

| Finding | Answer |
| --- | --- |
| 4: the rejected dose survives | No values are copied; the rejected entry is deleted everywhere. §5.3 rows 1 to 4 |
| 5: both gone | Noticed and asked. Rows 5 to 7, 12, 13 |
| 6: quadratic search | Three bounds, §8 |
| 7: Delete merges silently, wrong author | Delete is ordinary; every entry keeps its author |
| 8: "the later write wins" | No longer applies |
| 9: a second question after a removal | Not asked, §2.3 |
| 10: the preview | §6, row 5 |
| Reservation 1 to 3 | §6 |

## 12. Open questions for the PO

1. **Hold the trial build until the reservation is in?** Recommended: yes. Otherwise both phones
   need another storage update later.
2. **After you delete both entries of an event on purpose, the app asks once whether that is
   right.** Recommended: accept it. It is the price for never losing an event unseen.
3. **App size limit from 125 to 130 kB** when this is built? Recommended: yes, if the app still
   opens within 2 seconds.
4. **The same medicine on both phones within an hour is asked about.** Recommended: yes, and
   look at it again after two weeks of use.
