# Design: sync-ready data model and local storage (Phase 1, task 1)

- Date: 2026-12-09
- Status: accepted; revised 2026-12-09 with the product owner's answers
  (section 11). Main change: a breast feed is one entry with side segments.
  Revised 2026-12-10 for solids (#33, PO decision 113; proposed, ADR 0024):
  new kind `solids`, `SCHEMA_VERSION` 2 with an identity migration (§2.2,
  §2.4, §4.1, §5.1–5.3, §6.2, §7.3). Revised again 2026-12-10 after the
  security design review of #33: newer-database guard in `openDb` (#38,
  §4.3, §7.3.1), backup gate (§7.3.2), `ctx.value` rule, upgrade-failure
  boot error, import rules per record (§7.1). Revised 2026-12-10 for #12
  (ADR 0027, proposed): §7.1 envelope `unreadable` list, merge rule for
  existing ids, `deviceMeta.lastExportAt`; test D-09.3 revised (§10). After
  the #12 security design review (decision 143): `LATEST_TIME_MS` and the
  safe-integer `rev` rule (§5.1), total migration steps (§7), imported
  records stored with `rev = null` (§7.1).
- Scope: entry shapes for diaper, feed (breast, bottle), sleep and solids;
  time representation; IndexedDB storage via Dexie; settings storage; schema
  versioning; repository API; tooling and folder layout.
- Out of scope here: UI and UI framework, service worker, export/import screen
  and CSV column details, unit conversion UI, anything from Phase 2+ beyond
  reserving the shape. Solids UI, units and export details are in
  `docs/design/solids.md`.
- Decisions: ADR 0002 to 0011 in `docs/decisions/` (all accepted); ADR 0024
  (solids kind and schema version 2, proposed).

Requirement IDs appear in brackets on each design element, e.g. [D-10].

---

## 1. Overview

```
 UI (framework TBD)                       pure, no I/O                 storage
 ───────────────────        ─────────────────────────────────      ─────────────
 screens, timers ──calls──▶ repo/entries.ts ──uses──▶ domain/validate.ts
                            repo/settings.ts          domain/summary.ts
                            repo/undo.ts              time/zones.ts, time/days.ts
                                 │
                                 └──Dexie transactions──▶ db/schema.ts ──▶ IndexedDB
                                                          db/migrations/*
 Injected dependencies (repo/deps.ts): now(), zone(), uuid(), deviceId
```

Rules for the layers:

- UI framework, boot sequence and service worker: see
  `docs/design/pwa-shell.md` (issue #4, ADRs 0012–0018, proposed).
- Only `src/repo/*` and `src/db/*` touch Dexie. UI never calls Dexie directly
  except to wrap repository reads in `liveQuery` for live updates [S-13].
- `src/domain/*` and `src/time/*` are pure functions: no Dexie, no clock, no
  host time zone. Everything they need (now, zones) is passed in. This is what
  makes TZ-02 and TZ-04 unit-testable [D-10, D-11].
- No module makes a network call [P-09]. Phase 2 adds `src/sync/*`, which talks
  to the repository's reserved sync hooks (section 6.4), not to Dexie.

---

## 2. Data shapes

### 2.1 Scalar conventions [D-03, D-10, ADR 0007, ADR 0009]

```ts
type UtcMs    = number;   // integer ms since 1970-01-01T00:00:00Z; Number.isSafeInteger
type IanaZone = string;   // e.g. 'America/New_York'; must be accepted by Intl.DateTimeFormat
type DayKey   = string;   // 'YYYY-MM-DD', a calendar day in the HOME zone
type Flag     = 0 | 1;    // IndexedDB cannot index booleans, so every flag is 0/1
type Uuid     = string;   // lowercase RFC 4122 v4, from crypto.randomUUID()
```

### 2.2 Entry (synced shape) [D-03, D-04, D-05, D-10, F-08, F-09, F-16]

This is the shape that is exported (D-09) and, in Phase 2, sent to and from the
server. Field order here is the canonical order for exports.

```ts
type EntryKind = 'diaper' | 'feed' | 'sleep' | 'solids';   // Phase 1 (solids: ADR 0024)
// Later: 'medicine' | 'temperature' (version 3), 'growth' | 'outing' (version 4,
// outings-and-growth.md §2).

interface LocationRef {                                 // [F-16, F-19]
  placeId: 'home' | Uuid | null;  // saved place id; null = typed, not saved
  name: string;                   // snapshot of the name at logging time, 1–80 chars
}

interface EntryCommon {
  id: Uuid;                 // made on the phone [D-03]
  kind: EntryKind;
  schemaVersion: number;    // shape version this record conforms to [N-07]
  createdBy: Uuid;          // deviceId of the phone that created it [D-03, F-09]
  createdAt: UtcMs;         // phone clock at creation; display only [D-03]
  updatedAt: UtcMs;         // phone clock at last local write; display only, never
                            // used to order or resolve conflicts [D-03, D-04]
  rev: number | null;       // server revision; null until synced; Phase 1 never
                            // changes it [D-04; one exception at D-04.1]
  deleted: Flag;            // 1 = tombstone; records are never hard-deleted [D-05]
  start: UtcMs;             // event time (point) or start (interval) [D-10, F-06]
  startZone: IanaZone;      // zone of the phone when start was recorded [D-10]
  end: UtcMs | null;        // see kind rules, 2.4 [D-10]
  endZone: IanaZone | null; // zone of the phone when end was recorded; null iff end null
  running: Flag;            // 1 = timer running: end is null and elapsed = now − start [F-04]
  location: LocationRef;    // default Home or the temporary default [F-16, F-19]
  comment: string;          // '' when none; trimmed; ≤ 1000 chars [F-08]
}

interface DiaperEntry extends EntryCommon {             // [F-03]
  kind: 'diaper';
  details: { type: 'wet' | 'dirty' | 'both' };
}

interface FeedEntry extends EntryCommon {               // [F-01 milk feeds; solids are their own kind, ADR 0024]
  kind: 'feed';
  details: BreastFeed | BottleFeed;
}
interface BreastFeed {                                  // one feed = one entry [ADR 0011]
  method: 'breast';
  segments: BreastSegment[];      // ordered by time; ≥ 1; see 2.4.1
}
interface BreastSegment {                               // one stretch on one side
  side: 'left' | 'right';
  start: UtcMs;
  startZone: IanaZone;            // zone of the phone when this side started [D-10]
  end: UtcMs | null;              // null only for the last segment of a running feed
  endZone: IanaZone | null;       // null iff end null
}
interface BottleFeed {
  method: 'bottle';
  milk: 'breast_milk' | 'formula';
  amount: { value: number; unit: 'oz' | 'ml' };         // as entered [F-13, ADR 0008]
}

interface SleepEntry extends EntryCommon {              // [F-02, F-15, F-17]
  kind: 'sleep';
  details: {
    type: 'nap' | 'night';
    rating: 1 | 2 | 3 | 4 | 5 | null;   // put-down rating; null = not rated [F-15]
    settleMinutes: number | null;       // time to put down, whole minutes [F-17]
  };
}

interface SolidsEntry extends EntryCommon {             // [F-01 solids, F-18, ADR 0024]
  kind: 'solids';
  details: {
    food: string;                       // normalised one-line name, 1–80 chars
    liking: number | null;              // 1–5 whole number; null = not recorded
    reaction: 'none' | 's' | 'm' | 'l'; // default 'none'
    amount:                             // one amount; null = not recorded
      | { value: number; unit: 'oz' | 'ml' }   // volume as entered [F-13, ADR 0008]
      | { value: number; unit: 'scale' }       // 1–5 whole number
      | null;
    mixedWith: 'nothing' | 'formula' | 'breast_milk' | 'other' | null;  // null = not recorded
  };
}

type Entry = DiaperEntry | FeedEntry | SleepEntry | SolidsEntry;
```

Field rules, form rules and examples for solids: `docs/design/solids.md` §2.

### 2.3 Stored record (Entry + local-only state) [D-07, ADR 0009]

```ts
interface LocalState {
  dirty: Flag;       // 1 = changed locally since the last server ack (always 1 in Phase 1)
  localSeq: number;  // +1 on every local write to this record; Phase 2 ack guard
}
type EntryRecord = Entry & LocalState;
```

`dirty` and `localSeq` are never part of an export's entry data and are never
sent to the server as data.

### 2.4 Kind rules: point vs interval [F-01, F-02, F-03, F-04, D-10]

| Kind / subtype | Shape | `end` / `endZone` | `running` allowed | Timer [F-04] |
| --- | --- | --- | --- | --- |
| diaper | point | always null | never (0) | no |
| feed, `breast` | interval made of side segments (2.4.1); entry `start`/`end` mirror the first/last segment | required when `running = 0`; null when running | yes | yes, with side switching |
| feed, `bottle` | point with optional end | optional (null = no end recorded) | never (0) (Q2, resolved) | no |
| sleep | interval | required when `running = 0`; null when running | yes | yes |
| solids | point (ADR 0024; one time, as bottles, ADR 0023) | always null | never (0) | no |
| growth | point (ADR 0051) | always null | never (0) | no |
| outing | interval (ADR 0052) | required when `running = 0`; null when running | yes | yes |

Derived values (computed, never stored):

```ts
effectiveEnd(e, now) = e.running ? now : (e.end ?? e.start)
durationMs(e, now)   = effectiveEnd(e, now) − e.start      // pure UTC subtraction [D-10]
isPoint(e)           = e.running === 0 && (e.end === null || e.end === e.start)
```

At most one running entry per kind (`sleep`, `feed`, `outing`) at a time on one phone.
Starting a second is a `ConflictError`; the UI offers to stop the first.
A sync or an import may bring a second one that another phone started: both run, and each can be switched, stopped and
undone (ADR 0076).

#### 2.4.1 Breast-feed segments [F-01, F-04, F-05, D-10, ADR 0011]

One breast feed is one entry, however many times it switches sides (Q1,
resolved). `details.segments` is the ordered list of stretches on one side.

Invariants (checked by validation, 5.1):

1. At least one segment; at most `SEGMENTS_MAX` (20, a typo guard).
2. Each `side` is `left` or `right`. Two segments in a row may be on the same
   side (e.g. a pause, then the same side again).
3. Each segment: `start ≤ end` when `end` is set; `endZone` null iff `end` null.
4. In order, no overlap: `segments[i].end ≤ segments[i+1].start`. Gaps are
   allowed (burping, a pause).
5. Only the last segment may be open (`end = null`), and only while the entry
   is running. Running ⇔ last segment open.
6. The entry mirrors the segments: `start`/`startZone` = first segment's,
   `end`/`endZone` = last segment's (both null while running). The repository
   derives these; validation rejects a mismatch. This keeps the `start`,
   `[kind+start]` and `running` indexes and every day query unchanged.
7. The whole feed still obeys `end − start ≤ MAX_INTERVAL_MS`.

Running feed and side switching [F-04]: `startBreastFeed(side)` saves the entry
with one open segment. `switchSide(id)` closes the open segment at `now()` with
`endZone = zone()` and opens a segment on the other side starting at the same
instant with `startZone = zone()`. `stopTimer(id)` closes the open segment and
the entry. Each step is a committed write, so the current side and every
switch survive an app close; elapsed times are recomputed from UTC on reopen.

Derived values (pure, `src/domain/time-rules.ts`):

```ts
segmentMs(s, now)    = (s.end ?? now) − s.start
sideMs(e, side, now) = Σ segmentMs(s, now) for s in e.details.segments where s.side === side
feedingMs(e, now)    = Σ segmentMs(s, now) over all segments    // excludes gaps
durationMs(e, now)   = effectiveEnd(e, now) − e.start            // includes gaps (as above)
currentSide(e)       = e.running ? last segment's side : null
```

Example: left 9:00–9:12 PM, pause, right 9:15–9:25 PM. Entry 9:00–9:25 PM;
`durationMs` 25 min, `feedingMs` 22 min, `sideMs(left)` 12 min,
`sideMs(right)` 10 min; it counts as one feed and "time since last feed"
starts at 9:00 PM. If a feed crosses home midnight, per-day side time is the
overlap of each segment with the day (`overlapMs`); the feed is counted on the
day of its start.

### 2.5 Settings and meta [F-09, F-13, F-16, F-19, D-11]

Two stores, split by whether the value is shared by both phones:

**`deviceMeta`** (this phone only, never synced):

```ts
type DeviceMeta =
  | { key: 'deviceId';  value: Uuid }               // made once on first open [D-03, F-09]
  | { key: 'units';     value: 'us' | 'metric' }    // default 'us' [F-13] (see Q7)
  | { key: 'persisted'; value: boolean };           // old rows only; no longer written (#75, ADR 0047)
// Reserved for Phase 2 (not written in Phase 1): 'lastPulledRev', 'deviceToken', 'lastSyncAt'
```

**`sharedSettings`** (synced in Phase 2; one last-writer-wins register per key):

```ts
interface SharedSetting<K extends string, V> {
  key: K;
  value: V;
  schemaVersion: number;
  updatedAt: UtcMs;      // display only
  rev: number | null;
  dirty: Flag;
  localSeq: number;
}
// Keys:
//   'homeZone'           → IanaZone, default 'America/New_York'           [D-11]
//   'tempLocation'       → LocationRef | null, default null (Home applies) [F-19]
//   'parentName:<uuid>'  → string, display name for a deviceId           [F-09]
//   'baby'               → { birthDate, sex } | null, not seeded (version 4,
//                          outings-and-growth.md §2.3)                    [S-07]
//   'pair:…'             → true | null, four key forms, reserved in version 4; written by the
//                          answers to "Logged twice?" (same-event.md §5.1, §6.1)                   [D-12]
```

**`places`** (saved places, synced) [F-16, F-19]:

```ts
interface PlaceRecord {
  id: 'home' | Uuid;     // Home has the fixed id 'home' so both phones agree
  name: string;          // 1–80 chars
  schemaVersion: number;
  createdBy: Uuid; createdAt: UtcMs; updatedAt: UtcMs;
  rev: number | null; deleted: Flag; dirty: Flag; localSeq: number;
}
```

Home is seeded on first open (`{ id: 'home', name: 'Home' }`) and cannot be
deleted. Renaming a place does not rewrite old entries; entries keep the name
snapshot, and `placeId` keeps the link. How S-16 groups places and tells Home
from away: `stats-and-charts.md` 4.7.

Default location for a new entry [F-16, F-19]:
`tempLocation ?? { placeId: 'home', name: <current name of place 'home'> }`.
The temporary default has no expiry: it stays across restarts and midnight
until cleared.

---

## 3. Time handling [D-10, D-11, ADR 0006, ADR 0007]

### 3.1 Rules

1. Every instant is stored as UTC epoch ms. Durations are UTC subtraction,
   nothing else.
2. Each endpoint stores the IANA zone of the phone at the moment it was
   recorded: `startZone` when the entry is created or a timer started;
   `endZone` when the timer is stopped (TZ-02) or the end first set. Breast-feed
   segments do the same per segment endpoint: a side switch after a zone
   change records the new zone on both the closed and the new segment [F-01].
3. The device zone is read fresh at each write via the injected `zone()`
   dependency (default `Intl.DateTimeFormat().resolvedOptions().timeZone`). It
   is never cached by the app.
4. Editing a time keeps that endpoint's zone. A wall time typed into an editor
   is interpreted in the zone of the endpoint being edited; for a new entry, in
   the device zone (Q6, resolved). Adding an end where there was none (bottle)
   uses `startZone` for `endZone`. An edited segment keeps its zones; a segment
   added by an edit takes the entry's `startZone`.
5. Home zone (`sharedSettings.homeZone`) is applied only at read time: timeline
   day, today totals, display. Nothing stored depends on it, so changing it
   re-buckets everything at once [D-11].
6. Day membership in the home zone:
   - point entry: the day containing `start`;
   - interval entry (including running, with end = now): every day it overlaps;
   - counts (feeds, diapers) and bottle volume: the day of `start`; a breast
     feed with several segments is one feed;
   - durations (sleep totals, per-side feeding time): split at home-zone
     midnights; the parts sum to the whole duration, so there is no gap or
     overlap (TZ-04). Q4, resolved: split.
7. Display: times show in the home zone. An endpoint also shows its own local
   time when the UTC offset of its zone at that instant differs from the home
   zone's offset at that instant [D-11]. (Zones with the same offset, e.g.
   America/Detroit vs America/New_York, show no second time.)
8. Typed local time to UTC (`fromLocal`) uses "compatible" disambiguation: a
   time inside a spring-forward gap moves forward by the gap length; a time
   inside a fall-back overlap resolves to the earlier instant.
9. No code may use the host's implicit local time zone. CI runs the unit suite
   with `TZ=UTC` and with `TZ=Asia/Kolkata` (+05:30) to catch it.

### 3.2 Module boundary and signatures

```ts
// src/time/zones.ts — Intl wrappers; pure except deviceZone()
export function deviceZone(): IanaZone;                       // default zone() dependency
export function isValidZone(zone: string): boolean;
export function offsetMinutes(instant: UtcMs, zone: IanaZone): number;  // e.g. −300 for EST
export interface LocalParts { year: number; month: number; day: number;   // month 1–12
                              hour: number; minute: number; second: number; weekday: number }
export function toLocalParts(instant: UtcMs, zone: IanaZone): LocalParts;
export function fromLocal(p: Omit<LocalParts, 'weekday'|'second'> & { second?: number },
                          zone: IanaZone): UtcMs;            // rule 8

// src/time/days.ts — home-zone calendar days; pure
export function dayKeyOf(instant: UtcMs, homeZone: IanaZone): DayKey;
export interface Bounds { start: UtcMs; end: UtcMs }          // half-open [start, end)
export function dayBounds(day: DayKey, homeZone: IanaZone): Bounds;
  // start = first instant of the day: local 00:00, or the first instant after a
  // gap if 00:00 does not exist in that zone on that day
export function addDays(day: DayKey, n: number): DayKey;     // calendar arithmetic, zone-free
export function overlapMs(a: Bounds, b: Bounds): number;
export function splitByDay(interval: Bounds, homeZone: IanaZone):
  Array<{ day: DayKey; start: UtcMs; end: UtcMs }>;          // parts sum to interval length

// src/time/format.ts — display helpers; pure
export function formatClock(instant: UtcMs, zone: IanaZone): string;     // '9:00 PM'
export function zoneAbbrev(instant: UtcMs, zone: IanaZone): string;      // 'EST', 'CST'
export function needsLocalTime(instant: UtcMs, zone: IanaZone, homeZone: IanaZone): boolean; // rule 7

// src/domain/time-rules.ts — entry-level derived time; pure
export function effectiveEnd(e: Entry, now: UtcMs): UtcMs;
export function durationMs(e: Entry, now: UtcMs): number;
export function overlapsDay(e: Entry, day: Bounds, now: UtcMs): boolean;
export function segmentMs(s: BreastSegment, now: UtcMs): number;          // 2.4.1
export function sideMs(e: FeedEntry, side: 'left' | 'right', now: UtcMs): number;
export function feedingMs(e: FeedEntry, now: UtcMs): number;              // excludes gaps
export function currentSide(e: FeedEntry): 'left' | 'right' | null;
```

### 3.3 Worked example: TZ-02 (travel during a timer)

Home zone `America/New_York`. Fake clock and fake zone injected into the
repository.

| Step | Clock (UTC) | `zone()` | Action | Stored |
| --- | --- | --- | --- | --- |
| 1 | 2027-01-15T02:00:00Z (`Date.UTC(2027,0,15,2,0)`) | America/New_York | `startSleep({type:'night', rating:null, settleMinutes:null})` | start = 02:00Z, startZone = America/New_York, end = null, running = 1 |
| 2 | 2027-01-15T03:00:00Z | America/Chicago | (phone changes zone; nothing written) | unchanged; elapsed shown = 1 h |
| 3 | 2027-01-15T04:00:00Z | America/Chicago | `stopTimer(id)` | end = 04:00Z, endZone = America/Chicago, running = 0 |

Expected:

- `durationMs = 7_200_000` (2 h).
- Start shows "9:00 PM" in its own zone (EST). End shows "10:00 PM" in its own
  zone (CST).
- Timeline (home zone, Eastern): 9:00 PM – 11:00 PM on day `2027-01-14`; the
  end also shows local "10:00 PM CST" because offsets differ (−360 vs −300).
- `listByDay('2027-01-14')` contains the entry; `listByDay('2027-01-15')` does
  not.

Variant across home midnight: start 2027-01-15T04:30Z (11:30 PM EST, Jan 14),
switch to Chicago, stop 2027-01-15T06:30Z (1:30 AM EST = 12:30 AM CST, Jan 15).
Duration 2 h; `splitByDay` gives 30 min on `2027-01-14` and 90 min on
`2027-01-15`; the entry is listed on both days.

Breast-feed variant: `startBreastFeed('left')` at 2027-01-15T02:00Z in New
York; the phone switches to Chicago; `switchSide(id)` at 02:10Z; `stopTimer(id)`
at 02:25Z. Segments: left 02:00Z–02:10Z (startZone New York, endZone Chicago),
right 02:10Z–02:25Z (both zones Chicago). Entry startZone New York, endZone
Chicago; `sideMs` left 10 min, right 15 min; `durationMs` 25 min.

Point variant: a diaper logged in Chicago at 2027-01-15T05:30Z (11:30 PM CST on
Jan 14) belongs to home day `2027-01-15` and shows "12:30 AM" with local
"11:30 PM CST".

### 3.4 Worked example: TZ-04 (daylight saving nights)

Home zone `America/New_York`. 2027 US DST: spring forward Sunday 14 March
(02:00 EST → 03:00 EDT); fall back Sunday 7 November (02:00 EDT → 01:00 EST).

Day bounds:

| Day | `dayBounds(...).start` | `.end` | Length |
| --- | --- | --- | --- |
| 2027-03-13 | 2027-03-13T05:00Z | 2027-03-14T05:00Z | 24 h |
| 2027-03-14 | 2027-03-14T05:00Z | 2027-03-15T04:00Z | 23 h |
| 2027-11-06 | 2027-11-06T04:00Z | 2027-11-07T04:00Z | 24 h |
| 2027-11-07 | 2027-11-07T04:00Z | 2027-11-08T05:00Z | 25 h |

Spring night: 10:00 PM 13 Mar (EST) to 6:00 AM 14 Mar (EDT)
= 2027-03-14T03:00Z to 2027-03-14T10:00Z.

- `durationMs = 25_200_000` (7 h).
- `splitByDay`: `2027-03-13` → 2 h (03:00Z–05:00Z); `2027-03-14` → 5 h
  (05:00Z–10:00Z); sum 7 h.
- Display: "10:00 PM" – "6:00 AM".

Fall night: 10:00 PM 6 Nov (EDT) to 6:00 AM 7 Nov (EST)
= 2027-11-07T02:00Z to 2027-11-07T11:00Z.

- `durationMs = 32_400_000` (9 h).
- `splitByDay`: `2027-11-06` → 2 h (02:00Z–04:00Z); `2027-11-07` → 7 h
  (04:00Z–11:00Z); sum 9 h.

Typed-time edge cases (`fromLocal`, zone New York):

| Typed local time | Situation | Result (UTC) |
| --- | --- | --- |
| 2027-03-14 02:30 | in the spring gap | 2027-03-14T07:30Z (shown as 3:30 AM EDT) |
| 2027-11-07 01:30 | in the fall overlap | 2027-11-07T05:30Z (the earlier, EDT one) |
| 2027-11-07 01:30 EST (second occurrence) | via an instant, not a typed time | 2027-11-07T06:30Z; sorts after the EDT 1:30 |

"No gap or overlap": for every day of 2027, `dayBounds(d).end ===
dayBounds(addDays(d, 1)).start`, and day lengths are 24 h except 23 h on
14 March and 25 h on 7 November.

Both cases should be run twice: as pure tests on `src/time/*` and as
repository tests (start/stop a timer with a fake clock and zone, then
`listByDay` and `summarizeDay`).

---

## 4. Storage (Dexie / IndexedDB)

### 4.1 Database and tables [D-01, D-07, ADR 0008]

Database name `baby-tracker` (tests pass their own name and factory).

```ts
// src/db/schema.ts
export const SCHEMA_VERSION = 2;          // 2 since solids (ADR 0024, §7.3)

const V1_STORES = {
  entries:        'id, start, [kind+start], running, dirty',
  places:         'id, dirty',
  sharedSettings: 'key, dirty',
  deviceMeta:     'key',
};
db.version(1).stores(V1_STORES);
db.version(2).stores(V1_STORES)          // indexes unchanged
  .upgrade(tx => /* every entries, places, sharedSettings record →
                    migrateRecord(record, table, 1), assigned to ctx.value;
                    see §7.3 */);
```

Only indexed fields appear in the store strings; all other fields are stored
as-is. Solids use the same indexes: `[kind+start]` with kind `solids` gives
the latest solids entry and the recent foods (`solids.md` §5.1).

| Index | Used by | Requirement |
| --- | --- | --- |
| `id` (primary) | get, update, delete, import merge | D-03, F-07 |
| `start` | day timeline: range `[dayStart − MAX_INTERVAL_MS, dayEnd)` | F-11, S-13, D-11 |
| `[kind+start]` | latest of a kind (reverse, first not deleted) | F-05 |
| `running` | running timers of any age | F-04 |
| `dirty` | pending changes (count now, push list in Phase 2) | D-06, D-07 |

### 4.2 Queries

```
listByDay(day, homeZone):
  b = dayBounds(day, homeZone)
  A = entries.where('start').between(b.start − MAX_INTERVAL_MS, b.end, incl, excl)
  B = entries.where('running').equals(1)            // timers started any time ago
  result = (A ∪ B by id)
           .filter(deleted === 0)
           .filter(point ? b.start ≤ start < b.end
                         : start < b.end && effectiveEnd(e, now) > b.start)
           .sort(start, then createdAt, then id)     // stable order
latestByKind(kind):
  entries.where('[kind+start]').between([kind, MIN], [kind, MAX]).reverse()
         .filter(deleted === 0).first()
listRunning():
  entries.where('running').equals(1).filter(deleted === 0)
countPending():
  sum over entries, places, sharedSettings of where('dirty').equals(1).count()
```

`MAX_INTERVAL_MS = 24 h` is a validation rule (an interval longer than that
cannot be saved; see Q5), so the widened range finds every completed interval
that overlaps the day. Running timers are found by the `running` index
whatever their age.

Today totals are not a query: `summarizeDay` (5.3) runs on the result of
`listByDay(today)`.

### 4.3 Opening the database [D-07, N-07]

```ts
// src/db/open.ts
export function openDb(opts?: {
  name?: string;                                 // default 'baby-tracker'
  indexedDB?: IDBFactory; IDBKeyRange?: typeof IDBKeyRange;   // tests inject fake-indexeddb
}): Promise<AppDb>;
```

On open: Dexie runs any pending upgrades; refuse a database newer than this
code (native version guard, #38, §7.3: close and throw `VersionError` before
anything is written); seed `deviceId`, place `home` and
`homeZone` if missing (a read-only check first; one idempotent rw transaction
only when something is missing, so an ordinary open takes no write lock: #75,
ADR 0047, `pwa-shell.md` §9.5); call
`navigator.storage.persist()` once when available [D-07]. The answer is no longer
stored (#75): nothing reads `deviceMeta.persisted`, and old rows are ignored. (Proposed in `pwa-shell.md` §9.3: an additive
`awaitPersistence` option so the app shell does not wait for this answer.) On a `versionchange` event (a newer app version
opened in another tab) let what is in progress finish, close the db, then reload, or keep the screen when it holds typed
input (§7.4.8).

### 4.4 Size estimate [N-10]

One entry is about 350–450 bytes of structured data (a breast feed adds
about 120 bytes per side segment); with four secondary
indexes, budget about 1 KB per entry in IndexedDB. Two years of synthetic data
(~15,000 events, S-08) ≈ 15 MB, well under 100 MB. Tombstones are kept forever
(D-05) and are included in that count.

---

## 5. Domain rules (pure)

### 5.1 Validation [F-01, F-02, F-03, F-06, F-08, F-15, F-16, F-17, D-03, D-10]

`validateEntry(e: Entry, ctx: { now: UtcMs; mode: 'user' | 'import' }): Issue[]`
returns a list of `{ field, code }` issues; empty means valid. `mode: 'import'`
(and Phase 2 remote records) skips the "not in the future" checks, since the
other phone's clock may be ahead (SYNC-06).

Constants live in `src/domain/limits.ts`:

```ts
EARLIEST_TIME_MS     = Date.UTC(2020, 0, 1)  // catches seconds-vs-ms and zero bugs
LATEST_TIME_MS       = Date.UTC(2100, 0, 1)  // fixed, clock-independent; keeps every time inside
                                             // the range Date and Intl can format (#12, decision 143)
FUTURE_TOLERANCE_MS  = 5 * 60_000            // user input may be at most 5 min ahead
MAX_INTERVAL_MS      = 24 * 3_600_000        // Q5 (resolved)
COMMENT_MAX          = 1000
PLACE_NAME_MAX       = 80
BOTTLE_MIN           = { oz: 0.5, ml: 5 }    // smallest bottle, same as the form (#30)
BOTTLE_MAX           = { oz: 32, ml: 1000 }  // typo guard; Q13 (resolved)
SETTLE_MAX_MINUTES   = 240                   // typo guard; Q13 (resolved)
SEGMENTS_MAX         = 20                    // breast-feed side segments; typo guard
FOOD_NAME_MAX        = 80                    // solids food name (same as PLACE_NAME_MAX)
SOLIDS_VOLUME_MIN    = { oz: 0.1, ml: 3 }    // inclusive (solids.md §2.3)
SOLIDS_VOLUME_MAX    = { oz: 16, ml: 500 }   // inclusive; typo guard
SCALE_MIN = 1; SCALE_MAX = 5                 // solids liking and amount scale
RECENT_FOODS_MAX     = 8                     // food chips on the solids form
RECENT_FOODS_SCAN    = 200                   // most solids records read for the chips
```

Common rules:

| Field | Rule |
| --- | --- |
| `id` | lowercase UUID v4 pattern |
| `kind` | one of `diaper`, `feed`, `sleep`, `solids` (anything else, including Phase 3 kinds, is rejected in Phase 1) |
| `schemaVersion` | equals `SCHEMA_VERSION` after migration |
| `createdBy` | UUID |
| `createdAt`, `updatedAt` | safe integers from `EARLIEST_TIME_MS` to `LATEST_TIME_MS` (all modes); `updatedAt ≥ createdAt` |
| `rev` | null or a positive safe integer (`Number.isSafeInteger`) |
| `deleted`, `running` | 0 or 1 |
| `start` | safe integer from `EARLIEST_TIME_MS` to `LATEST_TIME_MS` (all modes, code `too-late` above); in user mode ≤ now + `FUTURE_TOLERANCE_MS` |
| `startZone` | `isValidZone` |
| `end` | null, or safe integer ≤ `LATEST_TIME_MS` with `start ≤ end`, `end − start ≤ MAX_INTERVAL_MS`; in user mode ≤ now + tolerance. Breast-segment times follow the same bounds |
| `endZone` | null exactly when `end` is null; else `isValidZone` |
| `running` | 1 only for timer kinds (2.4), and then `end` must be null |
| `location` | `name` equals `normalizePlaceName(name)` (`not-normalized`), has a visible character (`no-visible`), 1–80 chars after normalising; `placeId` is `'home'`, a UUID, or null. **Both user and import mode** (amended 2026-12-09, security review of `entry-logging-ui.md` §3.2) |
| `comment` | string, equals `normalizeComment(comment)` (`not-normalized`: NFC, LF only, no controls except LF and tab, no bidi controls, no lone surrogates, trimmed), ≤ 1000 chars. **Both modes** (amended 2026-12-09) |

Per-kind rules:

| Kind | Rules |
| --- | --- |
| diaper | `details.type` ∈ wet, dirty, both; `end` null; `running` 0 |
| feed / breast | `segments` is an array of 1–`SEGMENTS_MAX` items; each `side` ∈ left, right; each segment's `start`/`end` follow the same time rules as the entry's (safe integers, ≥ `EARLIEST_TIME_MS`, not in the future in user mode, `start ≤ end`) and its zones are valid with `endZone` null iff `end` null; segments in order with no overlap (`seg[i].end ≤ seg[i+1].start`, gaps allowed); only the last segment may be open, and it is open iff `running = 1`; entry `start`/`startZone` equal the first segment's and `end`/`endZone` equal the last segment's; not running ⇒ `end` required (2.4.1) |
| feed / bottle | `milk` ∈ breast_milk, formula; `amount.unit` ∈ oz, ml; `amount.value` finite, ≥ `BOTTLE_MIN[unit]`, ≤ `BOTTLE_MAX[unit]`, at most 2 decimals; `running` 0; `end` optional |
| sleep | `type` ∈ nap, night; `rating` null or integer 1–5; `settleMinutes` null or integer 0–240; not running ⇒ `end` required |
| feed (any) | `details.method` ∈ breast, bottle (`method: 'solids'` is rejected: solids are their own kind, ADR 0024) |
| solids | `details.food` follows the place-name rule with `normalizeFoodName` (= `normalizePlaceName`): string, normalised, 1–`FOOD_NAME_MAX` chars, a visible character; `liking` null or whole number 1–5; `reaction` ∈ none, s, m, l (required; the repository fills `none` when the input omits it); `amount` null or `{ value, unit }` with unit `scale` (whole number 1–5) or `oz`/`ml` (finite, `SOLIDS_VOLUME_MIN[unit]`–`SOLIDS_VOLUME_MAX[unit]`, at most 2 decimals); `mixedWith` null or ∈ nothing, formula, breast_milk, other; `end` null; `running` 0. Both modes. Issue codes: `solids.md` §4 |

`validatePlace` applies the same `name` rule as `location.name` above, in both
modes. The repository normalises names and comments before validating every
user write, so user input is cleaned rather than refused; only stored or
imported data that is not normalised is refused. `normalizePlaceName`,
`normalizeComment` and `hasVisibleChar` live in `src/domain/text.ts`; see
`docs/design/entry-logging-ui.md` §3.2 for the exact character rules.

The rating prompt for night sleep (F-15) is UI; the data rule is only that the
rating is optional for both types and editable at any time, including while
the timer runs.

### 5.2 Time since last [F-05]

```ts
// src/domain/summary.ts
timeSinceLast(latest: Entry | undefined, now: UtcMs):
  | null                                        // no entry of that kind
  | { state: 'running'; since: UtcMs }          // timer running since `since`
  | { state: 'ago'; since: UtcMs; ms: number }  // ms = now − since
```

Anchor (`since`) per kind (Q3, resolved): feed → entry `start`, which for a
breast feed is the start of its first segment (side switches never reset it;
a running breast feed shows `state: 'running'` since that start, and the UI can
show `currentSide`); bottle → its `start`; sleep → `end` (time awake), or
running; diaper → `start`. Deleted entries never count (`latestByKind` skips
them). Solids are not a feed (ADR 0024): `latestByKind('feed')` never returns
one. Since ADR 0085 Home also reads the last solids entry, and "Last feed" counts
from the newer of the two by `start`; a running breast feed stays `running`.

### 5.3 Today totals [S-13]

```ts
summarizeDay(entries: Entry[], day: Bounds, now: UtcMs, unit: 'us' | 'metric'): {
  sleepMs: number;            // Σ overlap of each sleep with the day, running up to now
  napSleepMs: number; nightSleepMs: number;
  feedCount: number;          // feed entries whose start is in the day; one entry = one feed,
                              // however many side segments it has (Q1)
  bottleVolume: { value: number; unit: 'oz' | 'ml' };  // bottles started in the day, in display unit
  breastMs: { left: number; right: number };  // Σ overlap of each segment with the day, open segment up to now
  diapers: { total: number; wet: number; dirty: number };  // 'both' counts in wet and dirty (Q14)
  outsideMs: number;          // outings and walks, cut to the day and to now, overlaps counted once
}
```

`breastMs` is cheap to provide and makes per-side time testable now; whether
the home screen shows it is a UI choice.

Solids entries are ignored by every field of `summarizeDay`: `feedCount`
counts `kind: 'feed'` only and `bottleVolume` bottles only (ADR 0024,
`solids.md` §7.1, pending PO question Q1 there).

Time outside (also on the S-13 card list) is `outsideMs`, added in Phase 3 with
outings (#158, `outings-and-growth.md` §6; hidden in Phase 1, Q8). Only valid,
live outings count; a running one ends now.

### 5.4 Units [F-13]

`src/domain/units.ts`: `ozToMl`, `mlToOz` (1 oz = 29.5735295625 ml), returning
unrounded numbers; rounding to 2 decimals happens only when displaying. Weight
and temperature conversions come with Phase 3 kinds.

---

## 6. Repository API (the UI's boundary)

### 6.1 Dependencies [D-03, D-10]

```ts
// src/repo/deps.ts
interface Deps {
  now(): UtcMs;            // default Date.now
  zone(): IanaZone;        // default deviceZone()
  uuid(): Uuid;            // default crypto.randomUUID() (ADR 0005)
  deviceId: Uuid;          // loaded from deviceMeta at startup
}
createEntryRepository(db: AppDb, deps: Deps): EntryRepository;
createSettingsRepository(db: AppDb, deps: Deps): SettingsRepository;
```

### 6.2 Entries

```ts
// Input form of a segment: zones may be omitted and are filled by the repository.
type SegmentInput = Omit<BreastSegment, 'startZone' | 'endZone'>
                  & { startZone?: IanaZone; endZone?: IanaZone | null };
type DetailsInput =
  | DiaperEntry['details'] | SleepEntry['details'] | BottleFeed
  | { method: 'breast'; segments: SegmentInput[] }
  | SolidsDetailsInput;
// Solids input: food required; omitted reaction → 'none', omitted liking,
// amount, mixedWith → null (filled by the repository) [F-18, solids.md §2.2]
type SolidsDetailsInput = Pick<SolidsEntry['details'], 'food'>
                        & Partial<Omit<SolidsEntry['details'], 'food'>>;

interface NewEntryInput {
  kind: EntryKind;
  details: DetailsInput;
  start?: UtcMs;                  // default now() [F-06]; must be omitted for breast feeds
  end?: UtcMs | null;             // default null; must be omitted for breast feeds
  location?: LocationRef;         // default tempLocation ?? Home [F-16, F-19]
  comment?: string;               // default '' [F-08]
}
type EntryPatch = Partial<{
  start: UtcMs; end: UtcMs | null;  // not for breast feeds (edit segments instead)
  location: LocationRef; comment: string;
  details: DetailsInput;          // replaced whole; must match the entry's kind
}>;
type TimerInput = { location?: LocationRef; comment?: string };
interface UndoToken { id: Uuid; before: Entry | null }   // null = the action was a create
interface WriteResult { entry: Entry; undo: UndoToken }

interface EntryRepository {
  // writes — each one: one Dexie rw transaction, updatedAt = max(now(), createdAt), dirty = 1,
  // localSeq = nextSeq(), full validation; throws ValidationError | NotFoundError | ConflictError
  create(input: NewEntryInput): Promise<WriteResult>;                       // F-01–03, F-06
  update(id: Uuid, patch: EntryPatch): Promise<WriteResult>;               // F-07
  softDelete(id: Uuid): Promise<WriteResult>;                              // F-07, D-05
  restore(id: Uuid): Promise<WriteResult>;                                 // N-09 (undo delete)
  startSleep(details: SleepEntry['details'], input?: TimerInput): Promise<WriteResult>;   // F-02, F-04
  startBreastFeed(side: 'left' | 'right', input?: TimerInput): Promise<WriteResult>;     // F-01, F-04
  switchSide(id: Uuid, at?: UtcMs): Promise<WriteResult>;                  // F-01, F-04; at default now()
  switchSideTo(id: Uuid, side: 'left' | 'right', at?: UtcMs): Promise<WriteResult | null>;  // null: already on `side` (#137)
  stopTimer(id: Uuid, at?: UtcMs): Promise<WriteResult>;                   // F-04; sleep or breast feed
  undoLast(): Promise<WriteResult | null>;                                 // N-09

  // reads — never return tombstones unless asked
  get(id: Uuid, opts?: { includeDeleted?: boolean }): Promise<Entry | undefined>;
  listByDay(day: DayKey, homeZone: IanaZone): Promise<Entry[]>;            // F-11, D-11
  latestByKind(kind: EntryKind): Promise<Entry | undefined>;               // F-05
  listRunning(): Promise<Entry[]>;                                         // F-04
  countPending(): Promise<number>;                                         // D-06 (shown in Phase 2)
  recentFoods(limit?: number): Promise<string[]>;                          // F-18; solids.md §5.1
}
```

Write rules:

- Another phone's clock may be ahead, so a stored entry can lie in this
  phone's future (sync-and-server.md §4.2, #230). Every write, to places too,
  sets `updatedAt` to the later of now and `createdAt`. The "not in the future"
  check looks only at times this write changes: a time the stored entry
  already holds passes. A Stop or Switch never ends a side that starts ahead
  of the clock before its start: it uses the start.
- `localSeq` is `nextSeq(stored)` on every write (`domain/write-rules.ts`): one
  more than a whole number, else 1 (#192, #46).
- `create`: fills `id = uuid()`, `createdBy = deviceId`,
  `createdAt = updatedAt = now()`, `rev = null`, `deleted = 0`, `running = 0`,
  `startZone = zone()`, `endZone = end ? zone() : null`, `dirty = 1`,
  `localSeq = 1`, `schemaVersion = SCHEMA_VERSION`, then validates.
  For a breast feed (a past feed typed in, F-06), `start`/`end` must not be
  given: segment zones left out become `zone()`, and the entry's
  `start`/`startZone`/`end`/`endZone` are copied from the first and last
  segment. `create` always makes a stopped entry; every segment must be closed.
- `startSleep`: as `create` with `running = 1`, `end = null`.
- `startBreastFeed(side)`: as `create` with `running = 1`, `end = null` and
  `segments = [{ side, start: now(), startZone: zone(), end: null, endZone: null }]`.
- Both timer starts reject with `ConflictError` if a non-deleted running entry
  of the same kind (`sleep` or `feed`) exists (checked inside the same
  transaction).
- `switchSide(id, at = now())`: the entry must be a non-deleted, running breast
  feed, else `ConflictError`. Closes the open segment (`end = at`,
  `endZone = zone()`) and appends `{ side: other side, start: at,
  startZone: zone(), end: null, endZone: null }`; the entry stays running.
  Validation applies (so `at` cannot be before the open segment's start,
  except as above, or in the future, and the segment count cannot pass `SEGMENTS_MAX`).
- `stopTimer(id, at = now())`: the entry must be running, else `ConflictError`;
  sets `end = at`, `endZone = zone()`, `running = 0`; for a breast feed it also
  closes the open segment with the same `at` and zone. Validates (so
  `end − start ≤ MAX_INTERVAL_MS`). There is no separate `stopFeed`.
- `update`: cannot change `id`, `kind`, `createdBy`, `createdAt`, `rev`,
  `deleted`, `running`, `schemaVersion`. Cannot set `end` on a running entry
  (use `stopTimer`). Rejects a deleted entry (`restore` first). Zones of edited
  endpoints are unchanged; an end added where there was none takes
  `endZone = startZone`.
- `update` of a breast feed: `start`/`end` in the patch are rejected; the patch
  replaces `details.segments` whole, and the entry's times are re-derived from
  the segments. A segment's omitted zones are taken from the existing segment
  at the same index, or from the entry's `startZone` for an added segment.
  While the feed is running, `details` cannot be patched (use `switchSide` /
  `stopTimer`); location and comment can. Changing `method` (breast ↔ bottle)
  is allowed on a stopped feed, with the new details validated whole.
- `create` / `update` of solids: the details are rebuilt to exactly
  `{ food, liking, reaction, amount: { value, unit } | null, mixedWith }`
  (unknown keys dropped), `food` goes through `normalizeFoodName`, omitted
  fields are filled as in `SolidsDetailsInput`. `update` replaces `details`
  whole. Solids are never running, so the timer functions refuse them
  (`ConflictError`). [F-18, ADR 0024]
- `softDelete`: sets `deleted = 1` (and leaves every other field as it was). A
  running entry is deleted as is; it then no longer counts as running.
- `restore`: sets `deleted = 0` on a tombstone. Allowed when `rev === null`
  (always true in Phase 1). For `rev !== null` Phase 2 decides (Q9, resolved:
  tombstones are final once synced; undo of a synced delete is a Phase 2
  design item).
- No repository function removes a record from any table. There is no
  `hardDelete` [D-05].
- Undo [N-09]: the repository keeps the last `UndoToken` in memory (one level,
  lost on app close). `undoLast()` is itself a normal write: undo of a create
  soft-deletes; undo of an update, `switchSide` or `stopTimer` writes the
  `before` fields back (so undoing a side switch reopens the previous segment
  and drops the new one; undoing a stop makes the timer run again); undo of a
  delete restores. After `undoLast()` the slot is empty. Undo is in memory
  only (Q12, resolved).

### 6.3 Settings

```ts
interface SettingsRepository {
  getDeviceId(): Promise<Uuid>;
  getHomeZone(): Promise<IanaZone>;              setHomeZone(z: IanaZone): Promise<void>;   // D-11
  getUnits(): Promise<'us' | 'metric'>;          setUnits(u): Promise<void>;                // F-13
  getTempLocation(): Promise<LocationRef | null>; setTempLocation(l: LocationRef | null): Promise<void>; // F-19
  getDefaultLocation(): Promise<LocationRef>;    // tempLocation ?? Home                     // F-16
  listPlaces(): Promise<PlaceRecord[]>;          // not deleted, Home first
  addPlace(name: string): Promise<PlaceRecord>;  renamePlace(id, name): Promise<void>;
  removePlace(id): Promise<void>;                // soft; 'home' cannot be removed
  getParentName(deviceId: Uuid): Promise<string | null>; setParentName(deviceId, name): Promise<void>; // F-09
}
```

Writes to `sharedSettings` and `places` follow the same write rules: bump
`updatedAt`, `dirty = 1`, `localSeq + 1`, never hard-delete.

**Home time zone control (#133) [D-11].** Settings, below Units: the stored
zone in plain words with its time now ("Eastern · 11:05 PM"), a native
`<select>`, and "Days and totals use this time zone. Your entries don't
change." The list holds Eastern, Central, Mountain, Arizona, Pacific, Alaska
and Hawaii, then every other zone of `Intl.supportedValuesOf('timeZone')`
(built in, offline; if it is missing or fails, a short fixed list and the
phone's zone). A stored zone outside the list (an import) is added and kept.
Saved on change; only that change writes the setting, never the phone's zone.
A failed write says so and shows the stored zone. A prepared export on the
same screen is dropped, because its `day_home` and file name use the old zone.
No schema or export format change.

Readers of the home zone, and when each follows a change:

| Reader | Follows |
| --- | --- |
| Home totals, night card and clock times; Timeline day, rows and zone label; "Last exported" in Settings | live query |
| Export and CSV `day_home`, `start_home`, `home_zone`, file name | each time a file is prepared |
| Entry and running-timer forms (time field zone suffix); medicine and temperature dates, "Newest recorded" lines and reading picker days; Catch up zone note, overlap days and day shown after saving; Import "Exported" date | when the screen next opens |

A form cannot be open while the parent changes the zone here (leaving a form
with typed input asks first). Typed and chosen times are in the phone's zone
(new entry) or the entry's own zone (edit), so the home zone never moves them.

### 6.4 Reserved for Phase 2 (names only; not built in Phase 1) [D-02, D-04, D-05]

```ts
listPending(limit: number): Promise<EntryRecord[]>;            // dirty = 1
markSynced(id: Uuid, pushedLocalSeq: number, rev: number): Promise<void>;
  // sets rev; clears dirty only if localSeq === pushedLocalSeq (ADR 0009)
applyRemote(records: Entry[]): Promise<void>;
  // server-origin writes: set rev, keep the remote updatedAt, dirty = 0,
  // do not bump localSeq, validate in 'import' mode
```

Push sends each dirty record with its current `rev` as the base revision; the
server assigns the new `rev` (D-04 compares revisions, never `updatedAt`).
An import keeps the `rev` of a readable record it replaces (§7.1), so the
push still says what this phone had seen (sync-and-server.md §5.2, #230).

### 6.5 Flow of a write (example: stop a sleep timer)

```
UI "Stop" ──▶ repo.stopTimer(id)
  1. t = deps.now(); z = deps.zone()
  2. db.transaction('rw', entries):
       a. rec = entries.get(id)            → NotFoundError if missing
       b. rec.deleted === 0 && rec.running === 1, else ConflictError
       c. before = synced fields of rec     (for the undo token)
       d. next = { ...rec, end: t, endZone: z, running: 0,
                   updatedAt: max(t, rec.createdAt), dirty: 1,
                   localSeq: nextSeq(rec.localSeq) }
       e. issues = validateEntry(next, { now: t, mode: 'user' })
          → ValidationError(issues) aborts the transaction, nothing written
       f. entries.put(next)
  3. undo slot = { id, before }
  4. return { entry: next (synced fields), undo }
  ▶ Dexie liveQuery re-runs listByDay / latestByKind / listRunning → UI updates (S-13)
  ▶ Phase 2: the sync module sees dirty = 1 and pushes (D-02)
```

For a breast feed, step 2d also closes the open segment
(`segments[last].end = t`, `segments[last].endZone = z`).

Second flow: switch sides on a running breast feed [F-01, F-04]:

```
UI "Switch to right" ──▶ repo.switchSide(id)
  1. t = deps.now(); z = deps.zone()
  2. db.transaction('rw', entries):
       a. rec = entries.get(id)            → NotFoundError if missing
       b. rec.deleted === 0 && rec.running === 1 && rec.kind === 'feed'
          && rec.details.method === 'breast', else ConflictError
       c. before = synced fields of rec
       d. open = last segment; segs = [...closed segments,
            { ...open, end: t, endZone: z },
            { side: other(open.side), start: t, startZone: z, end: null, endZone: null }]
          next = { ...rec, details: { method: 'breast', segments: segs },
                   updatedAt: max(t, rec.createdAt), dirty: 1,
                   localSeq: nextSeq(rec.localSeq) }
          (entry start/end unchanged: still running, end null)
       e. validateEntry(next, { now: t, mode: 'user' }) → abort on issues
       f. entries.put(next)
  3. undo slot = { id, before }; 4. return { entry, undo }
```

Every write resolves only after the IndexedDB transaction commits, so a saved
entry survives an immediate app close [D-01, D-07].

---

## 7. Schema versioning and migrations [N-07, ADR 0010]

- `SCHEMA_VERSION` (an integer, starts at 1) equals the Dexie version. Any
  change to tables, indexes or record shape bumps it by one.

  | Version | Change | Migration |
  | --- | --- | --- |
  | 1 | First release: diaper, feed (breast, bottle), sleep | — |
  | 2 | New entry kind `solids` (#33, ADR 0024). Tables and indexes unchanged | `v002.ts`: sets `schemaVersion: 2`, nothing else (§7.3) |
  | 3 | New entry kinds `medicine` and `temperature` (#71, ADR 0031). Tables and indexes unchanged | `v003.ts`: sets `schemaVersion: 3`, nothing else (`medicine-and-temperature.md` §7) |

  Rules for the next version: §7.4.5.
- Every record (`entries`, `places`, `sharedSettings`) and every export carries
  `schemaVersion`.
- Each step N→N+1 has a pure function in `src/db/migrations/vNNN.ts`:
  `migrate(record: unknown, table: 'entries' | 'places' | 'sharedSettings'): unknown`.
  Dexie's `db.version(N+1).stores(...).upgrade(tx => ...)` maps every record
  through it; the importer runs the same chain on older exports. Because
  the importer feeds it untrusted records, every step must be a total
  function: it reads own properties only, never uses `Object.assign` or
  spreads nested file objects into a prototype-bearing target, and returns
  a value for any input (the importer catches a throw as
  `record/migrate-failed`, export-import.md §5.2).
- All released versions stay declared in `src/db/schema.ts`.
- Import refuses an export whose `schemaVersion` is greater than the app's.
- The app refuses to open a database whose native version is greater than its
  own (guard in `openDb`, #38, §7.3); Dexie alone does not refuse it.

### 7.1 Export envelope (JSON) [D-09]

```ts
interface ExportFile {
  format: 'baby-tracker-export';
  schemaVersion: number;
  exportedAt: UtcMs;
  exportedBy: Uuid;          // deviceId
  appVersion: string;
  entries: Entry[];          // all, including tombstones; no dirty/localSeq
  places: Omit<PlaceRecord, 'dirty' | 'localSeq'>[];
  sharedSettings: Omit<SharedSetting<string, unknown>, 'dirty' | 'localSeq'>[];
  unreadable?: { table: 'entries' | 'places' | 'sharedSettings'; record: unknown }[];
                             // stored records that fail validation, as JSON-safe copies;
                             // never imported (export-import.md §2.3, ADR 0027)
}
```

Full design of the formats, screens and tests: `docs/design/export-import.md`.
`deviceMeta` is never exported; #12 adds the device-local key
`lastExportAt: UtcMs` (no schema bump, like `ratingSkipped`).

Import (#12 owns the code; these rules are fixed here):

1. Parse; check `format`.
2. Envelope version: `schemaVersion` must be a whole number from 1 to
   `SCHEMA_VERSION`. A larger one is refused ("newer than this app") **before
   any record is read**; anything else that is not a whole number ≥ 1 is
   refused as a damaged file.
3. Per record: its own `schemaVersion` must be a whole number from 1 to the
   envelope's version, else the whole file is rejected. The record is migrated
   from **its own** version (`migrateRecord(record, table, record.schemaVersion)`),
   not from the envelope's, so a file that mixes versions migrates each record
   correctly.
4. Rebuild each record from the fixed field list of its table (§2.2, §2.5);
   `details` go through the same per-kind cleaner as user writes and
   `location` is rebuilt to `{ placeId, name }`. Unknown keys are dropped,
   never stored (decision 32). User text is not rewritten: an un-normalised
   name or food fails step 5.
5. Validate each in `'import'` mode (shared settings with
   `validateSharedSetting`, export-import.md §5.5).
6. In one transaction, re-plan against the stored records and write: an
   `id`/`key` not present is inserted with `dirty = 1`, `localSeq = 1`; an
   existing one follows the clock-free merge rule of export-import.md §6
   (ADR 0027): identical → unchanged; a tombstone on either side wins (D-05);
   an untouched seed (`home`, `homeZone`) or an unreadable local record takes
   the file's copy (kept deleted if the damaged local record was deleted);
   otherwise this phone's copy is kept. Replacements get `dirty = 1`,
   `localSeq = nextSeq()`. A new record gets **`rev = null`**, and so does a
   damaged one that is replaced; a readable record that is replaced keeps the
   phone's `rev`, never the file's (#230). `rev` is never used to decide, nor
   `updatedAt`. An import that
   would change a running entry, or leave two timers of one kind running, is
   refused.

Any refused or invalid record aborts the whole import with nothing written.
Steps 1–5 plus the merge plan, with no writes, are the dry run (#12) used to
check a backup file. CSV is export only (columns in export-import.md §3; CSV
import is not required by D-09).

### 7.2 What a v1→v2 migration test looks like (illustration only)

Suppose v2 adds `details.leak: boolean` to diapers (default `false`) and an
index on `updatedAt`.

1. Pure function: `migrateV1toV2(v1Diaper)` returns the same record with
   `details.leak = false`, `schemaVersion = 2`, every other field equal;
   non-diaper records only change `schemaVersion`.
2. Database: with a fresh `IDBFactory`, open a Dexie built from the frozen
   `tests/fixtures/schema/v1.ts` (version 1 stores string), add the synthetic
   records from `tests/fixtures/exports/v1-sample.json` (including a tombstone
   and a running timer), close. Open the same name and factory with the app's
   `openDb()`. Expect: same record count and ids in every table; every record
   `schemaVersion = 2`; diaper `leak = false`; tombstone still `deleted = 1`;
   running timer still found by `listRunning()`; `dirty`/`localSeq` unchanged;
   the new index answers a query.
3. Import: importing `v1-sample.json` into an empty v2 database gives the same
   result as step 2.
4. Guard: Dexie's version equals `SCHEMA_VERSION`; a migration file exists for
   every step from 1 to `SCHEMA_VERSION`.

### 7.3 Version 2: solids (the real v1 → v2 step) [N-07, F-18, ADR 0024]

Why a bump when no stored record changes: version 2 records can have
`kind: 'solids'`, which a version 1 app rejects. With the bump, a version 1
app refuses a version 2 export cleanly at the version check instead of
aborting on an "unknown kind" record, and Phase 2 peers can tell which shapes
the other understands (ADR 0010: a record-shape change bumps the version).

Pure step, `src/db/migrations/v002.ts`:

```ts
export const migrateV2: MigrationStep = (record, _table) =>
  ({ ...record, schemaVersion: 2 });     // every table; no other field changes
```

Registered in `migrations/index.ts` as `steps[2]`. The runner already copies
the input (`structuredClone`), so the step never mutates it.

Dexie upgrade (`db.version(2)`, §4.1): in the upgrade transaction, for each of
`entries`, `places` and `sharedSettings`, replace every record with
`migrateRecord(record, table, 1)`. `deviceMeta` has no `schemaVersion` and is
not touched.

How the record is replaced matters: inside
`tx.table(t).toCollection().modify((value, ctx) => …)` the migrated record
**must be assigned to `ctx.value`** (or the table rewritten with `bulkPut`
after reading it in the same transaction). Dexie ignores the return value of
a `modify` callback, so `modify(v => migrateRecord(v, t, 1))` silently writes
nothing. N-07.11 reads the raw records to catch this.

#### 7.3.1 Prerequisite: old code refuses a newer database (#38)

Dexie does **not** stop old code from opening a newer database. Dexie 4.4.7
opens without forcing a version; when the browser raises a version error and
the installed stores are compatible with the declared ones (true here: version
2 keeps the version 1 stores), it reopens at the installed version. A version
1 build would therefore open a version 2 database silently, read solids
records it does not know, seed and write version 1 records into it.

The guard, in `openDb` (`src/db/open.ts`), after `await db.open()` and before
`seed()`, `persist()` or any other write:

```ts
if (Math.floor(db.backendDB().version / 10) > SCHEMA_VERSION) {   // native version is 10 × Dexie's version
  db.close();
  throw new Dexie.VersionError('Database is newer than this app');   // no data in the message
}
```

`classifyBootError` already maps `VersionError` to `db-too-new`
(`pwa-shell.md` §9.4), so the existing screen shows ("This copy of the app is
older than your data; reload to update", plus `update.check()`). No records
are written. Test N-07.9 belongs to #38.

Native versions 11 to 19 are the same major: Dexie 4.4.7 schema-patch mode can
bump a same-major database to such a version (for example when an index is
missing), and it must still open, hence the `Math.floor`. Known limit: that
patch step could alter a newer database's schema if a newer schema ever
removed or changed a store; tracked in issue #42, design in §7.4.

Order: #38 ships first, in a version 1 build deployed to Pages and loaded on
the phone, **before #33 merges**. Then every copy that can ever meet a version
2 database already has the guard. Builds from before #38 do not; the "never
roll back a deploy that raised `SCHEMA_VERSION`" rule (ADR 0014) stays.

#### 7.3.2 Prerequisite: a verified backup (decision 120)

The upgrade runs on the parents' real data the first time the version 2 app
opens, and updates apply by themselves at a cold start (`decideUpdate`,
ADR 0014). So #33 does not merge to `main` until the backup gate in
`solids.md` §10 is met (#12 deployed; a JSON export taken on the phone, kept
under On My iPhone; the file passes #12's dry run; PO confirms).

#### 7.3.3 Rules

- Not a user edit: `updatedAt`, `dirty` and `localSeq` are kept exactly, so the
  upgrade adds no pending changes (`countPending()` unchanged) and, in Phase 2,
  pushes nothing.
- Every record is kept as stored except `schemaVersion`: tombstones (still
  deleted), running timers (still running), records that fail validation, and
  unknown keys are all left byte-equal apart from `schemaVersion`. The upgrade
  never validates, cleans or drops anything (N-07.10).
- All or nothing: if any step throws, Dexie aborts the upgrade transaction;
  the native version stays 10 and every raw record is unchanged (N-07.8).
  Nothing is deleted.
- Upgrade failure has its own boot error kind, **`db-upgrade-failed`** (not
  `unknown`): `classifyBootError` maps Dexie's upgrade error (the name
  Dexie 4.4.7 actually raises, `UpgradeError` with the step's error as inner;
  pinned by a test) to it. Text: the data is safe and unchanged, the app needs
  a fix. "Try again" reloads, which re-runs the **same** upgrade on the same
  data; a deterministic failure fails again, which is expected and harmless.
  The screen shows no data and offers no delete (pwa-shell §9.4). This is an
  additive change to `BootErrorKind` in #33.
- Later (not for this identity step): before any **non-identity** migration
  ships, the `db-upgrade-failed` screen gains a raw IndexedDB dump (read-only
  export of the stored records as they are), so the parents can keep their
  data even when the new code cannot open it.
- Time: the upgrade runs inside `openDb`, which boot races against the 4 s
  watchdog (ADR 0017). Measure it in WebKit with about 5,000 synthetic records
  (N-07.11); it must stay well under the watchdog (fail above 2 s). If the
  watchdog ever fires during an upgrade, the screen says `db-timeout` while
  the transaction may still commit; a reload before that rolls it back and
  starts again. Measured since: 16.8 s for 5,000 records (decision 279). §7.4
  replaces this rule.
- Another open tab with the version 1 app gets `versionchange`, closes the
  database and reloads (§4.3; from app 0.2.0 on, §7.4.8). An app older than the stored data is refused by
  the #38 guard (§7.3.1) and shows `db-too-new`.
- Import: a version 1 export runs the same step from each record's own
  version (§7.1); a version 2 export into a version 1 app is refused at the
  envelope check.
- Fixtures: keep `tests/fixtures/schema/v1.ts` and `exports/v1-sample.json`
  frozen; add `schema/v2.ts` and `exports/v2-sample.json` (synthetic, with
  solids entries of both amount types and a solids tombstone).

Tests: N-07.5 to N-07.8, N-07.10 and N-07.11 in `docs/design/solids.md` §13;
N-07.9 (the §7.3.1 guard) in #38. The existing §10
N-07.1/N-07.2 tests, which run from version 1 to `SCHEMA_VERSION`, now
exercise this step for real.

### 7.4 Safe upgrades on a large history (#112, #42) [N-07, N-04, D-05, D-07, N-10, P-01, ADR 0049]

Status: accepted; parts 1 and 2 built (the manual N-07.25 and N-07.26 are not run).
No schema change is part of this design. Revised 2026-12-23 for part 1, after its tests were written: guarded factory, no automatic
reload after a refused reopen, every write counted, newer-data text. Revised again
2026-12-23 after the security review: keep line on the boot error screens, one rule
for every failed reopen, waiting reloads cancelled, where the notice shows. §7.4.8 (#153,
ADR 0056, accepted) adds what the old tab does when another tab upgrades.

#### 7.4.1 The problem, checked against the code

| Finding | Where |
| --- | --- |
| An upgrade rewrites every record in one transaction. 5,000 records took 16.8 s in local WebKit (decision 279), about 3.4 ms each. At that speed the 4 s watchdog fires from about 1,200 records, and two years (15,700) take about 53 s. The speed on a phone is not known | `schema.ts`, `boot.ts` |
| An upgrade that nothing blocks is never reported: `upgrade` is only sent after `blocked`. The screen then says `db-timeout (open)` and suggests closing the app | `open.ts` |
| "Try again" reloads. The browser then rolls the upgrade back and it starts from zero, so with enough records it can never finish | `boot.ts`, `error.ts` |
| If another tab closes after `db-blocked` is shown, the upgrade starts behind that screen, and "Try again" interrupts it | `boot.ts` |
| Full storage during an upgrade is shown as `db-upgrade-failed` or `unknown`, not `quota`, because the cause is wrapped in another error | `schema.ts`, `boot-error.ts` |
| The "too new" check runs after Dexie has opened the database. If a newer version lacked a store or index this build declares, Dexie would first add it to the newer database (#42) | `open.ts`; Dexie 4.4.7 `dexieOpen` |
| If the browser closes the connection, Dexie reopens it by itself without that check, so an old build can write to a newer database | Dexie 4.4.7 `onclose` |
| A stray page error while the database is opening ends boot for good | `boot.ts` |
| Each pending version rewrites every record again, so a phone two versions behind does the work twice | `schema.ts` |

None of the upgrade interruptions above loses data: the upgrade is one IndexedDB
transaction, so it is stored completely or not at all, as long as it waits for
nothing else (rule 5).

#### 7.4.2 How the app knows

| State | Signal | Step reported |
| --- | --- | --- |
| Newer than the app | the stored version, read before Dexie opens and checked again on every Dexie open: `newer(v)` = `floor(v / 10) > SCHEMA_VERSION` | `open`, then `VersionError` |
| Not needed | the stored version is current, or there is no database yet | `open`, `check` |
| Needed, blocked by another tab | the browser's `blocked` event (as in #75) | `blocked` |
| Running | `upgrade` has been reported, **and** neither has `check` nor has `openDb` settled | `upgrade`, then progress |
| Finished | `openDb` resolves; the upgrade has committed | `check` |
| Failed | `openDb` rejects; nothing was changed. No longer "running" | none; the error kind says why |

```ts
// src/db/open.ts
readNativeVersion(factory, name): Promise<number>   // 0 = no database
  // indexedDB.open(name) with no version: never upgrades. Behind another tab's upgrade it waits.
  // No database: upgradeneeded with oldVersion 0 → abort, so none is created.
  // Closes its connection in onsuccess, before Dexie opens.

openDb:                                   // new options: onProgress(recordsDone),
                                          // onReopenFailed(error), reload()
  onStep('open')
  v = await readNativeVersion(...).catch(() => 0)   // only a successful read can refuse;
  if newer(v): throw VersionError                   // any other failure falls through to Dexie,
                                                    // which retries UnknownError itself
  db = new AppDb(name, { indexedDB: guardedFactory(real), ... })   // every open Dexie makes goes through it
  db.on('ready', checkVersion, true)                // true = runs on EVERY open, including
                                                    // Dexie's own reopen; replaces the check
                                                    // after db.open()
      // db.backendDB() is null (closed again while opening) → throw, never a TypeError
      // newer → throw VersionError: Dexie closes, nothing is written
  await db.open()
  // a rejection after 'upgrade' that is not a VersionError: storage full anywhere in the error
  // chain → QuotaExceededError; anything else → UpgradeError (no longer 'unknown')
  // A browser that aborts with writes still queued leaves Dexie to fail on something else. So upgradeTo
  // takes the upgrade transaction's own error when that is QuotaExceededError, and only then.
  // 'upgrade' is reported once: by the first upgradeTo, or earlier by the blocker leaving (#75)

AppDb.open()     // overridden, as transaction() is. Dexie calls db.open() for every reopen.
                 // After openDb has resolved, a rejection, or an open that ends with no
                 // connection → onReopenFailed(error), once, before db.writes.whenIdle()
                 // can resolve; a rejection is passed on. whenIdle() also waits until
                 // the open has settled (§7.4.8)

on 'versionchange' → once: whenIdle() → close for good
                     → (opts.reload ?? location.reload)()       // boot decides there, §7.4.8

guardedFactory(real):                     // real = opts.indexedDB ?? Dexie.dependencies.indexedDB;
                                          // none → pass nothing, Dexie raises MissingAPIError as today
  open(name, version?): if version is given and newer(version): throw VersionError
                        else real.open(...)         // without a version, pass only the name
                        without a version, before returning the request: add a 'success'
                        listener that closes the connection if newer(req.result.version)
  cmp, databases, deleteDatabase: bound to real; databases only if real has it
                        // after the close for good (§7.4.8) every open is refused and any
                        // connection that still arrives is closed

// src/db/schema.ts: every version from 2 on declares .upgrade(upgradeTo(N)), a native async function
upgradeTo(N)(tx):
  if this tx is new: from = N - 1; report 'upgrade'   // Dexie calls only the pending versions,
                                                      // oldest first, so the first one says
                                                      // where the database started
  if N < SCHEMA_VERSION: return                       // schema changes only, no records touched
  for entries, places, sharedSettings:                // the one pass
    modify: start = own schemaVersion is a whole number >= 1 ? min(it, from) : from
            ctx.value = migrateRecord(record, table, start, SCHEMA_VERSION); count; report
  // reports are plain calls inside try/catch: a failing screen can't abort the upgrade

// src/ui/boot-error.ts
createWatchdog(ms, onTimeout): { start(), stop() }    // withWatchdog stays, built on it

// src/ui/boot.ts
watchdog 4 s          → started with openDb; stopped at 'upgrade'; started afresh (4 s) at the
                        'check' that follows an upgrade
onStep 'upgrade'      → the "Updating your data" screen, at once; wake lock (optional chaining,
                        try/catch and .catch, so neither a missing API nor a late refusal fails boot)
until openDb settles  → no screen is final, and stray window errors and rejections are ignored;
                        openDb's own result decides
watchdog fires        → today's timeout screen, and boot keeps waiting for the same openDb
openDb resolves       → the app starts, exactly once, over whatever is shown
wake lock             → released at the 'check' after the upgrade, when openDb settles, or when an error screen takes over
openDb rejects        → the error screen for that kind, with its button
Try again             → reloads, except while an upgrade is running (7.4.2)
'db-upgrade-failed'   → also calls update.check(), as 'db-too-new' does, to fetch a fixed build;
                        the next start applies it

// src/ui/boot.ts                                     // part 1; #153 splits the reloads, §7.4.8
autoReload()  → env.reload(), unless nothing can be saved any more or something is typed.
                Given to the update client
closedForUpgrade()                                    // given to openDb as `reload`, §7.4.8
onReopenFailed(error)                                 // see "A reopen that fails" below
  from now on neither of the two reloads
  app is ready  → app.showStopped(); void update.check()
  still booting → fail(error): the error screen for that kind

// src/ui/app.ts: createApp also returns showStopped()
showStopped()  → shows the notice (7.4.3) and hides the update banner
Reload button  → if forms.guardLeave(env.reload): env.reload()
```

**No change to newer data, on any open** [N-07, D-05, D-07]. The `ready` check alone
is too late. When the stored version is higher, the browser refuses Dexie's open;
Dexie then opens without a version, and if a store or index it declares is missing, it
opens again at the installed version + 1 (40 → 41) to add it. That is the only way
Dexie can alter a newer database, and `guardedFactory` refuses exactly that open.
Dexie then opens without a version once more, no longer patches, and the `ready`
check refuses the database and closes it. A patch of the app's own version (30 → 31)
still works.

No window is left in which newer data can change, also when the version rises between
the read and the open: the browser compares versions as part of each open, so an open
at 30 or 31 fails on a database at 40, and an open at 41 never leaves the app. What
remains is harmless: Dexie may hold a connection and a read-only look at the store
definitions for a moment. No record is read, and a newer app's upgrade waits at most
until that connection closes. The first read stays, because it refuses a newer
database at boot with one short open and no transaction. Builds without the guard
can't be fixed, so rule 1 of §7.4.5 stays.

The open without a version has its own guard. If `db.close()` lands while it is in
flight (a waiting reload after `versionchange`, say), Dexie rejects the open, but the
request still succeeds later: Dexie keeps that connection and `ready` never runs, so
the next save would write into the newer database. So `guardedFactory` adds a
`success` listener to that request before Dexie adds its handler, and it closes a
newer connection as it arrives. A read or save that then meets the closed connection
makes Dexie reopen, which is checked and refused like any other. A current database,
or a patch of it, is left open.

Passing our own factory switches off Dexie's Safari 14 start-up workaround. The app
needs iOS 15.4, which doesn't have that bug.

**A reopen that fails** [N-07, F-04, D-07]. After the browser closes the connection,
Dexie opens again at the next read or write. If that open fails, Dexie keeps the
database closed for the rest of the session. The cause may be newer data (the check
above), the connection closing again while it opens, or an error from storage. One
rule covers them all: **once a reopen has failed, nothing can be saved, the app says
so in a notice, and only a tap reloads.**

- The app keeps the screen. A reload already waiting on `whenIdle()`, for a newer
  version in another tab or for an app update, is cancelled.
- The app can't tell what the failed access was for: Stop reads the timer before it
  writes, so what fails is a read, just as when a screen is opened. So the notice
  shows for every failed reopen, and neither `failed()` nor a check for typed input is
  needed. No save of any kind is lost silently. The cost is one tap when nothing was
  at stake.
- Recovery is the Reload tap. Boot then opens the database again, or shows the
  newer-data screen or another error screen. The app doesn't retry by itself: a
  passing fault would then depend on every screen reporting its own failed write.
- Not covered: iOS ends the app in the background before the parent sees the notice.
  A reopen that never answers is not a failure: a waiting save shows #75's "Not saved
  yet" dialog after 5 s.

**Reloads over typed input (#153).** This rule settles one case: a reopen has failed
before the reload, so the reload is cancelled and the input stays. Part 1 left three:
the reload while the connection is good; the reload after the connection has closed but
before anything has tried to reopen it; and an app-update reload over input typed after
it was asked for. §7.4.8 settles all three.

**Every write is a counted transaction** [D-07, F-13]. Other reloads (an app update, a
newer version in another tab) wait for `db.writes`. Part 1 counts only
`db.transaction('rw', …)`; §7.4.8 makes `whenIdle()` wait for reads too. Two writes
bypassed it: `setUnits` and `setLastExportAt`.
Both move into `db.transaction('rw', db.deviceMeta, …)`. Rule: no repository writes
to a table outside a `db.transaction('rw', …)`.

**A version read that never answers** [N-04, N-07]. The 4 s boot watchdog is enough;
the read gets no timer of its own. Going on to Dexie would not help, because its open
waits for the same browser storage. The parent sees `db-timeout (open)`, whose text
fits: another tab, or close the app fully. Try again only reloads, which drops the
waiting request. The read has no version, so it can't start an upgrade, and it closes
its connection even if it answers late. If it does answer behind the timeout screen,
Dexie may start an upgrade there. The updating screen then replaces the timeout screen,
and its Try again does nothing (part 2). A reopen makes no such read.

**Where a record starts.** An old build may have written an older record into a
newer database (before the check on every open). Such a record starts at its own
version, so it skips no step. A missing or unusable `schemaVersion`, or one higher
than the database's, counts as the database's version: the upgrade never aborts
over it, and every record ends at `SCHEMA_VERSION`. A step may therefore meet a
field it would add, and leaves it as it is (rule 4).

`openDb` reports `open` for the version read too, so the steps #75's tests expect
stay the same. The read adds one short open to every boot; N-04.10 guards its cost.

**Faster upgrades.** The one pass writes each record once however many versions
are pending, inside the same single transaction. A record at version `k` gets
steps `k+1` to `SCHEMA_VERSION`, the same chain the importer runs, so phones one,
two or more versions behind end with the same records. It relies on rules 4
and 6. It saves nothing for a phone only one version behind. Writing in batches
needs no change: Dexie 4.4.7 `modify` already reads and writes 200 records at a
time. A hand-written `toArray` + `bulkPut` loop, or a larger `modifyChunkSize`,
might be faster. Neither is measured; N-07.25 comes first.

```
boot ─ read version ─┬ newer ──────────────────────────> "older than your data"
      (read failed:  ├ current / none ─ open ─ check ──> app
       go on to open)└ older ─ open ─┬ blocked > 4 s ──> "open in another tab" ─ tab closes ─┐
                                     └ upgrade, one pass <───────────────────────────────────┘
                                         │ "Updating your data", progress, no watchdog
                                         ├ commit ─ check (4 s again) ──> app
                                         └ abort ──> "could not update" / "out of storage"
later: browser closes the connection ─ Dexie reopens ─┬ works ──> carry on
                                                      └ fails (newer, closed again, storage error)
                                                          ──> screen kept, notice, waiting reloads cancelled
                                                          ──> Reload tapped ──> boot again
```

#### 7.4.3 What the parent sees

"Keep line" below: *Your entries are stored inside this app, so don't delete it or
clear website data.*

| State | Title | Text | Button |
| --- | --- | --- | --- |
| Running (new) | Updating your data | The app is changing how your entries are stored. This can take a few minutes. Keep the app open and the phone unlocked. *(progress: "1,200 done")* + keep line | none |
| Running, no progress for 2 minutes | Updating your data | as above, plus: This is taking longer than expected. Close the app fully and open it again. The update starts over, and your entries stay as they are. It goes again when progress resumes | none |
| Timeout (`db-timeout`) | The app is taking too long to open | It may also be open in a browser tab. If so, open that tab, let any saving finish, close it, then tap Try again. If not, close the app fully and open it again. + keep line | Try again |
| Blocked (`db-blocked`) | The app is open in another tab | Open the app in that tab or window and let any saving finish. Then close it, come back and tap Try again. + keep line | Try again |
| Other error (`unknown`) | Something went wrong | Try again. If it keeps happening, close the app fully and reopen it. + keep line | Try again |
| Failed | The app could not update your data | as today + keep line | Try again |
| Storage full | The phone is out of storage | as today + keep line | Try again |
| Newer data | This copy of the app is older than your data | Reload to update. Your entries are safe. Nothing already saved is lost. To get the newer app, connect to the internet and tap Try again. If this screen comes back, wait a minute and tap Try again once more. + keep line | Try again |
| A reopen failed while the app is open, or another tab upgraded while something was typed here (§7.4.8) | (notice) | Nothing more can be saved until you reload, so trying again won't work. If you just entered or changed something, write it down, then tap Reload. What you see here may be out of date. + keep line | Reload |

**Keep line and safety** [D-07]. Every boot error screen that can appear over a
database on the phone ends with the keep line: all kinds except `no-indexeddb` and
`no-crypto-uuid`. A screen says the data is safe only where the app knows what
happened to it: newer data (nothing written), a failed upgrade and full storage
(rolled back). `db-timeout`, `db-blocked` and `unknown` say nothing about safety,
because storage that hangs or fails may not give the entries back.

The notice is a bar with `role="status"`, outside `main`, so a screen change doesn't
remove it. It is not a toast: a toast hides after 6 s and the next one replaces it.
Showing it twice changes nothing. Its button is at least 60 px high [N-01, N-02]. One
text covers every cause; after Reload, the error screen says which it was.

**The notice wins over a failure message.** "Couldn't stop. Try again." and the like
stay as they are, because they say truly that this action failed; the notice beside
them says that trying again won't work. No failure message changes for the notice.
Since #153, three other things do (§7.4.8): the last-dose and last-reading lines are
blanked, Home's care tiles are hidden, and a screen opened while the notice shows is
replaced by one line.

**A form that never loaded** [D-07]. The diaper, feed, bottle and sleep forms (past
entries too) and catch-up, when their first read fails for any reason, say "This form
couldn't be loaded. Nothing was entered or saved.": there is no entry to keep and
nothing to try again. A running timer's screen keeps its message, because its timer
is stored. Solids and medicine or temperature have load texts of their own. With the
notice already showing, no form is opened at all (§7.4.8).

**No data is not "no entries"** [D-07]. A screen that meets the failed reopen may stay
without data under the notice, but never says that there are none, or that an entry was
deleted: that would look like data loss. Screens say such things only after a read that
worked, so Home shows no night text before its first one. A Home left open past
midnight under the notice shows zeros for the new day. That is accepted: nothing can
have been saved on this phone since.

**Where the notice is visible** [N-01, D-07]. Wholly inside the visible part of the
screen, from the failed reopen until Reload:

- on every route, and after a route change;
- at every scroll position;
- with the keyboard open. `position: sticky` or `fixed` alone isn't enough, because
  iOS moves the visible area down and the top of the page leaves it. The notice is
  fixed and follows `window.visualViewport` (`offsetTop`, on `resize` and `scroll`),
  below the status bar.

The page gets top padding and `scroll-padding-top` of the notice's height, so a
failure message or a focused field that scrolls into view stops below it, and every
control can be scrolled clear of it. #75's "Not saved yet" dialog stays in front of
it; that dialog closes when the waiting saves settle.

**The newer-data screen offers no export** [D-09]. An older build doesn't know the
newer fields and rules, so its file could leave data out or change its meaning, and
importing that file later could spread the damage. The data itself is untouched, and
the newer app exports it in full. The first Try again fetches the newer app when the
phone is online; a later one starts it, hence the two steps in the text.

A small history shows the updating screen only briefly. It has no button because a
tap could only restart the work. The 2 minutes restart at every progress report
and when the app becomes visible again (the wake lock is also asked for again
then). Either also takes the advice away: it would tell the parent to close an
upgrade that is running. It comes back after 2 more minutes without progress.

The screen is a `main` with the existing `.error-screen` layout, under
`data-state="upgrading"`, and shows a count but no data [N-01, N-02, P-09]. A
screen reader reads a status region whole at each change, so the title and body are
in one `role="status"` region and the advice in a second one, which is on screen,
empty, from the start and is so announced once when it arrives. The count is in
neither: it would be read out at every record.

#### 7.4.4 Interruptions

| What happens | Result |
| --- | --- |
| The phone locks or the parent switches app | iOS may pause the page or end the transaction (platform knowledge, to check on the phone). Paused: it carries on when the app returns. Ended: rolled back, "could not update", Try again runs it again |
| iOS kills the app, the parent closes it, or the battery dies | Rolled back. The next open starts the upgrade again from the old data |
| Storage is full | Rolled back, "out of storage". An upgrade may briefly need extra space, even though the stored size hardly changes (N-10) |
| The app is opened in a second tab meanwhile | It waits behind the upgrade, may show `db-timeout`, and opens by itself afterwards. It can't interrupt the upgrade |
| The blocking tab closes late | The upgrade starts, the screen changes, the app opens without a tap |
| A stray page error | Ignored until `openDb` settles. If it did break the upgrade, the advice after 2 minutes without progress applies |

An upgrade always starts from the beginning, so it must fit in one sitting. The
wake lock, where the phone supports it, stops the screen locking by itself; if it is
refused nothing changes, and the text asks for the same thing.

**What keeps the data safe:** one transaction for all tables; the old data stays in
place until the commit; the app never deletes a database or a record in an upgrade
(D-05); no network is involved (P-01); and a verified export exists before the build
ships (D-09, rule 7).

#### 7.4.5 Rules for every later schema version

1. **Only add.** Every store and index of version N stays in version N+1 with the
   same definition. To change an index, add a new one under another name. Unused
   ones stay declared.
2. **Only add fields.** Never rename one, remove one or change its meaning or unit. A
   record without a new field must have a defined meaning.
3. **Not an edit.** An upgrade never touches `updatedAt`, `rev`, `dirty`, `localSeq`
   or `deleted`, so it adds nothing to sync (§7.3.3).
4. **Every version has `.upgrade(upgradeTo(N))`**, even if it only adds a
   store, and every data change is a pure per-record step in `migrations/vNNN.ts`.
   The app uses these to tell that an upgrade is running and where it started. A
   change that must read other records or create records can't use the one pass and
   needs its own design. A step keeps a new field that is already there.
5. **Inside an upgrade, wait only for its own transaction.** Waiting for anything else
   (a timer, `fetch`, a file) lets the browser commit it half done, and the database
   then opens normally. A WebKit test checks every record's version (N-07.34).
6. **Released schemas and results are frozen.** Freeze each version's schema and
   sample export as fixtures (versions 1 to 3 are frozen). Code may change if it gives
   the same output. A step that **throws** on a phone may be corrected, so that it
   accepts what broke it: the upgrade runs steps in order, so a later version can't
   get past it. The correction keeps the output for every input the step already
   handled, so phones that upgraded earlier agree with phones that upgrade later.
   Never roll back to a lower `SCHEMA_VERSION`: a withdrawn release keeps its
   number, and the fix goes forward (ADR 0014).
7. **Before release:** the version read and the check on every open (§7.4.2) have
   reached every phone in an earlier build; a JSON export from each phone passes the
   import check (decision 120); N-07.25, N-07.26 and N-07.34 pass; and the parents
   know to open the app when they have a few minutes, because updates apply by
   themselves at a cold start.
8. A step that does more than add fields also needs the raw data dump of §7.3.3.
9. **The tab that lets go runs the old build** (§7.4.8). So every build keeps the
   `versionchange` handler, and a screen that takes input registers it with the form
   guard in the release that adds the screen, not when the next version needs it.

Rule 7 sets the order. Builds already on the phones can't be changed later, so the
version read and the check on every open must ship at least one deploy before the
next schema version. The rest can ship with that version, since the new build is the
one that runs the upgrade.

**Version 4** (#156b, outings-and-growth.md §2.1): kinds `growth` and `outing` and the
setting `baby`; stores and indexes are those of version 3. The step `migrations/v004.ts`
only stamps `schemaVersion: 4`.

#### 7.4.6 Tests

"V", "P" and "M" as in `pwa-shell.md` §11. All data is synthetic. Until version 4
exists, the upgrade under test is version 2 to 3.

| ID | Level | Behaviour |
| --- | --- | --- |
| N-07.14 | V | A newer database without the `places` store, and one without the `dirty` index, is refused; its native version, stores, indexes and records are unchanged (fails today) |
| N-07.15 | V | With no database, the version read returns 0 and leaves none behind; `openDb` then creates and seeds it. The read's connection is closed before Dexie opens |
| N-07.16 | V | With no other tab, a v2 database gives the steps `open`, `upgrade`, `check`; a v1 database reports `upgrade` once |
| N-07.17 | V | The watchdog does not fire during `upgrade`, even after 5 minutes; after an upgrade of any length, a step that stays at `check` times out 4 s later, not sooner |
| N-07.18 | V | Storage full as a failed write, as a Dexie `ModifyError`, as an abort at commit and as an abort while writes are queued → `quota`; an abort with no cause, or for another reason while writes are queued, → `db-upgrade-failed`. Version and raw records unchanged each time |
| N-07.19 | V | **Interrupted:** 5,000 v2 records, a tombstone and a running timer; abort halfway. Everything is unchanged at v2. Opening again upgrades every record exactly once, with the bookkeeping fields kept [D-05, D-07] |
| N-07.20 | V | Each frozen schema is contained in the next, up to `SCHEMA_VERSION`, with the same definitions (needs a v3 snapshot) |
| N-07.21 | P | **Large history:** 5,000 v2 records, the page clock moved past 4 s during the upgrade. The updating screen has no button, no error screen appears, and the app opens by itself with every record once |
| N-07.22 | P | **Interrupted:** reload during that upgrade, then repeat by closing the page. The next open finishes it, with every record once |
| N-07.23 | P | `db-blocked` is on screen and the other tab closes: the upgrade runs and the app opens without a tap. A Try again tap that lands as it starts does not reload |
| N-07.24 | P | During an upgrade, a second tab that opens and reloads does not interrupt it, and a stray page error shows no error screen; both tabs end up ready |
| N-07.25 | **M** | iPhone and Android: time the upgrade of 5,000 and 15,700 records; over 30 s for 15,700 → reconsider option 4 of ADR 0049. Also record the longest gap between progress reports, from the start to `check`, so index building (the test build adds one) and commit are included. It must stay well under the 2 minutes. Note the OS version and whether the screen stays on |
| N-07.26 | **M** | iPhone and Android, during an upgrade: lock the phone, switch apps, force-close. Each time the next open ends with every record present. Note whether the wake lock held, the OS version, whether the screen stays on, and the longest gap between progress reports, which must stay well under the 2 minutes |
| N-07.27 | V | **One pass:** from the frozen v1 and v2 databases each record is written once, the result equals applying the steps one version at a time (also from a database at a patched native version 11), and `upgrade` is reported once |
| N-07.28 | V | **Frozen results and correction:** each released step turns the previous frozen sample into the next one, byte-equal. With a step that throws on one record, the data stays at its old version; with that step corrected, phones one and two versions behind both upgrade, and other records come out as before [D-07] |
| N-07.29 | P | Try again reloads: after an upgrade that fails, after one that fails for full storage (a write made to throw), and on the timeout screen when `check` hangs after an upgrade |
| N-07.30 | P | A stray error and a stray rejection while `openDb` is unsettled (blocked, then upgrading) end nothing: the app starts exactly once. If `openDb` then rejects, its error screen has a button |
| N-07.31 | V, P | The upgrade completes and no error screen appears with no `wakeLock` API, with a wake lock refused after the app has opened, and with a progress display that throws. A wake lock granted only after the upgrade has ended is released. A step report that throws when the blocking tab leaves doesn't abort the upgrade, and the report is made outside the upgrade's transaction |
| N-07.32 | V | The updating texts carry the keep line; none offers deletion [D-07] |
| N-07.33 | V | A version read that fails with an error other than "newer" goes on to Dexie, and the database opens |
| N-07.34 | P | **WebKit, for each new schema:** after the upgrade, every raw record carries `SCHEMA_VERSION` [D-07] |
| N-07.35 | P | The count rises during a large upgrade. The advice is absent while it rises, past 10 minutes of page clock, appears after 2 minutes without progress and goes when progress resumes. The screen is a `main`; the title with the body, and the advice, are each in a status region, and the count in none |
| N-07.36 | V, P | **Also in WebKit.** The connection is closed by the browser's `close` event and the database is now newer: the reopen is refused, nothing is written, and `onReopenFailed` is called once, before `db.writes.whenIdle()` resolves. Also without the `places` store or the `dirty` index: version, stores, indexes and records stay as they were [D-05, D-07]. In the running app the failed reopen also checks for an app update, so Reload can open the newer app |
| N-07.37 | V | In a one-pass upgrade, a record older than the database gets every step from its own version; records with a missing, unusable or higher `schemaVersion` get the database's steps, don't abort it, and end at `SCHEMA_VERSION` [D-07] |
| N-07.38 | P | As N-07.36 in the running app: opening a screen (also offline, back from the background), typed input, a save, Stop and a change of units each keep the screen and show the notice, which is still there after 10 s; typed input stays; no reload until Reload is tapped (with typed input it asks first), then exactly one, to the newer-data screen [D-07, F-04, F-13] |
| N-07.39 | V | Each boot error text except `no-indexeddb` and `no-crypto-uuid` carries the keep line; `db-timeout`, `db-blocked` and `unknown` claim nothing about safety; the newer-data text says how to get the newer app; none offers deletion [D-07] |
| N-07.40 | V | `setUnits` and `setLastExportAt` count in `db.writes.pending()` until they settle, and `whenIdle()` waits for them [D-07, F-13] |
| N-07.41 | V, P | **Also in WebKit.** The database becomes newer, without the `places` store, between the version read and Dexie's open: `VersionError`, and nothing in it has changed. A current database that lacks an index is still patched (30 → 31) and opens [D-05, D-07] |
| N-07.42 | V, P | **A waiting reload is cancelled.** `versionchange` has fired during a save of two steps, the browser closes the connection between them and the second step's reopen is refused: no reload, however long one waits, and the notice shows. The same with an app update's reload waiting on the save. With no failed reopen and nothing typed each still reloads exactly once (D-07.14, D-07.12) [D-07] |
| N-07.43 | V, P | **A reopen that fails for another cause:** the connection closes again before the check runs (no `TypeError`), or the open request fails. Each gives one `onReopenFailed`, nothing written, the save reports failure and the notice shows; no reload until the tap, after which the app is ready with the same records [D-07, F-04] |
| N-07.44 | P | The notice is wholly in view on every route, scrolled to the bottom, after a route change and with a stubbed `visualViewport` moved as by a keyboard, also by a `scroll` event alone. After a failed Stop, "Couldn't stop. Try again." and the notice are both readable, neither over the other. The update banner is gone; Reload is at least 60 px high [N-01, D-07, F-04] |
| N-07.45 | **M** | iPhone and Android, keyboard open, on a form and on a running timer: the notice is readable and Reload can be tapped. Uses a test build that shows the notice on request, on a separate origin as for N-07.25 [N-01] |
| N-07.46 | P | Home, Timeline, an edit form, each log form, catch-up and the temperature picker, opened after a failed reopen, show no "no entries", "None yet" or "deleted" text [D-07] |
| N-07.53 | V | `db.close()` while the reopen of a newer database is asking without a version, called directly and by way of `versionchange` and `whenIdle`: a read and a save are refused and the newer database is unchanged. A patch of this version still opens and reopens [D-05, D-07] |
| N-07.54 | P | A diaper, feed, bottle or sleep form, or catch-up, whose first read meets the failed reopen says "This form couldn't be loaded. Nothing was entered or saved.", not that a save failed. Opened once the notice shows, it gives "Reload to see your entries." (§7.4.8) [D-07] |
| N-07.86 | P | Another tab asks for a newer native version while the upgrade is halfway: the request waits, the upgrade commits whole, then this tab reloads once and shows the newer-data screen, with every record as the upgrade left it [D-07] |
| N-04.14 | **M** | Existing: a cold open is still under 2 s with the extra version read |

The browser tests of N-07.21 to .35 and .86 (`updating.spec.ts`) run in both browser projects,
WebKit and Chromium.

N-07.47 and .48 are in `fixtures-v3.test.ts`, N-07.50 to .52 in
`outings-and-growth.md` §9.5, and N-07.55 to .85 (#153) in §7.4.8.

- Existing tests that change in part 1: the `db-blocked` and `db-timeout` texts in
  N-04.19, N-04.21 and N-04.22 ("Entries already saved are safe." becomes the keep
  line).
- Existing tests that change in part 2: the `upgrade` case of N-04.19; N-04.21 and
  N-04.22 (the app now opens without the tap); N-07.13 can go back to 5,000 records.
- Part 1 tests written before the security review (commit 4477ed2) to replace:
  - the two "reloads once" tests of N-07.38: no reload, the notice, then one reload
    after the tap;
  - the "Not saved" toast, its text and `expectKept`: the notice;
  - the `db.writes.failed()` test of N-07.38: removed, nothing needs `failed()`;
  - in N-07.36, `onNewerData` becomes `onReopenFailed`, and the `failed()` order check
    becomes "called before `whenIdle()` resolves".
- N-07.25 and N-07.26 need a phone with an old, large, synthetic database. The test
  build must be served from a **different origin** (another host, not another path
  on the app's host: paths share storage, so on Android it would open the real
  database) **and** use a different database name. It seeds its own synthetic data.
- Full storage is hard to produce on a real phone; N-07.18 and N-07.29 are the
  evidence for it.

#### 7.4.7 Delivery in two PRs

| PR | When | Contents | Tests |
| --- | --- | --- | --- |
| 1 | Before Phase 2 | The version read; the guarded factory and the check on every open; the failed-reopen notice and the cancelled reloads; the two uncounted writes; the keep line on the boot error screens; the newer-data screen's text (only older builds show it, so they must already have it) | N-07.14, .15, .33, .36, .38 to .46, .53, .54; N-04.14, .19, .21, .22 |
| 2 | With or before the next schema version | Everything else in §7.4: updating screen, progress, watchdog, screens not final, failures, one pass | N-07.16 to .32 (manual .25, .26), .34, .35, .37, .86; the changed existing tests |

PR 1 reaches every phone at least one deploy before the next schema version (rule 7).
So does #153 (§7.4.8), a PR of its own.

#### 7.4.8 When another tab upgrades the database (#153) [N-07, F-04, F-09, F-10, F-16, F-21, D-05, D-07, D-09, ADR 0056]

Status: accepted, 2026-12-23, after two design reviews. No schema
change, no new dependency, no network call, no changed requirement. It must be live one
deploy before version 4: the tab that reloads runs the old build. The release is app
version **0.2.0** (0.1.0 before it), so an export shows whether a phone or browser has it.

**Where it happens.** Only where two contexts share one storage: on Android, a Chrome tab
and the installed app, or two Chrome tabs; on a computer, two tabs or windows of one
browser; on an iPhone, two Safari tabs. The iPhone's home-screen app has storage of its
own, so a Safari tab never affects it.

**What is wrong today**

1. The handler (`open.ts:114-124`) waits for writes, closes and reloads. It never asks
   whether something is typed.
2. `whenIdle()` (`pending-writes.ts:35-42`) counts only writes. A running screen's Stop
   reads the entry, then writes it. If the wait ends during that read, the write meets a
   closed database, and the reload wipes the message that says so.
3. In Settings, Reload drops a typed place name, new name or phone name without asking.

##### Behaviour

**Finish what is in progress, close, then reload on its own only if the screen has nothing
to keep. Reload asks first only if the parent typed or changed something.**

| Old tab when the other tab asks | What it does |
| --- | --- |
| Nothing typed, nothing in progress, no refusal shown on a form or a running timer's screen | Closes the database and reloads once, as today. No notice |
| A tap is being carried out (Stop, Save, Switch, Delete, Undo) | Finishes it, reads included, then as the other rows |
| The database is being reopened (the browser had closed the connection) | Waits until the reopen succeeds or fails, then as the other rows. A refused reopen gives the notice and no reload |
| Something is typed or changed | Closes the database and keeps the screen, with the notice of §7.4.3. Only a tap on Reload reloads, and it asks first |
| Nothing typed, but a form or a running timer's screen shows a refusal (a refused Stop or Save): in its error line, on the timer's card of the Feed or Sleep screen ("Couldn't stop. Try again."), or in a catch-up row | Closes and keeps the screen with the notice. A tap on Reload reloads at once, without a question |
| An import has been tapped but not written | Closes. The import says that nothing was imported; the screen and the notice stay |
| A file is being saved or shared | Closes. The screen and the notice stay |
| A timer runs | Nothing special: it is a stored entry. The newer app shows it, still running, and can stop it |
| Still starting | Closes and reloads, as today: no app is on screen yet |

The screen is kept while the form guard calls anything dirty. Reload asks only for a dirty
registration that has a question. "What keeps the screen, and what asks" below says which
is which.

**While the notice shows**, the parent can read and copy what was typed and change it.
On a running timer's screen a typed place name whose save fails stays in the location
field. With the database open, the field goes back to the stored place, as before
(decision 141).
Nothing can be saved, started or stopped here. A tap that tries says "Couldn't save…" or
"Couldn't stop…" as today, beside the notice, and stores nothing. The newer app can
already be used in the other tab, so the entry can be made there.

- **Another screen** opened now shows only "Reload to see your entries.". The notice and
  its Reload stay. Without the line, Home, Timeline and Settings would stay blank (a live
  query of a closed database gives neither a value nor an error) and a form would say it
  couldn't be loaded. One line for all of them, also after a failed reopen.
- **The medicine and temperature forms** blank the last-dose, last-reading and "Linked: …"
  lines, a running timer's card on the **Feed and Sleep screens** blanks its counters, and
  **Home** hides its "Last medicine" and "Last temperature" tiles (`home.ts:125-135`),
  within a second. Their age would keep counting from data the other tab may have
  replaced.
- **A dose filled in from an earlier entry** and not touched stays on the medicine form.
  Where the last-dose line was, a fixed line says so, with no time or age, so that it
  isn't taken for a typed dose. A typed dose gets no line.

**The upgrading tab** never waits for the parent of the old tab:

| Old tab | Upgrading tab |
| --- | --- |
| Awake | The connection closes as soon as nothing is in progress, normally well within the 4 s watchdog: no blocked screen, the upgrade runs |
| Awake, a save hangs behind another tab | As in #75: "Not saved yet" in the old tab after 5 s, `db-blocked` here after 4 s |
| Frozen in the background, so its handler doesn't run | `db-blocked` after 4 s. Its text sends the parent to the old tab, which wakes, closes and reloads or shows the notice. After #112 part 2 the upgrade then starts without a tap |

If Reload is tapped while the upgrade still runs, the old tab waits behind it as any
newly opened tab does (§7.4.4).

##### Exact wording

- **The notice**, one text for every cause: *Nothing more can be saved until you reload,
  so trying again won't work. If you just entered or changed something, write it down,
  then tap Reload. What you see here may be out of date.* + keep line. Button:
  **Reload**. The last sentence is new, and also true after a failed reopen: the screen
  shows what was last read, and nothing refreshes it.
- **A screen opened while the notice shows:** *Reload to see your entries.*
- **Beside an untouched dose copied from an earlier entry, while the notice shows:**
  *Dose filled in from an earlier entry*
- **Reload with something typed or changed on a form:** the form's own question, unchanged
  ("Discard this entry?" or "Discard these entries?").
- **Reload with something typed in Settings or on a running timer's screen (new):**
  *Discard what you typed?* Buttons: **Discard**, **Keep editing**. "Discard this entry?"
  would be wrong there: it could be read as deleting the timer.
- **Nothing typed or changed:** no question, also after a refused Stop or Save.
- **Settings, what counts as typed (#199).** Blanks alone, a trailing space and an emptied
  rename box hold nothing, so nothing is asked (a stored phone name cleared is a change).
  Rename or Remove on another place while a changed rename is open asks the same question.
  Text typed while its own save is under way stays in the box, unsaved.

##### Sequence

```
other tab asks for a newer version ─ versionchange ─ after our close? ─ yes ──> close that connection
  │ no; first time? ─ no ──> ignored
  ├ whenIdle(): no write, no open in progress, no transaction; still so after a macrotask
  │     Stop: (reopen) ─ read ─ write ─ screen updated ─> only then idle
  │     a reopen that is refused ─> onReopenFailed ─> stopped, notice
  ├ close for good: factory refuses from now on; db.close()      the other tab's upgrade can run
  └ closedForUpgrade()                                           src/ui/reload-rule.ts
        ├ already stopped (a reopen failed) ──> nothing; the notice shows
        ├ app on screen and forms.anyDirty() ──> screen kept, notice
        │        ├ Reload ─ dirty, with a question? ─ yes ─> Discard ──> reload
        │        │                     │ no                 └ Keep editing ─> stays
        │        │                     └──> reload
        │        └ other screens: one line and the notice, never an automatic reload
        └ otherwise ──> reload, once
```

Why the order is safe:

- A save or a Stop that succeeds releases its form or running screen in the same turn as
  its result, before the macrotask that ends `whenIdle()`. So it isn't dirty and the tab
  reloads. A refused one leaves its form dirty, or its refusal showing, so the message
  and the form stay.
- **`db.close()` alone is not final** (Dexie 4.4.7). An open that is in flight at the
  close can still succeed: Dexie keeps that connection, a later save goes through it under
  a notice that says nothing can be saved, and the once-only handler ignores later
  `versionchange` events, so the next upgrade is blocked. And a browser `close` event
  delivered after `db.close()` turns auto-open back on (`onclose` calls
  `close({ disableAutoOpen: false })`).
- So two things make the close final. `open()` takes a hold until it settles, so nothing
  is in flight when the app closes. After the close the factory refuses every open and
  closes any connection that still arrives. The old build can't touch the upgraded data
  and never blocks a later upgrade.
- Two lines are backups that no test reaches, since the hold should leave them nothing to
  do: closing a connection that arrives after the final close, and closing on a
  `versionchange` that comes after it.

##### Interfaces

```ts
// src/db/pending-writes.ts
hold(): () => void          // new. whenIdle() waits until the returned function is called; calling it twice
                            // counts once. pending(), onSlow() and the "Not saved yet" dialog ignore holds
whenIdle()                  // no pending write AND no hold, and still none after a macrotask

// src/db/schema.ts, AppDb constructor
this.use({ stack: 'dbcore', name: 'open-transactions', create: (core) => ({ ...core,
  transaction(stores, mode, options): tx = core.transaction(...); done = writes.hold();
                                      done on the 'complete' and 'abort' events of tx; return tx }) })
                            // every read and write goes through it, live queries included; an upgrade doesn't.
                            // The hold is taken after the transaction exists: a throw leaves none
this.open                   // the existing override: done = writes.hold() before the open;
                            // done() in a finally, after onReopenFailed has been told, so
                            // also when that throws

// src/db/open.ts            option `reload` keeps its name; default still location.reload
let closed = false           // true: closed for good
guardedFactory(real, () => closed)
  open(name, version?)       if closed: throw DatabaseClosedError. Every request, with a version
                             too, gets the 'success' listener: closed or newer → close it
on 'versionchange' (ev)      if closed: close ev.target (its own connection); return false
  otherwise, once            whenIdle() → closed = true; db.onReopenFailed = undefined;
                             db.close() → opts.reload()

// src/ui/reload-rule.ts     new: the whole stop/reload decision; no DOM, no Dexie
createReloadRule({ reload(), app(): { showStopped() } | undefined,   // undefined: nothing on screen
                   forms: { anyDirty(), anyUnsaved() }, onKept() })
  → { stopped(), reopenFailed(), closedForUpgrade(), autoReload() }
reopenFailed()               stopped = true
closedForUpgrade()           if stopped: return
                             stopped = true
                             if app() && forms.anyDirty(): app().showStopped(); onKept()
                             else reload()
autoReload()                 if !stopped && !forms.anyUnsaved(): reload()      // update client only

// src/ui/boot.ts            wires it: onReopenFailed calls reopenFailed(), then as today;
openDb({ …, reload: rule.closedForUpgrade })     // onKept = update.check()

// src/ui/context.ts
stopped(): boolean           // new: nothing can be saved any more (the rule's stopped)

// src/ui/form-guard.ts (register's type is in sw/client.ts)
register(isDirty, confirmLeave?, unsaved?)   // unsaved: asked by an app update's reload; default isDirty
anyUnsaved()                 // new. A predicate that throws counts as true, here, in anyDirty()
                             // and in guardLeave()

// src/ui/components/form-frame.ts    ctx now includes stopped; option `unsaved` is passed on
register(o.isDirty, confirmLeave, o.unsaved)          // as today: asks
register(() => ctx.stopped() && (the error line shows || o.refusalShown?.()))
                             // new, without a question; release() drops both. False until
                             // stopped, so Back and the update banner are unaffected.
                             // refusalShown: a refusal outside the error line. Given by
                             // log-feed.ts and log-sleep.ts (the card) and catch-up.ts (a row)

// src/ui/components/timer-card.ts
refused(): boolean           // new: a refusal of one of its buttons is on the card

// src/ui/components/time-field.ts
holdsText(): boolean         // new: the typed box is not empty, and its text is not yet taken
                             // or can't be read

// src/ui/components/row-time-box.ts; feed-sides-editor.ts answers for all of its boxes
holdsText(): boolean         // new: the text differs from what was last taken (no change, blur
                             // or Enter yet), or can't be read

// src/ui/components/started-change.ts
unsaved(): boolean           // new: its box holdsText(), or failed !== undefined (a refused time,
                             // or a write that failed), or its write is still under way. Both running
                             // screens' `unsaved` include it

// src/ui/screens/log-care.ts          no new registration; reportStale no longer releases the form
picked                       // new: a medicine added, or on a new dose form another one chosen
changed = fields.isDirty() || dirty || a typed name in Add medicine
isDirty:  () => ctx.stopped() ? changed || picked
                              : !requiresReopen && changed
unsaved:  () => changed || picked

// src/ui/components/running-fields.ts
unsaved(): boolean           // new: the comment is not the stored one, a new place is typed
                             // without Use, or once stopped a typed place did not store
location write failed        // the field goes back to the stored place (decision 141), except
                             // that once stopped a typed place name stays

// src/ui/components/export-panel.ts
register(() => ctx.stopped() && state is 'saving', undefined, () => false)

// src/ui/components/confirm-bar.ts     moved out of form-frame.ts, same look and buttons
createConfirmBar(text): { el; ask(discard: () => void): void }

// src/ui/app.ts
apply = () => void ctx.update.apply()                    // the update banner's Reload asks too
createUpdateBanner(() => { if (ctx.forms.guardLeave(apply)) apply() })
mount()                      if ctx.stopped(): main holds only the line "Reload to see your
                             entries."; no screen function is called
```

The hold ends at the transaction's `complete` or `abort` event. Dexie hands over the
result of a read before `complete` or, for an explicit read transaction, while handling
it. The screens go from that result to their write without waiting for anything else, so
the write is counted before the macrotask that would end the wait.

##### Every read followed by a write

"Safe" means: finished before the close. Line numbers are those of `origin/main` on
2026-12-23.

| Path | Reads, then writes | Today | With this design |
| --- | --- | --- | --- |
| Stop, sleep screen | `log-sleep-run.ts:405` → `:411` | lost, message wiped | safe |
| Stop, breast-feed screen | `log-feed-run.ts:190` → `:197` | lost, message wiped | safe |
| "Stop it and start new", sleep | `log-sleep.ts:119` → `:126` (read, stop) → `:127` (start) | can lose the whole tap, message wiped | safe, both steps |
| the same, feed | `log-feed.ts:120` → `:127` → `:128` | the same | safe |
| Conflict bar after a refused start | write refused, then read: `log-sleep.ts:162` → `:96`, `log-feed.ts:163` → `:97` | question wiped | an untouched form reloads and the question is lost; the old timer still shows. Accepted |
| Switch side | `log-feed-run.ts:147` → `:149` (write, then a read for the screen) | safe | safe |
| Catch-up | `catch-up-flow.ts:94` → `:111` | lost | safe |
| This phone's name | `settings.ts:131` (device id → name) | lost | safe |
| Medicine or temperature delete | `log-care.ts:457` → `:462` (write refused, then read) | safe | safe |
| New medicine | `log-care.ts:339` → `:340` (write, then read) | safe | safe |
| Several writes in one save: new place or default place with an entry, sleep edit | `entry-form-vm.ts:65`, `log-diaper.ts:23`, `log-edit.ts:418` → `:420` | safe (#75) | safe |
| Stop or Switch on Home's card, damaged row's Stop and Delete, Undo, rating, units, zone, places, temporary place | one transaction: `timer-card.ts:101`, `:121`, `timeline.ts:102`, `:120`, `undo.ts:11`, `rating-ask.ts:57`, `settings.ts:77`, `:190`, `:231`, `:270`, `:294`, `home-zone-field.ts:63`, `temp-default.ts:25` | safe | safe |
| Undo of a cleared temporary place: a read, then a write, in two transactions | `temp-default.ts:11` → `:17` | lost, message wiped | safe |
| First-open seeding (during boot) | `open.ts:143` → `:145` | refused, then the reload seeds again | safe |
| **Import** | `backup.ts:113` waits for the storage estimate, not for the database, → `:121` | lost, message wiped | not held: the write is refused and says so; the screen is kept (below) |
| Last-exported time | `export-panel.ts:81` waits for the share sheet → `:72` | lost | may be lost. Accepted: the file is saved, only the line in Settings doesn't move. The panel keeps the screen, so the tab isn't reloaded under it |
| Time to put down, 600 ms after the last change | `log-sleep-run.ts:217` (a timer) | lost | counts as typed (below) |

The last three wait for something other than the database, so no counting covers them.
Holding the import's wait would let a slow estimate block the other tab.

##### What keeps the screen, and what asks

**Keeps the screen without a question** (a registration with no `confirmLeave`):

| Where | When |
| --- | --- |
| Every form frame, the two running timers' screens included | once nothing can be saved, while its error line shows, or a refusal shows outside it: the message on the timer's card (Feed and Sleep screens) or in a catch-up row. A refused one-tap save or Stop with nothing typed keeps its message, and Reload then reloads at once. Being on the screen is not enough. Home, Timeline and Settings are left out |
| Import | while it is importing, and, once nothing can be saved, after a write that failed. Without that condition the update banner's Reload would do nothing after a failed import |
| Export panel | once nothing can be saved, while the file is being saved or shared (`export-panel.ts:78-92`). Not `unsaved`. Only then, or a share that never settles would make the update banner's Reload silently do nothing |

**Typed or changed, so Reload asks.** Every form of `createFormFrame` is registered. These
are missing today:

| Where | Change |
| --- | --- |
| Every log and edit form | `EntryFields.isDirty()` is also true for a new place typed without Use, and while its Time box `holdsText()`. So Back asks as well |
| Time boxes outside `EntryFields` | Past sleep's Start and End (`log-sleep-past.ts:86-106`) and an edit form's End (`log-edit.ts:205`) are part of their form's `isDirty` through `holdsText()` |
| Catch up's time boxes, and an edit form's side time boxes | they commit only on change, blur and Enter (`row-time-box.ts:86-90`), so digits still in a focused box are missed today. Catch up's `isDirty` and the edit form's include `holdsText()` |
| Medicine | also true while Add medicine holds a typed name |
| Medicine, a dose form | a medicine added (`submitProduct`), or on a new form another one chosen (the product chips; on an edit form that already counts), asks only while `ctx.stopped()`, so Back behaves as today. Without it the reload would bring a new form back with the last-given medicine and dose, and drop a medicine added on an edit form. It always counts as `unsaved`, so an app update's reload asked for before the choice is dropped |
| Medicine or temperature, "The entry changed…" | `reportStale` (`log-care.ts:442-446`) releases the form today while the draft stays on screen. Instead the form stays registered: a changed draft is dirty only while stopped, so Reload asks and, as today, Back doesn't. A changed draft counts as unsaved, so an app update's reload is dropped. With nothing changed (a refused Delete) the error line alone keeps the screen once nothing can be saved; it doesn't drop an update's reload |
| Settings | one registration for all three: a rename that differs from the old name, a non-empty Add place, a phone name typed and not saved. With `confirmLeave`: the confirm bar at the top of the screen. Discard cancels the rename, empties Add place and puts back the last phone name the live query gave, then goes on at once. It never reads the database, which may be closed |
| Running sleep and breast feed | `unsaved`: the comment, a place typed without Use, a chosen end time, text in the Ended box (`holdsText()`), the Started line's `unsaved()` (text in its box, a refused start time, or a start that did not store), a time to put down that is waiting, failed or unreadable, and, once stopped, a typed place that did not store. The asking registration is dirty only when `ctx.stopped()` **and** unsaved. Until then Back never asks, because these screens save as you go |

In Settings the update banner's Reload does nothing today while a rename is typed
(`update-policy.ts:19`), and with the new registrations it would do nothing for the
other two fields. So it asks the same question first; Discard clears the fields and the
update goes on.

**An app update asked for before the typing** [D-07]. If something is typed between the
tap on the banner and the new worker taking over, the reload is dropped. `autoReload`
asks `anyUnsaved()`, so a comment on a running screen counts as it would once stopped.
The database is still open, so it can be saved. The new app comes with the next start.
An error line doesn't drop this reload: the parent asked for it.

##### Tests

"V" and "P" as in §7.4.6; the other tab is a raw connection or a second page that asks for
version `SCHEMA_VERSION + 1`. All data is synthetic. V tests run in plain Node without a
DOM, on the database, the form guard and the real `reload-rule.ts`.

The P tests of this section are in `tests/integration/upgrade-tab.spec.ts`. It runs in the
WebKit project and in a second Playwright project, Chromium with an Android phone profile,
limited to that file: the problem is mainly Chrome on Android. The file sets no device
itself (`devices['iPhone 13']` in `test.use` would force WebKit). CI installs Chromium as
well; the workflow is being split into shards (PR #176), so only that need is stated.

Controls for behaviour today's code already has, so they aren't expected to fail first: N-07.55,
the `versionchange` part of .63, .74, .76, .66 (b) and the "Saved" half of .65.

| ID | Level | Given | Expected |
| --- | --- | --- | --- |
| N-07.55 | V | Nothing typed. Another connection asks for the newer version | One close, one `reload`, `showStopped` not called |
| N-07.56 | P | Something typed: a diaper comment; a bottle amount; a catch-up row; in Settings a rename, Add place, the phone's name (one case each) | The other tab's upgrade finishes within its 4 s. Wait for that, then a short wait (not 10 s in each case): no reload, text unchanged, notice in view, update banner gone [F-09, F-16] |
| N-07.57 | P | As .56, then Reload | It asks. Keep editing: text and notice stay, no reload. Reload again and Discard: exactly one reload |
| N-07.58 | P | As .56, then Save, twice | "Couldn't save…" and the notice; the upgraded database is unchanged, and a further upgrade isn't blocked [D-05] |
| N-07.59 | V, P | **Stop between its read and its write**, on both running screens: a second tab's write lock holds the read, the newer version is asked for, then the lock goes | The entry is stopped at the tapped time, then the close, then one reload [F-04] |
| N-07.60 | V | `hold()` and a read held open | `whenIdle()` waits; `pending()` is 0 and `onSlow` stays silent, also past 5 s. Released on `complete`, on `abort` and after an error; releasing twice counts once; a live query's read counts too |
| N-07.61 | P | "Stop it and start new" with its first read held, sleep and feed | The old timer is stopped and the new one is stored, running. Then exactly one automatic reload [F-04] |
| N-07.62 | V | The newer version is asked for while a tracked write holds the wait open. The browser closes the connection and a Stop's read (then its write) starts reopening it. The tracked write is released while that open is still pending, so nothing else is: (a) the other tab's upgrade has failed, so the reopen succeeds; (b) the reopen is refused | (a) the Stop is stored, then one close and one `reload`; no connection is left, so a further upgrade isn't blocked. (b) `onReopenFailed` once, no `reload` [F-04, D-05] |
| N-07.63 | V | Two upgrades asked for, one after the other, and a second event during the wait; the rule with no app on screen | One close and one `reload` call. With no app: one `reload`, `showStopped` not called |
| N-07.64 | V | After the close; then the browser's late `close` event is delivered | Reads and saves are refused, no open reaches IndexedDB, `onReopenFailed` isn't called, a further upgrade isn't blocked [D-05] |
| N-07.65 | P | A form with a comment is being saved | Saved: one reload, no notice, stored once. Refused by a check inside the save: the form, its message and the notice stay |
| N-07.66 | P | An import: (a) the estimate is pending, (b) its write is running | (a) "Nothing was imported" and the notice, no reload, nothing written. (b) everything is stored, then one reload [D-09] |
| N-07.67 | P | A running screen with a comment whose write failed; with a chosen end time; with an unreadable time to put down; with a time typed in the Started box, which still has the focus when Reload is tapped (its write is then refused); with a refused start time (in the future; on the feed, past the first switch); with a place typed without Use; with a time to put down that is waiting or failed; with digits in the Ended box; with a typed place whose Use fails, also when that tap meets the refused reopen (the name stays) | Notice, no reload. Reload and Back ask "Discard what you typed?". Control: with the database open, Back never asks [F-04] |
| N-07.68 | P | Settings with the notice, each of the three fields | Reload asks; Keep editing keeps all fields. Untouched, or after the field was saved: no question, one reload [F-09, F-16] |
| N-07.69 | P | Settings with the update banner, each field typed | Reload asks. Keep editing: no `SKIP_WAITING`, the text stays. Discard: one reload |
| N-07.70 | P | The notice over a dirty form, then browser Back, then Forward, Home, Timeline, Settings | Back asks. Keep editing stays on the form. Discard leaves; every screen opened shows "Reload to see your entries." with the notice, no reload follows, and Reload then doesn't ask |
| N-07.71 | V | `autoReload` with the real form guard: a registration that is unsaved but not dirty | No `reload`; without it, one. Once stopped, never |
| N-07.72 | P | A place typed without Use; a typed medicine name; an unreadable time on a log form, in Past sleep's Start and End, and in an edit form's End; digits typed with the keyboard into a catch-up time box, and into an edit form's side or End time box, which still has the focus; on a new dose form, another medicine chosen, and one added, with nothing else touched; on a dose's edit form, one added | Counts as typed: another tab's upgrade doesn't reload, and Back then asks. Control for the chosen and added medicine: with the database open, Back doesn't ask [F-16, F-04, F-21] |
| N-07.73 | **M** | Android, with the test build of N-07.25. (a) A comment typed in the Chrome tab, then the installed app updates. (b) Stop tapped on a running timer in the tab, and the installed app opened at once, so it upgrades. (c) With the tab still open, a second test build one schema version higher | (a) The app opens upgraded; the tab shows the notice and the comment. (b) The timer is stopped at the tapped time, or it still runs and the tab says the Stop failed, beside the notice. (c) The app upgrades again; the tab doesn't block it |
| N-07.74 | P | Nothing typed: Home, an untouched diaper form, Settings, a running sleep. Another tab upgrades | One reload, no notice. The timer is still running, unchanged, in the upgraded data |
| N-07.75 | P | N-07.62 on the running screen, with Stop tapped | (a) Stopped at the tapped time, then one reload. (b) The notice, the failure message, no reload [F-04] |
| N-07.76 | P | The newer version is asked for while the app is still starting | One reload, no notice |
| N-07.77 | P | The banner's Reload is tapped on Home, then a comment is typed before `controllerchange`: (a) on a log form, (b) on a running screen, not yet saved. Also: another medicine chosen instead, and a draft refused with "The entry changed…" | No reload; the text, or the medicine and its dose, stays and can be saved (the refused draft stays to be read). Nothing typed: one reload, as D-07.12 [D-07] |
| N-07.78 | V | (a) Creating a transaction throws. (b) A reopen is refused and `onReopenFailed` throws | No hold is left: `whenIdle()` resolves |
| N-07.79 | V | The browser closes the connection while a read is held | The read's hold is released; `whenIdle()` resolves [D-07] |
| N-07.80 | V | An `isDirty()` that throws; then the same with no app on screen | `anyDirty()` is true, `guardLeave` asks, `closedForUpgrade` keeps the screen. With no app: `reload` [D-07] |
| N-07.81 | P | (a) A medicine and a temperature form kept by a typed comment; the other tab stores a newer dose or reading. (b) Home with both care tiles, then a reopen is refused. (c) A dose form with a copied dose, and one with a typed dose. (d) A linked temperature, and a timer card on a kept Feed or Sleep screen | First, the last-dose and last-reading lines, and the tiles, are visible. Then the notice holds "What you see here may be out of date."; 2 s later there is no last-dose or last-reading line and no care tile. (c) Only the copied dose says "Dose filled in from an earlier entry". (d) No "Linked" line, and no counting on the card [F-10, F-21] |
| N-07.82 | P | An untouched form that shows a refusal: Past sleep saved empty, then another tab upgrades; a diaper Save refused after a failed reopen; a Stop refused on the timer card of Feed and of Sleep; a catch-up Save refused in a row | Screen and message stay, no reload on its own; one tap on Reload reloads, without a question [D-07] |
| N-07.83 | P | A medicine edit refused with "The entry changed…", then another tab upgrades | The draft and the message stay with the notice; Reload asks "Discard this entry?", Keep editing keeps the draft, Discard gives one reload. Control: with the database open, Back doesn't ask [F-21, D-07] |
| N-07.84 | P | A share that hasn't settled: (a) another tab upgrades; (b) with the database open and the update banner showing, the banner's Reload is tapped | (a) No reload; the panel stays, also after the share ends. (b) The update applies: one reload [D-09, D-07] |
| N-07.85 | P | A running screen, sleep and feed, whose Stop's write fails; then another tab upgrades: (a) nothing typed; (b) a comment typed afterwards and not yet saved | The failure message and the notice stay, no reload on its own. (a) One tap on Reload reloads, without a question. (b) Reload asks "Discard what you typed?" [F-04, D-07] |

Existing tests whose expectation changes are listed once, in the checklist below.

##### Checklist by file

- [ ] `src/db/pending-writes.ts`: `hold()`; `whenIdle()` waits for both counts.
- [ ] `src/db/schema.ts`: the `dbcore` layer; the hold in `open()`.
- [ ] `src/db/open.ts`: close for good; factory and `versionchange` as above.
- [ ] `src/ui/reload-rule.ts` (new), `context.ts`, `boot.ts`: wire it.
- [ ] `src/ui/form-guard.ts`: `unsaved`, `anyUnsaved`, a throw counts as true;
      `sw/client.ts`: the third argument in `register`'s type.
- [ ] `src/ui/components/confirm-bar.ts` (new), `form-frame.ts`: uses it; the second
      registration, without a question.
- [ ] `src/ui/components/stopped-notice.ts`: the new sentence.
- [ ] `src/ui/app.ts`: the banner's Reload asks first; `mount()` when stopped.
- [ ] `src/ui/screens/settings.ts`: one registration, confirm bar, Discard clears at once,
      without reading the database (the phone name the live query last gave is kept).
- [ ] `src/ui/components/time-field.ts`: `holdsText()`; `entry-fields.ts`,
      `log-sleep-past.ts`, `log-edit.ts`: use it.
- [ ] `src/ui/components/row-time-box.ts`: `holdsText()`; `screens/catch-up.ts`,
      `components/feed-sides-editor.ts`, `screens/log-edit.ts`: use it.
- [ ] `src/ui/screens/log-care.ts`: `isDirty`, `unsaved`, `picked`, `reportStale`, blank
      lines when stopped.
- [ ] `src/ui/screens/home.ts`: hide the care tiles when stopped.
- [ ] `src/ui/components/started-change.ts`: `unsaved()`.
- [ ] `src/ui/components/running-fields.ts`: `unsaved()` for comment and place;
      `log-sleep-run.ts`, `log-feed-run.ts`: `isDirty`, `unsaved`, `discardText`.
- [ ] `src/ui/screens/import.ts`, `components/export-panel.ts`: register and unregister;
      the export panel only while stopped and saving.
- [ ] `playwright.config.ts` and CI: the Chromium project.
- [ ] `package.json` and `package-lock.json`: 0.2.0.
- Unchanged: `update-policy.ts`.

**Existing tests whose expectation changes.** This is the whole list.

- [ ] `tests/integration/version-support.ts:14-15`, the `NOTICE` helper every notice check
      uses: add "What you see here may be out of date."
- [ ] `tests/integration/reopen.spec.ts:469-481` (N-07.54): "couldn't be loaded" only for a
      form whose own read meets the failure; forms opened once the notice shows give
      "Reload to see your entries.".
- [ ] `tests/integration/reopen.spec.ts:516-521` (N-07.44): Settings is not mounted, so
      there is no Units heading. Check scroll-into-view on a screen opened before the
      notice.
- [ ] `tests/unit/db/reopen.test.ts:390-394` (N-07.53 through `versionchange`): the close
      now waits for the reopen, which waits for the upgrade. Close `newer` and await the
      upgrade before expecting the reload.

Must stay green unchanged: N-07.38 and .43 (their Reload after a save or Stop with nothing
typed still doesn't ask: `reopen.spec.ts:172`, `:186`, `:314`), N-07.36, .42, .46, D-07.12
to .16, F-04.U5 to .U7, and D-09.27 (c), which fails if the import's estimate is ever held.

##### Left out on purpose

- Saving a draft of the typed text over the reload. It would put unsaved personal text
  into storage and needs rules for when to drop it.
- Holding the upgrade until the parent has saved (ADR 0056, option 1).
- Asking when Settings is left by the nav bar or Back. That drops typed text today too,
  but it isn't a reload (issue #177).
- Keeping toasts, their Undo and the rating question over the automatic reload. The entry
  is stored and can be edited or deleted. As today.
- Keeping a refusal shown on Home, Timeline or Settings over the automatic reload. The new
  page shows what is stored. As today.

##### Remaining risks

- That WebKit and Chrome abort open transactions when the browser drops the connection is
  unproven: N-07.79 runs on `fake-indexeddb`. If one doesn't, that read's hold stays: the
  tab never closes its database or reloads on its own, and has to be closed by hand.
- A tap in the few milliseconds between the close and the new page is refused, and its
  message goes with the page. The new page shows the real state, for a Stop the timer
  still running.
- A frozen tab can't do any of this. The upgrade then waits, as today.
- A read that never ends now also delays the close and an update's reload. The other tab
  shows `db-blocked`; closing the old tab ends it. A reopen that never answers delays
  them too, but that tab holds no connection and blocks nothing.
- A tab still on 0.1.0 drops typed text on an upgrade, as described above. Hence the export check on every phone and
  browser before version 4 (`outings-and-growth.md` §2.1).

---

## 8. Tooling (ADRs 0002–0006)

| Concern | Choice | ADR |
| --- | --- | --- |
| Language | TypeScript, `strict`; `tsc --noEmit` in CI | 0002 |
| Build / dev server | Vite (`base` = Pages sub-path in Phase 1) | 0003 |
| Unit tests | Vitest, Node environment, `fake-indexeddb` | 0004 |
| Integration tests | Playwright, WebKit with an iPhone device profile; `vite preview` as web server | CLAUDE.md |
| Ids | `crypto.randomUUID()` via injected `uuid()` | 0005 |
| Time zones | `Intl` only, behind `src/time/*` | 0006 |
| Storage | Dexie 4 over IndexedDB (only runtime dependency so far) | requirements |

Dependencies: runtime `dexie`; dev `typescript`, `vite`, `vitest`,
`fake-indexeddb`, `@playwright/test`. Versions pinned by `package-lock.json`.
Node 22 LTS for development and CI.

Test hints for the test-engineer:

- Each unit test that touches storage gets `new IDBFactory()` and a unique db
  name; "restart" = close the db and `openDb()` again on the same factory.
- Use fake `now()`/`zone()`/`uuid()`; never `vi.useFakeTimers()` on the host
  zone.
- CI runs `vitest run` twice: `TZ=UTC` and `TZ=Asia/Kolkata`.
- Playwright TZ-02: Playwright fixes `timezoneId` per browser context, so use a
  persistent context (`launchPersistentContext`) on one user-data directory:
  start the timer with `timezoneId: 'America/New_York'`, close, relaunch with
  `'America/Chicago'`, use `page.clock` to move 2 h, stop. TZ-04: install
  `page.clock` at 10 PM on each DST night and run the timer to 6 AM.

---

## 9. Folder layout

```
package.json, package-lock.json, tsconfig.json, vite.config.ts,
vitest.config.ts, playwright.config.ts
index.html
public/                       icons, manifest (PWA task)
src/
  main.ts                     bootstrap: openDb, load deviceId, build repos, mount UI
  domain/
    types.ts                  all shapes from section 2
    limits.ts                 validation constants (5.1)
    validate.ts               validateEntry, validatePlace
    time-rules.ts             effectiveEnd, durationMs, overlapsDay
    summary.ts                timeSinceLast, summarizeDay
    units.ts                  oz/ml conversions
    foods.ts                  foodKey, pickRecentFoods (solids, pure; solids.md §11)
  time/
    zones.ts                  deviceZone, isValidZone, offsetMinutes, toLocalParts, fromLocal
    days.ts                   dayKeyOf, dayBounds, addDays, overlapMs, splitByDay
    format.ts                 formatClock, zoneAbbrev, needsLocalTime
  db/
    schema.ts                 SCHEMA_VERSION, AppDb (Dexie subclass), every version()
    open.ts                   openDb, seeding, persist()
    migrations/
      index.ts                migration chain runner
      v002.ts                 v1 → v2: schemaVersion only (§7.3)
      (v003.ts …)             one file per later step
  repo/
    deps.ts                   Deps, defaults
    errors.ts                 ValidationError, NotFoundError, ConflictError
    entries.ts                EntryRepository
    settings.ts               SettingsRepository
    undo.ts                   single-slot undo
  io/                         export/import (D-09 task)
  ui/                         (UI task; layout in pwa-shell.md §3)
  sw/                         service worker (PWA task; pwa-shell.md §3, §5)
tests/
  unit/
    setup.ts                  import 'fake-indexeddb/auto'
    time/zones.test.ts, time/days.test.ts, time/format.test.ts
    domain/validate.test.ts, domain/summary.test.ts, domain/units.test.ts
    db/schema.test.ts, db/migrations.test.ts
    repo/entries.test.ts, repo/timers.test.ts, repo/breast-feed.test.ts, repo/settings.test.ts, repo/undo.test.ts
    tz/tz-02.test.ts, tz/tz-04.test.ts
  integration/
    *.spec.ts                 Playwright, mobile viewport
  fixtures/
    builders.ts               entry builders with fixed ids/times
    schema/                   frozen Dexie schema per released version (v1.ts, v2.ts …)
    exports/                  frozen synthetic exports per version (v1-sample.json, v2-sample.json …)
```

Fixtures are synthetic only; the repo is public (ADR 0001).

---

## 10. Testable behaviours (for the test-engineer)

Unit unless marked (I) for integration. Test names should start with the ID.

**D-03 ids and timestamps**
- D-03.1 `create` assigns a lowercase UUID v4 `id`; 1,000 creates give 1,000 distinct ids.
- D-03.2 `create` sets `createdBy = deviceId`, `createdAt = updatedAt = now()`, `rev = null`, `deleted = 0`, `schemaVersion = SCHEMA_VERSION`.
- D-03.3 `update` changes `updatedAt` to the new `now()` and leaves `createdAt`, `createdBy`, `id`, `rev` unchanged; patching those fields is rejected.

**D-01 / D-07 saved immediately, survives restart**
- D-01.1 After `create` resolves, a new db instance on the same factory returns the entry.
- D-07.1 Entries with `dirty = 1` are still dirty after a restart; `countPending()` is unchanged.
- D-07.2 A running timer is still returned by `listRunning()` after a restart.
- D-01.2 (I) In airplane/offline mode, log an entry, reload: it is there.

**D-05 soft delete**
- D-05.1 `softDelete` keeps the record in the table with `deleted = 1`, `dirty = 1`, bumped `updatedAt`; table count unchanged.
- D-05.2 Deleted entries are excluded from `get` (default), `listByDay`, `latestByKind`, `listRunning`, `summarizeDay`; `get(id, {includeDeleted: true})` returns it.
- D-05.3 `update` on a deleted entry is rejected.
- D-05.4 (Inspection) No code under `src/` calls Dexie `delete`, `bulkDelete` or `clear` on a data table.

**D-04 readiness (Phase 1 part)**
- D-04.1 No Phase 1 write changes `rev`. One exception, from version 4: `setBaby` replaces a stored `rev` that is no
  server revision (not a positive safe integer) with `null`, so that a damaged `baby` record can be cleared
  (outings-and-growth.md 2.3).
- D-04.2 (Inspection) No ordering or conflict logic uses `updatedAt`/`createdAt`.

**D-06 / ADR 0009 pending**
- D-06.1 Every write (create, update, delete, restore, start, stop, setting, place) sets `dirty = 1` and increments `localSeq` by 1.
- D-06.2 `countPending()` counts dirty records across entries, places and shared settings.

**F-01 feeds (milk feeds; solids are their own kind, tested as F-18.x, F-05.4, S-13.5, F-11.5, N-07.5–N-07.7 in `solids.md` §13)**
- F-01.1 A past breast feed created with segments left 9:00–9:12 PM and right 9:15–9:25 PM saves as one entry; entry `start` = 9:00 PM and `end` = 9:25 PM are derived from the segments with their zones; omitted segment zones become `zone()`.
- F-01.2 Bottle feed saves `milk` and `amount {value, unit}` exactly as entered, for oz and ml; value 0, negative, > max or with 3 decimals is rejected.
- F-01.3 `method: 'solids'` and unknown kinds are rejected.
- F-01.4 (I) Log each feed type, a feed that switches sides, and a bottle amount; stored fields match the input.
- F-01.5 Segment validation rejects: no segments; more than 20; a side other than left/right; a segment with `end < start`; segments out of order or overlapping; an open segment that is not the last; an open last segment on a stopped entry; a closed last segment on a running entry; entry `start`/`end`/zones that do not match the first/last segment; `start`/`end` passed to `create` for a breast feed. A gap between segments and two segments in a row on the same side are accepted.
- F-01.6 `sideMs`, `feedingMs` and `durationMs` for the 2.4.1 example: left 12 min, right 10 min, feeding 22 min, duration 25 min; with an open segment, its time runs to `now`.
- F-01.7 `update` of a stopped breast feed replaces the segments and re-derives entry `start`/`end`; zones of unchanged segments are kept; `start`/`end` in the patch are rejected; patching `details` of a running feed is rejected.

**F-02 sleep**
- F-02.1 Nap and night sleep save with start, end and type; a non-running sleep without end is rejected.
- F-02.2 An interval longer than `MAX_INTERVAL_MS` is rejected.

**F-03 diapers**
- F-03.1 Wet, dirty and both save as point entries (`end = null`, `running = 0`); an `end` or `running = 1` is rejected.
- F-03.2 (I) Timestamp within 1 s of the tap.

**F-04 timers**
- F-04.1 `startSleep` saves an entry with `running = 1`, `end = null`, `startZone = zone()`.
- F-04.2 Elapsed time = `now − start`, computed after a restart with the clock moved 10 min: exactly 600,000 ms.
- F-04.3 A second `startSleep` while a sleep runs, or a second `startBreastFeed` while a feed runs → `ConflictError`; a feed timer may run while a sleep timer runs.
- F-04.4 `stopTimer` sets `end = now`, `endZone = zone()`, `running = 0`; stopping a non-running entry → `ConflictError`.
- F-04.5 There is no way to start a timer for a bottle feed or a diaper: an entry of those kinds with `running = 1` is rejected by validation.
- F-04.6 Stopping a timer older than `MAX_INTERVAL_MS` without a corrected end is rejected with a validation issue on `end`.
- F-04.7 `startBreastFeed('left')` saves a running feed with one open left segment starting at `now()` in `zone()`; `currentSide` = left.
- F-04.8 `switchSide` closes the open segment at `now()` with `endZone = zone()` and opens a right segment at the same instant; the entry stays running with `end = null`; switching again opens left.
- F-04.9 After start, switch, restart (new db instance on the same factory) and clock + 5 min, the feed is still running on the right side and per-side times are correct to the millisecond; `stopTimer` then closes the open segment and the entry with the same `end`.
- F-04.10 `switchSide` on a stopped feed, a deleted feed, a bottle feed or a sleep → `ConflictError`; `switchSide` with `at` before the open segment's start → `ValidationError`.

**F-05 time since last**
- F-05.1 Fixture: `timeSinceLast` per kind uses the anchors in 5.2; a running sleep gives `state: 'running'`; no entries gives `null`.
- F-05.2 A deleted latest entry is skipped in favour of the previous one.
- F-05.3 Time since last feed for a breast feed with three segments is measured from the first segment's start; switching sides does not change it; a running breast feed gives `state: 'running'` since its first segment's start.

**F-06 time defaults to now**
- F-06.1 `create` without `start` stores `now()`.
- F-06.2 An entry 3 h in the past saves and appears in the right position in `listByDay`.
- F-06.3 `start` more than 5 min in the future is rejected in user mode and accepted in import mode.
- F-06.4 `fromLocal` gap and overlap cases in 3.4.

**F-07 edit and delete**
- F-07.1 `update` of start, end, location, comment and details persists after restart.
- F-07.2 `details` for the wrong kind (e.g. sleep details on a diaper) is rejected.

**F-08 comment**
- F-08.1 A comment saves on each kind; it is trimmed; default `''`; over 1000 chars is rejected.

**F-09 who logged it**
- F-09.1 `createdBy` equals the device's `deviceId`; `getParentName(createdBy)` returns the name set for that device.
- F-09.2 `deviceId` is created once and is the same after a restart.

**F-11 timeline of any day**
- F-11.1 `listByDay` returns point entries of that home day, sorted by `start`, then `createdAt`, then `id`.
- F-11.2 A sleep from 9 PM to 6 AM appears on both days.
- F-11.3 A running timer started two days ago appears today.
- F-11.4 Two diapers at 1:30 AM EDT and 1:30 AM EST on 2027-11-07 sort by UTC (EDT first).

**F-13 units**
- F-13.1 `ozToMl`/`mlToOz` correct to 2 decimals; round trip of 4 oz gives 4.00.
- F-13.2 `summarizeDay` sums a 4 oz and a 120 ml bottle in the display unit (8.06 oz / 238.29 ml).
- F-13.3 Units default to `us`.

**F-15 put-down rating**
- F-15.1 Ratings 1–5 save on nap and night; 0, 6, 2.5 are rejected; null is allowed for both types.
- F-15.2 Rating can be set by `update` on a running sleep and changed after it ends.

**F-16 location**
- F-16.1 With no temporary default, a new entry of each kind saves `{placeId: 'home', name: 'Home'}`.
- F-16.2 A saved place and a typed place (`placeId: null`) both store their names.
- F-16.3 Place `home` exists after first open and cannot be removed.

**F-17 time to put down**
- F-17.1 Sleep saves with and without `settleMinutes`; value stored as whole minutes; −1, 241 and 2.5 are rejected.

**F-19 temporary default location**
- F-19.1 After `setTempLocation(X)`, new entries default to X; after a restart and after the clock passes home midnight they still do.
- F-19.2 After `setTempLocation(null)`, new entries default to Home.
- F-19.3 The setting is a `sharedSettings` record with `dirty = 1`.

**S-13 today totals**
- S-13.1 Fixture day: `summarizeDay` sleep includes only the part after midnight of a sleep that began yesterday, and a running sleep up to `now`.
- S-13.2 Feed count and bottle volume use start day; diapers: total, wet (wet + both), dirty (dirty + both).
- S-13.4 A breast feed with three segments counts as one feed; `breastMs` left/right sum the segments' overlap with the day, including an open segment up to `now`; a feed crossing home midnight is counted on its start day while its side time is split across both days.
- S-13.3 (I) Log events; today's cards update at once and match.

**D-09 export / import (storage side)**
- D-09.1 Export contains `format`, `schemaVersion`, all entries including tombstones, places, shared settings; no `dirty`/`localSeq`.
- D-09.2 Export, wipe (new factory), import: entries, places and settings deep-equal the originals.
- D-09.3 (revised for #12) Import into a db that already holds some ids: identical records stay byte-equal (`unchanged`); a differing live record keeps this phone's copy (`skipped`), even when the file's `updatedAt` is later. Tombstone, seed and `rev` cases: D-09.21 to D-09.23 in `export-import.md` §13.
- D-09.4 One invalid record aborts the import; nothing is written.
- D-09.5 An export with a higher `schemaVersion` is refused.

**D-10 UTC + zone, durations (TZ-02, TZ-04)**
- D-10.1 TZ-02 as in 3.3, both pure and through the repository (fake zone switches mid-timer).
- D-10.2 TZ-02 midnight variant, breast-feed variant (segment zones New York → Chicago) and point variant in 3.3.
- D-10.3 TZ-04 spring and fall nights in 3.4: durations 7 h and 9 h; per-day splits 2 h + 5 h and 2 h + 7 h.
- D-10.4 Day bounds table in 3.4, and contiguity for all of 2027.
- D-10.5 The unit suite passes under host `TZ=UTC` and `TZ=Asia/Kolkata`.
- D-10.6 (I) TZ-02 and TZ-04 through the UI with Playwright (section 8 hints).

**D-11 home zone**
- D-11.1 `dayKeyOf` and `dayBounds` use the given home zone, not the device or host zone.
- D-11.2 Changing `homeZone` re-buckets without rewriting data: an entry at 2027-01-15T04:30Z is on `2027-01-14` in both New York and Los Angeles; one at 2027-01-15T06:30Z is on `2027-01-15` in New York and on `2027-01-14` in Los Angeles; no stored record changes when `setHomeZone` is called (other than the setting itself).
- D-11.3 `needsLocalTime` is true for Chicago vs New York, false for Detroit vs New York.
- D-11.4 Home zone defaults to `America/New_York`.
- D-11.8 The list: seven US zones in plain names, then every other zone; a fallback when the runtime cannot list them.
- D-11.9 A stored zone outside the list (import) is shown and kept.
- D-11.10 The current-zone line shows the name and the time now.
- D-11.11 The choice applies at once and persists after a reload.
- D-11.12 A running sleep keeps its start and duration across a change.
- D-11.13 A daylight saving night after a change keeps its real duration.
- D-11.14 to D-11.19 (I) Settings control; forms opened after a change; phone zone different from home zone; failed write; prepared export dropped; offline.

**N-07 migrations**
- N-07.1 Dexie version equals `SCHEMA_VERSION`; each record written carries `schemaVersion`.
- N-07.2 (I/unit) The v1→v2 pattern in 7.2 is the template for every future version; with v1 only, test that opening an existing v1 db with the current code keeps every record.

**N-09 undo**
- N-09.1 Undo after create soft-deletes the entry.
- N-09.2 Undo after update restores the previous fields (and bumps `updatedAt`, `dirty`).
- N-09.3 Undo after delete restores the entry; after stopTimer, the timer runs again.
- N-09.5 Undo after `switchSide` reopens the previous segment and removes the new one; the feed stays running on the previous side.
- N-09.4 Only the last action is undoable; a second `undoLast()` returns null.

**N-10 storage size**
- N-10.1 (Analysis) Section 4.4; system-level measurement belongs to the system test.

**P-09 no network**
- P-09.1 (Inspection) `src/domain`, `src/time`, `src/db`, `src/repo` contain no `fetch`, `XMLHttpRequest`, `WebSocket` or URLs.

---

## 11. Resolved questions

All answered by the product owner on 2026-12-09 (relayed by the PM). Each
answer is reflected in the sections listed.

| # | Question | Requirement | Answer (2026-12-09) | Where applied |
| --- | --- | --- | --- | --- |
| Q1 | A breast feed that switches sides: one entry per side, or one entry covering both sides? | F-01, F-04, F-05, S-02, S-13 | One entry per feed, with an ordered list of side segments (the draft's one-entry-per-side proposal was rejected), so feed counts are natural. A running feed can switch sides; the whole feed persists across app close. | 2.2, 2.4.1, 3.1, 3.3, 5.1–5.3, 6.2, 6.5, 10; ADR 0011 |
| Q2 | Bottle feeds: point entries with an optional end, or timed? Amount always required? | F-01, F-04 | As proposed: point with an optional end, amount required, no timer. | 2.4, 5.1 |
| Q3 | "Time since last" anchors | F-05 | As proposed: feed from its start (for a breast feed, the first segment's start); sleep from its end, or "sleeping" if running; diaper from its time. | 5.2 |
| Q4 | Sleep across midnight in daily totals | S-01, S-13, TZ-04 | As proposed: split at home-zone midnight. | 3.1, 3.4, 5.3; ADR 0007 |
| Q5 | Longest allowed interval | F-02, F-04 | As proposed: 24 h; a forgotten timer needs a real end time before it can be stopped. | 4.2, 5.1; ADR 0008 |
| Q6 | Time picker zone when travelling | F-06, D-10, D-11 | As proposed: a new entry uses the phone's current zone; edits use the entry's own zone. | 3.1 |
| Q7 | Units per phone or shared | F-13 | As proposed: per phone (`deviceMeta.units`). | 2.5 |
| Q8 | S-13 "time outside" card in Phase 1 | S-13, F-14 | As proposed: hidden until Phase 3. | 5.3 |
| Q9 | Meaning of "edit made last" (SYNC-03); delete vs edit (SYNC-04); undo of a synced delete | D-04, D-05, N-09 | As proposed: order by arrival at the server (server revision); tombstones are final once synced; undo of a synced delete is designed in Phase 2. | 6.2, 6.4 |
| Q10 | Parent display name | F-09 | As proposed: each phone asks for a name once, stored as `parentName:<deviceId>`. | 2.5, 6.3 |
| Q11 | Minimum OS versions | ADR 0005 | As proposed: iOS 15.4+ / Chrome 92+ assumed met. | ADR 0005 |
| Q12 | Undo survives closing the app? | N-09 | As proposed: no; in memory, last action only. | 6.2 |
| Q13 | Typo guards | F-01, F-17 | As proposed: bottle ≤ 32 oz / 1000 ml; time to put down ≤ 240 min. | 5.1 |
| Q14 | "Both" diaper in wet/dirty counts | S-03, S-13 | As proposed: counts once in the total, and in both wet and dirty. | 5.3 |

No conflicts with the requirements were found. Notes for the PM:

- The V&V plan lists TZ-02 and TZ-04 at integration level for D-10; this
  design makes them unit tests as well (section 10, D-10.1–D-10.6). No
  requirement change is needed.
- ~~Phase 3 must decide whether solids is a feed `method` or its own `kind`.~~
  Decided for Phase 1 (PO decision 113): its own `kind: 'solids'`, with
  `SCHEMA_VERSION` 2 (ADR 0024, proposed; `docs/design/solids.md`). The common
  fields are unchanged.
- Breast-feed segments store a zone on each endpoint (not optional as in the
  product owner's sketch), because D-10 requires every stored time to carry
  its zone; the zones are optional only in the repository's input and are
  filled in automatically.
