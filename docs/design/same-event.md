# Design: the same event logged on both phones (D-12, #184)

Status: accepted, 2026-12-28, third version after two security reviews. §6.5 is live (#202). §6.1 to §6.4 are built on the
version 4 branch (#184). §2 to §5 and §8 are built (#250), for imports. Sync (§7) is not.
D-12 belongs to Phase 2. One small part must be in the **first version 4 build that goes on any
phone, the parents' trial included**. §6 describes it completely.

ADRs: [0058](../decisions/0058-when-two-entries-look-like-one-event.md) (the rule),
[0059](../decisions/0059-removing-one-of-a-pair-is-a-plain-delete.md) (removing and bringing back),
[0060](../decisions/0060-keep-both-is-a-shared-setting-per-pair.md) (what is stored),
[0061](../decisions/0061-look-alike-flags-worked-out-on-read.md) (flags and screen).

All examples are made up.

## 1. Overview

```
import committed ─┐
sync pull ────────┴─> entries, deleted ones too, and pair: records ──read──> findQuestions()
                                                                                  │
          "Logged twice?" (both live) ────────────────────────────────────────────┴── "Deleted"
             │                      │                                       │                │
       Keep only one            Keep both                              Bring back      Leave deleted
             │                      │                                       │                │
   other entry: deleted = 1    pair:two = true                    a copy, new random id   pair:gone = true
   pair:one = true                                                pair:back = true
```

- **Keep only one** soft-deletes the other entry. The entry that stays isn't touched.
- An ordinary **Delete** works as it does today and writes nothing about pairs.
- No value ever moves from one entry to another.
- If an event's entries all end up deleted, the app **notices and asks**.

D-12 can be met as worded. No change to a requirement is proposed.

**The rule this design keeps:** no rejected dose survives as the kept one, and no real event
disappears without a parent being told. For medicine this holds without exception. For other
kinds §5.5 lists rare gaps.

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
| Medicine | 60 min | Same name (`medicineLabelKey`) | Dose, link | §2.5 |
| Temperature | 30 min | Same reading (within 0.06 °F); methods equal, or one not set | | Another number is another reading |
| Growth | 12 h | Every measure both have is equal (0.03 lb, 0.2 in), and they share at least one | | Often logged later that day |
| Outing | overlap | Same type | | A walk during a day out is real |

- **10, 30, 60 min, 12 h:** the starts differ by at most this, limit included.
- **Overlap:** the shared time is at least half of the shorter entry.
- **Breast feed without a length** (every side ends where it starts, #318): if at least one of the two is
  such a feed, overlap can't say it; they look alike when their starts differ by at most 10 min, limit
  included, and they have a side in common.
- Medicine compares names, because each phone gives an added product its own id.
- Place and comment never count. They are shown.

Catch up takes the 10-minute constant from the same file and keeps its own wider rule (F-22).

### 2.2 "Logged twice?"

Asked about x and y when all of this is true. The records are described in §5.1; "has" means
with the value `true`.

- Both are live and look alike.
- They come from different phones (`createdBy`), or both are copies made by Bring back.
- They have no `pair:two`.
- Neither is already matched with the other's phone (§2.4). This doesn't apply to two copies.

**Keep both covers copies.** A copy stands for its original. So once two entries were kept as two, a
copy of either one isn't asked about with the other, or with a copy of the other (D-12.29).

### 2.3 "Deleted"

Asked about a deleted entry x in three cases:

| Case | When | Not asked when |
| --- | --- | --- |
| **Both gone** | Another deleted entry y looks like x. They come from different phones, or are both copies, **or are medicine, whoever logged them** | They have `pair:two` (then the next case applies); both have `pair:gone`; or a live entry z accounts for them |
| **Kept as two** | x has `pair:two` with any entry, live or deleted | x has `pair:gone` |
| **Replaced, but changed since** | x has `pair:one` with the entry that was kept, and the two no longer look alike | x has `pair:gone` |

- **z accounts for x and y** when it looks like both, one of them has `pair:one` with z, and z
  has no `pair:two` with either. A parent said that z is this event, and nobody said otherwise.
- **A live copy** of x or y answers the question about it, in all three cases.
- **A deleted copy** isn't asked about while its original has no `pair:gone`: the question about
  the original stands for it.
- Running entries are never asked about.

Each entry is in **one shown pair at a time**: pairs are sorted by the difference between their
starts, then by ids, and taken in that order while both entries are free. Both phones get the
same pairs.

### 2.4 No second question after a removal

One phone logs an event once. So once b has replaced an entry of phone A, b isn't compared with
other entries of phone A any more. This holds for the kinds with a time window. Overlapping
kinds still ask, because a baby can't sleep or feed twice at once.

Two real diapers on A (a1 2:20, a2 2:28) and one of them also on B (b 2:21):

| Choice | Left | Next question |
| --- | --- | --- |
| Keep a1 | a1, a2 | none |
| Keep b | b, a2 | none: b is matched with A |
| Keep both | a1, a2, b | b and a2, since b wasn't a1 |

The count is also right if the app paired b with the wrong one of the two.

### 2.5 False alarms and misses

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
| **Home, medicine:** near the top, after the medicine and temperature tiles | `Medicine: one dose or two?` | `Medicine: deleted entry to check` | Last 7 days |
| **Timeline** | `May be logged twice` (medicine: `One dose or two?`) on both rows and a 60 px **Check** button | not shown | The day, plus 36 h before and 12 h after |
| **Import, "done"** | `3 events may be logged twice. Nothing was removed.` | `1 deleted event to check.` | All |
| **Settings, Data:** `Events to check` | listed | listed | All |

- With both sorts, Home says `3 events to check`.
- After a sync nothing pops up. Home and the Timeline read live.
- Home asks **until a parent answers**. No question ends with time.

**Older than 7 days.** A phone that was offline for two weeks can bring in old questions. Each
full search (§8) stores two numbers in `deviceMeta`, key `olderToCheck`:
`{ medicine: number, other: number }`, the open questions with both starts more than 7 days ago.
Home reads this one row and adds them to its count. If medicine is among them, the medicine
button shows, with `Medicine: older entry to check`.

A second local row, `olderSearch`: `{ at, deleted }`, holds when the last full search ran and how
many of the older questions are about deleted entries. Home reads entries from 7 days before `at`, so
a question doesn't drop off Home as it turns 7 days old, and it says nothing about age: older pairs get
the same line as recent ones. A day after the last full search, opening Home runs one in the background.
Before the first full search, the first question Home finds sets `at`. A search that finds nothing on a
phone that has stored no number writes nothing.

The full search runs after an import, also when the parent has left the import screen, after a pull that brought anything
older than 7 days, and when the screen of §4 closes. Opening Home also runs it, after the first frame, **once after the
update** that brought this feature (pairs already on the phone, for example from phones combined by backup) and after an
import whose own search didn't finish. A mark in `localStorage`,
`<database name>:full-search`, says that one has run; without it one is due. The import screen removes it before it writes.
It is not in the database, so that opening the app writes no row. While a number is above 0 it also runs after every pull. A number
can be too high for a while, for example after an ordinary Delete. A tap then shows
`Nothing left to check.` and corrects it. `deviceMeta` stays on the phone and isn't in a backup,
so this needs no storage version.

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

First line of the other cases. Each card says `Deleted` where it is, and only a deleted one has
a Bring back button:

| Case | Text |
| --- | --- |
| Two copies | `Both were brought back from the same deleted entry.` or, from two entries, `Both were brought back.` |
| Kept as two | `These were kept as two events. 2 is deleted.` |
| Replaced, but changed | `1 was removed because it looked like 2. They differ now.` |
| Kept as two, both deleted | `These were kept as two events. Both entries are deleted.` |
| Medicine from one phone | `Both were logged on one phone, 4 min apart. Both entries are deleted.` |

- **Also logged then / Also deleted:** other entries that look like one of the two, live or
  deleted, at most three.
- If the other entry isn't on this phone, only the deleted one is shown.
- Cards use the Timeline's row text (`rowVm`). A date shows when the days differ.
- Buttons are full width, at least 60 px, at the bottom. None is highlighted.
- **Every new question's buttons take no press for 800 ms** (`waitToBeRead`), counted from when the question is on screen
  (again after the frame that shows it). With a long history the question comes late, when a second tap may be under way.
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

- The buttons wait as every question's do (above).
- "One dose" and "Leave deleted" ask once more in place of the buttons, with name, dose, time
  and phone: `Remove this entry? Tylenol · 5 mL · 3:14 AM · Other phone`, or
  `Leave these deleted?` with both.
- Facts only. No text says "duplicate", "too much", "too soon" or "safe", and none mentions a
  limit or an interval.

## 5. Settling [D-04, D-05, D-09, N-09]

### 5.1 The records and the writes

Shared settings, each with the value `true`, or `null` after an Undo:

| Key | Written by | Means |
| --- | --- | --- |
| `pair:two:<lower id>:<higher id>` | Keep both | Two events |
| `pair:one:<removed id>:<kept id>` | Keep only one | One event; the first was removed for the second |
| `pair:back:<original id>:<copy id>` | Bring back | The second is a copy of the first, which stays deleted |
| `pair:gone:<id>` | Leave deleted | A parent has seen that this entry is deleted, and left it |

With sync, `pair:gone` has a second use: its id can also name a question about two versions of one
entry (sync-and-server.md §4.5, ADR 0077). No entry has such an id, so nothing in this document sees it.

Each answer has its own key, so two different answers sit side by side after an import or a
sync, and the app can see that the parents disagreed. Two Bring backs never share a key,
because every copy has its own id.

```
keepOne(pair, keepId)      check localSeq, rev, live, not running of both; else 'entry-changed'
                           other.deleted = 1;  pair:one = true
keepBoth(pair)             same check;  pair:two = true
bringBack(question, id)    check that the entry is as shown and has no live copy; else 'entry-changed'
                           add a copy with a new random id;  pair:back = true
                           case "kept as two": also pair:two for the copy and the other entry
leaveDeleted(question)     pair:gone = true for the deleted entries shown as cards only. An entry on the
                           "Also deleted" line is not marked: it was not offered, so it is asked about next.
                           Deleted copies of the marked entries are marked too
```

Each is one rw transaction with one Undo:

| Undo of | Does |
| --- | --- |
| Keep only one | The entry is live again; `pair:one` = null |
| Keep both, Leave deleted | The records just written = null |
| Bring back | Deletes the copy; a `pair:two` written with it = null. `pair:back` stays, since it is still true |

### 5.2 Bringing back makes a copy

An entry can't simply become live again. In `decide()` (`src/io/merge.ts`) a deleted record in a
file always deletes a live one on the phone, so the next backup from the other phone would
delete it again. After a sync, `restore` refuses a deletion that has a `rev`, and SYNC-04 says a
deleted entry never reappears.

So the deleted entry stays deleted and a copy is added: same times, zones, details, place,
comment, `createdBy`, `createdAt` and `updatedAt`, with `deleted: 0`, `rev: null` and a new
random UUIDv4. It keeps its author (F-09). A copied dose isn't offered as a prefill until it is
confirmed again (`doseHistoryConfirmed` is not copied).

Undo or Delete of one copy can't touch the other parent's copy. If both parents bring back the
same entry, two copies exist, maybe with two doses, and "Logged twice?" asks about them.

### 5.3 End states

A logged a (2.5 mL), B logged b (5 mL). `†` is deleted, `a′` is a copy of a. "Both ways" means
that each backup was made before the other was imported.

The second review ran rows 1 to 20 of the previous version against the version 4 code. Rows
marked **new** were changed or added since. They are traced by reading the code and need
D-12.24. They assume the import fix of §6.5.

| # | What happens | Phone A | Phone B | Told |
| --- | --- | --- | --- | --- |
| 1 | B keeps b. A, which has only a, imports | b, a† | b, a† | A: the import names what it will delete |
| 2 | B deletes a with an ordinary Delete. A imports | b, a† | b, a† | as 1 |
| 3 | A restores an older backup (a and b live), then a newer one (a†, b) | b, a† | | as 1 |
| 4 | As 3, the newer one first | b, a† | | a stays deleted |
| 5 | A deletes a, B removes b. **One import**, into A | a†, b† | a, b† | A is asked |
| 6 | As 5, **both ways** | a†, b† | a†, b† | both are asked |
| 7 | A keeps a, B keeps b, both ways | a†, b† | a†, b† | both are asked |
| 8 | After 6, A brings back a. B imports, then A imports from B | a′ | a′ | B's question goes away |
| 9 **new** | After 6, both bring back a, then both ways | a′, a″ | a′, a″ | "Logged twice?" on both |
| 10 | After 6, A brings back a and B brings back b, both ways | a′, b′ | a′, b′ | "Logged twice?" on both |
| 11 | A keeps both, B keeps b, both ways | b, a† | b, a† | both: "kept as two events" |
| 12 | A keeps both, then deletes a. B keeps a. Both ways | a†, b† | a†, b† | both are asked |
| 13 | Three alike from three ids. A deletes a. B keeps b over c, then a over b. Both ways | all † | all † | both are asked; the third is on the "Also deleted" line |
| 14 | Three alike, one phone: b over a, then c over b | c | c after an import | not asked if c looks like both a and b, else asked |
| 15 | §2.4: a1, a2, b. A keeps a1, B keeps b. Both ways | a2, a1†, b† | same | asked; a2 on the "Also logged" line |
| 16 | A keeps a, then **Undo**. B keeps b. Both ways | b, a† | b, a† | |
| 17 | As 16, but A's backup was made before the Undo | b, a† | a†, b† | B is asked. A gets b† and any copy with B's next backup |
| 18 | A and B both undo | a, b | a, b | "Logged twice?" again |
| 19 **new** | A moves a by 3 hours, because it was another dose. B keeps b. Both ways | b, a† with **A's values** | b, a† | A: the import names a with its new time; then A is asked: "They differ now". Bring back gives A's values |
| 20 | A corrects b, B keeps b. Both ways | b as A has it | b as B has it | "1 record differs". As with every edit until there is a sync |
| 21 **new** | After 6, A: Bring back a, Undo, Leave deleted. B: Bring back a. Both ways | a″ (B's copy), a′† | a″, a′† | The event is there. A's Undo only touched a′ |
| 22 **new** | One phone logged a dose twice (a1, a2). A deletes a2, B deletes a1. Both ways | a1†, a2† | same | both are asked, since it is medicine |
| 23 **new** | A answers "Two doses". B deletes a with an ordinary Delete. Both ways | b, a† | b, a† | the import names a; both: "kept as two events" |
| 24 **new** | Three ids. A keeps z over a. B keeps both b and z, then a over b. Both ways | z, a†, b† | same | asked: z doesn't account for b |
| 25 **new** | As 9, but A corrected the dose first, so a′ is 3 mL and a″ 2.5 mL | a′, a″ | a′, a″ | "Logged twice?" with both doses |
| 26 **new** | As 9. A keeps a′, B keeps a″. Both ways | a′†, a″† | same | asked again, about a and b |
| 27 **new** | "Tylenol" on A, "Infant Tylenol" on B. A deletes hers, B deletes his. Both ways | both † | both † | each import names the entry it will delete |
| 28 **new** | As 7 for diapers 16 days old, through a sync | a†, b† | a†, b† | Home, from `olderToCheck` |

**With sync, in either order,** both phones reach the "both ways" state of every row, because a
deletion always wins (D-05, SYNC-04). Row 20 ends with the later edit on both (D-04). Row 17
can't happen. In row 19 both phones have A's values, so both ask (§7, point 4). Where the table
says that an import names a medicine entry, sync needs the notice of §7, point 5.

### 5.4 Why the rule holds

1. **A deletion is final and spreads.** Import: a deleted record in the file deletes a live one
   (`tombstone`), and a live record in the file never revives a deleted one (`local-deleted`).
   Sync: SYNC-04. So after an exchange, what is deleted is everything that either parent
   deleted, in whatever order the files came.
2. **No rejected dose survives.** A rejected entry is deleted, so point 1 removes it everywhere.
   No values are copied into another entry. It returns only if a parent taps Bring back and
   sees its dose.
3. **Medicine never disappears unseen.** A medicine entry gets deleted on a phone in one of
   three ways. A parent deletes it there and sees it. An import deletes it, and names it before
   anything is written (§6.5). A sync deletes it, and Home names it (§7, point 5). This doesn't
   depend on look-alikes, names or windows. If its look-alikes are deleted too, the app also
   asks.
4. **Other kinds.** If an event's two entries are both deleted, the app asks, whoever deleted
   them. It keeps quiet only when a parent has answered, or has said that a live entry is this
   event and nobody disagreed.

### 5.5 Not covered

Except for the first row, none of these concerns medicine, because of point 3 above. All are rare.

| Case, for other kinds (the first row: every kind) | What happens |
| --- | --- |
| Both keep both. Later each deletes a different one and taps Leave deleted: both gone, no question | Very rare. Each deletion was chosen, and an import names a deleted medicine (§6.5) |
| The two don't look alike (wet and dirty), and each parent deletes their own | Gone. An import says how many entries it deletes, a sync says nothing |
| One phone logged an event twice, and each parent deletes a different one | As above |
| A moves an entry to another time, and B deletes it with an ordinary Delete | As above |
| "Keep both" undone on one phone at the moment the other parent answers | The disagreement can stay hidden |

For every kind: if A corrects an entry and B removes it, the correction isn't in the entry that
was kept. It stays on the deleted one.

**Unneeded questions.** The app can't tell some deletions made on purpose from the bad case. It
asks once, and one tap answers, when a parent

- deletes both entries of an event;
- answers "Keep both" and later deletes one of the two;
- logs the same medicine and takes it back twice within an hour;
- moves the entry that was kept to a clearly different time;
- deletes an entry that was brought back.

### 5.6 Linked temperature [F-21]

The medicine entry isn't changed (ADR 0035). `linkedReading(id)` follows the link; if that
reading is deleted, it shows a live one that `looksAlike`, which has the same value by the rule.
This also finds a copy. If there is none: "Linked reading unavailable", as today.

## 6. To reserve in version 4 [N-07, N-10, D-09]

A build that doesn't know a key refuses the whole backup. So **all of §6.1 to §6.4 has to be in
the first version 4 build on any phone**, the trial build too. If a version 4 without it has
been on a phone, the keys need version 5. Nothing in version 4 writes these records yet.

### 6.1 Keys and values

`U` is a UUIDv4 in lower case, exactly as `isUuid` in `domain/validate.ts` accepts it.

| Key | Condition | Value |
| --- | --- | --- |
| `pair:two:U1:U2` | U1 < U2, compared as text | `true` or `null` |
| `pair:one:U1:U2` | U1 ≠ U2, any order | `true` or `null` |
| `pair:back:U1:U2` | U1 ≠ U2, any order | `true` or `null` |
| `pair:gone:U` | | `true` or `null` |

In `validateSharedSetting`: a key that starts with `pair:` and isn't one of these gives
`{ field: 'key', code: 'unknown-key' }`. A good key with another value gives
`{ field: 'value', code: 'bad-value' }`. The ids don't have to belong to entries on the phone or
in the file.

A version 3 file with `pair:` records is accepted, as a version 3 file with `growth` or `outing` entries or the `baby`
setting is: each record is migrated from its own version and then checked against this version's rules. No version 3 app
writes any of them.

### 6.2 Limits

| Constant (`io/limits.ts`, also in `ImportLimits` and `DEFAULT_LIMITS`) | Now | New |
| --- | --- | --- |
| `PAIR_SETTINGS_MAX` | | 5,000: `pair:` records on the phone, `null` ones included |
| `TOTAL_SETTINGS_MAX` | 1,000, all settings | 1,000, all settings **except** `pair:` |
| `IMPORT_MAX_SETTINGS` | 1,000 | 6,000: all settings in a file |

- `addProduct` (`repo/care-history.ts`) refuses with `storage-limit` when the settings other than
  `pair:` number 950 or more (security review: a full 1,000 plus one more setting, such as a
  parent name, would make the phone's own backup too large to import).
- A file with 1,001 to 6,000 other settings is now refused with `storage-limit` instead of
  `too-many-records`. The parent sees the same text.

### 6.3 Merge

`readLocals` (`repo/backup.ts`) counts the `pair:` keys on the phone apart from the rest.
`LocalSnapshot.counts` gets `pairSettings?: number` (missing means 0), and `sharedSettings` there
then counts the others only.

For a `pair:` record in a file, in this order:

| On the phone | Outcome |
| --- | --- |
| Not there, and fewer than 5,000 including those already accepted from this file | `new` |
| Not there, 5,000 reached | `skipped`, new reason `pair-limit`. The rest of the file is imported. File order decides which ones fit |
| There, damaged | `updated`, `local-unreadable`, as today |
| There, same value | `unchanged`, **whatever its `updatedAt`** |
| There, other value (`true` against `null`) | `skipped`, `local-differs`, as today; this phone's value stays |

`storage-limit` for settings looks at the others only. `pair-limit` isn't counted in `keptLocal`
and has no text of its own.

### 6.4 Text in the import preview

New `SettingChange`: `{ what: 'pairAnswers'; count: number }`. It counts the `pair:` records that
are `new` or `updated` and have the value `true`. It comes last in "Settings that will change:",
as plain text, and is left out at 0.

- 1: `1 answer about an event logged twice is added`
- 12: `12 answers about events logged twice are added`

Pair records are settings everywhere else too: in the preview's `Settings` row (one skipped as `pair-limit` shows under
"Kept"), in `Import N new` and in the export's `N settings`. The numbers have to match what is in the file. The line above
is the only text about these records.

**Not needed:** no migration step, no index, no new field on entries, no change to `rebuild.ts`,
the export or the CSV, no screen.

**Why the limits hold.** A phone has at most 1,000 other settings and 5,000 pair records, so its
own backup is within 6,000. A skipped record only means that a question may be asked again. At
the limit, Keep only one still removes the entry, without its record; the other answers say
`Couldn't save. Nothing was changed.` At three answers a day that is more than four years away.

### 6.5 A bug in today's import, for its own issue

**This happens to every entry, not only to look-alikes.** When a file says that an entry is
deleted and the phone has it live, `decide()` stores the file's whole record. If this phone's
parent had corrected the entry, the correction is overwritten and nobody can get it back.

**Nothing has to be stored for the fix, so it isn't part of the reservation.** The deleted entry
simply keeps this phone's values. Still, it should be in the trial build: a correction that is
overwritten there is lost for good, and rows 1, 19, 23 and 27 count on it.

| | Now | New |
| --- | --- | --- |
| Entry live here, deleted in the file | The file's record | **This phone's record** with `deleted: 1`, `rev: null`, `dirty: 1`, `localSeq` + 1 |
| Outcome, reason, `willDelete` | `updated`, `tombstone` | the same |
| Places, damaged records | | as today. A damaged medicine entry is still named in `deletedMedicine`, with the file's values |
| Medicine entries among them | Only counted | Also named: new `ImportSummary.deletedMedicine: Entry[]`, this phone's values, newest first |

Text: under the breakdown in the deletion warning, and again in the "Delete …?" step, one line
for each: `Tylenol · 2.5 mL · Dec 28, 3:02 AM · This phone`. At most 50, then
`and 3 more medicine entries`. The name is a text node in `<bdi>`.

D-05 still holds: the deletion spreads, and the entry never comes back. This changes
export-import.md §6 row 5 and the expected record in D-09.21.

### 6.6 Tests

V = Vitest, P = Playwright. Highest numbers in use on the branch: N-10.4; N-07.120 and D-09.90
upwards are free there.

| ID | Level | Case |
| --- | --- | --- |
| N-07.120 | V | Each key of §6.1 with `true` and `null` is valid; `one` and `back` in both orders |
| N-07.121 | V | `unknown-key`: `two` with the ids equal or in the wrong order, `one` and `back` with equal ids, a missing, third or bad id, upper case, `gone` with two ids, `pair:`, `pair:other:U`. `bad-value`: `false`, `1`, `"true"`, an object, no value |
| N-07.122 | V | JSON export and import on an empty phone keeps all four, `null` too. The CSV has no trace of them. A version 3 file with `pair:` records is accepted and migrated, as one with `growth`, `outing` or `baby` records is |
| N-10.10 | V | 5,000 pair records and 949 others: a medicine can be added. With 950 others: `storage-limit`. With 949 others, one medicine, then a parent name: the own backup still imports (units stay on the phone and aren't a shared setting) |
| N-10.11 | V | A phone with 5,000 pair records and 1,000 others: its own backup imports on an empty phone, and on itself with everything `unchanged` |
| N-10.12 | V | 4,999 on the phone, 3 new in the file with an entry: 1 `new`, 2 `pair-limit`, the entry is stored, `keptLocal` 0. The preview still matches when it is applied |
| N-10.13 | V | 1,001 other settings in a file: `storage-limit`, nothing written. 6,001 settings: `too-many-records` |
| D-09.90 | V | Same value, other `updatedAt`: `unchanged`, `keptLocal` 0, the stored row is untouched. `null` here, `true` in the file, and the reverse: `skipped`, this phone's value stays |
| D-09.91 | V | A damaged `pair:` row on the phone is replaced by the file's |
| D-09.92 | V | The count and both texts of §6.4: `null`, `unchanged` and skipped records aren't counted; no line at 0 |
| D-09.93 | P | The preview shows the line, and the import succeeds |
| D-09.94 | V | §6.5: a corrected entry deleted by a file is stored with this phone's values and `deleted: 1`; a second import changes nothing; the other phone's import of it changes nothing |
| D-09.95 | P | §6.5: two medicine entries and a diaper are deleted: both medicines are named with dose and time in both steps. A name with HTML shows as text. A damaged medicine entry on the phone is named with the file's values |

Existing tests that change: `limits.test.ts` N-10.2 (`IMPORT_MAX_SETTINGS`, the new constant),
`tests/fixtures/export-builders.ts` (both limits), and, with §6.5, `backup-merge.test.ts` D-09.21
"stored = the file's record".

Size: about 0.3 kB gzip for §6.1 to §6.4 and 0.2 kB for §6.5 (estimates).

## 7. What can be built when

The reservation and the import fix go into version 4. The rest needs only version 4 and works
with imports, so it can be the first task of Phase 2.

**For the sync design:**

1. Undo of a deletion that is already synced makes a copy, as in §5.2, with its `pair:back`.
   Deletions then stay final on the server. Today `undoLast` and `restore` refuse this.
2. The entry and the `pair:` records of one answer go in one push.
3. The server accepts an entry whose `createdBy` isn't the phone that sends it.
4. **`deleted` merges on its own:** once 1, it stays 1. The other values follow the latest edit
   (D-04), also on a deleted entry. A deletion sends no values. So a correction is kept on both
   phones, whether it was sent before the deletion or after it. SYNC-04 still holds.
5. **When a pull deletes a medicine entry that was live here, Home names it** until a parent
   taps it away: name, dose, time. The list is local (`deviceMeta`) and needs no storage
   version. D-12 must not ship with sync without this.
6. After a pull: the full search and `olderToCheck` as in §3.
7. Two timers of one kind can be running after a sync.

**Other documents to update when it is built:** data-model-and-storage.md §2.5, §5.1, §6.2;
export-import.md §5.3, §5.5, §6, §8.2 (with §6); outings-and-growth.md §2.1 (with §6);
timeline.md; the D-12 row of vv-plan.md.

## 8. Code, cost and size [N-04, N-08, N-10]

| File | Change |
| --- | --- |
| `src/domain/same-event.ts` (new, pure) | `looksAlike`, `findQuestions(entries, answers)`, the shared constant |
| `src/repo/entries.ts` | `questions(range?)`, the four writes of §5.1, `linkedReading`; the undo slot also holds the setting keys |
| `src/ui/view/twice-vm.ts`, `src/ui/screens/twice.ts` (new) | Texts and the screen |
| `home.ts`, `timeline.ts` and its view model, `import.ts`, `settings.ts`, `router.ts`, `log-care.ts` | Entry points, route, link |

```ts
interface Shown { entry: Entry; localSeq: number }
interface Question { ask: 'twice' | 'gone' | 'two' | 'changed'; a: Shown; b: Shown | null; nearby: Entry[] }
questions(range?: { from: UtcMs; to: UtcMs }): Promise<Question[]>;
```

**A bounded search.** Medicine is always searched first and has its own bounds, so other kinds
can't push it out.

| Bound | Medicine | All other kinds | Why it is enough |
| --- | --- | --- | --- |
| Rows read for Home and for the Timeline | newest 1,000 of the range, by the `[kind+start]` index | newest 1,000, by `start` | A busy week on two phones is about 400, deleted ones included |
| Entries each one is compared with | the 20 before it **with the same name** | the 20 before it of its kind | A night has a handful |
| Look-alikes kept | 2,000 | 2,000 together, taken in turn from each kind | The rest is found once these are settled |

60,000 equal starts then cost at most 1.2 million cheap comparisons in the full search and
40,000 on Home, instead of 1.8 billion.

The `pair:` records are read in one key range, at most 5,000 small rows. "Kept as two" and
"Replaced, but changed since" start from these records, so they are found even when the entries
don't look alike any more. An entry they name outside the range is fetched by id. Only entries
in a found question are validated in full. A damaged entry is skipped and never throws.

The full search runs in the background, after the screen has painted. Target: 2 s for 15,000
entries on a phone, to be measured.

**Size:** estimated at 3.8 kB gzip. Built (#250), it measures 7.0 kB: from 126.6 to 133.6 kB of the
140 kB limit (decision 391).

**Privacy** [P-01, P-09]. No network, no new dependency. A `pair:` record holds random ids only.
Names, foods, places and comments are text nodes in `<bdi>`.

## 9. Tests of the feature

The tests for version 4 are in §6.6. V = Vitest, P = Playwright, M = on the phones. The
test-engineer may renumber cases that collide with another branch.

### 9.1 The rule

| ID | Level | Case |
| --- | --- | --- |
| D-12.1 | V | Each kind: at the limit alike, 1 ms over it not. Overlap of exactly half the shorter alike, just under not |
| D-12.2 | V | Details: wet and both yes, wet and dirty no; other milk no, other amount yes; other food no; nap and night yes; outing and walk no |
| D-12.3 | V | Medicine: same name with two product ids yes, another dose yes, another name no |
| D-12.4 | V | Temperature and growth: the same value in two units yes, another value no; ear and rectal no, ear and none yes; weight only and height only no |
| D-12.5 | V | Live entries with the same `createdBy`, running or damaged ones: no question, no throw. Two live copies: asked |
| D-12.6 | V | Midnight, two zones, both daylight-saving nights |
| D-12.7 | V | One pair per entry, the nearest, whatever the input order |
| D-12.8 | V | §2.4: the three choices; one long sleep against three pieces still asks |
| D-12.9 | V | 60,000 equal starts: at most 20 comparisons per entry. 15,000 normal entries with 200 pairs: all found |
| D-12.10 | V | 5,000 diaper pairs and 1,000 newer diapers with one medicine pair: the medicine pair is found, on Home and in the full search. The same with 30 other medicines between the two |
| D-12.11 | V | "Both gone" from one phone: asked for medicine, not for a diaper. Every "not asked when" of §2.3, one by one |
| F-22.70 | V | Catch up's warnings are unchanged |

### 9.2 Settling

| ID | Level | Case |
| --- | --- | --- |
| D-12.20 | V | Keep only one: the other is deleted, the kept one is byte-equal, `pair:one` names the removed one first. All or nothing when a write fails |
| D-12.21 | V | Ordinary Delete of one of a pair: an ordinary delete, no `pair:` record |
| D-12.22 | V | One Undo for each of the four answers; refused, with nothing changed, when an entry changed since. After Undo of Bring back the first question comes back, once |
| D-12.23 | V | Each answer is refused when an entry was edited, deleted or got another `rev` since it was shown, or has a live copy by now |
| D-12.24 | V | **Every row of §5.3 with the real import code:** entries, doses, authors and questions on both databases |
| D-12.25 | V | **Generated:** two databases, 2 to 4 look-alikes with 1 to 3 authors, random answers, Deletes, edits, Undos and imports in any order, then both ways. No rejected entry is live without Bring back. Every deleted medicine entry was deleted by a parent on that phone or named by an import. Other kinds: every event has a live entry, a question or an answer, except the cases of §5.5 |
| D-12.26 | V | Bring back: the copy equals the original except id, `deleted` and `rev`. A dose isn't a prefill until confirmed |
| D-12.27 | V | Both bring back the same entry, with equal and with different doses: two copies, one question. Undo of one leaves the other |
| D-12.28 | V | After Bring back, an older and a newer backup from the other phone leave the copy live |
| D-12.29 | V | "Kept as two": after an ordinary Delete, after Keep only one on the other phone, with the other entry deleted too. Bring back doesn't lead to "Logged twice?" |
| D-12.30 | V | Undo and log again on one phone, then its twin is removed: no "Deleted" question |
| D-12.31 | V | "Changed since": the removed one was moved, and the kept one was moved. Not asked when only the dose or the comment changed |
| D-12.32 | V | `olderToCheck`: set by a full search, on Home at once, 0 after the answers; too high, then corrected by opening the screen |
| F-21.65 | V | A link to a removed reading shows its look-alike or copy; the medicine entry is byte-equal |

### 9.3 Screens

| ID | Level | Case |
| --- | --- | --- |
| D-12.40 | P | Import a backup with an event also logged here: named in the result, both still there. Keep both, reload, import again: not asked |
| D-12.41 | P | Keep only 2: one row is left; Undo brings both back |
| D-12.42 | P | Home: nothing without a question; each text of §3; medicine near the top. A question 16 days old shows too |
| D-12.43 | P | Timeline: both rows say it, also with the twin on the day before; Check returns to the same day |
| D-12.44 | P | Medicine comes first; no press counts for 800 ms; removing and leaving deleted ask again; Back writes nothing |
| D-12.45 | P | A double tap settles one question, not the next. Every new question's buttons take no press for 800 ms from when it is on screen |
| D-12.46 | P | Edited in another tab while shown: nothing is written, the new values show |
| D-12.47 | V | No text contains "duplicate", "too much", "too soon", "safe" or "overdose" |
| D-12.48 | P | At 320, 375 and 390 px all buttons are at least 60 px tall; light and dark; long names wrap |
| D-12.49 | P | Row 6 through the import screen: asked on "done" and on Home; Bring back 2 shows its dose and phone; the Timeline has it once |
| D-12.50 | P | "Also logged then" and "Also deleted" name the third entry; the first line of each case in §4 |
| P-09.S40 | P | HTML in a food, place, medicine name and comment shows as text; the console stays empty |

### 9.4 With sync, and on the phones

| ID | Level | Case |
| --- | --- | --- |
| D-12.60 | P | Both offline, same event on each, reconnect: both ask. Settled on one, gone on the other |
| D-12.61 | P | Rows 6, 7, 11, 12, 19 and 21 to 28 with two clients and the server, reconnecting in both orders; row 19 also with the correction sent before the deletion |
| D-12.62 | P | Undo of a removal that was already synced: both events are there on both phones |
| D-12.63 | P | A pull that deletes a medicine entry: Home names it until it is tapped away, also after a restart |
| D-12.M1 | M | One-handed at night: find a question from Home, settle it, undo it |
| D-12.M2 | M | 15,000 made-up entries: time of the full search; Home still opens within 2 s |
| D-12.M3 | M | After two weeks: how many pairs were kept, how many removed, how many "Deleted" questions were needed |

## 10. Requirement trace

| Requirement | Where |
| --- | --- |
| D-12 | All |
| D-01, D-03 | §2.2, §5.2: local writes; the copy's id is a random UUIDv4 |
| D-04, D-05 | §5, §6.5, §7; D-12.20 to .31, .61, D-09.94 |
| D-09 | §5.3, §6; D-12.24, .25, .28, D-09.90 to .95 |
| D-10, D-11 | §2.1, §4; D-12.6 |
| F-07, N-09 | §4, §5.1; D-12.21, .22 |
| F-09 | §5.2: every entry and copy keeps its author; D-12.26 |
| F-21 | §4.1, §5.4, §5.6; D-12.10, .11, .44, .63, F-21.65, D-09.95 |
| F-22 | §2.1; F-22.70 |
| S-13 | §3 |
| N-01, N-04, N-10 | §4, §6.2, §8; D-12.9, .48, .M2, N-10.10 to .13 |
| N-07 | §6; N-07.120 to .122 |
| P-01, P-09 | §8; P-09.S40, D-09.95 |

## 11. Security review findings

| Review | Finding | Answer |
| --- | --- | --- |
| 1 | 4: the rejected dose survives | No values are copied; it is deleted everywhere. Rows 1 to 4 |
| 1 | 5: both gone | Noticed and asked. Rows 5 to 7, 12, 13 |
| 1 | 6: quadratic search | Bounded, §8 |
| 1 | 7, 8: Delete merges, wrong author, "later write wins" | No longer applies |
| 1 | 9: a second question after a removal | Not asked, §2.4 |
| 1 | 10: the preview | §6.4 |
| 2 | 1: Bring back and Leave deleted share a key | `pair:back`, and every copy has its own id, so an Undo can't delete the other parent's. Row 21 |
| 2 | 2: a correction is overwritten | A bug for all entries: §6.5, and §7, point 4 for sync. The app asks. Row 19 |
| 2 | 3: one phone logged a dose twice | "Both gone" ignores the phone for medicine. Row 22. Stated gap for other kinds |
| 2 | 4: "Two doses", then a Delete | Asked, for every kind. Row 23 |
| 2 | 5: medicine pushed out of the search | Searched first, with its own bounds, §8 |
| 2 | 6: older questions after a late sync | `olderToCheck` on Home, §3. Row 28 |
| 2 | 7: z hides a contradiction | Not when z has a `pair:two` with either. Row 24 |
| 2 | 8: `nextId` | Gone. Two copies are asked about, with their doses. Rows 9, 25 |

## 12. Questions for the PO

Answered on 2026-12-28: **yes to all four** (decisions 368 to 371).

1. **Hold the trial build until §6 is in, the import fix included?** Recommended: yes. Otherwise
   both phones need another storage update later, and a correction made during the trial can be
   lost.
2. **Now and then the app asks about something you deleted on purpose** (list in §5.5).
   Recommended: accept it. It is one tap, and the price for never losing a dose unseen.
3. **App size limit from 125 to 130 kB** when this is built? Recommended: yes, if the app still
   opens within 2 seconds. Raised on the version 4 branch (decision 370).
4. **The same medicine on both phones within an hour is asked about.** Recommended: yes, and
   look at it again after two weeks of use.
