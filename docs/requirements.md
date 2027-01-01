# Baby Tracker — Requirements

Baseline as of 2026-12-09. 78 requirements (S-18 added 2026-12-11, F-22 added 2026-12-21, F-22 wording changed by PO 2026-12-21, D-12 added 2026-12-28, D-13, F-23 and S-19 to S-23 added 2026-12-31). Verification for each is in
`docs/vv-plan.md`; phase assignment is in `docs/build-plan.md`.

## Purpose and scope

A private, self-hosted app for two parents to log a baby's daily activities and
see statistics, on iPhone and Android, with all data kept on our own phones and
home server.

- **Private by design:** no third-party cloud, accounts, analytics or ads. Data lives only on the two phones and the home Raspberry Pi.
- **Free to run:** no Apple Developer fee, no app store, no weekly reinstalls.
- **Fast at 3 a.m.:** logging an event takes one or two taps, one-handed, in the dark.
- **Works offline:** logging never depends on reaching the server.
- **Baby first:** v1 tracks the baby only. Parent habit tracking may come later.

## Users and devices

| Device | User | Client | Role |
| --- | --- | --- | --- |
| iPhone | Parent 1 | Web app (PWA) installed to the home screen | Logs, views stats |
| Android phone | Parent 2 | Same PWA in v1; native Flutter app with reminders planned for v2 | Logs, views stats |
| Raspberry Pi 4 (home) | — | API, database, serves the web app | Source of truth, backups |

Both parents have equal rights: either can add, edit or delete any entry.

## Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| F-01 | Log a feed: type (breast left/right, bottle of breast milk or formula, solids), start and end time, amount (oz or ml) for bottles | Must |
| F-02 | Log sleep: start and end time, nap vs night | Must |
| F-03 | Log a diaper: wet, dirty or both, with timestamp | Must |
| F-04 | Start/stop timer for feeds and sleep that keeps running if the app is closed | Must |
| F-05 | Home screen shows "time since last" feed (breast, bottle or solids; solids added by PO 2026-12-30), sleep and diaper | Must |
| F-06 | Every new entry's time defaults to now; one tap changes it to a past time (forgot to log) | Must |
| F-07 | Edit and delete any entry | Must |
| F-08 | Comment field (optional free text) on every entry | Must |
| F-09 | Show which parent logged each entry | Should |
| F-10 | Also log pumping (amount, side), medicine (name, dose), temperature (°F), weight (lb) and height (in). New or changed temperatures must be 86.0–113.0 °F or 30.0–45.0 °C, weights 2–60 lb or 1–27 kg, heights 10–48 in or 25–122 cm; stored and imported values are not limited (changed by PO 2026-12-23) | Must |
| F-11 | Timeline view of today and any past day | Must |
| F-12 | User-defined custom event types | Could |
| F-13 | US units by default (oz, lb, °F), with a metric setting | Should |
| F-14 | Log an outing or a walk/hike: type, start and end time, location (place name picked from a saved list or typed) and note; no distance in v1 (GPS point dropped by PO 2026-12-23) | Must |
| F-15 | Rate how hard it was to put the baby down on each sleep entry: 1 (went down easily) to 5 (very hard), one tap; prompted by default for night sleep, optional for naps | Must |
| F-16 | Every entry has a location field, defaulting to Home; changed with one tap from saved places or typed | Must |
| F-17 | Optional time to put down (minutes) on each sleep entry | Must |
| F-18 | Solid food entries record: food name; how much he liked it (1–5); reaction (None, S, M, L; default None); amount eaten as volume (oz) or a 1–5 scale, whichever is entered; optional augmentation it was mixed with (Nothing, Formula, Breast milk, Other). Each food is its own entry. A new entry can also be saved with 'Save and add another food', which opens the next food with the time and place of the one just saved, in place of the defaults of F-06, F-16 and F-19 (changed by PO 2026-12-31, #323) | Must |
| F-19 | Set a temporary default location (e.g. Grandma's house) that applies to all new entries until it is cleared, then reverts to Home; shows as a banner on the home screen and syncs to both phones | Must |
| F-20 | Temperature entries record an optional method: rectal, forehead, ear or armpit | Should |
| F-21 | Medicine entries pick from a medicine list preset with Tylenol and Motrin, with others addable; each entry records the dose given (mL or mg), pre-filled with the last dose of that medicine confirmed on this phone (the plain Tylenol and Motrin presets name no strength, so their dose stays empty until typed), and can link to a temperature reading. The app never suggests a dose (changed by PO 2026-12-23 and 2026-12-30) | Must |
| F-22 | A catch-up screen logs several past entries for one day in one go. Each row is one entry, or one side of a breast feed; side rows close together are saved as one feed. A row holds its kind, its details, and a time (or a start and end for sleep and breast feeds). All rows are checked before anything is saved, are saved together, and one Undo removes them all | Should |
| F-23 | A sleep logged as a night that starts between noon and 4 PM gets a warning that it looks like a nap, with one tap to change it; it never blocks saving and nothing is changed by itself. Stats name the days that have such an entry (added by PO 2026-12-31) | Must |

## Statistics

Stats are computed on demand from raw entries and never stored or sent anywhere else.

| ID | Requirement | Priority |
| --- | --- | --- |
| S-01 | Total sleep per day (the whole night that ended that morning, as on Home, plus that day's naps) and longest stretch, as a chart over the last 7/30 days (whole nights: changed by PO 2026-12-31) | Must |
| S-02 | Feeds per day, total bottle volume per day, nursing time per day, average interval between feeds, solids included (nursing time and solids added by PO 2026-12-30) | Must |
| S-03 | Diapers per day, in total and as wet and dirty counts; one that is both counts once in the total (changed by PO 2026-12-31, #329) | Must |
| S-04 | 24-hour pattern view (when sleep and feeds happen across days) | Must |
| S-05 | Selectable range: today, 7 days, 30 days, custom | Should |
| S-06 | Pediatrician summary for a date range (one screen, printable) | Should |
| S-07 | Weight and height plotted on CDC/WHO growth percentile curves bundled in the app (no internet) | Should |
| S-08 | Stats render in under 1 s for 2 years of data | Must |
| S-09 | Outings and walks: time outside per day and week, number of outings, most-visited locations | Must |
| S-10 | Pumping: total volume per day, split by side | Must |
| S-11 | Medicine: time since last dose and doses per day, per medicine | Must |
| S-12 | Temperature: readings over time with a fever line (default 100.4 °F, adjustable) | Must |
| S-13 | Today summary cards: last night's sleep (night sleeps starting 4 PM–noon) with wake-ups, and today's naps; feeds (breast, bottle with volume, solids) with a total; diapers total with wet and dirty; time outside so far today (Phase 3) (changed by PO 2026-12-11, decision 220; changed by PO 2026-12-30, #285) | Must |
| S-14 | This week vs last week: change in each daily average, with an up/down indicator | Should |
| S-15 | Settling difficulty: average put-down rating per night over 7/30 days, shown separately for nights and naps | Must |
| S-16 | Sleep by location: Home vs away, and per location, comparing average put-down rating, time to put down and sleep length, for nights and naps separately, with the number of entries behind each figure | Must |
| S-17 | Foods list: per food, times tried, average liking, amount eaten, and any reactions, with foods that caused a reaction flagged | Should |
| S-18 | Home shows the latest medicine (which one and time since) and the latest temperature (reading and time since), each only if logged in the last 24 hours (added by PO 2026-12-11, decision 220) | Must |
| S-19 | Averages use only full days: today, the first day and partly logged days are drawn hollow and left out, a day with nothing logged is a gap and not a 0, and every average shows how many days it is made of (added by PO 2026-12-31) | Must |
| S-20 | On each Stats tab a day can be chosen on the first card; every chart with a value per day marks it and shows its exact figures, and the day opens in the Timeline; every chart can also be shown as a table with the same figures (added by PO 2026-12-31; changed by PO 2026-12-31, #315) | Must |
| S-21 | Stats is a screen of its own in the bottom bar, with the tabs Overview, Sleep, Feeds, Diapers, Health and Outings; no chart depends on color alone, and all are readable in light and dark (added by PO 2026-12-31) | Must |
| S-22 | Stats say what they leave out: entries that can't be read, and a timer that has run for more than 24 hours (added by PO 2026-12-31) | Must |
| S-23 | Solids screen, opened from the Feeds tab: solids per day, a section of its own for foods with reactions (date and size of each reaction, and out of how many times), and the foods list of S-17 (added by PO 2026-12-31) | Must |

## Sync and data storage

Each phone saves locally first and syncs with the Raspberry Pi whenever it can
reach it; the server is the source of truth.

| ID | Requirement | Priority |
| --- | --- | --- |
| D-01 | Every entry is saved on the phone immediately (IndexedDB), with or without a connection | Must |
| D-02 | Sync runs automatically on app open, after each new entry, and every few minutes while open | Must |
| D-03 | Each entry has a UUID, created-by, created-at and updated-at | Must |
| D-04 | Conflict rule: the most recent edit wins per entry, ordered by a revision number the server assigns on every write, never by phone clocks. A deleted entry stays deleted; an older copy doesn't restart a stopped timer; at the first sync, where no order exists, the first one received stays and the difference is shown (extended by PO 2026-12-30) | Must |
| D-05 | Deletes are soft (tombstones) so they propagate and don't reappear | Must |
| D-06 | A sync indicator shows last successful sync time and pending changes | Should |
| D-07 | Unsynced entries survive app restarts and phone reboots | Must |
| D-08 | Server stores data in SQLite on the Raspberry Pi | Must |
| D-09 | Export all data to CSV/JSON; import a JSON export | Should |
| D-10 | Every time is stored in UTC together with the time zone of the phone that logged it; durations are computed from UTC, so they stay correct across time zone changes and daylight saving switches | Must |
| D-11 | The timeline and all stats use one home time zone (Eastern, changeable in settings) on both phones, wherever the phones are; an entry logged in another zone also shows its local time | Must |
| D-12 | When entries logged on different phones look like the same event (same kind, at about the same time), after an import or a sync, the app flags them and lets a parent keep both or remove one. It never removes or merges entries by itself | Must |
| D-13 | Pulling down at the top of Home, Timeline or Stats syncs with the server at once and shows the result; the automatic sync (D-02) stays as it is | Must |

## Privacy, security and backup

Data never leaves our devices and home server, and only our two phones can reach the server.

| ID | Requirement | Priority |
| --- | --- | --- |
| P-01 | No third-party services, SDKs, analytics, fonts or CDNs; all assets served from the Raspberry Pi (Phase 1 deviation: GitHub Pages, see ADR 0001) | Must |
| P-02 | All traffic over HTTPS (required by iOS for offline web apps) | Must |
| P-03 | Server is not exposed to the public internet (no port forwarding) | Must |
| P-04 | Only our two devices can reach the server (only devices on our Tailscale network) | Must |
| P-05 | Each phone authenticates with a per-device token set up once (from Should to Must by PO 2026-12-30: other programs run on the same Pi) | Must |
| P-06 | Nightly automatic backup of the SQLite file to a USB drive, keeping the newest 30 daily copies (changed by PO 2026-12-30) | Must |
| P-07 | Documented restore procedure, tested once before relying on it | Must |
| P-08 | Optional app PIN lock | Could |
| P-09 | Raw data and stats are never sent to any AI service or online service; stats are computed only on the phone or the Pi | Must |

## Non-functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| N-01 | Quick-log buttons at least 60 px tall, reachable one-handed | Must |
| N-02 | Dark mode with low brightness; follows phone setting | Must |
| N-03 | Logging an event takes no more than 2 taps from app open; typing an amount or a reading does not count as a tap (changed by PO 2026-12-23) | Must |
| N-04 | App opens to a usable screen in under 2 s, offline included. Exception: the first open after a rare storage update may take a few minutes and shows an "Updating your data" screen (changed by PO 2026-12-23) | Must |
| N-05 | Server runs comfortably on the Raspberry Pi 4 (target < 100 MB RAM) | Must |
| N-06 | Server restarts automatically after power loss (systemd service) | Must |
| N-07 | Data model versioned with migrations so updates never lose data | Must |
| N-08 | Single repo, plain dependencies, setup documented in a README | Should |
| N-09 | Undo for the last action (accidental tap) | Should |
| N-10 | App data stored on each phone stays under 100 MB | Must |

## Architecture and tech stack

Phones write to their own local store first, then sync both ways with the Pi.

| Layer | Choice | Why |
| --- | --- | --- |
| Client | PWA: HTML/JS (Svelte or plain JS), service worker | One codebase for iPhone and Android; free; no Mac or app store |
| Local storage | IndexedDB (via Dexie.js) | Offline-first, survives restarts |
| Charts | Chart.js, bundled locally | Lightweight, no CDN |
| Server | Python + FastAPI + Uvicorn | Typed validation for sync payloads; auto API docs at /docs |
| Database | SQLite | Single file, easy backup, ample for one family |
| Transport | HTTPS via `tailscale serve`; syncs from anywhere | iOS requires HTTPS for offline web apps |
| Service | systemd unit + nightly cron backup | Auto-restart and backups |

## Out of scope for v1

- Push notifications and reminders (would need a push service or a native app)
- Home-screen widgets and lock-screen timers (native only)
- Native Android app with reminders (planned for v2)
- Parent habit tracking
- Multiple babies
- Photos and milestones journal
- Sharing with grandparents or caregivers

## Decisions

- **Remote access:** Tailscale, so both phones sync from anywhere.
- **Server:** Raspberry Pi 4, Raspberry Pi OS on SD card, nightly backups to an attached USB drive. Also runs other home services; the baby app uses its own port and its own SQLite file.
- **Feeding:** both breast and bottle.
- **Units:** US (oz, lb, °F).
- **Home time zone:** Eastern.
- **Parent 2:** web app in v1; native Android app with reminders in v2.
