# Stats and charts (Phase 4)

Status: accepted by the PO, 2026-12-30 (section 11). Requirements: S-01 to S-09, S-11, S-12, S-14 to S-17, S-19 to S-23, and the
correction of S-13 in #274. S-10 waits with pumping (decision 322). ADRs 0079 to 0085, 0087 and 0088. Sections 6.1 to
6.3 (#315) are approved by the PO, 2026-12-31 (decision 460).

All of it is worked out on the phone from the stored entries. There is no change to storage,
schema, sync or server, no library and no network call [P-01, P-09]. Examples are made up.

## 1. Order of work

| | Requirements |
| --- | --- |
| First | #274 (overlapping sleep counts once) |
| Musts | S-01, S-02, S-03, S-04, S-08, S-09, S-11, S-12, S-15, S-16 |
| Shoulds | S-05, S-06, S-14, S-17 |
| Last, with its own short design | S-07 |

## 2. Modules

```
src/domain/intervals.ts      merge, subtract, clip, total                    pure
src/domain/summary.ts        Home's figures, now on intervals.ts (#274)      pure
src/domain/stats/            the figures of section 4                        pure
  days.ts                    the days of a range, their state, day of an instant
  sleep.ts  feeds.ts  diapers.ts  pattern.ts  outings.ts  care.ts
  settling.ts  places.ts  compare.ts  foods.ts
src/repo/stats-read.ts       statsRange(): the only read; a method of EntryRepository
src/ui/view/stats/*.ts       figures to words, columns and table rows        pure
src/ui/charts/               svg.ts, frame.ts, bars.ts, pattern.ts, dots.ts  draws a view model
src/ui/screens/stats.ts      route, tabs, range, live query
src/ui/screens/stats/*.ts    one file per tab
src/ui/styles/stats.css
```

Rules:

- `domain/stats` knows no DOM, no Dexie and no clock: `now` and the home zone are arguments.
- `ui/charts` gets finished columns and text. It works out positions and nothing else.
- A tab never reads the store. The screen reads once and hands the same data to the open tab.

`stats-read.ts` stands apart from `entries.ts` for the same reason as `care-history.ts`:
`entries.ts` is already over 1,100 lines.

## 3. Days

### 3.1 The days of a range [D-10, D-11]

A day is a day in the home zone. `days.ts` works out, once per range, each day's bounds with
`dayBounds` (`src/time/days.ts:36`) and its 6:00, 12:00 and 18:00 with `fromLocal`. Days of 23 and
25 hours follow from that. The day of an entry is then found by binary search over the bounds, with
no time zone call per entry. Durations are always UTC differences.

An entry logged in another zone falls on its home-zone day, as in the Timeline. Stats show
home-zone times only, with the zone label once per screen ("Times in ET"); the entry itself, one
tap away in the Timeline, shows its local time.

"7 days" is today and the 6 days before it. "30 days" is today and the 29 before it.

### 3.2 Which days count in an average (ADR 0080)

Every day has a state **per group**: sleep, feeds and diapers each have their own. Weeks imported
from paper with feeds but no sleep then count for feeds and are gaps for sleep.

| State | When | In averages | Drawn |
| --- | --- | --- | --- |
| `today` | The current day | No | Hollow bar, "so far" |
| `before` | Before the first entry of the group | No | Gap |
| `first` | The day of the group's first entry | No | Hollow bar |
| `none` | No entry of the group touches the day | No | Gap |
| `partial` | Finished, but looks partly logged | No | Hollow bar |
| `counted` | All other days | Yes | Solid bar |

A day looks partly logged when, by home-zone clock:

- **sleep**: no sleep is logged between midnight and 6 AM, or none between 4 PM and midnight (4 PM is where a night
  can start on Home, decision 427);
- **feeds** (breast, bottle or solids) and **diapers**: one of the three parts 6 AM to noon,
  noon to 6 PM and 6 PM to midnight has no start **and** the baby was awake for 2 hours or more of it
  (#328, decision 466; ADR 0080 amendment 1). Awake is the part less the logged naps and nights in it:
  overlapping ones merged, a running one up to now, deleted ones and a timer over 24 hours left out (3.3).
  The parts are home-zone clock times. A day with no feed (diaper) at all is `none`, however long the sleep.

The rule for **sleep** above is for the longest stretch and the 24-hour pattern. "Sleep per day" has its
own, because its night began the evening before: `whole-nights-and-nap-warning.md` 2 (ADR 0087).

Every average is shown with its days: "Average 13 h 20 min · 5 full days". When days of the range
are left out, a line says so: "Not in the average: today, 1 partly logged day." With no counted
day it says "No full day yet" and draws no average. `average()` counts the first day apart from
the partly logged ones; the wording on the screen is piece 3.

**Outings, medicine and temperature** need not happen every day, so nothing logged can be a real
zero. Their days are: `today`; `before` (before the first entry of that kind); `none` when no entry
of *any* kind starts on the day (nobody was logging); else `counted`, with 0 as a real zero, shown
as "none logged".

### 3.3 Entries that take part

- Deleted entries never do [D-05].
- An entry must pass `validateEntry` in import mode, the Timeline's own rule
  (`src/repo/entries.ts:1099`). What is left out is said: "2 entries can't be read and are left
  out." The Timeline shows them.
- A running timer counts up to now. One that has run for more than 24 hours can't be saved as it
  is (`MAX_INTERVAL_MS`, `src/domain/limits.ts:8`) and was probably forgotten, so Stats leave it
  out and say so: "A sleep timer has run for more than 24 hours and is left out." Home still counts
  it. "Left out" means everywhere in Stats, also of the day states and `first`, so such a timer
  doesn't make a day `first`. A nursing timer over 24 hours is handled and said in the same way: "A
  nursing timer has run for more than 24 hours and is left out."
- An entry that starts after now (5 minutes ahead is allowed) is left out until its time comes.
- A sleep of no length (start = end, finished or just started) makes no day full, is no longest
  stretch and puts no 0 in an average: a day with only such sleeps is `none`. It adds no minutes to a bar.

`validateEntry` builds a time zone formatter for each zone it checks (`src/time/zones.ts:22-30`),
which is slow for many entries. `isNamedZone` gets a small cache by zone name (at most 200 names),
with the same answers.

## 4. The figures

### 4.1 Overlapping sleep [S-13, S-01, #274] (ADR 0079)

Today `summarizeDay` adds every sleep in full (`src/domain/summary.ts:82-90`), while the night card
merges (`:162-172`). From now on, sleeps that overlap or touch are merged first, everywhere.
**Minutes logged as both nap and night are night.**

| Field | Definition |
| --- | --- |
| `nightSleepMs` | Merged night sleeps, cut to the day |
| `sleepMs` | All sleeps merged, cut to the day |
| `napSleepMs` | `sleepMs` − `nightSleepMs`, so nap plus night is always the total |
| `naps.ms` | Naps that start in the day, merged, full length, without the minutes that are night |
| `naps.count` | Those merged naps, without any that lies wholly inside night sleep |

Naps are first filtered to those that start in the day, then merged. A nap of zero length inside or at the edge of a night counts 0: "inside night" wins over "just started counts 1".
A sleep whose start or end is not a finite number, or that ends before it starts, is skipped.
A sleep whose type is neither nap nor night is left out of all sleep totals, as on the night card.

Example: night 8 PM to 6 AM and a nap 5 AM to 7 AM. The day has 6 h night and 1 h nap, 7 h in all
(today 8 h). Feeds and diapers in Stats use this same function; sleep per day has its own rule (4.2). Home and
Stats can still differ in two cases, both named on the Stats screen (section 3.3): an entry that can't be read, and a
timer over 24 hours. For sleep there are a few more: `whole-nights-and-nap-warning.md` 1.4. They also
differ for a sleep that starts up to 5 minutes ahead of the clock: Stats leave it out until its time
comes.

### 4.2 Sleep per day and longest stretch [S-01]

- **Sleep per day**: the bar of day D is the night that ended that morning (night sleeps that start from
  noon on D−1 to noon on D) plus the naps that start on D, merged and at full length, as on Home. Each
  minute of sleep is in one bar only. Which days are full, the words and the cases:
  `whole-nights-and-nap-warning.md` 1 to 3 (ADR 0087, decision 445).
- **Longest stretch**: the longest merged sleep, nap or night, at its **full length on the day it
  ended** (ADR 0081). 8 PM to 6 AM is 10 h on the morning's day, not 4 h and 6 h. The running
  stretch belongs to today, so far. A sleep that ends exactly at 00:00 counts on the day that is
  ending (days are half-open, as in the Timeline); if another sleep starts at that 00:00, the two are
  one stretch, which belongs to the day it really ended. A day's stretch does not depend on the
  chosen range (but see 7.1). A day on which no sleep ended has none. Average: counted days that have
  one.

### 4.3 Feeds [S-02, F-05] (ADR 0085)

- **Feeds per day**: feeds that start in the day: breast, bottle and solids, as Home counts them
  (`summary.ts:96-107`), with the split below the total. Average: counted days for feeds.
- **Bottle volume per day**: the sum, converted unrounded and rounded once, in the phone's unit
  [F-13]. A counted day without a bottle is a real 0. A bottle without an amount makes the day "at
  least 12 oz, 1 bottle without an amount"; that day is left out of the volume average. (Such an
  entry can't be stored today: `validate.ts:299-303`. See section 10.)
- **Nursing time per day**: `breastMs` of the day, left and right together, with the split in the
  line of the chosen day. A breast feed of length 0 is "without a length": the day reads "at least"
  and is left out of this average, as with the bottle volume. A nursing timer that is still running is
  never "without a length". Length 0 means that every side has length 0, also with a break between them.
  The view model names the full days that "at least" leaves out of the volume or nursing average.
- **Average time between feeds**: from the start of one feed to the start of the next. Breast, bottle
  and solids all count, and every feed counts separately: a bottle right after nursing is its own
  feed. One exception (PO, decision 463): a pair of two solids with the very same start, the foods of
  one meal, is skipped; both foods still count as feeds. Any other time difference counts, also 1 minute,
  and a milk feed and a solid at the same start count as 0. A pair counts when the later feed is on a counted day and the earlier one either is on the
  same day, or is on the day before and that day before is `counted` or `first`. A pair across a gap in
  the log never counts. The average is over all these pairs, not over the days' averages.
  **Per day**, as in the wireframe: the average of the pairs whose later feed is on that day, by the same
  rule for the earlier feed, also for a hollow day (today, first, partly logged). Such a day's bar is
  hollow and its pairs are not in the average. A day without a pair has no value (null), not 0. The
  "N full days" beside this average are the full days with a pair: a full day can have one feed and no pair, since
  a part slept through needs no feed (S-19). With full days but no pair, the card says "No time between feeds to
  show"; with no full day at all, "No full day yet". A logged day without a pair says "no time between feeds to show"; its box is dashed, and
  the key of this chart calls the dashed box that. The key's words also cover the days with nothing logged, which
  share the same dashed box; the line of the chosen day and the table call those "nothing logged".
- **A carried-over nursing day**: nursing that runs over midnight into a day without a feed start of its own
  gives that day a hollow bar in nursing time. It is in no average, its mark reads "not in the average", and
  the note under the nursing chart names it: "nursing carried over into Tue, Jan 12".
- **Home** follows the same rule: "Last feed" counts from the newest of breast, bottle and solids. A
  running nursing timer always shows as running, also when solids were logged after it started.

### 4.4 Diapers [S-03]

Three small charts, one below the other, by start (`summary.ts` `diapers`): **Diapers per day**, each
diaper once (#329, decision 467), then wet and dirty, where "both" counts in each. Not stacked, because
stacking would count "both" twice. Average of each: counted days for diapers. A counted day with wet
diapers only has a real 0 for dirty. The first card has the day choice (S-20), "What is a full day?" and
the left-out notes. Under the charts: "A diaper that is wet and
dirty counts once in the total, once in wet and once in dirty."

### 4.5 24-hour pattern [S-04] (ADR 0084)

One row per day, newest first, midnight to midnight by the home clock. Merged sleep is a thick bar;
a feed is a dot above the row at its start, filled for breast and bottle, open for solids. The open
ring of solids is 2 px wider in radius than a dot: at the time of a bottle,
or a few minutes from it, the dot shows inside the ring. No mark is moved from its time.

- A sleep across midnight continues on the next row.
- When the clocks go forward, the skipped hour is empty. When they go back, both passes of the
  repeated hour are drawn in the same place. A line below names the day.
- A row without a bar has a dashed middle line and "no sleep logged", whatever the state of the day;
  today's line stops at now. Its feeds are still drawn, whole: the words' background is under them.
  A sleep of no length is not drawn or listed.
- On today's row without a bar the words stand left of now; early in the day right of "now"; where neither
  has room, right of the line, and "now" stands left of it, with the dashed line ending before it. The words are whole at every time of day.
- The drawing takes no pointer events: a tap lands on the chart's box, so a redraw by the clock loses none.
- A partly logged day is drawn as it is. It says "partly logged" in the table, also when only sleep or
  only feeds are partly logged ("sleep partly logged").
- Today's row ends at now. In the second pass of a repeated hour, what was logged in the first pass can
  be to the right of now (ADR 0084).
- The table gives true start and end times. Only on a day when the clocks go back, times in the
  repeated hour have the zone's short name: "1:30 AM EDT", "1:30 AM EST".
  `isAmbiguous`, now private in the Timeline's view model, moves to `src/time/` for this.
- A sleep that is running, or whose logged end is still to come, is cut at now and the table gives its
  end as "now". The Sleep tab counts a finished sleep to its logged end, so until that time has passed
  the two can differ by those minutes.
- With 30 days the label of a row is the weekday and the day of the month: "Tue 29".

Piece 5b (#291), the view and the words. Words the PO has not seen are marked *new*.

- `ui/view/stats/overview-vm.ts`: `overviewVm(data, days, homeZone)` gives `averages` (rows of `label`, `value`, `detail`;
  `notes`; `fullDay`) and `pattern` (rows of `day`, `label`, `bars`, `feeds`, `now`, `text`; `notes`; `table`).
- Rows and table rows are newest first, so ‹ (Earlier day) moves down. Hour labels: 12 AM, 6 AM, 12 PM, 6 PM; now has an
  upright line and "now"; near midnight, with no room right of the line, "now" stands beside the hour labels. The key names only the marks the drawing has: "asleep", "breast or bottle", "solids".
- Table: Day | Asleep | Feeds (*new* heads). One line per merged sleep, "9:00 PM to 12:00 AM", and one per feed,
  "7:00 AM", "10:00 AM solids". Empty cells: "no sleep logged", "none logged". Under the day: "so far", "first day" (either
  group's first day), "partly logged" (both), "sleep partly logged" or *new* "feeds partly logged".
- The line of the chosen day (*new*): counts of merged sleeps and of feeds, then the same mark: "3 sleeps, 4 feeds",
  "1 sleep, 1 feed, so far", "no sleep logged, no feeds logged". No lengths are added up here.
- Clock change, a line below the chart (*new*): "Sun, Mar 14: the clocks went forward", "Sun, Nov 7: the clocks went back".
- Drawing, for the tests: `g.row[data-day]` per day holding `text.row-label`, `rect.sleep`, `circle.feed` (also `.solids`,
  no fill), `line.no-sleep` and `line.now`; 5 upright `line.grid` at 0, 6, 12, 18 and 24 h; `rect.chosen`, `rect.chosen-line`
  (3 px wide, left of the plot) and `text.chosen-day`. The image's name starts "24 hours".

### 4.6 Settling [S-15]

- A night is named after its morning: every night sleep that starts from noon on day D−1 to noon on
  day D belongs to night D (ADR 0081). It holds the 4 PM to noon window of ADR 0030 and also a night
  sleep started in the afternoon, so no rating is lost.
- **Per night**: the average of the rated night sleeps of that night. **Per day for naps**: the
  same for naps that start in the day. A sleep without a rating is left out; a night with none is a
  gap.
- A night with sleep away from Home is marked in the chart with a sign above its bar, in the legend
  and in the table, as in the wireframe [S-16].
- **Average for the range**: all ratings weigh the same: "Put-down per night: 2.4 of 5 · 12 entries in 9 nights"
  (decision 443: never "rating" on screen). Day
  states play no part. The average holds exactly the ratings behind the bars: one given this evening
  belongs to tomorrow's night, so it counts from midnight on.
- Every rated sleep counts, also one of no length, one that is running, and two that overlap. A
  forgotten timer does not (3.3).
- A gap here means no put-down, and the legend says "no put-down logged"; the sleep itself may be logged. The sign for
  away also stands above a gap.
- The scale is named "1 went down easily, 5 very hard", as on the form. Nothing else is said of a
  value.
- **The card** "How it went": the Nights and Naps buttons (48 px, Nights first and pressed), the scale, the average,
  the chart, its key, the line of the chosen day, "Show as a table", then Home and Away (4.7). The choice of Nights or
  Naps is kept and forgotten with the chosen day (6.1).
- **Chart**: 0 to 5, labelled 0, 1, 3 and 5, no average line. A mean has one decimal, without ".0". All bars are solid,
  also today's. The chart's name is "How it went. " and the average line.
- **Words** of a column, the table ("Day", "Put-down") and the line: "2.5 of 5", "no put-down logged", and for an away
  night ", away from Home" after either. The key has "away from Home" with the sign.
- With no put-down in the range the average line is "Put-down per night: none logged" (naps: "Put-down per day of
  naps: none logged"). Naps: "Put-down per day of naps: 2.9 of 5 · 10 entries in 7 days".

### 4.7 Sleep by location [S-16]

- **Place**: the saved place's present name when `placeId` still exists, else the name on the entry;
  places with the same `placeKey` are one (`src/domain/places.ts:7`, ADR 0021). Away is everything
  that isn't Home. Home is `placeId` 'home', and any place whose name, found this way, has the key of
  Home's present name. `isHome(entry, places)` in `src/domain/places.ts` is the one test for it, for
  4.6 too.
- **Put-down** (the 1 to 5 rating, named so on screen, decision 443) and **time to put down**: the average over the entries that have one, with their number.
- **Length of naps**: the average over merged naps that ended. Overlapping naps with different
  places are left out. Touching is not overlapping (one nap ends at the minute the next starts): a nap that only touches
  such a pair keeps its own length, and naps at two places that touch are two naps. Naps that touch at one place are one
  nap, as everywhere in Stats (4.1).
- **Length of nights**: the whole night's merged sleep, not each piece between two wakings.
  Only finished nights (after noon, no sleep of it still running) with sleep logged both between 4 PM and midnight and
  between midnight and 6 AM. A night with sleep at two places (two away places too) is left out of this figure only,
  with a line that says so: "Whole night's sleep leaves out 1 night with sleep at two places." Put-down and time to put
  down keep each entry at its own place.
- **Nights of the range**: the nights of 4.6, so this evening's sleep counts from midnight.
- Each figure shows what is behind it: nights "9 nights (14 entries)", or "5 nights" where that is also the number of
  entries; naps "30 naps". That meets S-16's "number of entries" and the wireframe's night count. A figure with nothing
  behind it is "–".
- **Layout**, as in the later drawing `charts/7-by-place-*.png` (decision 438): rows Home and Away, columns
  "Put-down", "To put down" and "Whole night's sleep" (naps: "Nap length"). The card "By place" has the same columns,
  with a row for each place that has a sleep of the kind shown: Home first, then by number of sleeps, then by name. A
  place that is not saved is named as on its newest sleep. With no such sleep there is no "By place" card.
- A sentence compares put-down only, and only when both sides have 3 or more entries. The difference is that of the two
  figures shown: "Away, put-down was 0.6 higher (3.1 from 8, Home 2.5 from 41).", "lower", or "put-down was the
  same".

### 4.8 Outings [S-09]

- **Time outside per day**: `outsideMs`, as on Home: merged, cut at midnight and now.
- **Per week**: weeks start on Monday (decision 82). The sum of the days, with the days that count:
  "5 h 20 min · 6 of 7 days logged". The current week says "so far".
- **Number of outings**: outings and walks that start in the day. A walk within an outing is one of
  each.
- **Most-visited places**: up to 5, by number of outings, then time, then name. Home means no place
  was named (ADR 0052) and isn't listed: "3 outings without a place".

### 4.9 Medicine [S-11]

One card per medicine, never merged by a similar name (ADR 0032): the product id, or for the two
built-in names the name itself. A medicine with neither goes by its name, apart from a product of the
same name. The card has the name on its newest dose, as on Home. The card with the newest dose comes
first (at the same moment by name, then key), so of two cards with one name the later dose is on top.

- **Time since last dose**: from its newest dose up to now, refreshed each minute. An age that stands
  still or misses a dose looks safer than it is, so:
  - the screen's clock runs while a medicine card is shown, not only for a running timer
  - once nothing can be saved or read any more (`ctx.stopped()`), the age is hidden, as on Home
  - it is shown only when the range ends today; a past range (S-05) has the doses per day alone
  - when entries can't be read, the tab says above the cards, also when there are none: "Some entries
    can't be read. A dose may be missing here."
  - a dose whose time is still ahead of this phone's clock is left out, and a line says so
  - each minute the figures are worked out again, not only the text of the age
- Two cards whose names look the same (`medicineLabelKey`) both say that another medicine has this
  name.
- Names are shown as text only, isolated (`bdi`) and wrapped. No name or key goes into markup, a
  selector or an element id.
- At most 20 cards, the newest doses first, then "and N more medicines". An import can hold any number.
- With no card the tab says "No medicine logged in these days", so that it can't be read as "never".
- **Doses per day**: the count that start in the day. Amounts are not added up.
- No average, no limit, no time for a next dose, no word that a number is high or low (CLAUDE.md,
  decision 219).
- Listed: medicines with a dose since the start of the range. A line says so.

### 4.10 Temperature [S-12]

- One dot per reading by its time, not joined: nothing is known between readings. The unit is the
  phone's [F-13]; the table gives time, value and method.
- The **fever line** is a dashed line labelled with its value, "Fever line 100.4 °F" (38.0 °C). It
  can be changed.
- A reading at or above the line is a larger ringed dot with its number next to it. Compared in °F,
  rounded to 2 decimals, so 38.0 °C is on the 100.4 °F line.

- The scale runs from 95 to 106 °F, or 35 to 41 °C. A reading outside it is drawn at the edge with its
  number, so that one wrong value can't flatten the chart or break the drawing.

### 4.11 The Shoulds

- **Range [S-05]**: "Today" and "Custom" join the two choices. Custom takes two dates of at most 92
  days. Today shows numbers, no bars.
- **This week and last week [S-14]**: the average over this week's counted days since Monday against
  last week's, for sleep, longest stretch, feeds, bottle volume, wet, dirty and time outside. Both
  weeks need 3 counted days, else "Needs 3 full days in each week". "▲ 20 min more", "▼ 1 fewer",
  "— same". The difference is taken from the shown, rounded numbers. No colour and no judgement.
- **Foods [S-17]**: all time, grouped by `foodKey` (ADR 0024), newest first. Times tried; average
  liking with its number; amount eaten, volumes and the 1 to 5 scale kept apart; and each reaction
  with its date. A food with a reaction carries the word "Reaction" and a sign, not a colour alone.
  The screen is called Solids and has three cards (drawing 8, decision 442): solids per day, a chart
  like the others, where a chosen day names its foods; foods with reactions, each with its reactions
  (date and size, newest first) and "1 reaction in 2 times"; and all foods.
- **Summary for the pediatrician [S-06]**: one screen for 7, 14 (default) or 30 days: the averages
  above with their days, temperature readings, doses per day, and the last weight and height. No
  name and no birth date. Print uses the browser's own print page, always light.

### 4.12 Growth curves [S-07]

Last, with its own design. It needs the birth date and sex, which storage already has
(`setBaby`, `src/repo/settings.ts:32`) but no form asks for yet, and the published tables.

## 5. Screens

Stats becomes the third item in the bar at the bottom: Home, Timeline, **Stats**, Settings
(`src/ui/components/nav-bar.ts:5`), as the wireframes have it.

Routes: `#/stats`, `#/stats/<tab>`, `#/stats/<tab>/30`; later `/today` and `/<day>_<day>`. An
unknown tab or range opens the overview. Changing tab or range replaces the history entry
(`nav.finish`), so Back leaves Stats in one step, and puts the focus back on the pressed button.

Six tabs in two rows of three, each at least 48 px high:

```
┌───────────────────────────────┐
│ [Overview][ Sleep  ][ Feeds  ]│
│ [Diapers ][ Health ][Outings ]│
│ [ 7 days ] [ 30 days ]        │
│ Dec 24 to 30 · Times in ET    │
```

**Overview** [S-04, with the averages of S-01 to S-03]

The first tab, and what `#/stats` shows; `#/stats/overview/30` is its 30 days. Two cards: the averages
(`section.averages`, each line an `.average-row`), then "24 hours". A row of the averages is the same mean and count of
full days as its tab (Sleep per day, Feeds per day, Diapers per day), with that chart's "Not in the average: …" line
below; with no full day the value is "No full day yet". The Diapers value is the total, each diaper once; the line under it
gives Wet and Dirty per day, of the same days (one that is both counts in each), and is left out with no full day. Entries that can't be read and forgotten sleep and nursing timers
are said once at the foot of the card. The Sleep tab's lines about tonight and about nights that look like naps are not
repeated here. "What is a full day?" is on this card (6.2).

```
│ Sleep      13 h 20 min a day  │  5 full days
│ Feeds      7.4 a day          │  6 full days
│ Diapers    6.6 a day          │  Wet 5.8 · Dirty 2.1
│                               │  6 full days
│ ── 24 hours ───────────────── │
│       12   6 AM   12   6 PM 12│
│ Wed   ▬▬▬▬▬  •▬ •  ▬▬•        │  today, to now
│ Tue   ▬▬▬▬▬ • ▬▬  •  ▬ •  ▬▬▬ │
│ Mon   ┄┄┄•┄┄┄┄•┄┄┄┄•┄┄┄┄•┄┄┄┄ │  no sleep logged
```

**Sleep** [S-01, S-15, S-16]

```
│ Sleep per day                 │
│ 15h│ ▒        ▒   ┌┐          │  ▒ naps  █ night before
│    │ █ ▒ ┊ ┊  █ ▒ ││          │  hollow: not in the average
│    │ █ █ ┊ ┊  █ █ ││          │  ┊ ┊: nothing logged
│      Th F  Sa Su M  T W       │
│ ‹  Tue, Dec 29  ›  [Open day] │
│ 12 h 45 min: night before     │
│ 10 h 0 min, naps 2 h 45 min   │
│ ▸ Show as a table             │
│ Longest stretch  (chart)      │
│ How it went: [Nights][Naps]   │
│ Put-down per night (chart)    │
│ Home │ Away  (three figures)  │
│ By place     (table)          │
```

**Feeds** [S-02]: feeds per day, bottle volume per day, nursing time per day, average time between
feeds.
**Diapers** [S-03]: diapers per day, wet per day, dirty per day.
**Health** [S-12, S-11]: temperature, then one card per medicine.
**Outings** [S-09]: time outside per day, weeks, places.

The foods list and the summary (Shoulds) are links at the end of Feeds and of Overview, not tabs.

## 6. Chart parts [N-02] (ADR 0083)

| Part | Draws |
| --- | --- |
| `svg.ts` | `s(tag, attributes, …children)`, the SVG twin of `h()`. Classes and attributes only: the page's rules forbid inline `style` attributes (`index.html:5`) |
| `frame.ts` | Title, average, chart, line of the chosen day, legend, "Show as a table" |
| `bars.ts` | Up to 92 columns with one or two parts, 3 grid lines, average line |
| `pattern.ts` | Section 4.5 |
| `dots.ts` | Readings over time and one labelled line |

```ts
interface BarsVm {
  title: string;
  unit: 'time' | 'count' | 'volume';
  columns: { day: DayKey; state: DayState; parts: number[] | null; text: string }[];
  series: string[];                              // the name of each part, for the key
  marks?: boolean;                               // without series names: the key still explains hollow and dashed
  about?: string;                                // a line under the average that says what is counted
  gapText?: string;                              // what the key calls the dashed box, if not "nothing logged"
  average: { value: number; text: string } | null;
  notes: string[];                               // days and entries left out
  table: { head: string[]; rows: string[][] };
}
```

- **Three looks, none by colour alone**: solid is in the average; hollow with an outline is shown but
  not in it; a dashed band of full height is a gap. A real zero is a short solid mark on the
  baseline, with "0" where a column is 16 px or wider. `parts: null` is a gap, `[0]` is a zero, and
  the type keeps them apart. A zero that is not in the average is a thin outlined box about 4 px high.
- **Every mark on a tab is explained**: the first card's key says its own marks; a later card has a key for
  each mark, with its words, that the first card's key does not have.
- Nap and night differ in tone, have a 1 px space between them and are named in the legend. Drawn
  parts have a contrast of at least 3:1 with the card, text 4.5:1, in both modes.
- Drawn at the real width, so text stays at 12 px or more at 320, 375 and 412 px. With 30 days only
  Mondays are labelled.
- **Gaps**: neighboring days without a bar share one dashed box; choosing, the spoken text and the table stay
  per day. The longest stretch names its box "nothing logged, or no sleep ended".
- **Choosing a day**: a tap anywhere in the first card's chart picks the nearest column; ‹ and › (48 px) do the
  same step by step. Open day goes to the Timeline. A 10 px bar is never a target by itself. The day holds for the
  whole tab (6.1).
- **Screen reader**: the drawing is one image whose name is the title and the average. The table has
  every value in words: "partly logged", "nothing logged", "none logged". The line of the chosen day
  is announced when the parent changes it, not when data arrives.
- No movement or animation.

### 6.1 One chosen day for a tab [S-20, N-02] (ADR 0088, decision 448)

Drawing: `docs/wireframes/charts/9-chosen-day-dark.html`. The day is chosen on the first card, by a tap in its
chart or with ‹ and ›. Every other chart of the tab marks it and its card says the figure. A tap on a later chart
does nothing. Open day is there once per tab, on the first card.

**Where the day lives.** The open tab holds `picked`, the day the parent chose, or null. The day that is shown
follows from it: `picked` if the range has it, else the newest day before today, else the last day of the range.

| What happens | The chosen day |
| --- | --- |
| Other tab, other range | Stays |
| Open day, then Back | Stays |
| Stats left and opened again, or the app started again | Forgotten: the newest day before today. Only after Open day the next opening of Stats still has it, whichever way it is opened |
| Stats tapped in the bottom bar while Stats is open | Forgotten: Overview, 7 days, the newest day before today, as a fresh opening (Overview since piece 5; 461 said Sleep while there was none), also when the address is already `#/stats` (decision 468) |
| The range doesn't have it (30 to 7 days, or midnight moved the range) | The newest day before today is shown. `picked` is kept, so going back to 30 days shows it again, until another day is chosen |
| Midnight, nothing chosen | The shown day moves on by one |
| Midnight, a day chosen | Stays, as long as the range has it |
| A sync, a pull or an own save | Stays. Marks and lines are drawn with the new figures; nothing is announced |

**Shapes.** No new read, nothing stored, nothing in the URL.

```ts
// ui/view/stats/shared.ts, pure
shownDay(range: { from: DayKey; to: DayKey; today: DayKey }, picked: DayKey | null): DayKey

// ui/screens/stats/tab.ts; made by screens/stats.ts, one per mount
interface DayChoice { picked: DayKey | null; open(day: DayKey): void }

// ui/charts/frame.ts; `chooser` on the first card only
chartFrame(chooser?: { choose(day: DayKey): void; open(day: DayKey): void }): ChartFrame
interface ChartFrame {
  el: HTMLElement;
  show(vm: BarsVm, day: DayKey, first?: BarsVm): void;
  mark(day: DayKey): void;                     // mark and line only, from the view model it already has
  dispose(): void;
}
```

```
tap, ‹ or › on the first card ─ choose(day) ─ tab: picked = day ─ mark(day) on every card
                                                └ the first card fills the spoken line
other tab, other range, Open day ─ screens/stats.ts keeps `picked` for the next mount, as it does `pressed`
```

A card needs only `mark(day)` to take part. The Overview, Health, Outings and Solids cards do that with a chart of
their own kind; a card without days (weeks, places, foods) ignores it. On the Overview the 24-hour pattern has the
chooser, and there a tap picks the nearest row. The age of the last dose (4.9) never follows the chosen day.

**The mark.** Three signs together, the same in light and dark:

| Chart | Mark |
| --- | --- |
| Bars, also hollow, zero and gap | The band behind the column (as now), a 3 px line in the text colour right under the baseline, and the day's label in bold where it has one |
| 24-hour pattern | The band behind the row, a 3 px upright line between label and row, the label in bold |
| Dots | The band over the day's 24 hours, the 3 px line under it |

- The line is what carries the mark: the band is too faint by itself, and with 30 days most days have no label. It has
  a contrast of at least 3:1 with card and band, is at least 8 px wide and stays inside the plot.
- It is under the axis, so it can't be taken for a bar, an outline, a dashed box or the sign for away. In a run of gaps
  with one shared box it shows which day is meant.
- All of it is SVG attributes and classes. No `style`.
- It has no entry in the key: the day's name stands in every card.

**The line of each card.** The first card keeps its line under the buttons, which have the day's name. A later card has
one line below its chart and key: the day, a colon, and the same text the column already has (`columns[].text`). So the
line, the table and the bar can't disagree. Words, *new* where the PO has not seen them:

| Card | Ordinary day | Special cases |
| --- | --- | --- |
| Sleep per day (first) | 13 h 5 min: night before 9 h 45 min, naps 3 h 20 min | no sleep counted · no sleep counted yet |
| Longest stretch | *Tue, Dec 29: 6 h 15 min* | *Tue, Dec 29: no sleep ended* |
| Feeds per day (first) | 8 feeds: 5 breast, 2 bottle, 1 solids | |
| Bottle per day | *Tue, Dec 29: 7.5 oz* | *Tue, Dec 29: 0.0 oz* (no bottle that day) · *at least 7.5 oz, 1 bottle without an amount* |
| Nursing time per day | *Tue, Dec 29: 1 h 25 min: left 45 min, right 40 min* | *0 min: left 0 min, right 0 min* · *at least 45 min: left 45 min, right 0 min, 1 feed without a length* · carried over midnight: *5 min: left 5 min, right 0 min, not in the average* |
| Average time between feeds | *Tue, Dec 29: 2 h 55 min* | *no time between feeds to show* |
| Diapers per day (first) | *7 diapers*, *1 diaper* | not on a full day: it has a diaper |
| Wet per day | *Tue, Dec 29: 5 wet* | *0 wet* |
| Dirty per day | *Tue, Dec 29: 2 dirty* | *0 dirty* |

On every card but Sleep per day a day with nothing logged says "nothing logged", and today "nothing logged yet". On Longest stretch
that is only a day with nothing logged at all: no entry starts on it and Sleep per day has no sleep to show for it. Every
other day on which no sleep ended says "no sleep ended", today "no sleep ended yet", also a day whose only sleep on Sleep
per day is the night before. The line, the table and the spoken words are alike (PO, decision 464). A day
that is not full ends with ", so far", ", first day" or ", partly logged", judged by each card's own rule. Diapers say one
count per card, because each card now has its own line.

How it went (4.6) has *Tue, Dec 29: 2.5 of 5*, *no put-down logged*, and for an away night *, away from Home* after
either. It has no ", so far" or other day state, because every put-down counts.

The words for the pattern, outings, doses, temperature and solids are proposed with their pieces.

**Screen reader and keyboard.** Only the first card has a live region. After a tap, ‹ or › it reads the day and the first
card's line, once. The lines of the other cards are plain text, read when one gets there. ‹ and › keep the focus, also
at the ends. A chart is no tab stop; everything a tap does can be done with ‹ and ›. The lines that can change height
are all below the buttons, so ‹ and › never move under the finger.

**Speed [S-08].** A choice makes no read and works out no figures. No chart is drawn again: the mark moves inside the SVG
that is there, and the lines come from the view model each card holds. With 92 days and 4 cards, from tap to drawn: under 100 ms in CI.

### 6.2 "What is a full day?" [S-19]

A closed fold on the first card of each tab, above "Show as a table" and looking like it. Words, to be approved:

| Tab | Text |
| --- | --- |
| All, first | Averages use full days only, so that missing entries don't change them. Today, the first day and days with nothing logged are never full. |
| Sleep | Sleep per day: a day is full when its night is logged, with sleep between 4 PM and midnight the evening before and between midnight and 6 AM, and something is logged after 4 PM on the day itself. A nap that runs past midnight makes the day partly logged, because it may be a night. |
| Sleep | Longest stretch: a day is full with sleep between midnight and 6 AM and between 4 PM and midnight. |
| Feeds | A day is full when a feed starts in each of these: 6 AM to noon, noon to 6 PM, and 6 PM to midnight. Breast, bottle and solids all count. A part with less than 2 hours awake needs none. |
| Diapers | A day is full when a diaper is logged in each of these: 6 AM to noon, noon to 6 PM, and 6 PM to midnight. A part with less than 2 hours awake needs none. |
| All, last | Other days are partly logged. Their bars are hollow. |

`BarsVm` gets `fullDay?: string[]`, one paragraph each.

On the Overview the fold is on the averages card: "All, first", Sleep per day, Feeds, Diapers, "All, last".

### 6.3 Very small outlined bars [S-19, N-02]

An outlined part of 1 or 2 minutes is all outline and looks solid. An outlined part above 0 is drawn at least 6 px high, so
it has a hole and is higher than the 4 px box of a zero. A part on top of it moves up with it. Solid parts keep 1 px. The
words have the exact figure. With 92 days a column is about 2 px wide and has no room for a hole: piece 10 must settle that.

## 7. Reading and refreshing

### 7.1 Read [S-08] (ADR 0082)

```ts
statsRange(from: DayKey, to: DayKey, homeZone: IanaZone): Promise<StatsData>
interface StatsData {
  now: UtcMs;
  entries: Entry[];                              // live, valid, all kinds, by start
  unreadable: number;
  first: Record<'sleep' | 'feeds' | 'diapers' | 'outings' | 'medicine' | 'temperature', UtcMs | null>;
}
```

One read by the `start` index from 2 days before the range (for outings, before its first Monday) to
its end, plus the `running` index, like `listByDay` (`entries.ts:1061`). The 2 days are for sleeps
that began earlier and for the feed before the first one. `first` is one short look per kind in the
`[kind+start]` index. Places and settings come from the settings repository.

- The read also takes the entries that start up to 24 hours after the range. Only the naps and nights
  among them are handed on, for two things: a nap at the end of a past range loses its night minutes,
  and a stretch that goes on past the range is not cut off there. They appear as no day, add to no
  total or count and make no state.
- The read is still a window: for sleeps joined without a gap for over 48 hours, a day's longest
  stretch can still differ with the range.
- `unreadable` counts the read window without those 24 hours.
- `first` skips deleted and unreadable entries.

| | Entries |
| --- | --- |
| A day | About 22 (`tests/support/synthetic-data.ts`), 23 with outings |
| 2 years in the store | About 16,500 |
| Read for 7 / 30 / 92 days | About 210 / 740 / 2,200 |

The time depends on the range, not on the age of the log. The foods list alone reads a whole kind:
about 1,100 solids in 2 years.

### 7.2 Flow

```
open Stats ─ live query ─ statsRange, settings, places
                 │ the store changes (own save, other tab, sync)
                 ▼
             read again ─ wait for 500 ms of quiet, 2 s at most ─ figures ─ view model
                 ▼
             same as shown? do nothing. Else redraw in place.
```

- The first draw doesn't wait. The old chart stays until the new one is ready.
- `ctx.live.watch` already re-runs a query when its data changes (`src/ui/live.ts`), and sync writes
  through the same database, so nothing new tells Stats about sync.
- A redraw keeps the chosen day, the open table, the scroll position and the focus. Chart heights
  are fixed. No message is shown.
- Each minute, only while a timer runs or a "time since" is on the screen, and on the Overview always (it
  draws "now"), the figures are worked
  out again from the data already read. The Sleep tab also does so once when noon of the home zone passes, because
  last night's length counts from then (4.7). No other time of day changes a figure of the Sleep, Feeds or Diapers
  tab: 4 PM and 6 AM test the entries, not the clock, and midnight moves the range. The first tick after midnight, and coming back to the app,
  subscribe again, as Home does (`home.ts:347-354`).
- If the read fails: "Stats couldn't be loaded" with Try again. Nothing half drawn.

### 7.3 Measuring S-08

- **Unit**: every figure for 92 days of made-up data in under 200 ms in Node. This guards against a
  slow method, not against a slow phone.
- **Browser (CI)**: 2 years of made-up data in the store, in the way of
  `tests/integration/storage-budget.spec.ts`; in the page, the time from the tap on Stats to the
  frame after the chart is drawn, for each tab at 30 days: under 1 s.
- **Both phones (system test)**: the test copy with a made-up 2-year backup. Record the screen, open
  each tab at 30 days, count the time from tap to chart. Under 1 s.

The made-up data has no outings yet: about one a day is added, and the total stays under the 17,000
that its own test allows.

## 8. Risks

| Risk | What we do |
| --- | --- |
| The "partly logged" rule is a guess. It leaves out a true day with an odd rhythm (for sleep: none at all from 4 PM to midnight, or awake from midnight to 6 AM), or keeps a day where one nap was forgotten. For feeds and diapers, a sleep timer left running by mistake (up to 24 hours) makes parts complete that nobody logged | The rule is in words in the app ("What is a full day?"), the days left out are visible, and it is one pure function that is easy to change |
| Leaving out days can push an average up: a true day with few feeds or diapers, or with the last diaper before 6 PM and the baby awake for 2 hours or more after it, looks partly logged | The app says how many days were left out and shows their values. After two weeks of use the parents check whether true days are left out; if so, the rule changes |
| Feeds and diapers logged on both phones count twice until "Logged twice?" is answered | Same as Home. Sleep and time outside are merged |
| Location defaults to Home, so an unchanged entry away counts as Home | Numbers behind each figure; no conclusion from fewer than 3 |
| Reading is slow on a real phone | Measured with the first chart piece, before the others build on it |
| Size | Estimates in section 9; checked per piece by `check-bundle` |
| The bar at the bottom changes from 3 to 4 items | Tests that count or list the links are updated in piece 3 |
| Printing from an installed iPhone app is not checked | Tried on the phone before S-06 is built; else a screenshot |
| Temperature and medicine charts could be read as advice | Wording rules of 4.9 and 4.10, tested, and a security and privacy review of that piece |

## 9. Pieces, in build order

Sizes are estimates in kB gzip. **Precondition**: the Pages build is at 135.8 of 140. Piece 1 fits.
**Piece 3 would exceed 140. PR 276 (Pages marked as the old copy) is merged; `main` must also have
stopped building for Pages (#275) before piece 3.** All
pieces together are about 33 kB before S-07 and 43 kB with it, against the home build's limit of
200. That build is at 148.3 (CI, 2026-12-30), so about 181 before S-07 and 191 with it: it fits, but
S-07 needs a fresh look at the size first (#267).

Tests: V is a unit test, P a browser test, M by hand. "Fixture" is a made-up week with its hand
calculation written in the test.

### Piece 1. Overlapping sleep counts once (#274), solids count in "Last feed" [S-13, F-05] — 0.4 kB, depends on nothing

Files: new `domain/intervals.ts`; `domain/summary.ts` (`summarizeDay`, `summarizeNight`, new
`lastFeed`); `ui/view/home-vm.ts` and `ui/screens/home.ts` (`latest.solids`).

| ID | Test |
| --- | --- |
| S-13.40 V | Night 8 PM to 6 AM and nap 5 to 7 AM: night 6 h, nap 1 h, total 7 h on the day |
| S-13.41 V | Two naps 1:00 to 2:00 and 1:30 to 2:30: 90 min, count 1, `naps.ms` 90 min |
| S-13.42 V | A nap wholly inside a night: 0 min, count 0; the total is the night |
| S-13.43 V | 300 random sets of sleeps: nap plus night equals the total, and the total is at most the day's length (23, 24, 25 h) |
| S-13.44 V | Running nap and running night together count once up to now; a nap just started still counts as 1 |
| S-13.45 V | The night card is unchanged for the cases of S-13.13; entries with unusable times are skipped |
| S-13.46 P | Home shows one nap and its merged time for two overlapping naps |
| F-05.20 V | `lastFeed`: the newest of feed and solids by start; a running nursing timer wins over later solids; only one of them, or none |
| F-05.21 P | Solids logged after a bottle reset "Last feed" on Home; deleting them brings the bottle's time back |

### Piece 2. Days, reading and the sleep figures [S-01, D-10, D-11] — 2 kB, after 1

Files: `domain/stats/days.ts`, `domain/stats/sleep.ts`, `repo/stats-read.ts`, `repo/entries.ts` (one
method), `time/zones.ts` (cache). No screen.

| ID | Test |
| --- | --- |
| S-01.1 V | Fixture week: total, nap, night and longest stretch per day, with a sleep across midnight |
| S-01.2 V | Longest stretch 8 PM to 6 AM is 10 h on the day it ended, also from two overlapping entries |
| S-01.3 V | Days of 23 and 25 hours: bounds, totals and longest stretch (TZ-04) |
| S-01.4 V | Each day state for each group; a week with feeds and no sleep is `none` for sleep and `counted` for feeds |
| S-01.5 V | The average uses counted days only; none gives null, never 0 |
| S-01.6 V | Running sleep up to now; a timer over 24 h is left out and reported; deleted entries are ignored |
| S-01.7 V | An entry logged in another zone falls on its home-zone day |
| S-01.8 V | `statsRange` finds a sleep that began before the range and a running one; counts unreadable entries; `first` skips deleted ones |
| S-01.9 V | The zone cache gives the same answers as before, also for wrong names, and stays within its limit |

### Piece 3. Stats screen, bar chart and sleep per day [S-01, S-08, N-02] — 6 kB, after 2 and PR 276

Two tasks for two agents, one after the other, in one pull request: **3a** the chart parts, the view
model and the styles (S-01.10, S-01.13); **3b** the route, the screen, the refresh and the
measurement (the other tests).

Files: `ui/charts/svg.ts`, `frame.ts`, `bars.ts`; `ui/screens/stats.ts`, `stats/sleep.ts`;
`ui/view/stats/sleep-vm.ts`; `stats.css`, `tokens.css`; `router.ts`, `context.ts`, `app.ts`,
`nav-bar.ts`; the made-up data gains outings. Only tabs that exist are shown.

| ID | Test |
| --- | --- |
| S-01.10 V | View model: a gap is null, a zero is 0; notes name the days left out; every column has words |
| S-01.11 V | Routes: each tab and range, and wrong ones to the overview |
| S-01.12 P | 7 and 30 days: bars, average, chosen day, Open day, table equal to the bars |
| S-01.13 P | Gap, zero, hollow and solid differ in shape, in light and dark; contrast 3:1 and 4.5:1 |
| S-01.14 P | No side scrolling at 320, 375 and 412 px, also with large text; targets of at least 48 px |
| S-01.15 P | A save and an incoming sync redraw once after the pause and keep the chosen day, scroll and open table |
| S-01.16 P | Midnight and return to the app move the range; Back leaves Stats in one step |
| S-08.1 V, S-08.2 P | Section 7.3 |

Measure on one real phone before piece 4 (S-08.M1).

### Piece 4. Feeds and diapers [S-02, S-03] — 3 kB, after 3

Files: `domain/stats/feeds.ts`, `diapers.ts`, their view models and tabs.

| ID | Test |
| --- | --- |
| S-02.1 V | Fixture week: feeds per day with the split, volume, average time between feeds |
| S-02.2 V | A pair across a day without feeds doesn't count; across midnight between counted days it does |
| S-02.3 V | Nursing 2:00 to 2:20 and a bottle at 2:25: 2 feeds, 25 min between them; solids are part of the pairs too |
| S-02.4 V | A bottle without an amount: "at least", and the day is not in the volume average; a day without bottles is 0 |
| S-02.7 V | Nursing time per day with left and right; cut at midnight; a feed of length 0 gives "at least" |
| S-02.5 V | oz and mL mixed, both units, rounded once |
| S-03.1 V | Fixture week: wet and dirty; "both" in each; a day with wet only has a real 0 for dirty |
| S-02.6 P, S-03.2 P | The tabs show the fixture; gaps are named in the table |
| S-19.3 V, TZ-04 | #328: each part with 1 h 59 and 2 h awake; naps add up; overlaps once; running, 24 h, deleted; nothing logged, today, first day; both clock-change days; home zone; sleep rule unchanged |
| S-19.4 V | #328: such a day is in the averages of diapers, feeds and time between feeds, and not marked on the cards |
| S-03.5 V | #329: total per day, "both" once; average, empty, midnight, clock changes, equal to Home's total; the card's title, lines, table and notes |
| S-03.6 P | #329: "Diapers per day" is the first card, with average, bars, chosen day, table and the fold |

### Piece 4b. One chosen day, and what a full day is (#315) [S-19, S-20] — 1 kB, after 4 and before 5

Files: `ui/charts/bars.ts` (line, smallest outline), `ui/charts/frame.ts` (`mark`, line on every card, fold),
`ui/screens/stats/tab.ts`, `sleep.ts`, `feeds.ts`, `diapers.ts` (pass the choice on), `ui/screens/stats.ts` (keep the day),
`ui/view/stats/shared.ts` (`shownDay`), `sleep-vm.ts`, `feeds-vm.ts`, `diapers-vm.ts` (`fullDay`, one count per card),
`ui/styles/stats.css`. Nothing in `domain/`, `repo/` or sync.

| ID | Test |
| --- | --- |
| S-20.1 V | `shownDay`: chosen and in the range; before and after it; nothing chosen; a range that ends before today; a range of one day |
| S-20.2 V | The text of each card for a full, a hollow and an empty day and for each special case of 6.1; wet and dirty say their own count |
| S-20.3 P | On Sleep, Feeds and Diapers a tap, ‹ and › on the first card mark the same day in every chart, and each line has the figures of that day's row in its table |
| S-20.4 P | The chosen day stays over a change of tab, 7 to 30 days, and Open day with Back. It is forgotten after Stats is left by the bar and opened again |
| S-20.5 P | 30 to 7 days with an older day chosen shows the newest day before today; back at 30 days the older day is there again |
| S-20.6 P | Midnight: nothing chosen moves on by one; a chosen day stays; one that leaves the range gives way |
| S-20.7 P | A sync while a day is chosen: marks and lines have the new figures, the day and the focus stay, nothing is announced |
| S-20.8 P | A tap on a later chart changes nothing; there is one Open day per tab |
| S-20.9 P, N-02 | One live region per tab, filled once per choice with the first card's words |
| S-20.10 P, N-02 | Light and dark: the line is at least 3:1 with card and band, 8 px wide or more and inside the plot, on a solid, hollow, zero and gap day and on the first and last day; no `style` attribute |
| S-20.11 P, S-08 | 92 columns and 4 cards: a choice makes no database read and is drawn in under 100 ms |
| S-20.12 P, N-02 | At 320 px with large text the lines and the open fold fit |
| S-19.1 V, P | "What is a full day?" on each tab, closed at first, with the words of 6.2; the fold stays open over a redraw |
| S-19.2 V | An outlined part of 1 minute is 6 px high, a part on top of it moves up, a zero stays 4 px, a solid part keeps 1 px |
| S-02.12 V, F-13 | The `1e-9` in `volume()`: amounts whose sum lands just below a half tenth are rounded up. The issue's example of 1.45 oz doesn't prove it, because `1.45 * 10` is exactly 14.5: first find a sum that fails without the guard. If none can be stored, remove the guard |
| S-01.46 V, S-19, TZ-04 | `napPast`: a nap of 24 hours from 11:30 PM on the day before the clocks go forward ends at 12:30 AM two days on. The day it started is not full; the 23-hour day between is judged by its other rules only. The same with a made-up nap of over 24 hours, which can't be stored |

Tests that change: the Diapers texts in `stats-diapers-vm.test.ts` and `stats-tabs.spec.ts` ("5 wet, 2 dirty"), and any
test that expects no line on a later card.

`docs/traceability.md`, with the new rows: "S-20 was partly met until #315: only the first card of a tab showed a chosen day.
S-21 is partly met: Sleep, Feeds and Diapers exist; Overview, Health and Outings are not built yet."

### Piece 5. Overview and 24-hour pattern [S-04] — 4 kB, after 4

Files: `domain/stats/pattern.ts`, `ui/charts/pattern.ts`, view model, `stats/overview.ts`. Stats now
opens here.

| ID | Test |
| --- | --- |
| S-04.1 V | Sleep across midnight is on two rows; overlapping sleeps are one bar |
| S-04.2 V | 23-hour day: an empty hour; 25-hour day: 1:30 AM twice in the same place; the row never exceeds 24 h |
| S-04.3 V | Feeds but no sleep: state `none` for sleep, feeds kept; the words of each row |
| S-04.4 P | 7 fixture days are drawn right; 30 days fit; dashed line for no sleep; table equal to the drawing |

### Piece 6. Settling and sleep by location [S-15, S-16] — 3.5 kB, after 3

Files: `domain/stats/settling.ts` (built), `domain/stats/places.ts`, `ui/view/stats/settling-vm.ts` and
`sleep-places-vm.ts`, `ui/screens/stats/sleep.ts` (second part).

| ID | Test |
| --- | --- |
| S-15.1 V | Fixture: average per night and per nap day; unrated left out; a night with none is null |
| S-15.2 V | Night borders: 11:59 AM, noon and 3 PM; range average over ratings with both counts |
| S-15.3 P | An away night is marked by a sign, in the legend and in the table |
| S-16.1 V | Fixture with Home and 2 places: the three figures and their counts, nights and naps |
| S-16.2 V | A renamed, a removed and a typed place with the same name are one row; two places in one night are left out and reported |
| S-16.3 V | The whole night's length merges duplicates; tonight and partly logged nights are left out |
| S-16.4 V | The sentence appears from 3 on both sides and uses no judging word |
| S-16.5 P | Nights and Naps switch; long place names wrap at 320 px and are shown as text |

### Piece 7. Outings [S-09] — 2 kB, after 3

Files: `domain/stats/outings.ts`, view model, tab.

| ID | Test |
| --- | --- |
| S-09.1 V | Fixture week: time outside, number and places match the hand calculation |
| S-09.2 V | Monday weeks, also over a clock change; "6 of 7 days logged" |
| S-09.3 V | No outing on a logged day is 0; on a day without any entry it is a gap |
| S-09.4 V | Outings at Home are counted but not listed as a place; ties are ordered |
| S-09.5 P | The tab shows the fixture |

### Piece 8. Health [S-11, S-12] — 3 kB, after 3; security review

Files: `domain/stats/care.ts`, `ui/charts/dots.ts`, view model, tab.

| ID | Test |
| --- | --- |
| S-11.1 V | Doses of 2 medicines: time since last and doses per day of each |
| S-11.2 V | Equal labels with different ids stay apart; no dose on a logged day is "none logged" |
| S-11.4 V | The cards are in order of the newest dose; the age is missing for a past range and after a stop; the line about entries that can't be read |
| S-11.5 P | The age goes on by itself with no timer running |
| S-11.3 V | None of the words "next", "safe", "limit", "max", "too" and no added-up amount in any text |
| S-12.1 V | 100.3, 100.4 and 38.0 °C against the line; both units |
| S-12.2 P | The line and its value are shown; readings at or above it differ in shape and carry their number; contrast in both modes |

### Piece 9. Fever line setting and the small chart on the temperature form [S-12] — 1.5 kB, after 8

Files: `repo/settings.ts`, `ui/screens/settings.ts`, `ui/screens/log-care.ts`. The form gets the
last 48 hours with the line, as in the wireframes, below Save; it never delays the form.

| ID | Test |
| --- | --- |
| S-12.3 V | Only 99 to 104 °F, one decimal; °C is converted; an unreadable value gives 100.4 |
| S-12.4 P | A changed line applies to the chart and the form; Save works while the chart is loading or fails |

**Gate for the Musts**: verifier and security review, S-04 and S-12 looked at on both phones, and
S-08.M2, the measurement of section 7.3 on both phones.

To settle in this piece: a line set in °F on a phone that now shows °C. 99.2 °F reads as 37.33 °C, and a
reading of 37.33 °C is just below it, so the shown numbers would contradict the ring. Proposal: when the
unit changes, the line becomes the nearest 0.1 of the new unit. 100.4 °F and 38.0 °C are not affected.

### Piece 10. Ranges and weeks [S-05, S-14] — 3 kB, after 7

| ID | Test |
| --- | --- |
| S-05.1 P | Today, 7, 30 and custom show the right days; a custom range ends today at the latest; end before start and more than 92 days are refused with words |
| S-05.2 V | A custom range in the past: "time since last dose" is still counted from the newest dose |
| S-14.1 V | Two fixture weeks: changes and signs match the hand calculation |
| S-14.2 V | Fewer than 3 counted days gives the sentence, not a number; an equal shown value is "same" |

### Piece 11. Foods and summary [S-17, S-06] — 4.5 kB, after 10

| ID | Test |
| --- | --- |
| S-17.1 V | 5 foods, one with a reaction: tries, liking, volume and scale apart, reaction with date |
| S-17.2 V | Spellings of one food are one row; no liking gives "not rated", not 0 |
| S-17.3 V | Foods with reactions: only foods with a reaction other than None, newest reaction first, count of tries; the card is absent when there are none |
| S-17.4 V | Solids per day: day states and average as for feeds; a chosen day names its foods |
| S-06.1 P | 14 days: every figure equals the one on its tab, with its days; no birth date |
| S-06.M1 M | Print from both phones: one or two light pages |

### Piece 12. Growth curves [S-07] — about 10 kB, own design first

## 10. Found on the way

- **#246 (paper logs)**: a bottle must have an amount (`validate.ts:299-303`) and a stopped breast
  feed a side, a start and an end for each part (`:363-399`). Paper logs without them can't be stored
  as they are. #246 has to decide that. Stats are ready for a bottle without an amount and for a
  breast feed of length 0.
- **S-12** asks for an adjustable line. No setting for it exists, and an unknown shared setting is
  refused (`validate.ts:483-485`), so it becomes a local setting of each phone, like the units.
- **ADR 0012** names Chart.js for Phase 4. ADR 0083 replaces that line.

## 11. Decisions of the PO, 2026-12-30

1. Partly logged days are left out of the averages, shown hollow and counted.
2. Solids count in feeds per day and in the time between feeds. "Last feed" on Home counts them too.
3. Every feed counts separately, also a bottle right after nursing (changed the same day; first
   answer: one meal within 30 minutes). The ounces of the bottles and the nursing time are shown.
4. Nights at Home and away are compared by the whole night's sleep.
5. The fever line is set on each phone, like the units. It adds one local setting and no storage
   version.

Told to the PO, who can object: a custom range is at most 3 months long, anywhere in the log; diapers
get their own tab.

## 12. Traceability

| Requirement | Where |
| --- | --- |
| S-01 | 4.1, 4.2; pieces 2, 3; `whole-nights-and-nap-warning.md` |
| F-23 | `whole-nights-and-nap-warning.md` 4, 5 |
| S-02, S-03 | 4.3, 4.4; piece 4 |
| S-04 | 4.5; piece 5 |
| S-05, S-14 | 4.11; piece 10 |
| S-06, S-17 | 4.11; piece 11 |
| S-07 | 4.12; piece 12 |
| S-08 | 7.1, 7.3; pieces 2, 3 and the gate |
| S-09 | 4.8; piece 7 |
| S-10 | Not built (decision 322) |
| S-11, S-12 | 4.9, 4.10; pieces 8, 9 |
| S-13 | 4.1; piece 1 |
| S-15, S-16 | 4.6, 4.7; piece 6 |
| S-19 | 3.2, 6.2, 6.3; piece 4b |
| S-20 | 6, 6.1; pieces 3, 4b |
| D-05 | 3.3 |
| D-10, D-11 | 3.1, 4.5; pieces 2, 5 |
| F-13 | 4.3, 4.10 |
| F-15 to F-17 | 4.6, 4.7 |
| N-02 | 6; piece 3 |
| P-01, P-09 | Introduction, 6 |
