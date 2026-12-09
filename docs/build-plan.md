# Build plan

Five phases, each a small pass down and up the V. Real use starts after
Phase 1, on the iPhone alone. Every one of the 68 requirements is in exactly
one phase.

| Phase | Delivers | Requirements | Exit criteria |
| --- | --- | --- | --- |
| 1. iPhone app, local only | Web app hosted on GitHub Pages; diapers, feeds (breast, bottle), sleep with timer; locations, comments, timeline, export | F-01 (except solids), F-02 to F-09, F-11, F-13, F-15 to F-17, F-19, S-13, D-01, D-03, D-07, D-09 to D-11, P-02, P-09, N-01 to N-04, N-07, N-09, N-10 | Phase unit and integration tests pass in CI; TZ-02 and TZ-04 pass; installed on the iPhone; export/import round trip verified on the phone; 3 days of real use |
| 2. Pi and sync | FastAPI + SQLite on the Pi (port 8090) behind `tailscale serve`; two-phone sync; app moves from GitHub Pages to the Pi; nightly USB backup | D-02, D-04 to D-06, D-08, P-01, P-03 to P-07, N-05, N-06, N-08 | SYNC-01 to SYNC-07, TZ-01, TZ-03, TZ-05, BKP-01, BKP-02 pass on real devices; Phase 1 data imported with no loss; partner's phone installed |
| 3. Remaining event types | Solids, pumping, medicine, temperature, outings, growth; custom types; settings; PIN lock | F-10, F-12, F-14, F-18, F-20, F-21, P-08 | Phase tests pass; each new entry screen demonstrated on both phones |
| 4. Stats | Charts, 24-hour pattern, week vs last week, home vs away, foods list, growth percentiles | S-01 to S-12, S-14 to S-17 | Stats fixtures match hand calculations; S-08 performance on both phones |
| 5. Acceptance | 7-day home trial | UN-1 to UN-5 | All acceptance criteria met |

## Planned deviation in Phase 1

P-01 says all app files are served from the Pi. In Phase 1 they come from
GitHub Pages instead; no baby data goes there, since entries stay on the phone.
Phase 2 moves hosting to the Pi and closes the deviation (ADR 0001).

On GitHub Free, Pages only publishes from a public repo, so the code is public
in Phase 1. The repo must never contain personal data, exports or real entries.

## Pi environment

- Raspberry Pi 4, Raspberry Pi OS, OS on SD card
- Already runs ESPHome (6052), InfluxDB (8086), Grafana (3000) and Tailscale
- Baby app server: port 8090, HTTPS through `tailscale serve`
- Login password to be recovered before Phase 2; consider booting from a USB SSD to reduce SD card wear
- Baby data stays in its own SQLite file, never in InfluxDB
- If Grafana is ever pointed at baby data, set `reporting_enabled = false`
