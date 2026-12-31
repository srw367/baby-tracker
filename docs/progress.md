# Progress

The PM updates this file after each agent hand-back. GitHub Issues remain the
task list; this file is the running status and the usage budget.

## Usage budget rules

- The PM checks plan usage after every agent hand-back and before starting any agent.
- **Under 75%** of the 5-hour limit: work normally.
- **75–90%:** finish the agent in flight; start no new high-effort agents. Only start an agent if the remaining headroom clearly covers it (one high-effort agent is roughly 10% of the window).
- **90% and over (wrap-up reserve):** start no agents. Use the last 10% only to update this file and the decision log, take in a late agent's report, write the end-of-session status, answer the PO, and make a WIP commit if the PO asks for one. Then stop until the window resets.
- Saving tokens:
  - Agents get narrow briefs that point at files rather than restating them.
  - Agents run in the background; the PM reads their summaries, not their transcripts.
  - The PM reads large docs by section, not whole.
  - One issue in flight at a time.
  - Effort follows CLAUDE.md, and never goes above high.

## Usage log

| Time (UTC) | 5-hour used | Weekly used | Session context | Note |
| --- | --- | --- | --- | --- |
| 2026-12-09 ~13:10 | 16% (resets 17:40) | 3% | 31% | Architect done; test-engineer for #1 running |
| 2026-12-09 ~13:24 | 23% | 4% | 35% | Test-engineer done (323 test definitions, all failing on missing modules); sw-engineer starting |
| 2026-12-09 ~13:30 | 28% | 5% | 37% | Sw-engineer done: 410/412 pass, also under TZ=Asia/Kolkata; typecheck clean; 2 wrong tests sent back to test-engineer |
| 2026-12-09 ~13:36 | ~29% | 5% | 38% | Test fixes done: 412/412 pass; verifier for #1 started |
| 2026-12-09 ~13:40 | 36% | 6% | 40% | Verifier: #1 PASS, 8 Sev 3 findings → #15 and #3; test-engineer on #15 started |
| 2026-12-09 ~13:45 | 38% | 7% | 42% | #15 code done: 433/433 pass, typecheck clean; test-engineer on #2 started (high) |
| 2026-12-09 ~13:55 | ~42% | ~7% | 44% | #2 tests written (153 rows, failing on missing modules under UTC and Kolkata); sw-engineer on #2 started (high) |
| 2026-12-09 ~13:52 | 46% (resets 17:40) | 8% | 45% | #2 implemented: 704/704 pass, also under UTC and Kolkata via test:tz; verifier for #2 and #15 started |
| 2026-12-09 ~14:00 | ~52% | ~9% | 48% | Verifier: #2 PASS; #15 FAIL (Sev 3: persist can hang, 3 regression tests missing, traceability stale, overlapsDay missing). #15 round 2 test-engineer started (medium) |
| 2026-12-09 ~14:00 | 54% | 9% | 49% | #15 round 2 tests and code done: 727/727 pass; narrow re-verify started (high) |
| 2026-12-09 ~14:02 | 55% | 9% | 51% | #15 done (PM fixed last traceability rows); test-engineer on #3 started (medium) |
| 2026-12-09 ~14:05 | 56% | 10% | 54% | #3 built: 736/736 pass, build and bundle check OK; verifier on #3 started (high) |
| 2026-12-09 ~14:08 | ~58% | ~10% | 56% | #3 PASS → #16 opened; test-engineer on #16 started (medium) |
| 2026-12-09 ~14:12 | 59% | 10% | 58% | #16 code done (747/747); verifier on #16 and architect on #4 started in parallel (both high; the architect writes docs only) |
| 2026-12-09 ~14:16 | 68% (resets 17:40) | 12% | 61% | #16 done; #4 design done (ADRs 0012–0018); test-engineer on #4 started (medium). Plan: sw-engineer only if under 75%; the high-effort verifier waits for the reset |
| 2026-12-09 ~14:21 | 71% | 12% | 63% | #4 tests done (28 failing, 7 files fail at import, as expected); sw-engineer on #4 started (medium), the last new agent before the reset |
| 2026-12-09 ~14:30 | **75%** (resets 17:40) | 13% | 65% | #4 built (860/860, build and bundle check OK). Wind-down: no new agents until the reset |
| 2026-12-09 ~18:20 | 1% (resets 23:10) | 13% | 20% (new context) | Window reset. PO approved commits: 6 commits pushed, draft PR #17. Resuming #4 fix pass |
| 2026-12-09 ~18:25 | 3% | 14% | 28% | #4 fix pass done (test-engineer, sw-engineer): 870/870, workarounds removed; verifier on #4 started (high) |
| 2026-12-09 ~18:30 | 8% | 14% | 30% | #4 verifier FAIL (2 Sev 2, 7 Sev 3) → #18; test-engineer on #18 started (medium) |
| 2026-12-09 ~18:35 | 9% | 15% | 31% | #18 tests done (3 expected failures). First CI run: all green except e2e N-04.9 (false failure). Test-engineer fixing N-04.9 and sw-engineer on #18 code, in parallel |
| 2026-12-09 ~18:45 | 13% | 15% | 35% | #18 fixes pushed; CI: N-04.9 now passes, U4/U5 fail. Re-verify FAIL (1 Sev 2) → #19; test-engineer on #19 started (high) |
| 2026-12-09 ~18:55 | ~15% | 15% | 38% | WebKit installed (PO). Local e2e: 15/17, U4/U5 fail on a controlled page → app bug; sw-engineer on #19 started (high) |
| 2026-12-09 ~20:45 | 39% (resets 23:10) | 19% | 71% | PR #17 and #22 merged, app live. PO away; starting #5 (architect for the #5–#8 entry UI, high) |
| 2026-12-09 ~21:10 | 56% (resets 23:10) | 22% | 76% | #5–#8 design done and security-reviewed (decisions 92–94); #5 tests written (62 unit defs, 7 e2e, failing as expected); sw-engineer on #5 started (medium) |
| 2026-12-09 ~21:35 | 70% (resets 23:10) | 25% | 81% | #5 PASS (verifier, security), PR #25 merged. #6 tests written; sw-engineer on #6 started (medium), last agent before the reset |
| 2026-12-09 ~21:45 | **75%** (resets 23:10) | 25% | 82% | #6 built (1130 unit pass; e2e 52/54, 2 test defects). Wind-down: one low-effort test fix only; #6 verifier and security review after the reset |
| 2026-12-09 ~22:50 | 79% | 26% | 87% | #6 verifier run on expiring budget: FAIL (4 Sev 2 missing tests) → #26 |
| 2026-12-09 ~23:15 | 0% (resets 04:10) | 27% | 89% | Window reset; test-engineer on #26 started (medium) |
| 2026-12-09 ~23:25 | 9% | 28% | 31% | #6 re-verify PASS, security PASS (Sev 3 → #27); PR #28 opened, CI pending. #7 test-engineer started (high: feed timer, TZ) |
| 2026-12-09 ~23:45 | 19% | 30% | 33% | PR #28 merged (#6, #24, #26 closed). #7 tests written (138 unit + 57 e2e new, failing); sw-engineer on #7 started (high) |
| 2026-12-10 ~00:00 | 27% | 31% | 34% | #7 built (1269 unit, 122/122 e2e, bundle 54.2 kB), pushed 136bfb2; verifier and security review started (high) |
| 2026-12-10 ~00:20 | 34% | 32% | 38% | #7 security PASS, verifier FAIL (flaky waits) → #29 fixed (3f8235f); ADR 0023 (PO). Re-verify started (high) |
| 2026-12-10 ~01:10 | 51% | 35% | 44% | #7 re-verify PASS, PR #31 merged (#7, #27, #29 closed). #8 tests written (126 rows, failing); sw-engineer on #8 started (high) |
| 2026-12-10 ~01:30 | 61% | 37% | 49% | #8 built (1464 unit, e2e 214/216: 2 test defects). PO asked for solids in Phase 1 (#33) and a layout change (#34). Test-engineer on #8 test fixes + #32 started (medium) |
| 2026-12-10 ~01:40 | 70% | 38% | 53% | #8 security PASS (Sev 3 → #35); verifier FAIL (Sev 2 stray-tap start reset) → #36; test-engineer on #36 started (high, data loss) |
| 2026-12-10 ~01:55 | 74% | 39% | 55% | #36 tests written (19 failing as expected + 1 damaged-route case); sw-engineer on #36 started (high, data loss) just under 75%. Reviews and the solids architect run around the 04:10 reset |
| 2026-12-10 ~02:00 | **76%** (resets 04:10) | 39% | 56% | #36 fixed (244 e2e, f7215d8 pushed). Wind-down until ~03:37 UTC, when the #8 re-check, the security delta review and the solids architect start on leftover budget (decision 111) |
| 2026-12-10 ~03:38 | **77%** (resets 04:10) | 40% | 20% | Near reset (decision 111): started verifier re-check of #8/#36, security delta review (6f89cd9..f7215d8) and the #33 solids architect, all high, running across the reset |
| 2026-12-10 ~03:50 | **91%** (resets 04:10) | 42% | 27% | Verifier and security PASS on #8; #37 merged. Solids design done. At ≥90%: no agents until the reset; #34 + #35 start after 04:10 |
| 2026-12-10 ~04:14 | **0%** (resets 09:10) | 42% | 30% | New window. Started security design review of solids (#33, high) and architect (medium) for #34 layout + #35 doc gaps on feat/34-layout |
| 2026-12-10 ~04:25 | 17% (resets 09:10) | 45% | 37% | #34/#35 design committed (605085e, ADR 0025/0026 proposed); #35 security design review running; solids design fixes running in a separate worktree |
| 2026-12-10 ~05:06 | 45% (resets 09:10) | 49% | 46% | #34/#35 tests committed (178 new: 129 failing as expected, 49 pin existing behaviour; 1f1475f, 941ee1a). sw-engineer (high) started |
| 2026-12-10 ~05:22 | 55% (resets 09:10) | 51% | 48% | #34/#35 built (c51e5fc: 1671 unit, 336 e2e ×3, bundle 60.2 kB). Verifier and security-reviewer (high) started in parallel |
| 2026-12-10 ~05:45 | 72% (resets 09:10) | 54% | 53% | #41 merged (#34, #35). #40 tests written; one more test (F-15.15) being added. At ≥75% no new high-effort agents: #40 code then reviews may wait for the 09:10 reset |
| 2026-12-10 ~05:50 | **75%** (resets 09:10) | 54% | 56% | #40 built and pushed (9ed0c0b). Wind-down: verifier and security for #40 start after the 09:10 reset (no new high-effort agents at 75–90%) |
| 2026-12-10 ~09:13 | 1% (resets 14:10) | 54% | — | Window reset; started #40 verifier+security (high), #38 test-engineer (high), #12 architect (high) |
| 2026-12-10 ~09:27 | 28% | 59% | — | #40 reviews FAIL → rework design; #38 done + PR #43; #12 design d124cc9; started #40 and #12 security design reviews |
| 2026-12-10 ~09:42 | 50% | 63% | — | #38 merged (#43); #12 design reworked (5039124) → security delta re-review; #40 rework tests in progress |
| 2026-12-10 ~10:10 | **79%** (resets 14:10) | 67% | — | #40 rework built 982ec35 (1705 unit, 386/386 e2e twice). Wind-down: #40 re-reviews (verifier + security, high) wait for the 14:10 reset; #12 test-engineer (in flight) finishes |
| 2026-12-10 ~14:50 | 6% (resets 19:10) | 70% | — | Window reset; #40 re-reviews (verifier Sonnet/medium, security Opus/medium) started 14:38; security PASS; #12 sw-engineer (Sonnet/high, wt-12, unit only) started |
| 2026-12-10 ~15:15 | 24% (resets 19:10) | 73% | — | #40: F-19.16 test fix 3311641, CI x3 green; PR #45 CI on merge commit. #12 built (9c3b6dd, test-data fixes 9ef3771); WebKit installed locally |
| 2026-12-10 ~15:40 | 44% (resets 19:10) | 77% | — | #45 merged (#40 closed). #12 reviews: security PASS, verifier FAIL on one flaky test; fixed in 0b88a75 (2245 unit, 375/375 e2e). Sev 3s → #46 |
| 2026-12-10 ~15:55 | 48% (resets 19:10) | 77% | — | #12 merged (#47) and deployed; #33 test-engineer started |
| 2026-12-10 ~16:45 | 58% (resets 19:10) | 79% | — | #33 built, reviews done, fixes 0aaba1c; PO rebooting PC |
| 2026-12-10 ~16:55 | 69% (resets 19:10) | 80% | — | At PO reboot; #33 delta verifier next |
| 2026-12-10 ~17:10 | 70% (resets 19:10) | 81% | — | After reboot; #33 delta verifier (Sonnet/medium) PASS; PR opened |
| 2026-12-10 ~17:30 | 71% (resets 19:10) | 81% | — | PR #48 (#33) opened, CI running |
| 2026-12-10 ~18:45 | 76% (resets 19:10) | 82% | — | #33 merged (#48) and deployed, phone check OK; #9 built (ca6fa9e), first verifier PASS |
| 2026-12-10 ~19:30 | 4% (resets ~00:10) | 83% | — | Window reset; #9 merged (#49); #10+#23 built, verifier PASS; PO found JSON export failing on the phone → #51 |
| 2026-12-10 ~20:05 | 10% (resets ~00:10) | 84% | — | #10+#23 merged (#53); #51 fixed, security and verifier PASS; follow-ups #55, #56 |
| 2026-12-10 ~22:45 | 45% (resets ~00:10) | 89% | — | #11 merged (#59); PO: JSON backup works on the phone; #56+#58 next |
| 2026-12-10 ~23:15 | 49% (resets ~00:10) | 90% | — | #56+#58+Home row built (7947c81), verifier Opus/medium running; PO: Timeline works, JSON backup works |
| 2026-12-11 ~00:00 | 54% (resets ~00:10) | 91% | — | #13 verifier PASS, PR #61 CI running; #14 gate next (~4%) |
| 2026-12-11 ~01:30 | 67% (resets ~00:10+5h) | 93% | — | Gate reviews done; F-15.10 fix PR #62; Home stats wireframes rounds 1–3 |
| 2026-12-11 ~02:00 | 70% | 94% | — | #62 merged, main CI green; option F revised; session paused for the weekly budget |
| 2026-12-21 ~15:00 | 10% | 2% | — | #83 merged (test, sw, combined review, fix round); #87 wireframes; decision log 208–220, 249–257 |
| 2026-12-21 ~15:40 | 17% | 3% | — | #87 A built, verifier running |
| 2026-12-21 ~15:55 | 24% | 4% | — | #84 fixed; #87 fix round |
| 2026-12-21 ~16:20 | 27% | 4% | — | #84, #87 A merged; handoff, /clear |
| 2026-12-21 ~16:40 | 29% | 5% | — | #87 B architect (Opus/high) started; #93 filed |
| 2026-12-21 ~17:10 | 36% | 6% | — | #87 B design + security design review done; fold (Sonnet/medium) |
| 2026-12-21 ~17:40 | 43% | 7% | — | #87 B tests written; build started |
| 2026-12-21 ~18:30 | 51% | 8% | — | #87 B built; PR #94; combined review |
| 2026-12-21 ~19:00 | 55% | 9% | — | Review PASS WITH CONDITIONS; fix round done; re-check |
| 2026-12-21 ~20:15 | 58% | 10% | — | #87 B, #93 merged |
| 2026-12-21 ~20:25 | 61% | 10% | — | #91+#92 started |
| 2026-12-21 ~21:00 | 70% | 12% | — | #96 merged; /clear |
| 2026-12-21 ~19:40 UTC | 1% (reset) | 13% | — | #72 merged; #68 design started |
| 2026-12-21 ~20:30 UTC | 12% | 15% | — | #68 tests written; build started |
| 2026-12-21 ~20:45 UTC | 15% | 16% | — | #68 building; PO away |
| 2026-12-21 ~23:10 UTC | — | — | — | #68 merged (PR #100) |
| 2026-12-21 ~23:20 UTC | 21% | 17% | — | #99, #103, #104 started |
| 2026-12-22 ~16:45 UTC | 6% | 20% | — | #103, #104 merged; #99 rework |
| 2026-12-22 ~17:05 UTC | 10% | 20% | — | #107 deployed; #85 diagnostic and #99 rework running |
| 2026-12-22 ~17:35 UTC | 20% | 22% | — | #109 merged; #99 waiting on CI |
| 2026-12-22 ~18:00 UTC | 26% | 23% | — | #99 merged; CLI session ends |
| 2026-12-22 ~20:57 UTC | 30% (resets 21:10) | 24% | 36% | Desktop session resumes; #101 and #75 design started |
| 2026-12-22 ~21:24 UTC | 8% (reset 21:10) | 27% | 53% | #75 designed and tested; build started |
| 2026-12-22 ~22:21 UTC | 30% | 31% | 69% | #114 merged; #113 and #111 built; medicine security review started |
| 2026-12-22 ~23:12 UTC | 40% | 33% | 81% | #115, #118 merged; #116 review fixes |
| 2026-12-22 ~23:51 UTC | 47% | 34% | 86% | #120 merged; gate review and #98 started |
| 2026-12-23 ~00:14 UTC | 56% | 35% | 34% | #122 merged; #123 fixes and #112 design running overnight |
| 2026-12-23 ~01:14 UTC | 72% | 38% | 59% | #124, #125 merged; #126 in review |
| 2026-12-23 ~02:12 UTC | 0% | 39% | - | 5-hour window reset; #126 fixes |
| 2026-12-23 ~03:27 UTC | 12% | 41% | - | #127 merged; #128 and #129 in re-check |
| 2026-12-23 ~03:50 UTC | 16% | 41% | - | #130 merged; leftovers and the early Phase 1 check started |
| 2026-12-23 ~04:49 UTC | 32% | 44% | 32% | #136 merged; #135 waiting for CI; #134 built |
| 2026-12-23 ~05:38 UTC | 39% | 1% (new week) | 49% | #135, #138, #139 merged; #137 fix in review |
| 2026-12-23 ~07:08 UTC | 48% (resets 07:10) | 3% | 55% | #140 and #142 in their last review |
| 2026-12-23 ~07:23 UTC | 1% (resets 12:10) | 3% | 57% | #140, #142 merged; #143 started |
| 2026-12-23 ~17:46 UTC | 17% | 23% | - | Phase 3 under way; #57, #149, #112 part 1 done |
| 2026-12-23 ~19:18 UTC | 44% | 28% | - | #85 Android backup built and reviewed |
| 2026-12-23 ~20:55 UTC | 55% | 30% | - | #85 live, #169 merged; #153 design started, PO away |
| 2026-12-24 ~01:05 UTC | 28% | 42% | - | #153 live (0.2.0); #112 part 2 and #180 started |
| 2026-12-24 ~01:20 UTC | 34% (resets 03:20) | 43% | - | #85 checked on both phones; #112 part 2 being built |

## Status

**2026-12-31, Phase 4 (charts) started.** The design is merged (#278, ADRs 0079 to 0085, decisions 423 and 424). Piece 1, overlapping sleep and "Last feed" with solids (#274, #281), is merged and on the home server since 2026-12-30. Piece 2, days and sleep figures (#283), is built and verified; it has no screen. Next: piece 3, the first chart screen. The paper logs script (#246, decision 425) is built alongside.

As of 2026-12-31, 01:00 UTC. Both phones are on the real app on the Pi and sync both ways. Next: charts and stats (decision 419). GitHub Issues are the task list; this is the summary.

| Item | State |
| --- | --- |
| Phase 2, piece 1: the app made ready | Live (PR #234) |
| Phase 2, piece 2: "Logged twice?" (D-12, #250) | Live (PR #251) |
| Phase 2, pieces 3 to 7: server, sync, connect screens, backup and restore | Merged (PR #257, #261, #265, #269). The PO has read and approved the Python (decision 410) |
| Phase 2, piece 8: on the Pi with test data (#260) | Runs; both phones synced, and the Pi came back by itself after a restart. To do: backup and restore (USB drive), time zone cases |
| Phase 2, pieces 9 and 10: the real move (#256) | Done on both phones. To do: backup and restore test on a USB drive, network rules |
| #275 the old address marked as the old copy | Merged (PR #276); `main` no longer deploys to Pages |
| #266 both phones ask after a conflict | Merged (PR #269, ADR 0077) |
| #271 faster tests | Points 1 and 2 merged (PR #272): a full run takes about 8 minutes. #239 and #249, unreliable tests, fixed (PR #279). Point 3 open |
| #270 rare sync cases | Item 1 merged (PR #277), not yet on the Pi. Items 2 and 3 open |
| Phase 4 charts and stats | Pieces 1 and 2 of the charts built; piece 3 next |
| After that: #246 paper logs, then #226 "Mixed with" once the Pi has a backup | Waiting |
| Phase 1 features | Built and deployed; exit accepted by the PO on 2026-12-14 (#14). Home time zone setting (#133) deployed |
| Phase 1b (medicine, temperature) | Built, reviewed and deployed; gate conditions fixed (#123). Left: PO wording for F-21 and F-10, and phone checks 1, 2, 3 and 5 |
| #101 flaky browser tests, #113 dropped taps | Merged (PR #115, #119) and deployed |
| #75 app won't open while another tab holds the database | Merged (PR #114) and deployed; Android check D-09.44 on #77 |
| #85 JSON backup on Android | Fixed (shared as .txt, PR #170), live, and checked on both phones. Closed |
| #98 solids chips follow-ups | Merged (PR #122), tests and docs only |
| #111 export details off screen | Merged (PR #118) and deployed |
| #126, #128, #129 errors by the button, timer screens, typed places | Merged (PR #127, #130) and deployed |
| #121, #131, #132 small leftovers | Merged (PR #136) |
| #134 stronger tests, old notes | Merged (PR #139) |
| #137, #141 timers stopped or switched by a double tap | Merged (PR #140, #142) and deployed |
| #143 other double taps that save something unseen | Merged (PR #146) and deployed |
| #144 deploy order | Merged (PR #145), proven on its first run |
| #147 quick-tap follow-ups | Open, Sev 3 |
| #108 bottom nav once not fixed | Watching; not reproduced |
| #77 iPhone device checks | Waiting on the PO |
| #57 feed sides, #112 updating screen, #156a | Merged (PR #165, #168, #185, #166) |
| #153 typed input kept when another tab upgrades | Merged as version 0.2.0 (PR #181). Must be live one deploy before storage version 4 |
| #163, #172, #178 unreliable tests | Fixed (PR #169, #174, #179); #173 holds the small rest |
| #175 slow CI | Browser tests in four parallel jobs (PR #176), each stopped after 30 minutes (#180, PR #183) |
| Phase 3: #156 weight and height | Live since 0.3.0 |
| Phase 3: #157 outings, #158 time outside | Live since 0.3.0 |
| #189 late content moving controls, #199 typed text in Settings | Merged (PR #195, #204) and deployed. #208 (medicine, slow read) in progress; #209 holds the small rest |
| #193 parents' trial of 0.3.0 | Passed on both phones; released |
| #21, #42, #44, #46, #52, #76 | Phase 2 |
| #50, #55 | Phase 3 |
| #177 leaving Settings drops typed text, #196 new place shown twice | Merged (PR #198) and deployed |
| #202 import overwrites a correction | Merged (PR #210) and deployed |

## Blocked / needs the product owner

- A new USB drive for the backups (P-06). The first one was damaged; nothing was written to it.
- #77: the remaining iPhone and Android device checks.

## Questions for the PO on return

Numbers are rows in `docs/decision-log.md`.

**Needs an answer (blocking or soon):**
1. ~~Commit and push~~ **Answered 2026-12-09: yes.** Committed and pushed; draft PR #17 (63).
2. ~~iPhone model~~ **Answered 2026-12-09: iPhone 15, current iOS (76).**
3. ~~Pages origin~~ **Answered 2026-12-09: yes, rule adopted (81).**
4. ~~Turn on Pages~~ **Done by the PO 2026-12-09.** ~~WebKit download~~ **Answered 2026-12-09: installed (71).**

**Please confirm (already applied):**
5. **Approved by the PO 2026-12-09 (86).** Process: verifier re-checks folded into the next run (29); no separate architect pass for #2 and #3 (33, 42); #4 architect run in parallel with a verifier (49).
6. **Approved by the PO 2026-12-09 (86).** Storage persistence: opening never blocks; 1 s timeout; the shell doesn't wait at all (30, 31, 38, 53).
7. **Approved by the PO 2026-12-09 (86).** Data shape: unknown keys silently dropped (32); `overlapsDay` built as designed (39).
8. **Approved by the PO 2026-12-09 (86).** Time details (weeks start Monday for display, 82): `listByDay(day, homeZone)`, Sunday = 0, a plain space before AM/PM, GMT-offset fallback (36); `npm run test:tz` (35).
9. **Approved by the PO 2026-12-09 (86).** Privacy checks: bundle scan treats scheme-only fragments as leaks (45); deploy exactly the scanned build (46); exact allow-list for library doc links, first 2 from Dexie (50); hard-delete scan scoped to `src/db` and `src/repo` (60).
10. **Approved by the PO 2026-12-09 (86).** CI: Node 26 pinned, actions on current majors (44); `configure-pages` dropped (47).
11. ~~#4 design~~ **PO deferred to PM (83).** ADRs 0012–0018: no UI framework, hand-written service worker, updates only at cold start or "Reload", 100 kB gzip budget (52, 55).

## Needs the PO on return (second away period, from ~20:45 UTC 2026-12-09)

1. ~~Entry-logging design questions~~ **Answered 2026-12-09 (99–102).** (decision 92; details in `docs/design/entry-logging-ui.md` §12). Safe readings are applied, so nothing is blocked:
   - Q1 "2 taps": starting a timer is the log; Repeat last bottle is 2 taps, a new bottle amount is 3. OK?
   - Q2 one-tap past times: chips for 5, 15, 30, 60 min ago. Right offsets?
   - Q3 night put-down rating: asked once right after night sleep starts (Skip allowed), not again at Stop. OK, or also ask at Stop if skipped?
   - Q4 typed places are saved to your places list (not one-off). OK?
   - Q5 the temporary default place can't be removed until the default is cleared. OK?
   - Q7 quick-log buttons save immediately (no separate Save), unlike the wireframe. OK?
   - (Q6 is a Phase 2 note, no answer needed.)
4. **Before solids ship (backup gate, decision 122):** after export/import (#12) is live, export a JSON backup on your phone, save it under On My iPhone (not iCloud Drive, Mail or AirDrop), and tell me it's done. Solids won't merge until then, because they bring the first data upgrade. Also confirm the phone runs a build with the #38 guard (cold start after deploy; decisions 136, 142).