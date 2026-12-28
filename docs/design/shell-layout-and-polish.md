# Home, Timeline and shell polish (#68)

- Status: accepted (PO decision 271, 2026-12-21)
- Requirements: N-01, N-03, F-11, S-13 (also N-02, N-09, F-05, F-22, D-11)
- ADR: [0045 Fixed bottom nav and newest-first Timeline](../decisions/0045-fixed-bottom-nav-and-newest-first-timeline.md)
- Builds on, by reference: pwa-shell.md §8 (tokens), §10 (UI frame); entry-logging-ui.md
  §4.4, §4.7 (form guard), §5.5 (fit rules, ADR 0025); timeline.md §5; catch-up.md §1.
- No data, storage, schema or export change. Display and layout only [N-07, D-05 untouched].

## 1. PO feedback against the code (what is already done)

| # | PO item | State in `main` | Work |
| --- | --- | --- | --- |
| 1 | Home: drop the date line | **Not done.** `home.ts` renders `<p class="muted date">` (weekday, month, day) on every paint | remove the element and its `formatInZone` import |
| 2 | Nav fixed to the bottom on every page | **Partly.** Nav is the last child of the `#app` flex column: at the bottom only on short pages, scrolls away on long ones; hidden on `log` and `catch-up`; toast offset assumes a 60 px bar but no safe area; `#app` already pads `env(safe-area-inset-*)` | `position: fixed`, shown on every route, safe area, padding, toast offset (§2) |
| 3 | Timeline newest first | **Not done.** `byOrder` in `timeline-vm.ts` is ascending; repo returns ascending | reverse the comparator (§4) |
| 4 | Time/range on its own line | **Not done.** `.row-time` is a 5.5 rem left flex column beside `.row-main` | stack the row (§5) |
| 5 | Tighter spacing | **Not done**, except the log forms, already tuned (#34) | token table (§3) |

Already true and kept: the "time since last" strip (`now-strip`: Awake / Last feed /
Last diaper) and the totals cards already sit directly under the running-timer
cards; nothing about them changes except spacing. There is **no sticky Save bar**
anywhere (ADR 0025 chose Save under the main choices); the nav becomes the only
fixed element besides the toast.

## 2. Fixed bottom nav [N-01, N-03, N-02]

### 2.1 Shell

```
#app            padding: safe-top safe-right calc(var(--nav-h) + safe-bottom) safe-left
  header.app-header, banners, rating-ask, temp banner   (in flow, unchanged)
  main.screen   (document scrolls; nothing else scrolls)
  div.toast     fixed, above the nav (§2.3)
nav.nav         position: fixed; left 0; right 0; bottom 0; z-index 10
                height: calc(var(--nav-h) + env(safe-area-inset-bottom))
                padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)
                border-top 1px var(--border); background var(--surface)
nav a           flex 1; min-height var(--nav-h); centred
```

`nav-bar.ts` no longer sets `hidden` for `log` / `catch-up`. `aria-current="page"`:
Home, Timeline, Settings (and Import counts as Settings); on `log` and `catch-up`
no item is current. `nav.update` keeps its signature.

"Nothing hidden behind it" is one rule: `#app` padding-bottom equals the nav's
full height, so the document can always scroll until the last element's bottom
edge is at or above the nav's top edge. This holds for the last Timeline row,
the Home More button, Settings, Import, and every form's last field and any
Save / Stop / Delete button. No screen adds its own bottom padding for the nav.

### 2.2 Interaction with existing screens

| Screen or part | Behaviour |
| --- | --- |
| Log forms (Save / Stop under the main choices, ADR 0025) | No sticky bar exists, so nothing competes with the nav. Save stays where it is and scrolls above the nav. Fit rules: N-01.19 |
| Running screens | Stop and the ticking timer are in flow; the 1 s tick repaints text only and never touches the nav |
| Catch-up | "Save all (N)" and Cancel are in flow at the end of the list (catch-up.md §3); they scroll above the nav. catch-up.md decision 1 is amended: nav bar shown |
| Leaving a dirty form by a nav tap | The existing `hashchange` guard (entry-logging-ui §4.7) restores the hash and shows "Discard this entry?" [Discard] [Keep editing]. Back and Cancel stay as exits. One nav tap leaves a clean form |
| Toasts and the Undo toast | `.toast` `bottom: calc(var(--nav-h) + env(safe-area-inset-bottom) + 8px)`, `z-index: 20`, so it sits just above the nav and never covers it. It may cover the last list row for 6 s (8 s with Undo); the row stays reachable by scrolling and the toast is transient |
| Update banner, temp-location banner, rating ask | In flow at the top; unchanged |
| iOS keyboard | While focus is in a text-entry control (`textarea`, `input` except checkbox, radio, button, submit, range; not `select`, which opens no keyboard and keeps the focus after a choice, #133), `app.ts` sets the nav `hidden`; it comes back 150 ms after focus leaves (so moving between fields does not flicker), but not while a pointer is down or before its click is delivered (#113: a nav appearing under the finger swallows the tap). A release with no click is given up on after 400 ms; pointercancel, the page going hidden, the next primary pointerdown, or a mouse moving with no button down ends a press whose release was lost. A route change syncs the nav at once. The padding stays. This avoids a fixed bar riding above the keyboard or covering the field. Only focus is tested; the keyboard itself is device check D5 |
| Delete / discard confirm bars | In flow inside `main`; unchanged |

### 2.3 Tokens (add to `tokens.css`)

| Token | Value | Use |
| --- | --- | --- |
| `--nav-h` | `52px`; `48px` under `@media (max-height: 700px)` | nav item height (ADR 0045); the 60 px `--tap-min` stays for buttons and chips |
| `--safe-b` | `env(safe-area-inset-bottom)` | shorthand for the CSS above |

## 3. Spacing tokens [N-01, N-03]

Add `--sp-1: 4px; --sp-2: 8px; --sp-3: 12px; --sp-4: 16px;` to `tokens.css`. Touch
targets are **not** reduced: quick-log buttons stay 72 px, buttons and form chips
60 px (N-01). Only gaps, padding of containers and non-quick-log chips change.

| Selector | Property | Now | New |
| --- | --- | --- | --- |
| `.app-header` | padding | 16 16 8 | `var(--sp-2) var(--sp-4) var(--sp-1)` (8 16 4) |
| `h1` in header | font-size | 1.3rem | 1.15rem |
| `.screen` | padding | 8 16 16 | `var(--sp-1) var(--sp-4) var(--sp-3)` (4 16 12) |
| `.screen > :first-child` | margin-top | n/a | 0 |
| `.now-strip`, `.stats-card`, `.quick` | margin-top | 16 | `var(--sp-2)` (8) |
| `.quick` | gap | 12 | `var(--sp-2)` (8) |
| `.more` | margin-top | 12 | `var(--sp-2)` (8) |
| `.stats-card` | padding | 12 16 | 10 16 |
| `.tile` | padding / gap | 12 / 4 | 10 12 / 2 |
| `.naps-row` | margin-top | 12 | `var(--sp-2)` |
| `.day-head` | margin-bottom | 8 | `var(--sp-1)` |
| `.filter-chips .chip` | min-height | 60 | 44 (filter chips are not quick-log buttons); gap 6 |
| `.timeline-list` | gap | 8 | 6 |
| `.row-btn` | padding | 12 16 | 8 16 (min-height `--tap-min` kept) |
| `.row-main`, `.row-btn` | gap | 2 / 12 | 2 / 2 |

Short screens (engineer addendum, PM decision): the nav's 48 px did not leave
room for the bottle form at 375 x 667 (Save bottom 613 px against 599). Under
`@media (max-height: 699px)` only, the log forms use: `.form-head` margin-bottom 0;
`.field` margin-bottom `--sp-2` (8); `.field-label` margin-bottom `--sp-1` (4) and
line-height 1.2 (was 1.4, font size unchanged); `.field .chips` margin-bottom
`--sp-1`; `.actions` margin-top and gap `--sp-2`; `.optional-group` margin-top
`--sp-3`, padding-top `--sp-2`; `.screen` padding-bottom `--sp-2`. Buttons, chips
and inputs keep their sizes. Result: bottle form Save bottom 579 px against the
599 limit (20 px headroom); diaper and sleep choosers 554, feed chooser 474.
390 x 844 is unchanged (the query does not match).

Log forms keep their #34 spacing (`.field` 12, `.form-head` 4); they gain room
from the header and `.screen` rows above (about 20 px) and lose `--nav-h` + safe
area at the bottom. Dark mode and colours are untouched.

## 4. Home [S-13, N-01, N-03]

- The date `<p>` is removed. Home is always today in the home zone (D-11); the
  Timeline title "Today" and the "Tonight" / "Last night" card titles carry the
  context. Nothing else reads the removed element. `paint` stops calling
  `formatInZone`; the midnight re-subscribe (`ticker` + `dayKeyOf`) is unchanged,
  so the totals still roll over at home midnight.
- Order from the top of `main`: running-timer cards (when any) → "time since
  last" strip (Awake or Asleep / Last feed / Last diaper) → recent care tiles
  (when any) → night card → feeds card → diapers card → quick-log buttons → More.
  With no timers the strip is the first element, 4 px under the header; it needs no
  new markup. F-05 and S-13 values are unchanged; only spacing changes (§3).
- The #84 night total, S-13 totals and the #87 More menu are display-only here and
  do not depend on any order or on the date line.
- Opening (#189): the first read brings the timer cards and care tiles, which
  push the quick-log buttons down. Until it has arrived, failed or 1 s has
  passed, the quick-log and Catch up buttons keep their room but are hidden. Data
  that arrives after the 1 s counts as arriving on a Home already in use: a timer
  card then waits to be read (ADR 0050). Measured with 5,000 entries, a running
  sleep and both care tiles: usable buttons went from about 58 ms (then moving
  257 px at about 78 ms) to about 75-80 ms, still, in desktop WebKit, and from
  about 100 ms to 125 ms in Chromium with the CPU 4 times slower. Not measured
  on a phone.

## 5. Timeline [F-11, D-11]

### 5.1 Order

Rows newest first: the one comparator in `timeline-vm.ts` becomes

```ts
// ascending key reversed: start, then createdAt, then id, all descending
const byOrder = (a, b) => b.start - a.start || b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
```

`listTimelineDay`, `listByDay` and everything stored stay ascending; the view
model is the only place that reverses [timeline.md §3.2 unchanged]. The damaged
group stays **above** the rows (it needs attention), as in timeline.md §5.3. The
fall-back day keeps its labels: the later "1:30 AM EST" is listed above "1:30 AM
EDT" (D-11.10 text unchanged, order flips). Day navigation (‹ ›, `addDays`) is
unchanged: ‹ is still the previous (older) day; only the rows inside a day flip.

Features that looked order-dependent and are not:

| Feature | Why unaffected |
| --- | --- |
| #93 overlap flag (`overlappingSleepIds`) | sorts its own copy by start ascending; the set is order independent; `buildTimelineVm` computes it from the entries before the display sort is used |
| #84 night total and S-13 cards | Home, from `listByDay`, never the Timeline view model |
| Day filter chips, damaged rows, F-11.30 cap | filter and group before or beside the sort |
| Running rows | placed by their start like any entry (a long-running sleep is lower, not pinned) |
| Undo and edit return (`nav.previous()`) | route based, not index based |

### 5.2 Opens at the top

The newest entry is the first row and must be visible on open.

- `app.ts` `mount()` calls `window.scrollTo(0, 0)` on every route change, and
  boot sets `history.scrollRestoration = 'manual'`. So opening Timeline from a
  scrolled Home, tapping ‹ or ›, and returning from an edit (Save, Delete, Back)
  all start at the top. (Returning to the exact place after an edit is not
  wanted by the PO and is not built.)
- Repaints from the live query or the minute tick never scroll; `timeline.ts`
  only replaces the list's children.

### 5.3 Row layout

```
┌──────────────────────────────────────────────┐
│ Dec 10 7:44 PM – 1:46 AM            (muted)   │  .row-time   own line, 0.9rem, tabular
│ Night sleep · 6h 2m                           │  .row-title  full width
│ Rated 4/5 · Settled in 10 min · This phone    │  .row-details
│ comment text                                  │  .row-comment
└──────────────────────────────────────────────┘
```

- `.row-btn` becomes `display: flex; flex-direction: column; align-items:
  stretch; gap: 2px` (was a row with a 5.5 rem time column). `.row-time` is a
  block (`min-width` removed, `flex: none`, `white-space: normal`,
  `overflow-wrap: anywhere`, `color: var(--text-muted)`, `font-size: 0.9rem`);
  `.row-main` takes the whole row width.
- Text is unchanged: `RowVm.time` already holds "9:00 PM – 6:00 AM", with the
  short date prefix on an endpoint on another home day ("Dec 10 7:44 PM – 1:46
  AM" when viewing Dec 11). The view model and `rowVm` do not change (F-11.8 text
  pins stay). Local-time parts stay at the end of the details line.
- Damaged rows use the same stacking: time (or "—"), then "Can't be read", then
  the clamped details; the expanded action strip is unchanged.
- Row height is content driven; `min-height: var(--tap-min)` stays, so a short
  diaper row is still a 60 px target.

## 6. Module and file plan (for the engineer, no code here)

```
src/ui/styles/tokens.css       + --nav-h, --sp-1..4
src/ui/styles/base.css         #app padding-bottom; h1 size; .screen first-child rule
src/ui/styles/components.css   .nav fixed; .toast bottom/z-index; the §3 table; .row-btn column layout
src/ui/components/nav-bar.ts   never hidden by route; aria-current rules (§2.1); update() unchanged signature
src/ui/app.ts                  mount(): window.scrollTo(0,0); focusin/focusout keyboard rule; boot: scrollRestoration manual
src/ui/screens/home.ts         remove the date element and the formatInZone import
src/ui/view/timeline-vm.ts     byOrder reversed
src/ui/screens/timeline.ts     none beyond CSS classes (rows are built the same)
```

## 7. Requirement trace

| Change | Requirements |
| --- | --- |
| Fixed nav on every page, safe area, nothing hidden, keyboard rule | N-01, N-03 (a nav tap is one tap), N-02 (unchanged palette) |
| Spacing tokens, 44 px filter chips | N-01 (quick-log 60/72 kept), N-03 |
| Home without date, strip first | S-13, F-05, N-03 |
| Newest-first, opens at top, stacked time line | F-11, D-11, N-01 |

## 8. Risks

| Risk | Mitigation |
| --- | --- |
| Log forms tuned to fit 375 x 667 (N-01.7, bottle form) lose `--nav-h` at the bottom | spacing savings of about 20 px (§3); `--nav-h` 48 px under 700 px height; reserves in the fit tests grow by `--nav-h` (N-01.19). If the bottle form still fails, stop and ask the PM; do not hide the nav on forms |
| Playwright clicks near the bottom hit the nav | `#app` padding lets the page scroll the target above it; Playwright's scroll-into-view retries; fit tests already scroll to 0 and measure |
| Nav shown on forms invites an accidental leave | the form guard asks when dirty (N-01.17) |
| Fixed bar and iOS keyboard | hidden while a text field has focus (N-01.16); device check D5 on the iPhone |
| Reversing order breaks index based tests | §10 lists the ones found; the engineer re-runs the suite |
| Toast covers the last row | transient, §2.2 |

## 9. Testable behaviours

IDs continue the sequences in `traceability.md` and the design docs (highest seen
now: N-01.11, N-03.2, S-13.13, F-11.40). Unit = Vitest, **P** = Playwright
(mobile viewport), **I** = inspection test of CSS or source (like `tokens.test.ts`).

### N-01 fixed nav, spacing

| ID | Case |
| --- | --- |
| N-01.12 **P** | With enough content to scroll, scroll to the very bottom, then to the top: the nav's bounding box bottom equals `innerHeight` and its top is unchanged, on Home, Timeline (25 seeded rows), Settings, `#/log/diaper`, `#/log/feed/...` running screen and `#/catch-up` |
| N-01.13 **P** | Nothing hidden: scrolled to the bottom, the last element's bottom is at or above the nav's top on Home (More button), Timeline (last row), Settings, Import, the bottle form (last field and Save), a running sleep screen (Delete) and catch-up (Save all); `document.elementFromPoint` at the centre of that last element returns the element, not the nav |
| N-01.14 **I** | CSS: `.nav` has `position: fixed`, uses `env(safe-area-inset-bottom)` in its height and padding; `#app` padding-bottom contains `var(--nav-h)` and `env(safe-area-inset-bottom)`; `.toast` bottom contains `var(--nav-h)` and `env(safe-area-inset-bottom)`; `--nav-h` is 52px with a 48px override under `max-height: 700px` |
| N-01.15 **P** | The nav (Home, Timeline, Settings) is visible on every route including `#/log/*`, `#/catch-up`, `#/import`; `aria-current` is right (Import gives Settings; log and catch-up give none); each item is at least 48 px tall |
| N-01.16 **P** | Focus the comment textarea: the nav is hidden; blur: it is visible again within 400 ms; moving focus between two inputs never shows it in between (sampled once at 50 ms) |
| N-01.17 **P** | Dirty diaper form, tap Timeline in the nav: stays on the form, "Discard this entry?" shows; Keep editing stays; Discard goes to the Timeline. Clean form: one tap leaves, no confirm |
| N-01.18 **P** | A toast and an Undo toast: the toast's bottom edge is at or above the nav's top; Undo is tappable (clicking it works, not intercepted by the nav) |
| N-01.19 **P** | The N-01.6 and N-01.7 fit tests are kept with the reserve R increased by `--nav-h` (52 px; 48 px at 375 x 667): all main choices, Save and Stop still fit with no scrolling, bottle form at 375 x 667 included |
| N-01.20 **P** | Computed styles on Home at 390 x 844: gap between the strip, night, feeds and diapers cards is 8 px (+/- 1); `.app-header` padding-top 8 px; on the Timeline row padding-top is 8 px and the list gap 6 px; quick-log buttons are still at least 72 px tall and form buttons at least 60 px |
| N-01.21 **I** | `tokens.css` defines `--sp-1..4` as 4, 8, 12, 16 px and `--nav-h` |

### N-03

| ID | Case |
| --- | --- |
| N-03.3 **P** | Two taps with the nav present: Home to Diaper to Wet at 390 x 844 and 375 x 667 (the quick button is scrolled into view without a tap, its centre is hit-testable) |
| N-03.4 **P** | From any screen (Timeline, Settings, a clean log form) one tap on Home or Timeline in the nav reaches it |

### S-13 Home

| ID | Case |
| --- | --- |
| S-13.14 **P** | Home has no element `.date` and no text matching a weekday name or "Month d" in the main area |
| S-13.15 **P** | With no timer running, the first element in `main` is the strip with "Awake", "Last feed", "Last diaper"; its top is at most 16 px under the header's bottom; the cards after it keep their order (night, feeds, diapers, quick-log) |
| S-13.16 **P** | At home midnight (clock advanced) the totals roll over to the new day with no date element involved (existing S-13 midnight case still passes) |

### F-11 Timeline

| ID | Case |
| --- | --- |
| F-11.41 | `buildTimelineVm` lists rows newest first: start desc, then createdAt desc, then id desc; damaged group still first (replaces the order check of F-11.7) |
| F-11.42 | Equal-start tie: later createdAt first, then the larger id first |
| F-11.43 | The overlap flags are the same set for ascending and descending input; F-11.32 to F-11.39 pass unchanged |
| F-11.44 | Fall-back day: the order is "3:00 PM", "1:30 AM EST", "1:30 AM EDT" (labels unchanged) |
| F-11.45 **P** | A day with three entries: the first `li` is the latest start, on today and on a past day (`#/timeline/<day>`) |
| F-11.46 **P** | Opens at the top: scroll Home and Timeline down, tap Timeline (or ‹, or Save on an edit that returns to the Timeline): `scrollY` is 0 and the first row is in the viewport |
| F-11.47 **P** | For every row kind (sleep with a range, running sleep, diaper, solids, damaged): `.row-time` bottom is at or above `.row-title` top, `.row-time` and `.row-title` share the same left edge, and `.row-main` width is at least the button width minus 32 px at 375 px; a 6 h sleep row at 375 px shows its range on one line |
| F-11.48 **P** | A sleep started Dec 10 7:44 PM and ended Dec 11 1:46 AM, viewed on Dec 11: the time line reads "Dec 10 7:44 PM – 1:46 AM" |

## 10. Existing tests that change

| Test | File | Why | New expectation |
| --- | --- | --- | --- |
| F-11.7 equal starts | `tests/unit/ui/timeline-vm.test.ts` (line ~73) | order reversed | `[eid(4), eid(1), eid(2), eid(3)]` (same start: createdAt 200 before 100, then larger id first; the earlier entry last) |
| D-11.10 fall-back rows | same (line ~468) | order reversed | times `['3:00 PM', '1:30 AM EST', '1:30 AM EDT']` |
| D-11.13 host zone | same (lines ~508-509) | order reversed | times `['12:00 PM – 1:35 PM', '10:00 AM']`, titles `[Nap…, 'Wet diaper']` |
| F-09.3 parent labels | same (line ~415) | order reversed (equal starts, id desc) | `['Other phone', { user: 'Parent B' }, { user: 'Parent A' }]` |
| F-04.U6 nav absent on log routes | `tests/integration/diaper.spec.ts` (~374) | nav is now shown | visible on `#/log/diaper`, feed, sleep; rename "nav bar is present on every log route" |
| F-04.U6 | `tests/integration/pwa-shell.spec.ts` (~271) | nav is now shown | the update banner stays hidden on the diaper form (keep); the nav assertion becomes `toBeVisible` |
| nav assertions at `#/log/*` | `tests/integration/sleep.spec.ts` (~1269-1274) | nav is now shown | the two `toBeHidden()` become `toBeVisible()` |
| F-22.40 | `tests/integration/catch-up.spec.ts` (~49, line 62) | nav is now shown | `toBeVisible()`; title drops "nav bar hidden" |
| N-01.6 / N-01.7 fit tests | `tests/integration/layout.spec.ts` | reserve R | R plus `--nav-h` (N-01.19) |

No test was found that asserts the Home date text (no weekday or month text in
`tests/`); if the engineer finds one it is deleted and covered by S-13.14. No
integration test was found that indexes Timeline rows by position; the engineer
re-runs `timeline.spec.ts` to confirm. `timeline-overlap.test.ts` (F-11.32 to
F-11.39) calls `overlappingSleepIds` directly and does not change.

## 11. Open questions for the PM / PO

All three answered by the PO on 2026-12-21.

- **Q1. Answered: yes.** The nav is 52 px, or 48 px under 700 px height (not 60 px).
  N-01 reads "quick-log buttons at least 60 px"; the nav is not a quick-log button.
- **Q2. Answered: yes.** The nav shows on every page, including the log forms and
  Catch-up. This reverses the earlier "Back is the only exit" rule (entry-logging-ui
  §4.4); the dirty-form guard protects against an accidental leave.
- **Q3. Answered: yes.** After an edit the Timeline opens at the top, not at the
  row just edited.

Test IDs: none of the new IDs (N-01.12 to 21, N-03.3 to 4, S-13.14 to 16, F-11.41 to 48)
collided with `traceability.md` or `tests/`, so none was renumbered.

## Update 2026-12-21 (#103): app header removed

PO decision 2026-12-21: the "Baby Tracker" title line (`header.app-header`) is gone from every screen. `#app` keeps `env(safe-area-inset-top)` padding so content clears the status bar; `.screen` top padding is now `var(--sp-2)` (8 px), which replaces the header's 8 px. Screens keep their own headings (h2). Test N-01.22.
