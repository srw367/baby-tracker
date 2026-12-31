# Whole nights in "Sleep per day", and the nap warning

Status: accepted. Issues #312 and #313. Requirements: S-01, S-19, S-20, S-22, F-23; also F-15, N-02, N-03,
D-10, D-11. Decisions 445 and 446. ADR 0087, which amends ADR 0080 and 0081.

Nothing stored changes: no schema version, no sync change, no server change, no new read. The longest
stretch and the 24-hour pattern keep their rules. Examples are made up.

## 1. Which sleep is in which bar [S-01, D-10, D-11]

The bar of day D holds two parts. All clock times are in the home zone. All lengths are UTC differences.

- **Night before**: the night sleeps that start from noon on D−1 up to, not including, noon on D.
  Merged, at full length.
- **Naps**: the naps that start on D, from midnight to midnight. Merged, at full length, without
  minutes that are in any night sleep.

This is the night of ADR 0081 and of the put-down rating (`stats-and-charts.md` 4.6). One function,
`nightBounds(days, homeZone)`, gives it to both.

### 1.1 Each minute counts once

An entry belongs to exactly one bar, by its start and its type. Entries can still overlap, for
example when both phones logged the same sleep. Then each minute goes to one bar:

1. A minute covered by a night sleep counts as night, in the **earliest** night that has it.
2. Any other minute covered by a nap counts as nap, on the **earliest** nap day that has it.

So: night(D) = the merged night sleeps of D, minus all night sleeps that belong to an earlier bar.
Nap(D) = the merged naps of D, minus all night sleeps, minus all naps of an earlier day.

**The rule for tests**: over a range that holds all entries, the bars add up to the length of all
sleep merged into one set. No minute is in two bars and none is missing. This holds for any set of
sleeps that take part (`stats-and-charts.md` 3.3).

### 1.2 Cases

| Case | Result |
| --- | --- |
| Night 8 PM Mon to 6 AM Tue | 10 h, all in Tuesday's bar |
| Two pieces of that night, 8 PM to 1 AM and 1:30 to 6 AM | Both in Tuesday's bar, 9 h 30 min |
| Night sleep that starts at noon sharp on D | Bar of D+1. One that starts at 11:59 AM is in the bar of D |
| Night sleep between noon and 4 PM on D | Bar of D+1, and the warning of section 4 |
| Night sleep from noon on D−1 to noon on D | 24 h, all in the bar of D |
| Nap 11 PM on D to 1 AM | 2 h, all in the bar of D. D is not full (section 2) |
| Nap 5 to 8 PM on D, night from 7 PM | 2 h nap in D; the hour from 7 PM is night, in D+1 |
| Night of D runs to 1 PM; another night sleep starts 12:30 PM | The 30 shared minutes stay in D |
| Running sleep | Counts up to now, in the bar of its start and type |
| Timer over 24 hours | Left out and said, as today (S-22). A finished sleep over 24 hours can't be saved |
| Clocks go forward or back in the night | 8 PM to 6 AM is 9 h or 11 h (TZ-04). Noon is found by the clock |
| Logged in another zone | Placed by its UTC start on the home clock. The Timeline shows its local time |
| Starts up to 5 minutes ahead of the clock | Left out until its time comes, as today |

A bar is not a 24-hour period, so it can in rare cases be over 24 h. The axis must be able to show that.

### 1.3 Today

- From midnight, today's bar holds the night that is going on or just ended, then today's naps.
- A night sleep that starts from noon today on belongs to tomorrow. Today's bar doesn't change at bedtime.
  A line says so while such a sleep exists (section 3).
- At midnight tomorrow's bar appears, with the night so far. A nap still running from yesterday stays
  in yesterday's bar.

### 1.4 Where Home and the chart can differ

On an ordinary day, "Last night" plus "Naps" on Home equals today's bar. Differences:

| Difference | Acceptable? |
| --- | --- |
| A night sleep that starts between noon and 4 PM (home clock) is on no night card on Home, which starts at 4 PM. The chart counts it for the next morning | Yes. Leaving it out would lose sleep. It is rare, the form warns and the Sleep tab names the day |
| From 4 PM Home can show "Tonight". The chart shows that night after midnight | Yes. A line says so |
| Overlapping sleeps that belong to two bars: Home counts the shared minutes on both days | Yes. It is a logging mistake, and the chart must not count twice |
| Unreadable entries, timers over 24 h, entries ahead of the clock | As before (`stats-and-charts.md` 3.3, 4.1) |

Minutes: Home rounds down. This chart then does the same for the night and for the naps, and the total
is their sum. The average is still worked out from the exact times, so it can differ by a minute from the
rounded days. That is accepted.

Home's code doesn't change.

## 2. Which days are full [S-19]

A finished day is **full** for this chart when all of these hold:

1. Its bar has night minutes.
2. A sleep of any type touches 4 PM to midnight on D−1.
3. A sleep of any type touches midnight to 6 AM on D.
4. Something of any kind was logged from 4 PM to midnight on D: an entry that starts then, or a sleep
   that touches it.
5. No nap that started on D runs past the end of D, the midnight of the home zone. One that ends at midnight is
   fine; one still running after it is not.

4 PM is the clock hour from which a night can start on Home (`NIGHT_START_HOUR`, `domain/summary.ts`; decision
427, #285). Both use that one constant, through `StatsDay.atNight`.

For 4, a sleep of no length that starts from 4 PM on D is something logged then. It adds no minutes, and for
2 and 3 it touches nothing.

5 catches a whole night logged as a nap on the evening of D. It would stay in the bar of D with the night before,
so the day would look full and read about 20 h. The bar still shows those minutes.

1 to 3 say that the night was logged from its evening to its morning. 1 also catches a whole night
logged as a nap by mistake. 4 says that logging went on to the end of the day; without it, a day on
which logging stopped at noon would count with too few naps. A forgotten nap still can't be noticed.

States, in this order:

| State | When |
| --- | --- |
| `today` | The current day |
| `before` | Before the first bar of the log that has minutes |
| `first` | The first bar that has minutes |
| `none` | The bar has no minutes: a gap, not a 0 |
| `counted` | Full, as above |
| `partial` | All others |

- **First day of the log**: the first bar can be one day after the first entry. If the first sleep is a
  night on Monday at 8 PM, Monday is a gap and Tuesday is the hollow first day. To find it: let A be the
  home day of `first.sleep`. If that sleep has a length, the first bar is A if A's bar has minutes, else A+1. Work out the bar of the
  day before the range too, so that this works at the range's edge.
- **No bar with minutes yet**: if the only sleep so far has no length, there is no first bar. Its own day A is
  `before` and the later days are `none`.
  A sleep of no length from before the day before the range is still taken as the start of the log: the read
  has no later first, so the first real sleep after it is not marked `first`.
- **First day of the range**: like any other day. Its night began the evening before, which is read.
- **Yesterday, just after midnight**: judged at once. It doesn't wait for the night now going on.

The longest stretch and the 24-hour pattern keep `dayStates(…, 'sleep')`: sleep between midnight and 6 AM and
between 4 PM and midnight. So the two charts of the Sleep tab can leave out different days. Each card names its own.

**Known limit**: a day is partly logged when there is no sleep at all from 4 PM to midnight, or the baby is awake
from midnight to 6 AM. A baby on such a rhythm gets no average.

### 2.1 What must be read

`statsRange` already reads enough:

- from 2 days before the range: the night of the first day starts at noon the day before, and a sleep
  that overlaps it began at most 24 hours earlier;
- sleeps up to 24 hours after the range: they take night minutes from a nap on the last day.

A day's bar is therefore the same in every range that holds the day.

### 2.2 Shapes and boundaries

```ts
// domain/stats/days.ts, moved from settling.ts
nightBounds(days: readonly StatsDay[], homeZone: IanaZone): Bounds[]   // [noon D-1, noon D)

// domain/stats/sleep.ts
sleepFigures(data: StatsData, days: readonly StatsDay[], homeZone: IanaZone): {
  perDay:  { days: NightDay[];   average: Average }
  longest: { days: StretchDay[]; average: Average }   // rule and states as now
  tonight: boolean;                                   // a night sleep has started from noon today on
  napLike: DayKey[];                                  // section 5
  longTimers: number;
}
interface NightDay { day: DayKey; state: DayState; totalMs: number; nightMs: number; napMs: number }
```

Flow: `statsRange` → `takesPart` → night or nap by type → bucket by start (`byDay`) → merge → subtract
what earlier bars have → state → view model. `summarizeDay` stays for Home, feeds and diapers.

## 3. Words on the chart [S-01, S-19, S-20, N-02]

| Where | Text |
| --- | --- |
| Title | Sleep per day |
| Line under the average (`about`) | Each bar is the night that ended that morning plus that day's naps. |
| Key | night before · naps |
| Chosen day | 12 h 45 min: night before 10 h 0 min, naps 2 h 45 min |
| Chosen day, today | 11 h 30 min: night before 10 h 0 min, naps 1 h 30 min, so far |
| Chosen day without a night | 2 h 0 min: no night logged, naps 2 h 0 min, partly logged |
| Today without a night | 1 h 30 min: no night logged, naps 1 h 30 min, so far |
| Day whose bar has no minutes: chosen day, table, key and spoken text | no sleep counted |
| The same, today | no sleep counted yet |
| Table head | Day · Total · Night before · Naps |
| Table cell without a night | none logged |
| Note, while a night sleep has started from noon today on | Night sleep that started after noon today counts for tomorrow. |

"No sleep counted" and not "nothing logged": such a day may have sleep logged, for example only its bedtime, or a
night logged as a nap the day before. The longest stretch, Feeds and Diapers keep "nothing logged".

"Open day" opens day D in the Timeline. A night that began the evening before is on D−1 there. The
words "night before" tell the parent where to look.

## 4. The nap warning [F-23]

### 4.1 When

One pure function decides, on every screen and in Stats:

```ts
// domain/nap-like.ts
isNapLike(type: 'nap' | 'night', start: UtcMs, startZone: IanaZone): boolean
// true for 'night' when the clock in startZone reads from 12:00 up to, not including, 16:00
```

**The zone is the entry's own** (`startZone`): the clock the parents saw when they put the baby down,
and the time the form shows. With the home zone, an ordinary bedtime on a trip would warn: 8 PM in Paris
is 2 PM Eastern. Placing the sleep in a bar still uses the home zone (D-11).

### 4.2 Text and look

> This looks like a nap: the start is between noon and 4 PM.
> **[ Change to nap ]**

- It stands right below the Nap and Night chips. Nothing above it moves when it appears.
- A box with a border, an icon and words, in the look of a note and not of an error (N-02). The button is
  at least 48 px high. `role="status"`: it is read out and takes no focus.
- One tap does exactly what the Nap chip does. The box goes, the Nap chip is pressed and gets the focus.
- There is no "Keep" button and no question. Save, Stop and Back work as if the box weren't there. A
  night that is kept is saved as a night.
- It goes away by itself when the type or the start no longer fits.
- Nothing is changed by itself, ever.

On the past-sleep form at 390 px:

```
┌────────────────────────────────────────┐
│ ‹ Back          Past sleep             │
│                                        │
│ Start                                  │
│ [ 1:30 PM                          ⌄ ] │
│ End                                    │
│ [ 3:00 PM                          ⌄ ] │
│                                        │
│ [      Nap      ] [ ■   Night       ]  │
│ ┌────────────────────────────────────┐ │
│ │ ⓘ This looks like a nap: the start │ │
│ │   is between noon and 4 PM.        │ │
│ │ [         Change to nap          ] │ │
│ └────────────────────────────────────┘ │
│ How did it go?                         │
│ [ 1 ] [ 2 ] [ 3 ] [ 4 ] [ 5 ]   Skip   │
│                                        │
│ [               Save               ]   │
│ Optional ⌄                             │
└────────────────────────────────────────┘
```

The drawing shows the place of the box. The other controls stay as they are built.

### 4.3 Screens

| Screen | Behaviour |
| --- | --- |
| Sleep chooser (Nap, Night) | No warning. One tap on Night starts the timer, so a night still takes 2 taps (N-03) |
| Running sleep | Opens after that tap and shows the box. The button saves at once, through the same queue as the Nap chip. "Started → Change" updates the box |
| Past sleep | Shown once Night is chosen and a start is set; follows both |
| Edit sleep | Shown on opening if the stored entry fits, and follows changes. Opening alone doesn't make the form changed. The button changes the form; Save stores it |
| Catch-up | Per row, below the row, in the draft's zone. Not part of the warnings that Save shows (`shownWarnings`) |
| Home timer card, Timeline, import, "Logged twice?" | No warning. Stats name the day |

### 4.4 With the put-down rating [F-15]

- The box comes first, the rating below it, because the type decides whether a rating is asked for.
- Changed to nap: the question folds to its one optional row, as with the Nap chip. A rating already
  given is kept. In catch-up a nap has no rating, as now.
- Kept as night: the rating is asked for as for every night, also once more at Stop. After a change to
  nap, Stop asks nothing.

## 5. Entries already logged, or from the other phone [F-23, S-22]

They are not changed: no migration, no sync rule. They count for the next morning's bar, and the edit
form shows the box when one is opened. Below "Sleep per day" a line names the days:

> Logged as night, but looks like a nap: Mon, Dec 28. It counts for the next morning. Open the day to
> change it.

- The day named is the home-zone day on which the entry **starts**, because the entry is there in the Timeline.
- An entry is named when that day, or the day of its bar, is in the range.
- All such days are named, each once, oldest first. For more than one: "They count for the next morning. Open a day to change them."
- Only entries that take part are named. The average keeps these days if they are full.
- On a trip an entry can be nap-like by its own clock and start before noon at home. The sentence about the
  next morning is left out if any named entry isn't in the next day's bar.

## 6. Tests

V is a unit test, P a browser test, M by hand. Numbers may move if one is taken.

| ID | Test |
| --- | --- |
| S-01.30 V | Fixture week by hand: night before, naps and total per day; a night in two pieces; bedtime on the last day is in no bar |
| S-01.31 V | 300 random sets of overlapping, touching and separate sleeps: the bars add up to all sleep merged; each bar is night plus naps |
| S-01.32 V | The same sets, checked against a slow minute-by-minute count with the two rules of 1.1 |
| S-01.33 V | Starts at 11:59 AM, noon, 3:59 PM and 4 PM; noon to noon; exactly 24 h |
| S-01.34 V | Overlaps across two bars: night and night, nap and nap, nap and the next night |
| S-01.35 V, TZ-04 | Both daylight saving nights: 9 h and 11 h in one bar |
| S-01.36 V, D-11 | Entries logged in other zones land in the bar of the home clock |
| S-01.37 V | Running night before and after midnight; a nap running over midnight; a timer over 24 h is left out and reported |
| S-01.38 V | For ordinary days the bar equals `summarizeNight` plus `summarizeDay().naps.ms`, at 3 PM and at 9 PM |
| S-01.39 V | Through `statsRange`: a day has the same bar in ranges of 1, 7 and 30 days, as first and as last day |
| S-01.40 V | Longest stretch and pattern figures are the same as before for the old fixtures |
| S-01.41 V, S-19, S-04, TZ-04 | Each state; each of the five conditions missing by itself makes the day hollow; a whole night logged as a nap is not full, on the day before or on its own day; 4 PM sharp and just before it, in sleep per day, longest stretch and pattern; bedtime at 12:30 AM with a last nap to 5:45 PM is full |
| S-01.42 V, S-19 | First sleep a night, a nap, or before 6 AM; the first bar just before the range |
| S-01.43 V, S-20 | Words: chosen day, no night, no sleep counted, today, table, tonight's note; a night of under a minute is a night; night plus naps equals the total shown |
| S-01.44 P, S-20 | Sleep tab: the line under the average, the key, a chosen day and the table say the same; after bedtime today's bar stays and the note appears; after midnight the new bar is there |
| S-01.45 P, N-02 | At 320 px with large text the new words fit; a bar over 24 h fits its axis |
| F-23.1 V | `isNapLike` at 11:59 AM, noon, 3:59 PM and 4 PM; a nap never; 8 PM in Paris with an Eastern home doesn't warn; daylight saving days |
| F-23.2 P | Past sleep: the box follows type and start; one tap makes it a nap; kept, it is saved as a night |
| F-23.3 P, N-03 | Home, Sleep, Night at 1 PM: running after 2 taps, then the box; one tap stores a nap; Stop then asks for no rating |
| F-23.4 P | Running: a changed start shows and hides the box; if the write fails, the stored type and the box come back |
| F-23.5 P | Edit: an old entry shows the box; Back asks nothing; change and Save store a nap |
| F-23.6 P | Catch-up: the box is on its row only; Save needs no extra tap; the button makes that row a nap |
| F-23.7 P, F-15 | The rating given before the change is kept on past, running and edit |
| F-23.8 V, P, S-22 | The Sleep tab names the start day, also for an entry that came by sync, for two entries on one day (once), and at the range's edge; the line goes after the change |
| F-23.9 P, N-02 | The box is a status, the button is 48 px, focus goes to the Nap chip, light and dark contrast |
| F-23.M1 M | Both phones: the box can be read and tapped |

### 6.1 Existing tests that change

| Test | Why |
| --- | --- |
| S-01.1, .3, .5, .6, .7 in `stats-sleep.test.ts` | Totals, night, nap and states follow the new bar. The expected numbers must be worked out again by hand. Their longest-stretch values must not change |
| "the first day of a range gets the part…", "a running sleep across midnight is split…", "…are cut at New York midnight" | They test the cut at midnight, which is gone for totals. Rename and rewrite; keep the parts about stretches |
| S-01.10 in `stats-sleep-vm.test.ts` | New words and table heads; night and naps are rounded down and added |
| S-01.12, .13, .14, .15 in the browser tests | Expected texts, averages and hollow days. The spring-forward test now expects the whole night |
| Tests of the settling figures | None. `nightBounds` only moves, so they must pass unchanged |
| S-01.4 in `stats-days.test.ts`, S-04, S-13 | None. `dayStates`, the pattern and Home don't change; a red test here is a mistake |

## 7. Pieces, in build order

| Piece | Holds | Needs |
| --- | --- | --- |
| A1 | `nightBounds` moved; bars and states in `domain/stats/sleep.ts` (S-01.30 to .42) | – |
| A2 | View model, words, home zone passed in `screens/stats/sleep.ts`; browser tests (S-01.43 to .45). Same pull request as A1, or the chart is wrong in between | A1 |
| B1 | `domain/nap-like.ts`, `ui/components/nap-warning.ts`, Past sleep (F-23.1, .2, .9) | – |
| B2 | Running and Edit (F-23.3, .4, .5, .7) | B1 |
| B3 | Catch-up (F-23.6) | B1 |
| B4 | The line on the Sleep tab (F-23.8) | A2, B1 |

The shared past form (`past-interval.ts`) and the edit form's `Part` must tell their sleep part when the start
or its zone changes. Today they don't.

## 8. Traceability

| Requirement | Where |
| --- | --- |
| S-01 | 1, 3; A1, A2 |
| S-19 | 2; A1 |
| S-20 | 3; A2 |
| S-22 | 1.2, 5; A1, B4 |
| F-23 | 4, 5; B1 to B4 |
| F-15, N-03 | 4.3, 4.4; B2 |
| N-02 | 3, 4.2 |
| D-10, D-11 | 1, 4.1 |
