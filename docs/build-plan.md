# Build plan

Five phases, each a small pass down and up the V. Real use starts after
Phase 1, on the iPhone alone. Every one of the 78 requirements is in exactly
one phase.

| Phase | Delivers | Requirements | Exit criteria |
| --- | --- | --- | --- |
| 1. iPhone app, local only | Web app hosted on GitHub Pages; diapers, feeds (breast, bottle, solids), sleep with timer; locations, comments, timeline, export | F-01, F-02 to F-09, F-11, F-13, F-15 to F-19, F-22, S-13, D-01, D-03, D-07, D-09 to D-11, P-02, P-09, N-01 to N-04, N-07, N-09, N-10 | Phase unit and integration tests pass in CI; TZ-02 and TZ-04 pass; installed on the iPhone; export/import round trip verified on the phone; 3 days of real use |
| 2. Pi and sync | FastAPI + SQLite on the Pi behind `tailscale serve`; two-phone sync; app moves from GitHub Pages to the Pi; nightly USB backup | D-02, D-04 to D-06, D-08, D-12, D-13, P-01, P-03 to P-07, N-05, N-06, N-08 | SYNC-01 to SYNC-07, TZ-01, TZ-03, TZ-05, BKP-01, BKP-02 pass on real devices; Phase 1 data imported with no loss; partner's phone installed |
| 3. Remaining event types | Pumping, medicine, temperature, outings, growth; custom types; settings; PIN lock (solids moved to Phase 1, decision 113) | F-10, F-12, F-14, F-20, F-21, P-08 | Phase tests pass; each new entry screen demonstrated on both phones |
| 4. Stats | Charts, 24-hour pattern, week vs last week, home vs away, foods list, growth percentiles | S-01 to S-12, S-14 to S-17, S-19 to S-23, F-23 | Stats fixtures match hand calculations; S-08 performance on both phones |
| 5. Acceptance | 7-day home trial | UN-1 to UN-5 | All acceptance criteria met |

## Order of the phases (PO decision 320, 2026-12-23)

Phases 3 and 4 are built before Phase 2, because the PO sets up the Pi over the
holidays. Phase 3 comes first, then Phase 4. Scope and phase numbers stay the same.
Until Phase 2, everything stays on one phone: "both phones" in the exit criteria of
Phases 3 and 4 is checked again after sync is in. If Phase 3 needs a new storage
version, #112 part 1 must be live at least one deploy earlier (ADR 0049), and both
parents test the update first (decision 318).

**Changed 2026-12-29 (PO decision 382):** Phase 2 now comes before Phase 4.
Design: `docs/design/sync-and-server.md`.

## Phase 3 scope (PO decision 322, 2026-12-23)

Phase 3 now delivers weight and height (F-10), outings and walks (F-14) and time
outside on Home (S-13), plus the open issue #57. Pumping (the rest of F-10),
custom event types (F-12) and the PIN lock (P-08) come later, with no date yet.
They remain requirements. S-10 (pumping statistics) waits with pumping.

Order: design (#155), then weight and height (#156), outings (#157), time outside
(#158). They share one new storage version, so the conditions above apply.

## Phase 1b: medicine and temperature (PO decision 220, 2026-12-11)

Built right after the Phase 1 exit (#14) and before Phase 2 sync, issue #71:
the medicine and temperature parts of F-10, F-20, F-21 and S-18 (new). The rest
of F-10 (pumping, weight, height) stays in Phase 3; S-11/S-12 charts stay in
Phase 4. Exit: phase tests pass, security review of the new kinds, used on the
iPhone.

## Planned deviation in Phase 1

P-01 says all app files are served from the Pi. In Phase 1 they come from
GitHub Pages instead; no baby data goes there, since entries stay on the phone.
Phase 2 moves hosting to the Pi and closes the deviation (ADR 0001).

On GitHub Free, Pages only publishes from a public repo, so the code is public
in Phase 1. The repo must never contain personal data, exports or real entries.

## Pi environment

- Raspberry Pi running Raspberry Pi OS; consider booting from a USB SSD to reduce SD card wear
- Already runs other home services and Tailscale (details kept out of this public repo)
- Baby app server: its own port, HTTPS through `tailscale serve`
- Baby data stays in its own SQLite file, never in another service's database
- If a dashboard tool is ever pointed at baby data, turn off its usage reporting
