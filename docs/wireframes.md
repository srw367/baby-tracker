# Wireframes (summary)

Grayscale phone wireframes, 390 × 844. Export the canvas as PDF or images into
`docs/wireframes/` for the visuals. Bottom nav on main screens: Home, Timeline,
Stats, Settings. All entry screens: Back, title, fields, big Save at the bottom;
time chip "Now, h:mm" (tap to change), location chip (default Home or the
temporary default), comment box.

> Note (#34, PO decision 114; design `docs/design/entry-logging-ui.md` §5.5):
> the built screens use one order that differs from the field lists below:
> time first, then the main choices, then Save (or Stop), then an "Optional"
> group with Location and Comment last (and "Time to put down" on sleep
> screens). Save sits right under the main choices, not at the very bottom.
> Quick-log screens save on the choice button with no Save (ADR 0020). On the
> feed screen nursing Left and Right are two half-width buttons in one row.

## Home / quick log
- Header: today's date, "Synced N min ago" (Phase 2)
- Temporary location banner when set: "At: Grandma's house — default for new entries until cleared" [Clear]
- Running timer card (e.g. "Night sleep running 1:42:10") [Stop]
- "Time since" cards: last fed (with type/amount), last diaper, last medicine
- Today's totals row: sleep, feeds, bottle oz, diapers, time outside (S-13)
- Feeds card: Breast, Bottle and Solids boxes of two lines each: name with bold count, then minutes, amount or time (PO, 2026-12-29)
- Quick-log (Phase 1): Feed and Solids side by side on the first row, Sleep and Diaper side by side on the second, each half width (PO, 2026-12-29); buttons ≥ 72 px, labels never wrap at 320 px.
- Quick-log grid 3 × 3 (later phases, when Pump, Medicine, Temp, Outing and Growth exist): Feed, Sleep, Diaper (primary row); Solids, Pump, Medicine, Temp, Outing, Growth

## Sleep entry
- Large running timer with start time
- Nap | Night toggle
- Start and End fields
- Location chip
- "How hard was it to put him down?" 1–5 buttons, labels "Went down easily" … "Very hard"
- Time to put down (optional): − [20 min] + stepper
- Comment; "Stop and save"
- (Built order, #34: Nap | Night, timer, Started, rating, Ended, "Stop and save", then Optional: time to put down, Location, Comment.)

## Solids entry
- Food name with recent-food chips
- Mixed with (optional): Nothing | Formula | Breast milk | Other
- How much did he like it? 1–5 ("Refused it" … "Loved it")
- Reaction: None | S | M | L (default None)
- How much he ate: toggle oz | 1–5, then 1–5 buttons ("A taste" … "All of it")
- Time · Location chips; Comment; Save
- New entry, under Save: "Save and add another food" opens "Another food" with "Saved: <food>", the same time and place, the rest empty (F-18, `docs/wireframes/solids-another-food-dark.html`)

## Timeline
- ‹ day › navigation, "ET" label
- Filter chips: All, Feeds, Sleep, Diapers, Other
- Rows, newest first (#68): the time or range on its own line (e.g. "Dec 10 7:44 PM – 1:46 AM"), then the title (e.g. "Night sleep · running") and grey details (rating, settle time, location, parent; local time if logged in another zone), all at full row width
- Bottom nav (Home, Timeline, Settings) fixed on every screen, above the home indicator; Home has no date line (#68, `docs/design/shell-layout-and-polish.md`)
- Tap a row to edit or delete

## Stats overview (Phase 4)
- Tabs: Overview, Sleep, Feeds, Diapers, Health, Outings (`docs/design/stats-and-charts.md` 5)
- Range: 7 days | 30 days | Custom
- This week vs last week table with ▲ / ▼ / —
- Sleep per day bar chart
- 24-hour pattern: one row per day, dark = asleep, Eastern time

## Stats: sleep by location (Phase 4)
- Nights | Naps toggle
- Home vs Away cards: put-down rating, time to put down, night sleep, with night counts
- Plain-language difference line with sample size
- By-location table: place, nights, put-down, settle
- Put-down rating per night bars, away nights highlighted

## Settings
- Location: temporary default banner [Clear]; saved places list (Home = permanent default; others Edit / Set as temporary default); + Add place
- Preferences: home time zone (Eastern), units (US), fever line (100.4 °F), PIN lock
- Data: sync status, export / import
- "Opening times", after Home server: the last openings, closed at first; Show / Hide, the list, Clear (N-04, `docs/wireframes/opening-times-dark.html`)

## Temperature entry (Phase 3)
- Big reading with − / + (0.1 °F steps)
- Status line: above/below the fever line
- Method (optional): Rectal | Forehead | Ear | Armpit
- Time · Location; last-48-hours mini chart with dashed fever line
- "Gave medicine? Log a dose" link showing time since last dose; Comment; Save

## Medicine entry (Phase 3)
- Preset buttons: Tylenol, Motrin (each shows "Last dose N ago"); "+ Other medicine"
- Dose given: number + mL | mg, pre-filled with last dose of that medicine; note "Always check the label or your pediatrician." Never suggest a dose.
- Linked reading (e.g. 100.8 °F rectal · 10:20 AM)
- Time · Location; today's doses list with who gave each; Comment; Save
