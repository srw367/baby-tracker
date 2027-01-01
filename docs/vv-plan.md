# Verification and Validation Plan

Development follows the V-model: each design level on the left is verified by a
matching test level on the right, and the user needs are validated by a home
trial. Test cases for each level are written while that design level is
written, not after coding. `docs/requirements.md` is the baseline; any change to
it updates the traceability matrix below.

```
User needs ─────────── validates ─────────── Acceptance (7-day home trial)
  System requirements ── verifies ── System test (real Pi, both phones)
    Architecture ───── verifies ───── Integration test (API, sync, offline)
      Detailed design ─ verifies ─ Unit test (pytest, Vitest)
                  Implementation (code, CI on commit)
```

## User needs

| ID | Need | Requirements that realize it |
| --- | --- | --- |
| UN-1 | Log any baby event in seconds, one-handed, at night | F-01 to F-07, F-14 to F-21, N-01 to N-04, N-09 |
| UN-2 | Both parents always see the same, complete record | D-01 to D-07, D-10 to D-13, F-09 |
| UN-3 | No one outside our household can see the data | P-01 to P-05, P-08, P-09 |
| UN-4 | Spot patterns and answer pediatrician questions | S-01 to S-17, S-19 to S-23, F-10 to F-13 |
| UN-5 | Never lose data, with little upkeep and no cost | D-08, D-09, P-06, P-07, N-05 to N-08, N-10 |

## Test levels

| Level | Verifies against | Scope | Tools and environment | Entry | Exit |
| --- | --- | --- | --- | --- | --- |
| Unit | Detailed design | Server functions (merge, validation, stats math); client modules (local store, timers, stats) | pytest; Vitest; on the dev PC | Module code complete | All unit tests pass; merge and stats logic ≥ 90% branch coverage |
| Integration | Architecture | FastAPI + SQLite; PWA ↔ sync API; service worker offline cache | pytest + httpx test client; Playwright with a mobile viewport against a local server | Unit exit met | All interface cases pass, including every SYNC-xx case |
| System | System requirements | Full stack on the Raspberry Pi over Tailscale, iPhone and Android | Real devices, real network; airplane mode; Pi power-pulls | Integration exit met; build deployed | Every Must requirement verified; no open Sev 1 or 2 defects |
| Acceptance | User needs | Both parents using it for real | 7-day home trial | System exit met; backup restore tested | All UN-x criteria met |

Automated unit and integration tests run once on every commit of a pull request
and of `main` with GitHub Actions.
System tests are a manual checklist rerun before each release.

## Verification methods

| Code | Method | Used for | Evidence |
| --- | --- | --- | --- |
| T | Test | Behavior with a measurable pass/fail (sync, timers, stats values, performance) | Automated test result or a filled-in system test checklist |
| D | Demonstration | Behavior seen working on a real phone (tap counts, dark mode, layout) | Screen recording or checklist sign-off |
| I | Inspection | Properties read from code or configuration (no third-party URLs, systemd unit, migrations) | Review note with file and line |
| A | Analysis | Properties shown by reasoning or measurement (RAM budget, storage growth) | Short calculation or measurement log |

## Traceability matrix

| Req | Method | Level | Verification case |
| --- | --- | --- | --- |
| F-01 | T | Integration | Log each feed type and a bottle amount; stored fields match input |
| F-02 | T | Integration | Log a nap and a night sleep; start, end and type stored |
| F-03 | T | Integration | Log wet, dirty and both; timestamp within 1 s of the tap |
| F-04 | T | System | Start a timer, force-close the app 10 min, reopen; elapsed correct ±1 s |
| F-05 | T | Unit | Fixture events give correct "time since last" values |
| F-06 | T | Integration | New entry defaults to now; add an event 3 h in the past; it lands in the right timeline slot |
| F-07 | T | Integration | Edit and delete each type; change persists after reload and sync |
| F-08 | D | System | Add a comment to each entry type; visible on both phones |
| F-09 | T | Integration | An entry from each device shows the right parent |
| F-10 | T | Integration | Log pumping, medicine, temperature, weight, height with US units |
| F-11 | D | System | Browse today and a past day on both phones |
| F-12 | D | System | Create a custom type and log it |
| F-13 | T | Unit | oz↔ml, lb↔kg, °F↔°C conversions correct to 2 decimals |
| F-14 | T | Integration | Log an outing and a walk, one with a saved location and one typed; type, times and location stored and shown in the timeline |
| F-15 | T | Integration | Start a night sleep: rating prompt appears and saves in one tap; nap: rating optional; rating editable later |
| F-16 | T | Integration | New entry of each type saves with location Home; changing to a saved place takes one tap; a typed place is stored |
| F-17 | T | Integration | Save a sleep with and without time to put down; both save, value stored in minutes |
| F-18 | T | Integration | Log solids with each reaction level and both amount types (oz and 1–5); all fields stored; reaction defaults to None; each mixed-with option saves |
| F-19 | T | Integration | Set a temporary location on Phone A: new entries on both phones default to it, including after midnight; once cleared, they default to Home |
| F-20 | T | Integration | Save a reading with each method and one with none; method stored and shown in the timeline |
| F-21 | T | Integration | Fresh install lists Tylenol and Motrin; add a third medicine; second dose pre-fills the first's amount; dose links to a temperature reading |
| F-22 | T | Integration | Enter several rows for one day (diaper, bottle, night sleep across midnight, both sides of a breast feed close together); all are checked before anything is saved and saved together, the side rows as one feed; one Undo removes them all; a bad row saves nothing |
| F-23 | T | Unit, integration | Night sleeps starting at 11:59 AM, noon, 3:59 PM and 4 PM, by the clock of the phone that logged them: only the middle two give the warning, on the past, running, edit and catch-up screens; one tap makes it a nap; it can be kept and saved as a night without an extra tap; Stats name the day |
| S-01 | T | Unit, integration | Fixture week: daily sleep totals and longest stretch match a hand calculation, including a night across midnight, which counts whole on the day it ended; with random sleeps, every minute of sleep is in exactly one day's total |
| S-02 | T | Unit | Fixture week: feed counts, bottle volume, mean interval match a hand calculation |
| S-03 | T | Unit | Fixture week: diapers per day in total (one that is both counts once), wet and dirty counts correct |
| S-04 | D | System | 24-hour pattern shows 7 days of fixture data correctly |
| S-05 | T | Integration | Each range choice filters to the right dates |
| S-06 | D | System | Generate and print a 14-day pediatrician summary |
| S-07 | D | System | Entries plot on CDC/WHO percentile curves; 3 points spot-checked against the published tables |
| S-08 | T | System | Seed 2 years of synthetic data (~15,000 events); stats render < 1 s on each phone |
| S-09 | T | Unit | Fixture week of outings: time outside, counts and top locations match a hand calculation |
| S-10 | T | Unit | Fixture week of pumping: daily and per-side volumes correct |
| S-11 | T | Unit | Fixture doses of 2 medicines: time since last and doses per day correct for each |
| S-12 | D | System | Fever line shows at 100.4 °F; readings above it stand out; a changed threshold applies |
| S-13 | T | Integration | Log events; today's cards update at once and match the day's totals |
| S-14 | T | Unit | Fixture of two weeks: changes and up/down indicators match a hand calculation |
| S-15 | T | Unit | Fixture of rated nights and naps: averages per night and per nap correct; unrated entries excluded |
| S-16 | T | Unit | Fixture with sleeps at Home and 2 other places: Home vs away and per-location averages and counts match a hand calculation |
| S-17 | T | Unit | Fixture of 5 foods, one with a reaction: counts, average liking and amounts correct; reacting food flagged |
| S-18 | T | Integration | Home shows the latest medicine and temperature with time since, each only within 24 h of the event time (across midnight and daylight saving); tile text at least 4.5:1 in light and dark; a long medicine name wraps |
| S-19 | T | Unit, integration | Fixture with a full, a partly logged, an empty, a first and the current day: only full days are in the average, the number of days is right, and hollow bars and gaps are drawn |
| S-20 | T | Integration | Choose a day by tap and with the step buttons: figures match the fixture and "Open day" opens that day; each chart's table equals the chart |
| S-21 | T, D | Integration, system | Every tab opens at 390 and 320 px wide, in light and dark, with nothing cut off; contrast measured; both parents can read the charts on their own phones |
| S-22 | T | Unit, integration | Fixture with a damaged entry and a 25-hour timer: both are left out of every figure and a line says so |
| S-23 | T | Unit, integration | Fixture of 5 foods, one with a reaction: solids per day match a hand calculation, only that food is in the reactions section, with its dates, sizes and count |
| D-01 | T | Integration | In airplane mode, log an entry; it is there after reload |
| D-02 | T | Integration | SYNC-01 |
| D-03 | I | Unit | Schema review; new entries get a UUIDv4 and timestamps |
| D-04 | T | Integration | SYNC-03, SYNC-06, SYNC-19 |
| D-05 | T | Integration | SYNC-04 |
| D-06 | D | System | Indicator shows last sync and pending count, offline and online |
| D-07 | T | System | SYNC-05 |
| D-08 | I | System | Database file lives on the Pi at the documented path |
| D-09 | T | Integration | Export JSON, wipe, import; data identical |
| D-10 | T | Integration | TZ-02, TZ-04 |
| D-11 | T | System | TZ-01, TZ-03, TZ-05 |
| D-12 | T | Integration | Import a backup with an event also logged on this phone: the pair is flagged and both entries stay until a parent chooses; keep both is remembered; removing one is a soft delete with Undo. Detailed cases come with the design (#184). A conflict of two edits: SYNC-19 |
| D-13 | T, D | Integration, system | Pull down at the top of Home, Timeline and Stats: exactly one sync starts and its result is shown, also without a connection; a short pull, a pull from further down and a pull on a form start none; the page does not reload. On both real phones: the gesture feels right |
| P-01 | I | System | No external URLs in the build; phone network log shows only the Pi |
| P-02 | T | System | Plain HTTP refused; valid certificate on both phones |
| P-03 | T | System | From cellular without Tailscale, no port on the Pi answers |
| P-04 | T | System | A device not on the tailnet cannot connect |
| P-05 | T | Integration | Missing or wrong device token returns 401 |
| P-06 | T | System | BKP-01 |
| P-07 | T | System | BKP-02 |
| P-08 | D | System | PIN asked on every app open |
| P-09 | I + T | System | No AI or external API calls in the code; network capture while viewing stats shows traffic only to the Pi |
| N-01 | I | System | Quick-log buttons measure ≥ 60 px |
| N-02 | D | System | Dark mode follows the phone setting on both phones |
| N-03 | D | System | Each quick log takes ≤ 2 taps from app open |
| N-04 | T | System | Cold open < 2 s, online and offline, 5 runs each |
| N-05 | A | System | Server memory stays < 100 MB over 24 h |
| N-06 | T | System | Pull the Pi's power; service back up, data intact |
| N-07 | T | Integration | Migrate a populated v1 database to v2; no data lost |
| N-08 | I | System | Set up a fresh Pi using only the README |
| N-09 | T | Integration | Undo works after a create, an edit and a delete |
| N-10 | A + T | System | With 2 years of synthetic data loaded, browser storage estimate on each phone < 100 MB |

## Results of checks by hand

What was seen on a real device, for the matrix rows that automated tests don't
cover, and for any other requirement checked on a phone. The newest result goes
in a new row at the end; a requirement's last row is the one that counts.

- **Pass**: everything its matrix row asks for was seen, on both phones if it says so.
- **Partial**: only some of it was.
- **Fail**: it didn't work. File an issue and name it here.

Never write names, places or real entries here: this repo is public.

| Req | Date | Where | Result | What was seen |
| --- | --- | --- | --- | --- |
| D-09 | 2026-12-11 | iPhone | Pass | A fresh JSON export, imported straight back, matched what was on the phone (#14) |
| F-04 | 2026-12-11 | iPhone | Partial | A sleep timer kept its start time through two app updates (#14); a 10 min force-close was not timed |
| N-04 | 2026-12-22 | iPhone | Partial | The installed app opens and works in airplane mode (#77); the opens were not timed |
| N-02 | 2026-12-22 | iPhone | Partial | Dark and light mode are both fine (#77); not checked on the Android phone |
| D-09 | 2026-12-23 | Android phone | Fail | The JSON export is refused with NotAllowedError; the CSV export works (#85) |
| D-09 | 2026-12-23 | iPhone and Android phone | Pass | On both, a fresh JSON export imported straight back was already on the phone, and a .json and a .txt test file could be picked; a backup from the Android phone also imported on the iPhone (#85) |

## Key verification cases

Sync, time zones and backups carry the most risk of silent data loss or wrong
stats, so they get scripted cases run at both integration and system level.

| ID | Scenario | Steps | Expected result |
| --- | --- | --- | --- |
| SYNC-01 | Sync triggers | Open app; log an entry; wait 5 min with app open | Sync fires on open, within 5 s of the entry, and on the timer |
| SYNC-02 | Offline, both phones | Both phones offline; each logs 5 entries; reconnect | Server and both phones hold all 10 entries, no duplicates |
| SYNC-03 | Concurrent edit | Both phones offline; edit the same entry differently; reconnect A then B | Both phones converge on the edit made last; the other is discarded consistently |
| SYNC-04 | Delete vs edit | Phone A deletes an entry, Phone B edits it, both offline; reconnect | Same final state on both phones; a deleted entry never reappears after a later sync |
| SYNC-05 | Crash before sync | Offline, log 3 entries; force-close app; reboot phone; reconnect | All 3 entries survive and sync |
| SYNC-06 | Clock skew | Set Phone B's clock 10 min fast; repeat SYNC-03 | Ordering still correct (server revisions, not clocks) |
| SYNC-07 | Interrupted sync | Kill the network mid-sync of 200 entries; reconnect | No partial or duplicate entries; sync completes |
| SYNC-08 | Lost answer, then the other phone | A edits and the server's answer is lost; B syncs, edits that entry and syncs; A syncs | Both hold B's edit; A's repeat adds nothing and nothing is listed |
| SYNC-09 | First sync, shared id that differs | B holds A's entry from A's export, changed; connect A, then B | A's version stays on both phones; B's is in a notice |
| SYNC-10 | One timer, two phones, one clock 10 min fast | A starts a nap; B syncs and stops it; repeat with the clock of the other phone fast | Stopped on both; the end is not before the start; nothing is listed |
| SYNC-11 | Server restored from yesterday | Back the server up; edit, log and delete on both phones; sync; restore; reconnect in either order. Again with a restored copy under a new server id, after which both phones connect again | Server and phones hold everything made before the restore, deletions too. With a new server id an unsent edit is stored as an ordinary edit, and the other phone is told what was not taken |
| SYNC-12 | Old app, new server | A newer app's version of an entry is on the server; the old phone logs one entry and edits the newer one | The new entry is stored; the newer version is not replaced; the old phone says to update the app and keeps its edit |
| SYNC-13 | Old backup on a reinstalled phone | Export; change and delete after it; reinstall one phone; import the old file before connecting, and in a second run after | The newer version and the deletion stand on both phones |
| SYNC-14 | A row lost on one phone | Remove a synced row from one phone's database; sync; a day later sync again | The daily check brings the row back and reports no mismatch |
| SYNC-15 | Phone restored to an older day | Put a phone's database back a day; offline, edit the entry, try to sync, edit again, try again; reconnect | Both phones converge; the version that was not kept is in a notice |
| SYNC-16 | Home time zone | Choose a zone on A before the first sync; then another on B | The other phone takes each one |
| SYNC-17 | Server restored twice in a row | Back up; edit; sync; restore; A syncs; B edits; restore the same copy again; both sync | Both edits are kept: one is current, the other current or in a notice |
| SYNC-18 | Server restored, then a phone connected again | Delete an entry and sync; restore an earlier copy; connect that phone again before it syncs | The deletion reaches the server; the entry stays deleted |
| SYNC-19 | Both change one entry | Offline, change the same entry on both phones; reconnect both; answer the question on one; let the other sync | Both phones ask, showing both versions; after the one answer the question is gone on both, and both hold the same entry |
| BKP-01 | Nightly backup | Let the backup job run 3 nights | 3 dated, readable SQLite copies on USB; only the newest 30 copies kept |
| BKP-02 | Restore | Corrupt or delete the live database; restore last backup | Service up within 15 min; data matches the backup |
| TZ-01 | Parents in different zones | Phone A on Eastern, Phone B on Pacific; each logs entries; sync | Both phones show every entry in Eastern time, in the same order; Phone B's entries also show their Pacific time |
| TZ-02 | Travel during a timer | Start a sleep timer on Eastern; switch the phone to Central mid-sleep; stop after 2 h | Duration 2 h; start and end times shown correctly in their own zones |
| TZ-03 | Trip across zones | Fixture week: 3 days Eastern, 2 days Pacific, back to Eastern, with a night sleep spanning each switch | Each event lands on the right Eastern day; no event counted twice or lost; weekly totals equal the sum of the events |
| TZ-04 | Daylight saving switch | Night sleep from 10 p.m. to 6 a.m. across the spring-forward and the fall-back nights | Durations 7 h and 9 h of real elapsed time; charts show no gap or overlap |
| TZ-05 | Stats with mixed zones | View TZ-03's week on a phone set to Eastern and on one set to Pacific | Both phones show identical daily totals, 24-hour pattern and week-vs-week figures |

## Acceptance

A 7-day home trial with both parents validates the user needs; the app is
accepted when every criterion below holds.

| Need | Acceptance criterion |
| --- | --- |
| UN-1 | Every real event that week gets logged in the app; neither parent falls back to paper or memory |
| UN-2 | Daily spot check: both phones show the same entries for the previous day |
| UN-3 | Phone network logs show traffic only to the Pi; no third-party requests |
| UN-4 | We can answer "how much did they eat and sleep this week?" from the stats in under a minute |
| UN-5 | No data lost; a backup restore during the trial week works; no manual upkeep needed |

At the end of the week, both parents list friction points. Anything that blocks
a need becomes a defect; nice-to-haves go to the v2 backlog.

## Risks and defect handling

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Phone clock skew | Wrong edit wins in SYNC-03 | Server assigns a revision number on every write; clients compare revisions, not clock times (D-04), verified by SYNC-06 |
| iOS clears web app storage | Unsynced entries lost | Phase 1: regular manual export; Phase 2: sync within seconds of each entry (D-02); SYNC-05 at system level |
| SD card failure on the Pi | Server data lost | Nightly USB backup (P-06), restore drill (P-07); consider USB SSD boot |
| Tailscale certificate expiry | App can't reach server | `tailscale serve` renews automatically; check covered by system test P-02 |
| Test data mixed with real data | Wrong stats | Separate database on the Pi for testing; system tests never use the live database |

Defects are logged as GitHub issues with a severity:

- **Sev 1:** data loss or wrong data shown. Blocks release.
- **Sev 2:** a Must requirement fails. Blocks release.
- **Sev 3:** a Should or Could fails, or a cosmetic issue. Fix when convenient.

A fixed defect is closed only after its verification case passes again.
