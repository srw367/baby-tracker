# Traceability

Requirement → test. Full matrix with methods and levels: `docs/vv-plan.md`.

A test name containing `%s`, `%j` or `%i` is a parameterised (`test.each`) test; each row stands for all its cases.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.1 a record already at the current version passes through unchanged | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.2 a v1 record (every table) migrates to the current version with all v1 fields intact | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.2 the runner does not mutate its input record | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.3 a record from a newer version than the app is refused | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.3 a record from version 0 (before the first release) is refused | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.4 a migration file exists for every step 2..SCHEMA_VERSION and the runner module exists | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.2 every table keeps the same record ids and counts (7 entries, 2 places, 2 settings) | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.2 every record is carried over field for field (v1 -> current) | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.2 every record now carries schemaVersion = SCHEMA_VERSION | passing |
| D-05 | 1 | `tests/unit/db/migrations.test.ts` | D-05 / N-07.2 the tombstone is still deleted and still hidden from normal reads | passing |
| D-07 | 1 | `tests/unit/db/migrations.test.ts` | D-07 / N-07.2 the running timer is still found by listRunning() | passing |
| D-07 | 1 | `tests/unit/db/migrations.test.ts` | D-07 / N-07.2 the running timer can still be stopped after migration | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.2 indexed queries still work on migrated data: latestByKind(feed) is the bottle | passing |
| F-09 | 1 | `tests/unit/db/migrations.test.ts` | F-09.2 / N-07.2 the existing deviceId is kept (not regenerated) | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.2 seeding does not overwrite existing seed-type records: homeZone stays America/Chicago, Home keeps its createdAt | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.2 unrelated deviceMeta from v1 (units) is kept | passing |
| N-07 | 1 | `tests/unit/db/migrations.test.ts` | N-07.2 the temporary default location survives migration and is still applied to new entries | passing |
| N-07 | 1 | `tests/unit/db/schema.test.ts` | N-07.1 SCHEMA_VERSION is a positive integer | passing |
| N-07 | 1 | `tests/unit/db/schema.test.ts` | N-07.1 a freshly opened db is at the Dexie version equal to SCHEMA_VERSION | passing |
| N-07 | 1 | `tests/unit/db/schema.test.ts` | N-07.1 after a restart the db is still at SCHEMA_VERSION | passing |
| N-07 | 1 | `tests/unit/db/schema.test.ts` | N-07.1 every record written by the app carries schemaVersion = SCHEMA_VERSION | passing |
| N-07 | 1 | `tests/unit/db/schema.test.ts` | N-07 the four tables exist | passing |
| N-07 | 1 | `tests/unit/db/schema.test.ts` | N-07 entries is keyed by id with indexes start, [kind+start], running and dirty | passing |
| N-07 | 1 | `tests/unit/db/schema.test.ts` | N-07 places and sharedSettings are indexed by dirty; keys are id and key; deviceMeta is keyed by key | passing |
| F-09 | 1 | `tests/unit/db/schema.test.ts` | F-09.2 first open creates a deviceId (lowercase UUID v4) in deviceMeta | passing |
| F-16 | 1 | `tests/unit/db/schema.test.ts` | F-16.3 first open seeds place 'home' named Home | passing |
| D-11 | 1 | `tests/unit/db/schema.test.ts` | D-11.4 first open seeds sharedSettings homeZone = America/New_York | passing |
| D-07 | 1 | `tests/unit/db/schema.test.ts` | D-07 seeding is idempotent: reopening keeps one deviceId, one home place, one homeZone | passing |
| D-07 | 1 | `tests/unit/db/schema.test.ts` | D-07 two databases on separate factories get different deviceIds | passing |
| D-06 | 1 | `tests/unit/db/schema.test.ts` | D-06 deviceMeta records are device-local: no dirty or localSeq fields | passing |
| F-01 | 1 | `tests/unit/domain/time-rules.test.ts` | F-01.6 durationMs is entry end minus start and includes the pause: 25 min | passing |
| F-01 | 1 | `tests/unit/domain/time-rules.test.ts` | F-01.6 feedingMs sums the segments and excludes the pause: 22 min | passing |
| F-01 | 1 | `tests/unit/domain/time-rules.test.ts` | F-01.6 sideMs left is 12 min and right is 10 min | passing |
| F-01 | 1 | `tests/unit/domain/time-rules.test.ts` | F-01.6 segmentMs of a closed segment is end minus start, whatever now is | passing |
| F-01 | 1 | `tests/unit/domain/time-rules.test.ts` | F-01.6 currentSide of a stopped feed is null | passing |
| F-01 | 1 | `tests/unit/domain/time-rules.test.ts` | F-01.6 two segments on the same side add up: left 5 + 10 = 15 min | passing |
| F-01 | 1 | `tests/unit/domain/time-rules.test.ts` | F-01.6 with an open segment its time runs to now | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 segment durations are plain UTC subtraction across a zone change: left NY->CHI 10 min, right CHI 15 min | passing |
| F-04 | 1 | `tests/unit/domain/time-rules.test.ts` | F-04.2 a running sleep started 10 min before now has elapsed exactly 600,000 ms | passing |
| F-04 | 1 | `tests/unit/domain/time-rules.test.ts` | F-04.2 the elapsed time follows now (+5 min) | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 a stopped sleep 7:00-9:00 PM has duration 7,200,000 ms regardless of now | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 duration is pure UTC subtraction when the two ends are in different zones | passing |
| F-03 | 1 | `tests/unit/domain/time-rules.test.ts` | F-03 a diaper is a point: effectiveEnd = start, duration 0 | passing |
| F-01 | 1 | `tests/unit/domain/time-rules.test.ts` | F-01 a bottle without an end is a point; with an end its duration is end minus start | passing |
| D-03 | 1 | `tests/unit/domain/validate.test.ts` | D-03 a valid %s has no issues | passing |
| D-03 | 1 | `tests/unit/domain/validate.test.ts` | D-03 id must be a lowercase UUID v4 (%s rejected) | passing |
| D-03 | 1 | `tests/unit/domain/validate.test.ts` | D-03 createdBy must be a UUID | passing |
| D-03 | 1 | `tests/unit/domain/validate.test.ts` | D-03 updatedAt before createdAt is rejected | passing |
| D-03 | 1 | `tests/unit/domain/validate.test.ts` | D-03 createdAt in seconds instead of ms (before 2020) is rejected | passing |
| D-04 | 1 | `tests/unit/domain/validate.test.ts` | D-04 rev %j is rejected (null or a positive integer only) | passing |
| D-04 | 1 | `tests/unit/domain/validate.test.ts` | D-04 rev %j is accepted | passing |
| D-05 | 1 | `tests/unit/domain/validate.test.ts` | D-05 deleted %j is rejected (0 or 1 only) | passing |
| D-05 | 1 | `tests/unit/domain/validate.test.ts` | D-05 a tombstone (deleted = 1) is a valid entry | passing |
| N-07 | 1 | `tests/unit/domain/validate.test.ts` | N-07 schemaVersion must equal the current SCHEMA_VERSION | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01 unknown kinds (including Phase 3 kinds) are rejected | passing |
| F-06 | 1 | `tests/unit/domain/validate.test.ts` | F-06 start in seconds instead of ms (before 2020) is rejected | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 start %j (not a safe integer) is rejected | passing |
| F-06 | 1 | `tests/unit/domain/validate.test.ts` | F-06.3 start exactly 5 min ahead is accepted in user mode | passing |
| F-06 | 1 | `tests/unit/domain/validate.test.ts` | F-06.3 start 5 min + 1 ms ahead is rejected in user mode | passing |
| F-06 | 1 | `tests/unit/domain/validate.test.ts` | F-06.3 start 1 h ahead is accepted in import mode | passing |
| F-06 | 1 | `tests/unit/domain/validate.test.ts` | F-06.3 end more than 5 min ahead is rejected in user mode, accepted in import mode | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 startZone %j is rejected | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 endZone is required when end is set | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 endZone must be null when end is null | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 an invalid endZone is rejected | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 each end can carry a different valid zone (travel) | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 end before start is rejected | passing |
| F-02 | 1 | `tests/unit/domain/validate.test.ts` | F-02.1 a stopped sleep needs an end | passing |
| F-02 | 1 | `tests/unit/domain/validate.test.ts` | F-02.1 nap and night both validate | passing |
| F-02 | 1 | `tests/unit/domain/validate.test.ts` | F-02 an unknown sleep type is rejected | passing |
| F-02 | 1 | `tests/unit/domain/validate.test.ts` | F-02.2 an interval of exactly 24 h is accepted | passing |
| F-02 | 1 | `tests/unit/domain/validate.test.ts` | F-02.2 an interval of 24 h + 1 ms is rejected | passing |
| F-04 | 1 | `tests/unit/domain/validate.test.ts` | F-04 a running sleep must have end null | passing |
| F-04 | 1 | `tests/unit/domain/validate.test.ts` | F-04 a running sleep with end null validates | passing |
| F-03 | 1 | `tests/unit/domain/validate.test.ts` | F-03.1 diaper type %s validates | passing |
| F-03 | 1 | `tests/unit/domain/validate.test.ts` | F-03 an unknown diaper type is rejected | passing |
| F-03 | 1 | `tests/unit/domain/validate.test.ts` | F-03.1 a diaper with an end is rejected | passing |
| F-03 | 1 | `tests/unit/domain/validate.test.ts` | F-03.1 / F-04.5 a diaper with running = 1 is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.2 bottle amount %j is accepted | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.2 bottle amount %s is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01 milk %s validates | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01 an unknown milk type is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01 a bottle amount is required | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01 a bottle may carry an end (optional) with its zone | passing |
| F-04 | 1 | `tests/unit/domain/validate.test.ts` | F-04.5 a bottle feed with running = 1 is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.3 method solids is rejected in Phase 1 | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 a valid stopped feed (with a gap between segments) is accepted | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 segments that touch (end = next start) are accepted | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 two segments in a row on the same side are accepted | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 exactly 20 segments are accepted | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 21 segments are rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 no segments is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 a side other than left or right is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 a segment with end before start is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 segments out of order are rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 overlapping segments are rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 an open segment that is not the last is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 an open last segment on a stopped entry is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 a closed last segment on a running entry is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 a stopped breast feed without an entry end is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 entry start that differs from the first segment is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 entry end that differs from the last segment is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 entry startZone that differs from the first segment is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 entry endZone that differs from the last segment is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 a running feed with a closed segment then an open one is accepted | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 a running feed must have entry end null | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 a segment endpoint with an invalid zone is rejected | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 a closed segment with endZone null is rejected | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 segment zones may differ between segments and endpoints (travel mid-feed) | passing |
| F-06 | 1 | `tests/unit/domain/validate.test.ts` | F-06 a segment start before 2020 is rejected | passing |
| F-06 | 1 | `tests/unit/domain/validate.test.ts` | F-06 a segment end more than 5 min in the future is rejected in user mode only | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01 / F-02.2 a whole feed longer than 24 h is rejected | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01 a breast feed with an unknown method is rejected | passing |
| F-08 | 1 | `tests/unit/domain/validate.test.ts` | F-08.1 a comment of exactly 1000 chars is accepted, 1001 is rejected | passing |
| F-08 | 1 | `tests/unit/domain/validate.test.ts` | F-08.1 a non-string comment is rejected | passing |
| F-08 | 1 | `tests/unit/domain/validate.test.ts` | F-08.1 a comment validates on a %s entry | passing |
| F-16 | 1 | `tests/unit/domain/validate.test.ts` | F-16 location with the Home place id validates | passing |
| F-16 | 1 | `tests/unit/domain/validate.test.ts` | F-16.2 a saved place (uuid) and a typed place (null id) both validate | passing |
| F-16 | 1 | `tests/unit/domain/validate.test.ts` | F-16 a location name of 80 chars is accepted, 81 is rejected | passing |
| F-16 | 1 | `tests/unit/domain/validate.test.ts` | F-16 an empty or blank location name %j is rejected | passing |
| F-16 | 1 | `tests/unit/domain/validate.test.ts` | F-16 a placeId that is neither home, a uuid nor null is rejected | passing |
| F-15 | 1 | `tests/unit/domain/validate.test.ts` | F-15.1 rating %j validates on nap and night | passing |
| F-15 | 1 | `tests/unit/domain/validate.test.ts` | F-15.1 rating %j is rejected | passing |
| F-15 | 1 | `tests/unit/domain/validate.test.ts` | F-15.2 a running sleep may carry a rating | passing |
| F-17 | 1 | `tests/unit/domain/validate.test.ts` | F-17.1 settleMinutes %j validates | passing |
| F-17 | 1 | `tests/unit/domain/validate.test.ts` | F-17.1 settleMinutes %j is rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.1 two segments save as ONE entry with start 9:00 PM and end 9:25 PM derived from the segments | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.1 omitted segment zones become zone() (and so do the derived entry zones) | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.1 / D-10 explicit segment zones are kept; entry zones mirror the first start and last end | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.1 the stored feed has the derived values from the design example: duration 25, feeding 22, left 12, right 10 min | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.1 a single-side feed (one segment) saves too, and survives a restart | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.1 a gap between segments and two segments in a row on the same side are accepted | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.1 a feed with a comment and a typed location keeps them | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 start passed to create for a breast feed is rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 end passed to create for a breast feed is rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 no segments is rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 more than 20 segments is rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 exactly 20 segments is accepted | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 a side other than left or right is rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 a segment with end before start is rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 segments out of order are rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 overlapping segments are rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 an open segment (end null) is rejected: create always makes a stopped entry | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 an open segment that is not the last is rejected | passing |
| F-06 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-06.3 a segment more than 5 min in the future is rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 a whole feed longer than 24 h is rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.7 update replaces the segments and re-derives entry start/end; zones of unchanged segments are kept | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.7 the update persists after a restart | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.7 an invalid start or end in the patch of a stopped breast feed is rejected and nothing is written (reworded for ADR 0042; valid edits are F-07.21) | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.7 patching details of a running feed is rejected; location and comment can still be patched | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.7 an invalid replacement (overlap) is a ValidationError and changes nothing | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.7 a stopped breast feed may be changed to a bottle feed (new details validated whole) | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.7 a bottle feed may be changed to a breast feed; entry times come from the new segments | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.7 startBreastFeed(left) saves a running feed with one open left segment starting at now() in zone() | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.7 startBreastFeed(right) opens a right segment | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.7 the running feed shows in listRunning and as latestByKind(feed) | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.7 startBreastFeed takes a location and comment | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.8 switchSide closes the open segment at now() with endZone = zone() and opens a right segment at the same instant | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.8 switching again opens left; the entry stays one entry and stays running | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.8 switchSide(id, at) closes and opens at the given instant, not now() | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.8 the result carries the updated entry (running, two segments) | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.9 start, switch, restart, +5 min: still running on the right; per-side times exact to the ms | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.9 stopTimer then closes the open segment and the entry with the same end and zone | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.9 stopping with no switch closes the single open segment | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.9 stopTimer(id, at) closes the open segment and the entry at the given instant | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.9 stopping a feed older than 24 h without a corrected end is a ValidationError and it keeps running | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.10 switchSide on a stopped feed is a ConflictError | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.10 switchSide on a deleted running feed is a ConflictError | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.10 switchSide on a bottle feed is a ConflictError | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.10 switchSide on a running sleep is a ConflictError | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.10 switchSide on an unknown id is a NotFoundError | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.10 switchSide with `at` before the open segment's start is a ValidationError and changes nothing | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.10 switchSide with `at` more than 5 min in the future is a ValidationError | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 switching past 20 segments is a ValidationError (the 20th segment is allowed, the 21st is not) | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.10 a rejected switch leaves the feed running on the same side and a later switch still works | passing |
| D-10 | 1 | `tests/unit/repo/breast-feed.test.ts` | D-10.2 left 02:00Z-02:10Z (New York -> Chicago), right 02:10Z-02:25Z (Chicago): zones, side times, duration | passing |
| D-10 | 1 | `tests/unit/repo/breast-feed.test.ts` | D-10 the zone is read fresh at every step: start NY, switch KOLKATA, stop CHI | passing |
| D-06 | 1 | `tests/unit/repo/breast-feed.test.ts` | D-06.1 start = localSeq 1, each switch +1, stop +1; always dirty, rev stays null | passing |
| D-05 | 1 | `tests/unit/repo/breast-feed.test.ts` | D-05 a running feed that is soft-deleted no longer counts as running, and a new feed timer may start | passing |
| D-03 | 1 | `tests/unit/repo/breast-feed.test.ts` | D-03 a breast-feed timer has a UUID id from uuid(), createdBy = deviceId, createdAt = updatedAt = now() | passing |
| D-03 | 1 | `tests/unit/repo/entries.test.ts` | D-03.1 create assigns the id issued by the injected uuid() | passing |
| D-03 | 1 | `tests/unit/repo/entries.test.ts` | D-03.1 with real crypto.randomUUID() ids, 1,000 creates give 1,000 distinct lowercase v4 ids | passing |
| D-03 | 1 | `tests/unit/repo/entries.test.ts` | D-03.2 create sets createdBy = deviceId, createdAt = updatedAt = now(), rev null, deleted 0, schemaVersion | passing |
| D-03 | 1 | `tests/unit/repo/entries.test.ts` | D-03.3 update sets updatedAt to the new now() and leaves createdAt, createdBy, id, rev unchanged | passing |
| D-03 | 1 | `tests/unit/repo/entries.test.ts` | D-03.3 patching %s is rejected and nothing changes | passing |
| D-03 | 1 | `tests/unit/repo/entries.test.ts` | D-03 get returns undefined for an unknown id; update, softDelete and restore throw NotFoundError | passing |
| D-01 | 1 | `tests/unit/repo/entries.test.ts` | D-01.1 after create resolves, a new db instance on the same factory returns the entry | passing |
| D-01 | 1 | `tests/unit/repo/entries.test.ts` | D-01.1 every kind survives a restart exactly as saved | passing |
| D-07 | 1 | `tests/unit/repo/entries.test.ts` | D-07.1 entries with dirty = 1 are still dirty after a restart and countPending is unchanged | passing |
| D-07 | 1 | `tests/unit/repo/entries.test.ts` | D-07.2 a running timer is still returned by listRunning() after a restart | passing |
| D-01 | 1 | `tests/unit/repo/entries.test.ts` | D-01 a rejected write leaves nothing behind, even after a restart | passing |
| D-05 | 1 | `tests/unit/repo/entries.test.ts` | D-05.1 softDelete keeps the record with deleted = 1, dirty = 1, bumped updatedAt; table count unchanged | passing |
| D-05 | 1 | `tests/unit/repo/entries.test.ts` | D-05.1 softDelete leaves every other field as it was | passing |
| D-05 | 1 | `tests/unit/repo/entries.test.ts` | D-05.2 get hides a deleted entry by default and returns it with includeDeleted | passing |
| D-05 | 1 | `tests/unit/repo/entries.test.ts` | D-05.2 / F-05.2 latestByKind skips a deleted latest entry in favour of the previous one | passing |
| D-05 | 1 | `tests/unit/repo/entries.test.ts` | D-05.2 listRunning excludes a deleted running timer, and a new timer of that kind may then start | passing |
| D-05 | 1 | `tests/unit/repo/entries.test.ts` | D-05.3 update on a deleted entry is rejected | passing |
| D-05 | 1 | `tests/unit/repo/entries.test.ts` | D-05 restore turns a tombstone back into a visible entry (dirty, updatedAt bumped) | passing |
| D-05 | 1 | `tests/unit/repo/entries.test.ts` | D-05 deleted entries survive a restart as tombstones | passing |
| D-05 | 1 | `tests/unit/repo/entries.test.ts` | D-05.4 the repository has no hard-delete operation | passing |
| D-04 | 1 | `tests/unit/repo/entries.test.ts` | D-04.1 no Phase 1 write changes rev (create, update, softDelete, restore, start, stop) | passing |
| D-04 | 1 | `tests/unit/repo/entries.test.ts` | D-04 / ADR 0009 dirty and localSeq are local-only: not part of the returned entry | passing |
| D-06 | 1 | `tests/unit/repo/entries.test.ts` | D-06.1 create gives dirty = 1, localSeq = 1; each later write adds 1 (update, delete, restore) | passing |
| D-06 | 1 | `tests/unit/repo/entries.test.ts` | D-06.1 a timer start is localSeq 1 and stop is localSeq 2, both dirty | passing |
| D-06 | 1 | `tests/unit/repo/entries.test.ts` | D-06.1 a write on a record that was synced (dirty 0) sets dirty back to 1 and still adds 1 to localSeq | passing |
| D-06 | 1 | `tests/unit/repo/entries.test.ts` | D-06.1 a rejected write does not change dirty or localSeq | passing |
| D-06 | 1 | `tests/unit/repo/entries.test.ts` | D-06.2 countPending equals the dirty records across entries, places and shared settings | passing |
| D-06 | 1 | `tests/unit/repo/entries.test.ts` | D-06.2 a new entry adds 1 to countPending, editing it again adds nothing, a new place adds 1 | passing |
| D-06 | 1 | `tests/unit/repo/entries.test.ts` | D-06.2 a record with dirty = 0 is not pending | passing |
| D-10 | 1 | `tests/unit/repo/entries.test.ts` | D-10 a point entry stores start as the given UTC ms and startZone = zone(); endZone is null | passing |
| D-10 | 1 | `tests/unit/repo/entries.test.ts` | D-10 an interval stores both ends in UTC ms with startZone = endZone = zone() when written together | passing |
| D-10 | 1 | `tests/unit/repo/entries.test.ts` | D-10 zone() is read fresh at each write: a create after the phone changes zone stores the new zone | passing |
| D-10 | 1 | `tests/unit/repo/entries.test.ts` | D-10 editing a time keeps that endpoint zone (start and end stay in New York after the phone moved to Chicago) | passing |
| D-10 | 1 | `tests/unit/repo/entries.test.ts` | D-10 adding an end to a bottle feed takes endZone = startZone, not the current zone() | passing |
| D-10 | 1 | `tests/unit/repo/entries.test.ts` | D-10 a bottle feed created with an end stores endZone = zone() | passing |
| D-10 | 1 | `tests/unit/repo/entries.test.ts` | D-10 a time with a non-integer ms value is rejected (UTC ms must be a safe integer) | passing |
| F-06 | 1 | `tests/unit/repo/entries.test.ts` | F-06.1 create without start stores now() | passing |
| F-06 | 1 | `tests/unit/repo/entries.test.ts` | F-06.2 an entry 3 h in the past saves with exactly that start | passing |
| F-06 | 1 | `tests/unit/repo/entries.test.ts` | F-06.3 start more than 5 min in the future is rejected and nothing is written | passing |
| F-06 | 1 | `tests/unit/repo/entries.test.ts` | F-06.3 start exactly 5 min in the future is accepted | passing |
| F-01 | 1 | `tests/unit/repo/entries.test.ts` | F-01.2 bottle %j %s saves exactly as entered (no unit conversion) | passing |
| F-01 | 1 | `tests/unit/repo/entries.test.ts` | F-01.2 a bottle feed is a point entry: end null, endZone null, running 0 | passing |
| F-01 | 1 | `tests/unit/repo/entries.test.ts` | F-01.2 a bottle amount that is %s is rejected with ValidationError and not written | passing |
| F-01 | 1 | `tests/unit/repo/entries.test.ts` | F-01.2 the amount is required for a bottle feed | passing |
| F-01 | 1 | `tests/unit/repo/entries.test.ts` | F-01.3 method solids is rejected | passing |
| F-01 | 1 | `tests/unit/repo/entries.test.ts` | F-01.3 unknown kinds (a Phase 3 kind) are rejected | passing |
| F-04 | 1 | `tests/unit/repo/entries.test.ts` | F-04.5 create never produces a running bottle feed or diaper | passing |
| F-02 | 1 | `tests/unit/repo/entries.test.ts` | F-02.1 a %s sleep saves with start, end and type | passing |
| F-02 | 1 | `tests/unit/repo/entries.test.ts` | F-02.1 a sleep created without an end is rejected (create makes a stopped entry) | passing |
| F-02 | 1 | `tests/unit/repo/entries.test.ts` | F-02.2 an interval longer than 24 h is rejected; exactly 24 h is accepted | passing |
| F-02 | 1 | `tests/unit/repo/entries.test.ts` | F-02 an end before the start is rejected | passing |
| F-03 | 1 | `tests/unit/repo/entries.test.ts` | F-03.1 a %s diaper saves as a point entry | passing |
| F-03 | 1 | `tests/unit/repo/entries.test.ts` | F-03.1 a diaper with an end is rejected | passing |
| F-03 | 1 | `tests/unit/repo/entries.test.ts` | F-03 an unknown diaper type is rejected | passing |
| F-07 | 1 | `tests/unit/repo/entries.test.ts` | F-07.1 update of start, end, location, comment and details persists after a restart | passing |
| F-07 | 1 | `tests/unit/repo/entries.test.ts` | F-07.2 details for the wrong kind are rejected (sleep details on a diaper, diaper details on a sleep) | passing |
| F-07 | 1 | `tests/unit/repo/entries.test.ts` | F-07 an update that fails validation changes nothing | passing |
| F-07 | 1 | `tests/unit/repo/entries.test.ts` | F-07 end cannot be set on a running entry through update (use stopTimer) | passing |
| F-08 | 1 | `tests/unit/repo/entries.test.ts` | F-08.1 a comment saves on a %s entry | passing |
| F-08 | 1 | `tests/unit/repo/entries.test.ts` | F-08.1 the default comment is '' | passing |
| F-08 | 1 | `tests/unit/repo/entries.test.ts` | F-08.1 a comment is trimmed | passing |
| F-08 | 1 | `tests/unit/repo/entries.test.ts` | F-08.1 1000 chars are accepted and 1001 are rejected | passing |
| F-09 | 1 | `tests/unit/repo/entries.test.ts` | F-09.1 createdBy equals the device deviceId on every kind and after a restart | passing |
| F-09 | 1 | `tests/unit/repo/entries.test.ts` | F-09.1 two phones (separate databases) stamp their own, different, createdBy | passing |
| F-09 | 1 | `tests/unit/repo/entries.test.ts` | F-09.1 update does not change who created the entry | passing |
| F-15 | 1 | `tests/unit/repo/entries.test.ts` | F-15.1 rating %i saves on a nap and on a night sleep | passing |
| F-15 | 1 | `tests/unit/repo/entries.test.ts` | F-15.1 rating %j is rejected and nothing is written | passing |
| F-15 | 1 | `tests/unit/repo/entries.test.ts` | F-15.1 a null rating (not rated) saves for both types | passing |
| F-15 | 1 | `tests/unit/repo/entries.test.ts` | F-15.2 the rating can be set by update on a running sleep and changed after it ends | passing |
| F-15 | 1 | `tests/unit/repo/entries.test.ts` | F-15.2 an invalid rating given to update on a running sleep is rejected | passing |
| F-16 | 1 | `tests/unit/repo/entries.test.ts` | F-16.1 with no temporary default a new %s entry saves { placeId: home, name: Home } | passing |
| F-16 | 1 | `tests/unit/repo/entries.test.ts` | F-16.1 a timer started with no location also defaults to Home | passing |
| F-16 | 1 | `tests/unit/repo/entries.test.ts` | F-16.2 a saved place and a typed place (placeId null) both store their names | passing |
| F-16 | 1 | `tests/unit/repo/entries.test.ts` | F-16 a location name is trimmed; blank, over 80 chars, or a bad placeId is rejected | passing |
| F-16 | 1 | `tests/unit/repo/entries.test.ts` | F-16 the location of an entry can be changed by update (persists) | passing |
| F-17 | 1 | `tests/unit/repo/entries.test.ts` | F-17.1 a sleep saves with settleMinutes as whole minutes, and without it (null) | passing |
| F-17 | 1 | `tests/unit/repo/entries.test.ts` | F-17.1 settleMinutes %i is accepted | passing |
| F-17 | 1 | `tests/unit/repo/entries.test.ts` | F-17.1 settleMinutes %j is rejected and nothing is written | passing |
| F-05 | 1 | `tests/unit/repo/entries.test.ts` | F-05 latestByKind returns the newest start of that kind, not the newest write | passing |
| F-05 | 1 | `tests/unit/repo/entries.test.ts` | F-05 latestByKind of a kind with no entries is undefined | passing |
| F-09 | 1 | `tests/unit/repo/settings.test.ts` | F-09.2 deviceId is a lowercase UUID v4 stored in deviceMeta and returned by getDeviceId() | passing |
| F-09 | 1 | `tests/unit/repo/settings.test.ts` | F-09.2 deviceId is created once and is the same after a restart (twice) | passing |
| F-09 | 1 | `tests/unit/repo/settings.test.ts` | F-09.1 getParentName is null until a name is set | passing |
| F-09 | 1 | `tests/unit/repo/settings.test.ts` | F-09.1 getParentName(createdBy) returns the name set for that device, also for another phone id, and after a restart | passing |
| F-09 | 1 | `tests/unit/repo/settings.test.ts` | F-09.1 the name is stored as a shared setting keyed parentName:<deviceId>; setting it again overwrites | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.3 place 'home' named Home exists after first open (seeded), is listed first, and is not deleted | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.3 Home is seeded once: still a single Home place after restarts | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.3 removePlace(home) is rejected and Home stays listed and undeleted | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.2 addPlace creates a place with a uuid() id, trimmed name, createdBy, rev null, dirty 1, localSeq 1 | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.2 listPlaces has Home first, then the added places; they survive a restart | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.2 addPlace with a %s name is rejected and nothing is written | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.2 a place name of exactly 80 chars is accepted | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.2 renamePlace changes the name (dirty, localSeq + 1) but old entries keep their name snapshot and placeId | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.2 removePlace is a soft delete: record kept with deleted = 1, hidden from listPlaces, entries keep their location | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.1 with no temporary default, getTempLocation is null and getDefaultLocation is Home | passing |
| F-16 | 1 | `tests/unit/repo/settings.test.ts` | F-16.1 the Home default uses the CURRENT name of place home | passing |
| F-19 | 1 | `tests/unit/repo/settings.test.ts` | F-19.1 after setTempLocation(X), new entries of every kind default to X | passing |
| F-19 | 1 | `tests/unit/repo/settings.test.ts` | F-19.1 a typed (unsaved) temporary location works too | passing |
| F-19 | 1 | `tests/unit/repo/settings.test.ts` | F-19.1 the temporary default stays after a restart and after the clock passes home midnight (2 days later) | passing |
| F-19 | 1 | `tests/unit/repo/settings.test.ts` | F-19.1 an explicit location on the entry beats the temporary default | passing |
| F-19 | 1 | `tests/unit/repo/settings.test.ts` | F-19.1 setting the temporary default does not change entries already logged | passing |
| F-19 | 1 | `tests/unit/repo/settings.test.ts` | F-19.2 after setTempLocation(null), new entries default to Home again | passing |
| F-19 | 1 | `tests/unit/repo/settings.test.ts` | F-19.3 the setting is a sharedSettings record tempLocation with dirty = 1 and the shared-setting shape | passing |
| F-19 | 1 | `tests/unit/repo/settings.test.ts` | F-19.3 clearing keeps the record (a null register value, never a hard delete) | passing |
| F-19 | 1 | `tests/unit/repo/settings.test.ts` | F-19.3 the temporary default is stored in sharedSettings, not in deviceMeta | passing |
| D-11 | 1 | `tests/unit/repo/settings.test.ts` | D-11.4 homeZone is stored in sharedSettings and defaults to America/New_York | passing |
| D-06 | 1 | `tests/unit/repo/settings.test.ts` | D-06.1 setTempLocation (twice), setParentName, addPlace, renamePlace and removePlace | passing |
| D-04 | 1 | `tests/unit/repo/settings.test.ts` | D-04.1 no settings or place write changes rev | passing |
| D-06 | 1 | `tests/unit/repo/settings.test.ts` | D-06.1 a rejected place write does not change dirty or localSeq | passing |
| D-05 | 1 | `tests/unit/repo/settings.test.ts` | D-05 settings and places are never hard-deleted: removing a place keeps its record | passing |
| D-07 | 1 | `tests/unit/repo/settings.test.ts` | D-07 settings survive a restart with their dirty state | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.1 startSleep saves a running entry: running 1, end null, endZone null, startZone = zone(), start = now() | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.1 startSleep takes the zone from zone() at that moment | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.1 startSleep accepts a location and comment (TimerInput) and stores them | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.1 startSleep with an invalid rating is rejected and nothing is written | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.1 a started timer shows in listRunning and latestByKind(sleep) | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.2 after a restart with the clock moved 10 min, elapsed time is exactly 600,000 ms | passing |
| D-07 | 1 | `tests/unit/repo/timers.test.ts` | D-07.2 a timer older than a day is still returned by listRunning after a restart | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.4 / D-07.2 a timer started before a restart can be stopped after it | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.3 a second startSleep while a sleep runs is a ConflictError and writes nothing | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.3 a second startBreastFeed while a feed runs is a ConflictError | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.3 a feed timer may run while a sleep timer runs | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.3 after the running sleep is stopped, a new one may start | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.3 a running sleep blocks a new one even after a restart | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.3 a stopped bottle feed or an earlier completed feed does not block a breast-feed timer | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.4 stopTimer sets end = now(), endZone = zone(), running = 0 and keeps the start, details and comment | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.4 stopTimer with an explicit time stores that time as end (corrected end) | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.4 stopping a non-running entry is a ConflictError | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.4 stopTimer on a diaper or a bottle feed is a ConflictError | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.4 stopTimer on an unknown id is a NotFoundError; on a deleted running timer a ConflictError | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.4 a stopTimer end before the start is a ValidationError and the timer keeps running | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.4 a stopTimer end more than 5 min in the future is a ValidationError | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.4 an instant stop (end = start) is allowed: a zero-length sleep | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.6 stopping a timer older than 24 h without a corrected end is a ValidationError; the timer keeps running | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.6 exactly 24 h old can be stopped | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04.6 the same old timer can be stopped with a corrected end inside 24 h of the start | passing |
| D-10 | 1 | `tests/unit/repo/timers.test.ts` | D-10.1 start in New York, phone moves to Chicago, stop: start 02:00Z/New York, end 04:00Z/Chicago, duration 2 h | passing |
| D-10 | 1 | `tests/unit/repo/timers.test.ts` | D-10.2 the zone change survives a restart between start and stop | passing |
| D-10 | 1 | `tests/unit/repo/timers.test.ts` | D-10.2 across home midnight: start 04:30Z New York, stop 06:30Z Chicago stores both zones; duration 2 h | passing |
| D-10 | 1 | `tests/unit/repo/timers.test.ts` | D-10 stopping in the same zone stores the same zone on both ends | passing |
| D-10 | 1 | `tests/unit/repo/timers.test.ts` | D-10 a corrected end passed to stopTimer still takes its zone from zone() at the moment of the write | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04 stopping a sleep does not touch a running breast feed | passing |
| F-04 | 1 | `tests/unit/repo/timers.test.ts` | F-04 a completed past feed (created with segments) is never reported as running | passing |
| F-01 | 1 | `tests/unit/domain/validate.test.ts` | F-01.5 a middle segment with end before start is rejected (L 0-5, R 10-8, L 12-20) | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 a middle segment with an invalid start zone is rejected | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 a middle segment with an invalid end zone is rejected | passing |
| D-10 | 1 | `tests/unit/domain/validate.test.ts` | D-10 a closed middle segment with endZone null is rejected | passing |
| F-01 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-01.5 a middle segment with end before start is rejected (L 0-5, R 10-8, L 12-20) | passing |
| D-10 | 1 | `tests/unit/repo/breast-feed.test.ts` | D-10 a middle segment with an invalid start zone is rejected | passing |
| D-10 | 1 | `tests/unit/repo/breast-feed.test.ts` | D-10 a middle segment with an invalid end zone is rejected | passing |
| D-10 | 1 | `tests/unit/repo/breast-feed.test.ts` | D-10 a closed middle segment with endZone null is rejected | passing |
| D-07 | 1 | `tests/unit/db/schema.test.ts` | D-07 opening the db calls persist() once and writes no persisted row when it resolves true | passing (changed: `persisted` is no longer written) |
| D-07 | 1 | `tests/unit/db/schema.test.ts` | D-07 persist() is requested and no persisted row is written when it resolves false | passing (changed: `persisted` is no longer written) |
| D-07 | 1 | `tests/unit/db/schema.test.ts` | D-07 openDb resolves and writes no persisted row when storage persistence is not available | passing (changed: `persisted` is no longer written) |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 the data layer has files to scan | passing |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 the narrowed rule flags a synthetic table.delete(id) in a src/repo-like fixture | passing |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 the narrowed rule flags a synthetic bulkDelete and clear | passing |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 the narrowed rule does not flag soft deletes | passing |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 the data-layer path filter covers db/ and repo/ but not sw/ | passing |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 no indexedDB.deleteDatabase or Dexie.delete anywhere in src/ | passing |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 (decision 60) caches.delete( is allowed in src/sw/worker.ts (cache cleanup, not user data) | passing |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 (decision 60) no bracket-notation ['delete'] anywhere in src/ (it would dodge the scan) | passing |
| N-04 | 1 | `tests/unit/db/schema.test.ts` | N-04.7 awaitPersistence:false resolves without waiting for a persist() that never settles | passing |
| N-04 | 1 | `tests/unit/db/schema.test.ts` | N-04.7 default awaitPersistence (true) waits up to persistTimeoutMs, then resolves | passing (changed: `persisted` is no longer written) |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09 no file under src/ contains %s (XMLHttpRequest, WebSocket, sendBeacon, EventSource) | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09 no file under src/ contains an http:// or https:// URL | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 flags a CDN script src | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 flags a fetch to an API | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 flags a protocol-relative //cdn url | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 allows the w3.org SVG and XML namespaces | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 allows localhost | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 returns nothing when there are no URLs | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 reports every external URL, ignoring allowed ones | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 CLI exits 1 when a built file has an external URL | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 CLI exits 0 when no external URLs are present | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 flags ws:// URLs | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 flags wss:// URLs | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 flags a bare IP host | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 flags a host split by string concatenation | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 flags a scheme concatenated with a variable | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 flags a template string with an interpolated host | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 flags a www.w3.org URL that is not the SVG or XLink namespace | passing |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 still allows the exact SVG namespace | passing (regression guard) |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 still allows the exact XLink namespace | passing (regression guard) |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 still allows localhost and 127.0.0.1 | passing (regression guard) |
| P-09 | 3 | `tests/unit/inspection/check-bundle.test.ts` | P-09 CLI exits 1 for a wss:// WebSocket | passing |
| P-02 | 1 | `tests/integration/smoke.spec.ts` | P-02 page loads with a 200 and a title | passing |
| P-02 | 1 | manual (system test) | P-02 plain HTTP refused and a valid certificate on the iPhone, against https://srw367.github.io/baby-tracker/ (vv-plan P-02) | dropped by PO 2026-12-23: covered by other tests |
| P-09 | 3 | `tests/integration/smoke.spec.ts` | P-09 every network request goes to the local preview origin only | passing (CI and local WebKit) |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 offsetMinutes: %s | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 offsetMinutes switches exactly at the 2027 spring-forward instant (New York 07:00Z) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 offsetMinutes switches exactly at the 2027 fall-back instant (New York 06:00Z) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 offsetMinutes switches exactly at the 2026 transitions (07:00Z on 8 March, 06:00Z on 1 November) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 offsetMinutes: Chicago switches an hour after New York (08:00Z), so the zones differ by 2 h for one hour | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 offsetMinutes follows the zone argument, not the host zone (Southern Hemisphere DST end: Sydney 2027-04-03T16:00Z) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 toLocalParts: 2027-01-15T02:00Z in New York is Thursday 14 January 2027, 21:00:00 | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 toLocalParts: the same instant in Chicago is 20:00 on 14 January, in Kolkata 07:30 on 15 January | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 toLocalParts: seconds are returned and milliseconds ignored (02:00:30.999Z -> 21:00:30) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 toLocalParts: local midnight is hour 0, never 24 (2027-01-15T05:00Z in New York) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 toLocalParts: one ms before local midnight is 23:59:59 of the previous day | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 toLocalParts: a new year in UTC is still the old year in New York (2027-01-01T03:00Z -> 2026-12-31 22:00) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 toLocalParts: leap day (2028-02-29T12:00Z in New York is 07:00 on 29 February) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 toLocalParts: across the 2027 spring gap, 06:59Z is 01:59 EST and 07:00Z is 03:00 EDT (02:xx never appears) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 toLocalParts: the repeated hour shows 01:30 twice, at 05:30Z (EDT) and 06:30Z (EST) on 2027-11-07 | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 fromLocal: %s | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 fromLocal: seconds are optional and default to 0; given seconds are kept | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 fromLocal gap: %s | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 fromLocal gap in a zone whose gap is at midnight (Havana 2027-03-14 00:30 does not exist -> 01:30 CDT = 05:30Z) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 fromLocal overlap: %s | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 fromLocal: the second 01:30 (EST) is reachable only as an instant, 06:30Z, one hour after the typed 01:30 | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 fromLocal inverts toLocalParts for every 30-minute local time of a normal day (New York 2027-01-15) | passing |
| D-10 | 1 | `tests/unit/time/zones.test.ts` | D-10 fromLocal inverts toLocalParts on the 2027 spring-forward day for every instant outside the gap (hourly, 24 h from 05:00Z) | passing |
| D-11 | 1 | `tests/unit/time/days.test.ts` | D-11 dayKeyOf: the last ms of 14 January and the first ms of 15 January in New York (05:00Z is local midnight) | passing |
| D-11 | 1 | `tests/unit/time/days.test.ts` | D-11.2 dayKeyOf re-buckets by home zone: 04:30Z on 15 Jan is 14 Jan in both New York (23:30) and Los Angeles (20:30) | passing |
| D-11 | 1 | `tests/unit/time/days.test.ts` | D-11.2 dayKeyOf re-buckets by home zone: 06:30Z on 15 Jan is 15 Jan in New York (01:30) but 14 Jan in Los Angeles (22:30) | passing |
| D-11 | 1 | `tests/unit/time/days.test.ts` | D-11.1 dayKeyOf uses the given home zone, not the host zone: 2027-01-15T19:00Z is 15 Jan in New York (14:00) and 16 Jan in Kolkata (00:30) | passing |
| D-11 | 1 | `tests/unit/time/days.test.ts` | D-11 dayKeyOf is zero-padded YYYY-MM-DD | passing |
| D-11 | 1 | `tests/unit/time/days.test.ts` | D-11 dayKeyOf: year boundary (2027-01-01T04:59:59.999Z is still 31 Dec 2026 in New York) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 dayKeyOf around the 2027 spring-forward day: it starts at 05:00Z and ends at 04:00Z the next day (23 h) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 dayKeyOf around the 2027 fall-back day: it starts at 04:00Z and ends at 05:00Z the next day (25 h) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 dayKeyOf: both 1:30 AM instants of the repeated hour are on 2027-11-07 | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 dayKeyOf in a zone whose spring gap is at midnight (Havana, gap 00:00 -> 01:00 at 05:00Z on 2027-03-14) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 dayBounds: %s | passing |
| D-11 | 1 | `tests/unit/time/days.test.ts` | D-11 dayBounds when 00:00 does not exist (Havana 2027-03-14): the day starts at the first instant after the gap, 05:00Z | passing |
| D-11 | 1 | `tests/unit/time/days.test.ts` | D-11 dayBounds is half-open: the start belongs to the day and the end to the next day | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10.4 days are contiguous with no gap or overlap for every day of 2027 in %s | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10.4 in New York every day of 2027 is 24 h long except 23 h on 14 March and 25 h on 7 November | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10.4 in New York every day of 2026 is 24 h long except 23 h on 8 March and 25 h on 1 November | passing |
| D-11 | 1 | `tests/unit/time/days.test.ts` | D-11 addDays(%s, %i) = %s | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 overlapMs of two partly overlapping ranges is the shared length | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 overlapMs is symmetric | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 overlapMs of disjoint ranges is 0, never negative | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 overlapMs of ranges that only touch (end = start) is 0 | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 overlapMs of a range inside another is the inner length | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 overlapMs of identical ranges is their length | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 overlapMs of a zero-length range is 0 | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 overlapMs of a spring night with the 23 h day 2027-03-14 is 5 h (05:00Z-10:00Z of 03:00Z-10:00Z) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: an interval inside one home day is one part | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: TZ-02 midnight variant 04:30Z-06:30Z is 30 min on 14 Jan and 90 min on 15 Jan | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: the same interval in a Los Angeles home zone does not cross midnight (20:30-22:30 PST on 14 Jan) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: the same interval in a Kolkata home zone is inside 15 Jan (10:00-12:00 IST) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: TZ-04 spring night 03:00Z-10:00Z is 2 h on 13 Mar and 5 h on 14 Mar (sum 7 h) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: TZ-04 fall night 02:00Z-11:00Z is 2 h on 6 Nov and 7 h on 7 Nov (sum 9 h) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: an interval over the whole 23 h day gives three parts: 9 h, 23 h, 6 h (38 h in all) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: an interval that ends exactly at midnight has no empty part on the next day | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: an interval that starts exactly at midnight has no empty part on the previous day | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: %s parts are contiguous, ascending by day, and sum to the whole (%i h) | passing |
| D-10 | 1 | `tests/unit/time/days.test.ts` | D-10 splitByDay: each part equals overlapMs of the interval with that day | passing |
| D-10 | 1 | `tests/unit/time/format.test.ts` | D-10 formatClock: %s | passing |
| D-10 | 1 | `tests/unit/time/format.test.ts` | D-10 formatClock ignores seconds and milliseconds (02:00:59.999Z is still 9:00 PM) | passing |
| D-10 | 1 | `tests/unit/time/format.test.ts` | D-10 formatClock across a DST switch: 06:59Z is 1:59 AM EST, 07:00Z is 3:00 AM EDT on 2027-03-14 | passing |
| D-10 | 1 | `tests/unit/time/format.test.ts` | D-10 formatClock shows the repeated hour twice: 05:30Z and 06:30Z on 2027-11-07 are both 1:30 AM | passing |
| D-10 | 1 | `tests/unit/time/format.test.ts` | D-10 TZ-04 night 10:00 PM to 6:00 AM shows the same wall times on both sides of the switch | passing |
| D-10 | 1 | `tests/unit/time/format.test.ts` | D-10 zoneAbbrev: %s is %s | passing |
| D-10 | 1 | `tests/unit/time/format.test.ts` | D-10 zoneAbbrev follows the instant, not the zone name: New York is EST at 06:59Z and EDT at 07:00Z on 2027-03-14 | passing |
| D-10 | 1 | `tests/unit/time/format.test.ts` | D-10 zoneAbbrev on the fall-back night: the two 1:30 AM instants are EDT (05:30Z) and EST (06:30Z) | passing |
| D-11 | 1 | `tests/unit/time/format.test.ts` | D-11.3 true for Chicago vs New York (offsets -360 vs -300) | passing |
| D-11 | 1 | `tests/unit/time/format.test.ts` | D-11.3 false for Detroit vs New York (same offset all year) | passing |
| D-11 | 1 | `tests/unit/time/format.test.ts` | D-11 false when the entry zone is the home zone | passing |
| D-11 | 1 | `tests/unit/time/format.test.ts` | D-11 true for a far zone: Kolkata (+330) vs New York (-300) | passing |
| D-11 | 1 | `tests/unit/time/format.test.ts` | D-11 TZ-01 shape: a Pacific entry (-480) with an Eastern home (-300) needs its local time | passing |
| D-11 | 1 | `tests/unit/time/format.test.ts` | D-11 compares the offsets AT THAT INSTANT: Phoenix (no DST) vs Los Angeles differs in January (-420 vs -480) but not in July (-420 vs -420) | passing |
| D-11 | 1 | `tests/unit/time/format.test.ts` | D-11 compares the offsets AT THAT INSTANT: UTC vs London is the same in January (0 vs 0) and differs in July (0 vs +60) | passing |
| D-11 | 1 | `tests/unit/time/format.test.ts` | D-11 a zone that matches the home zone by name never needs a second time, even in the DST hour between zones | passing |
| D-11 | 1 | `tests/unit/time/format.test.ts` | D-11 does not depend on the host zone: the answer is the same for the Kolkata home zone with a Kolkata entry | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 step 1: the started timer stores 02:00Z with startZone New York and is running | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 step 2: after the zone change (nothing written) the entry is unchanged and the elapsed time is exactly 1 h | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 step 3: stopping in Chicago stores end 04:00Z with endZone Chicago and keeps startZone New York | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 the duration is exactly 2 h (7,200,000 ms), whatever the zones | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 the duration is exactly 2 h when the phone stops in %s | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 start and end are shown in their own zones: 9:00 PM EST and 10:00 PM CST | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 / D-11 on the home (Eastern) timeline: 9:00 PM to 11:00 PM; only the end also shows its local time (10:00 PM CST) | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 / F-11 the entry is on home day 2027-01-14 and listByDay(2027-01-14) has it; listByDay(2027-01-15) does not | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 / D-07 the zone change and the elapsed time survive an app restart between start and stop | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 midnight variant: duration is 2 h | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 midnight variant: splitByDay gives 30 min on 2027-01-14 and 90 min on 2027-01-15 | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 midnight variant: the entry is listed on both home days | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 midnight variant: start shows 11:30 PM EST, end shows 12:30 AM CST in its own zone and 1:30 AM on the Eastern timeline | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 breast variant: segment zones are New York -> Chicago for left and Chicago for right; entry zones New York and Chicago | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 breast variant: left 10 min, right 15 min, whole feed 25 min | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 breast variant: each segment endpoint is shown in its own zone | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 breast variant: the feed is one entry, on home day 2027-01-14 only | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 point variant: it belongs to home day 2027-01-15, shows 12:30 AM on the Eastern timeline and 11:30 PM CST as its local time | passing |
| D-10 (TZ-02) | 1 | `tests/unit/tz/tz-02.test.ts` | TZ-02 / D-10 point variant: listByDay(2027-01-15) has it and listByDay(2027-01-14) does not | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 duration is %s h of real elapsed time (UTC subtraction) | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 the night shows 10:00 PM to 6:00 AM on the home clock, with the abbreviations switching | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 splitByDay cuts at home midnight into the hand-calculated parts, which sum to the whole night | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 no gap, no overlap: the parts touch exactly and the first/last parts match the night | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 overlapMs with each home day gives the same per-day hours | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 the switch day is %s h long | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 the night is not 8 h: the naive wall-clock difference (22:00 to 06:00) is wrong across the switch | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 every home day of %s starts exactly where the previous one ended | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 the sum of the day lengths of a DST year is exactly 365 x 24 h (the 23 h and 25 h days cancel) | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 for each night, the per-day parts of the night partition it: no instant is counted on two days or on none | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 a night created 10:00 PM to 6:00 AM stores the UTC instants and has a duration of %s h | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / F-11 the night is listed on both home days and on no other | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 a timer started at 10:00 PM and stopped at 6:00 AM has the same duration | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / D-10 a night timer started 10:00 PM EST has elapsed 5 h at 08:00Z (4:00 AM EDT), not 6 h | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / F-11 the running timer is listed on 13 and 14 March while it runs, and not on 15 March | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / F-11.4 two diapers at 1:30 AM EDT and 1:30 AM EST are both on 2027-11-07 and sort by UTC (EDT first) | passing |
| D-10 (TZ-04) | 1 | `tests/unit/tz/tz-04.test.ts` | TZ-04 / F-11.4 both show the same clock face 1:30 AM, told apart by EDT / EST | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.1 an empty day (and a day with no data at all) returns [] | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.1 point entries of the day come back sorted by start (created out of order) | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.1 the day is half-open: its first ms is in, the last ms of the day before is out, the first ms of the next day is out | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.1 equal starts sort by createdAt, then by id | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.1 every kind of entry is listed: diaper, bottle, breast feed and sleep | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.1 the returned entries are the synced shape, equal to get() (no dirty or localSeq) | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.1 the same list comes back after an app restart | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11 / F-11.1 an entry logged in Chicago is placed by the HOME zone: 05:30Z (11:30 PM CST on the 14th) is on 2027-01-15 | passing |
| D-10 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-10 / F-11.1 the 23 h spring-forward day 2027-03-14 ends at 2027-03-15T04:00Z: 03:30Z is in, 04:00Z is out | passing |
| D-10 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-10 / F-11.1 the 25 h fall-back day 2027-11-07 ends at 2027-11-08T05:00Z: 04:30Z (11:30 PM EST on the 7th) is in, 05:00Z (12:00 AM on the 8th) is out | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.2 a sleep from 9 PM to 6 AM (02:00Z-11:00Z on 15 Jan = 9 PM EST on the 14th to 6 AM EST on the 15th) is on both days | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.2 it appears once per day, not twice, and sorts among that day's other entries by its start | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.2 a sleep that ends exactly at midnight (21:00-24:00 EST) is on that day only | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.2 a sleep that starts exactly at midnight (00:00-02:00 EST) is on the new day only | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.2 a zero-length sleep at exactly midnight is a point: on the new day only | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.2 a sleep of exactly 24 h that overlaps the day by 1 ms is found (the widened start range reaches 24 h back) | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.2 a sleep of exactly 24 h that ends exactly when the day starts is not on that day | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.2 a breast feed that crosses midnight (left 11:50-12:00 PM, right 12:05-12:20 AM EST) is one entry on both days | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.2 / D-10 the TZ-04 spring night (22:00 EST to 06:00 EDT) is on 2027-03-13 and 2027-03-14 only | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.3 a sleep timer started two days ago appears today (and on every day in between) | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.3 a running breast-feed timer started last night (9:00 PM EST) shows on both days | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.3 a timer follows the clock past home midnight: not on the next day at 10 PM, on it at 12:30 AM | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.3 a timer that has not reached midnight is not on a future day | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.3 a running timer survives an app restart in the list | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.3 once stopped, the timer is listed by its end, not by now: stopped at 3:00 PM EST on the 13th it leaves the 15th | passing |
| F-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | F-11.3 a running sleep and completed entries sort together by start | passing |
| D-05 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-05.2 a soft-deleted point entry is not listed, and is listed again after restore | passing |
| D-05 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-05.2 a soft-deleted sleep that crosses midnight is hidden on both days | passing |
| D-05 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-05.2 a soft-deleted running timer is hidden on every day | passing |
| D-05 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-05.2 a deleted entry is still in the table (tombstone) while hidden from the list | passing |
| D-05 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-05.2 a deleted entry stays hidden after a restart | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11.4 with no setting written the default home zone America/New_York is used: E1 on the 14th, E2 on the 15th | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11.2 after setHomeZone(Los Angeles) both entries are on the 14th and the 15th is empty | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11.2 after setHomeZone(Kolkata) both entries are on the 15th and the 14th is empty | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11.2 no stored entry changes when the home zone changes (every field, including dirty, localSeq and updatedAt) | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11.2 a sleep from 04:30Z to 06:30Z is on both days in New York, on the 14th only in Los Angeles, on the 15th only in Kolkata | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11.2 changing the zone back restores the original buckets | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11.2 the new home zone is still in force after a restart | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11.2 the phone's own zone does not matter: the phone in Kolkata still lists by the New York home day | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11.2 a running timer is re-bucketed too: started 04:30Z, now 06:30Z; on both days in New York, on the 14th only in Los Angeles | passing |
| D-11 | 1 | `tests/unit/repo/list-by-day.test.ts` | D-11.2 the entries read back from the list have the same stored zones as before the change | passing |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 / P-09 the scan finds source files under src/ | passing |
| N-07 | 1 | `tests/unit/inspection/source-scan.test.ts` | N-07 ADR 0010 no file under src/domain imports 'dexie' | passing |
| D-07 | 1 | `tests/unit/db/schema.test.ts` | D-07 openDb requests persist(), resolves and writes no persisted row when it rejects | passing (changed: `persisted` is no longer written) |
| D-07 | 1 | `tests/unit/db/schema.test.ts` | D-07 openDb requests persist(), still resolves within persistTimeoutMs and writes no persisted row when persist() never resolves | passing (changed: `persisted` is no longer written) |
| D-03 | 1 | `tests/unit/repo/id-and-shape.test.ts` | D-03 D-05 create rejects when uuid() repeats an existing entry id, and the original is unchanged | passing |
| D-03 | 1 | `tests/unit/repo/id-and-shape.test.ts` | D-03 D-05 startSleep rejects when uuid() repeats an existing entry id, and the original is unchanged | passing |
| D-03 | 1 | `tests/unit/repo/id-and-shape.test.ts` | D-03 D-05 addPlace rejects when uuid() repeats an existing place id, and the original is unchanged | passing |
| D-03 | 1 | `tests/unit/repo/id-and-shape.test.ts` | row 32 create diaper drops unknown keys in details and location | passing |
| D-03 | 1 | `tests/unit/repo/id-and-shape.test.ts` | row 32 create sleep drops unknown keys in details | passing |
| D-03 | 1 | `tests/unit/repo/id-and-shape.test.ts` | row 32 create bottle feed drops unknown keys in details and in the amount | passing |
| D-03 | 1 | `tests/unit/repo/id-and-shape.test.ts` | row 32 create breast feed drops unknown keys in details and in each segment | passing |
| D-03 | 1 | `tests/unit/repo/id-and-shape.test.ts` | row 32 update replaces details and location keeping only the designed keys (sleep, bottle, breast) | passing |
| D-03 | 1 | `tests/unit/repo/id-and-shape.test.ts` | row 32 startSleep drops unknown keys in details and location | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 a point entry inside the day overlaps | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 a point entry exactly at the day start overlaps, exactly at the day end does not | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 a point entry before or after the day does not overlap | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 an interval crossing the day start overlaps | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 an interval crossing the day end overlaps | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 an interval ending exactly at the day start is excluded | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 an interval starting exactly at the day end is excluded | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 an interval wholly inside the day overlaps; one spanning the whole day overlaps | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 a running entry uses now as its end: started before the day, now inside, overlaps | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 a running entry that started before the day with now exactly at the day start is excluded | passing |
| D-10 | 1 | `tests/unit/domain/time-rules.test.ts` | D-10 a running entry started after the day end does not overlap; one started in the day still does after now passes the end | passing |

<!-- Issue #4 PWA shell (test-engineer) -->
| N-04 | 1 | `tests/unit/build/precache-manifest.test.ts` | N-04.1 lists index, assets, manifest and icons, sorted | passing |
| N-04 | 1 | `tests/unit/build/precache-manifest.test.ts` | N-04.1 excludes sw.js, source maps and dotfiles | passing |
| N-04 | 1 | `tests/unit/build/precache-manifest.test.ts` | N-04.1 input order does not matter | passing |
| N-04 | 1 | `tests/unit/build/precache-manifest.test.ts` | N-04.2 is 16 hex chars and stable for identical input | passing |
| N-04 | 1 | `tests/unit/build/precache-manifest.test.ts` | N-04.2 changes when one byte changes | passing |
| N-04 | 1 | `tests/unit/build/precache-manifest.test.ts` | N-04.2 changes when a file name changes | passing |
| N-04 | 1 | `tests/unit/build/precache-manifest.test.ts` | N-04.2 ignores excluded files (sw.js does not change the version) | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 apply() posts SKIP_WAITING to the waiting worker | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 reloads on controllerchange after apply() when there was a controller | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 a controllerchange without apply() does not reload | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 first install (no controller at load): no reload on controllerchange, no SKIP_WAITING | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 nothing waiting: apply() posts nothing | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U3 is throttled to once per 30 minutes | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U3 never throws when update() rejects (offline) | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U3 an unsupported browser (no container) is a quiet no-op | passing |
| N-04 | 1 | `tests/unit/sw/routing.test.ts` | N-04.3 sends an in-scope navigation to the shell | passing |
| N-04 | 1 | `tests/unit/sw/routing.test.ts` | N-04.3 a precached path returns its key | passing |
| N-04 | 1 | `tests/unit/sw/routing.test.ts` | N-04.3 the query string is ignored for the key | passing |
| N-04 | 1 | `tests/unit/sw/routing.test.ts` | N-04.3 non-GET passes through, even for a navigation | passing |
| N-04 | 1 | `tests/unit/sw/routing.test.ts` | N-04.3 another origin passes through | passing |
| N-04 | 1 | `tests/unit/sw/routing.test.ts` | N-04.3 same origin outside the scope (another Pages site) passes through, navigation included | passing |
| N-04 | 1 | `tests/unit/sw/routing.test.ts` | N-04.3 a sibling path sharing the scope prefix is not in scope | passing |
| N-04 | 1 | `tests/unit/sw/routing.test.ts` | N-04.3 an unknown path in scope passes through | passing |
| N-04 | 1 | `tests/unit/sw/routing.test.ts` | N-04.4 cacheName prefixes the version and isOwnCache recognises it | passing |
| N-04 | 1 | `tests/unit/sw/routing.test.ts` | N-04.4 a cache from another app is not ours | passing |
| F-04 | 1 | `tests/unit/sw/update-policy.test.ts` | F-04.U1 nothing waiting -> none, in any phase | passing |
| F-04 | 1 | `tests/unit/sw/update-policy.test.ts` | F-04.U1 first install (no controller at load) -> none | passing |
| F-04 | 1 | `tests/unit/sw/update-policy.test.ts` | F-04.U1 cold start with a waiting worker -> apply | passing |
| F-04 | 1 | `tests/unit/sw/update-policy.test.ts` | F-04.U1 cold start right after an auto-apply -> offer (loop guard) | passing |
| F-04 | 1 | `tests/unit/sw/update-policy.test.ts` | F-04.U1 running, main screen, clean, user tapped Reload -> apply | passing |
| F-04 | 1 | `tests/unit/sw/update-policy.test.ts` | F-04.U1 running, main screen, user did not ask -> offer (banner) | passing |
| F-04 | 1 | `tests/unit/sw/update-policy.test.ts` | F-04.U1 running on an entry form -> none, even when the user asked | passing |
| F-04 | 1 | `tests/unit/sw/update-policy.test.ts` | F-04.U1 running, dirty form flag, user asked -> offer, not apply (guard) | passing |
| F-04 | 1 | `tests/unit/sw/update-policy.test.ts` | F-04.U1 while running, no combination without userAsked gives apply (never applied mid-use) | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 scripts/bundle-allowlist.json exists and every entry has url, library and reason | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 the default list (no argument) lets the two Dexie links through | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 a listed URL passes | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 a near-miss, same host but another path, fails | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 a near-miss, another host with the same path, fails | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 a listed URL as a prefix of a longer URL still fails (exact match, not startsWith) | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 a different scheme for a listed URL fails | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 an empty list allows nothing | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 allowed and forbidden URLs in one text: only the forbidden one is reported | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 the allow-list does not weaken the existing namespace rule | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 flags "//"+host | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 flags '//'+host with single quotes and template form | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 flags a split host after a protocol-relative prefix | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.S5 does not flag a JS regex or comment such as // note | passing |
| N-04 | 1 | `tests/unit/inspection/check-bundle.test.ts` | N-04.13 fixture sizes are as intended (hand-checked: ~80 kB under, ~202 kB over) | passing |
| N-04 | 1 | `tests/unit/inspection/check-bundle.test.ts` | N-04.13 passes below the budget and prints the gzip size | passing |
| N-04 | 1 | `tests/unit/inspection/check-bundle.test.ts` | N-04.13 fails above 200 kB gzip of JS | passing |
| N-04 | 1 | `tests/unit/inspection/check-bundle.test.ts` | N-04.13 passes at about 197 kB gzip, under 200 kB | passing (limit 200 kB, decision 437) |
| N-04 | 1 | `tests/unit/inspection/check-bundle.test.ts` | N-04.13 JS and CSS are summed: 105 kB + 105 kB gzip-ish fails although each is under | passing |
| N-04 | 1 | `tests/unit/inspection/check-bundle.test.ts` | N-04.13 source maps and other non-precached files do not count | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09 (decision 57) fetch( appears only in src/sw/worker.ts and src/sync/http.ts | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09 (decision 57) src/sw/worker.ts exists and is the one file of the worker that fetches (same-origin fallback) | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09.S2 no file under src/ contains innerHTML | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09.S2 no file under src/ contains outerHTML | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09.S2 no file under src/ contains insertAdjacentHTML | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09.S2 no file under src/ contains document.write | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09.S2 no file under src/ contains eval( | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09.S2 no file under src/ contains new Function | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09.S3 dexie (and dexie/ subpaths) is imported only from db/, repo/ and ui/live.ts | passing |
| N-04 | 1 | `tests/unit/ui/boot-error.test.ts` | N-04.6 non-Error throws are unknown | passing |
| N-04 | 1 | `tests/unit/ui/boot-error.test.ts` | N-04.6 every kind has a title and a help line, with no stack-trace text | passing |
| N-04 | 1 | `tests/unit/ui/boot-error.test.ts` | N-04.6 no help text offers to delete data (D-07) | passing |
| N-04 | 1 | `tests/unit/ui/boot-error.test.ts` | N-04.6 a promise that never settles rejects as db-timeout at 4000 ms, not before | passing |
| N-04 | 1 | `tests/unit/ui/boot-error.test.ts` | N-04.6 a promise that settles in time passes its value through | passing |
| N-04 | 1 | `tests/unit/ui/boot-error.test.ts` | N-04.6 a rejection in time keeps its own error | passing |
| N-04 | 1 | `tests/unit/ui/boot-error.test.ts` | N-04.6 %s -> %s | passing |
| N-04 | 1 | `tests/unit/ui/home-vm.test.ts` | N-04.5 empty state: four quick-log buttons in Feed, Solids, Sleep, Diaper order and no timers | passing (replaced by N-04.5) |
| F-04 | 1 | `tests/unit/ui/home-vm.test.ts` | F-04 a running sleep started 1 h before now shows 3,600,000 ms elapsed | passing |
| F-04 | 1 | `tests/unit/ui/home-vm.test.ts` | F-04 elapsed grows with now and is never negative (clock behind start) | passing |
| N-04 | 1 | `tests/unit/ui/home-vm.test.ts` | N-04.5 the day is the local calendar day in the zone (2027-01-16 03:00Z is Jan 15 in New York) | passing |
| P-02 | 1 | `tests/unit/ui/manifest.test.ts` | P-02.1 is standalone with start_url, scope and id of ./ | passing |
| P-02 | 1 | `tests/unit/ui/manifest.test.ts` | P-02.1 lists icons 192, 512 and maskable 512 with relative srcs | passing |
| P-02 | 1 | `tests/unit/ui/manifest.test.ts` | P-02.4 every listed icon exists with a PNG signature and the declared pixel size | passing |
| P-09 | 1 | `tests/unit/ui/manifest.test.ts` | P-09 the manifest has no absolute or external URL | passing |
| N-02 | 1 | `tests/unit/ui/manifest.test.ts` | N-02 background and theme colours are black (no white flash on launch in dark mode) | passing |
| N-02 | 1 | `tests/unit/ui/manifest.test.ts` | N-02.6 color-scheme meta and two theme-color metas with light and dark media | passing |
| P-02 | 1 | `tests/unit/ui/manifest.test.ts` | P-02.3 iOS install tags, manifest link and viewport-fit=cover | passing |
| N-04 | 1 | `tests/unit/ui/manifest.test.ts` | N-04 the static skeleton is present: #app with data-state="loading" | passing |
| N-04 | 1 | `tests/unit/ui/router.test.ts` | N-04.5 formats the documented hashes | passing |
| N-04 | 1 | `tests/unit/ui/router.test.ts` | N-04.5 round-trips %s | passing |
| N-02 | 1 | `tests/unit/ui/tokens.test.ts` | N-02 luminance: black 0, white 1, #808080 = 0.2159 | passing |
| N-02 | 1 | `tests/unit/ui/tokens.test.ts` | N-02 contrast: white on black 21:1, #767676 on white 4.54:1 | passing |
| N-02 | 1 | `tests/unit/ui/tokens.test.ts` | N-02.1 the dark palette is defined and the page background is true black | passing |
| N-02 | 1 | `tests/unit/ui/tokens.test.ts` | N-02.1 surfaces and the primary fill are at most 0.012 | passing |
| N-02 | 1 | `tests/unit/ui/tokens.test.ts` | N-02.1 no text, border, accent or danger colour exceeds 0.40 | passing |
| N-02 | 1 | `tests/unit/ui/tokens.test.ts` | N-02.1 no #ffffff anywhere in the dark palette | passing |
| N-02 | 1 | `tests/integration/placeholder-nav.spec.ts` | N-02.32a #/timeline the Timeline screen shows the bottom navigation | passing (rewritten for #11: the placeholder became the Timeline) |
| N-02 | 1 | `tests/integration/placeholder-nav.spec.ts` | N-02.32b #/timeline the Timeline screen returns Home in one tap | passing (rewritten for #11) |
| N-02 | 1 | `tests/integration/placeholder-nav.spec.ts` | N-02.32a #/timeline/2027-01-15 the Timeline screen shows the bottom navigation | passing (rewritten for #11: the placeholder became the Timeline) |
| N-02 | 1 | `tests/integration/placeholder-nav.spec.ts` | N-02.32b #/timeline/2027-01-15 the Timeline screen returns Home in one tap | passing (rewritten for #11) |
| N-02 | 1 | `tests/unit/ui/tokens.test.ts` | N-02.2 light: --text and --text-muted are at least 4.5:1 on --bg, --surface, --surface-2 | passing |
| N-02 | 1 | `tests/unit/ui/tokens.test.ts` | N-02.2 light: button labels are at least 3:1 | passing |
| N-02 | 1 | `tests/unit/ui/tokens.test.ts` | N-02.2 dark: --text and --text-muted are at least 4.5:1 on --bg, --surface, --surface-2 | passing |
| N-02 | 1 | `tests/unit/ui/tokens.test.ts` | N-02.2 dark: button labels are at least 3:1 | passing |
| P-09 | 1 | `tests/unit/ui/tokens.test.ts` | P-09.S4 no @font-face and no url( except a relative path in src/ui/styles/*.css | passing |
| N-04 | 1 | `tests/integration/pwa-shell.spec.ts` | N-04.8 offline reload works after the first load | passing (CI and local WebKit) |
| N-04 | 1 | `tests/integration/pwa-shell.spec.ts` | N-04.9 offline reload: every URL in the built precache list is cached and no request fails | passing (CI and local WebKit) |
| N-04 | 1 | `tests/integration/pwa-shell.spec.ts` | N-04.10 warm reload: the median of 5 reaches the first usable screen within 1,000 ms of navigation start, online and offline | passing (local WebKit); cold open is N-04.14 |
| D-01 | 1 | `tests/integration/pwa-shell.spec.ts` | D-01 an entry logged offline is there after an offline reload, and still exactly once when online again | passing (local WebKit) |
| N-04 | 1 | `tests/integration/pwa-shell.spec.ts` | N-04.11 first activation does not reload the page | passing (CI and local WebKit) |
| N-02 | 1 | `tests/integration/pwa-shell.spec.ts` | N-02.3 dark mode follows prefers-color-scheme: black page, no bright text or fills | passing (CI and local WebKit) |
| N-02 | 1 | `tests/integration/pwa-shell.spec.ts` | N-02.4 light mode uses the light background | passing (CI and local WebKit) |
| N-02 | 1 | `tests/integration/pwa-shell.spec.ts` | N-02.5 switching the phone colour scheme while open changes the background without a reload | passing (CI and local WebKit) |
| N-02 | 1 | `tests/integration/pwa-shell.spec.ts` | N-02.6 index.html has color-scheme and light and dark theme-color metas | passing (CI and local WebKit) |
| P-02 | 1 | `tests/integration/pwa-shell.spec.ts` | P-02.1 the manifest is linked and valid | passing (CI and local WebKit) |
| P-02 | 1 | `tests/integration/pwa-shell.spec.ts` | P-02.2 every manifest icon and the apple-touch-icon is a PNG of the declared size | passing (CI and local WebKit) |
| P-09 | 1 | `tests/integration/pwa-shell.spec.ts` | P-09.S7 the built index.html carries a CSP as the first head child | passing (CI and local WebKit) |
| P-09 | 1 | `tests/integration/pwa-shell.spec.ts` | P-09.S8 no CSP violation and only same-origin requests across a session (routes, offline, reload) | passing (CI and local WebKit) |
| N-04 | 1 | `tests/integration/pwa-shell.spec.ts` | N-04.12 with IndexedDB unavailable the error screen shows no-indexeddb and a Try again button | passing (CI and local WebKit) |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 cold start with a waiting worker posts SKIP_WAITING and records the loop-guard time | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 cold start: the controllerchange that follows reloads once | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 cold start: if controllerchange never comes it gives up after 1 s, resolves false, banner state is ready | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 loop guard: a second cold start within 10 s applies nothing and offers the banner | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 loop guard: a cold start 10 s after the last auto-apply applies again | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 cold start with nothing waiting applies nothing and sets no guard | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 cold start on first install (no controller) applies nothing | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 cold start in an unsupported browser resolves false | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U5 on an entry form with a waiting worker, apply() posts nothing even when the parent asked | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U5 a dirty form blocks apply() on the main screen too | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U5 the real form guard reports dirty only while a registered form is dirty, and forgets it on unregister | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U5 apply() with the real form guard: dirty form blocks, clean form allows | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 calling refresh() several times leaves at most one updatefound listener | passing |
| F-04 | 1 | `tests/unit/sw/client.test.ts` | F-04.U2 one updatefound event adds at most one statechange watcher | passing |
| F-04 | 1 | `tests/integration/pwa-shell.spec.ts` | F-04.U5 the update banner shows on Home when a worker is waiting and never on an entry form | passing (e2e, WebKit) |
| F-04 | 1 | `tests/integration/pwa-shell.spec.ts` | F-04.U4 a running sleep timer survives an applied update with the same start | passing (e2e, WebKit) |
| P-09 | 1 | `tests/unit/build/bundle-no-fetch.test.ts` | P-09 no dist/assets/*.js contains fetch( (only dist/sw.js may) | passing |
| P-01 | 1 | `tests/unit/build/bundle-no-fetch.test.ts` | P-09 no dist/assets/*.js contains fetch( (only dist/sw.js may) | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.F1 check-bundle CLI exits 1 when a page JS file in dist/assets contains fetch( | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.F1 check-bundle CLI reports the offending file and fetch( on stderr | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.F1 check-bundle CLI exits 1 for fetch( in a nested dist/assets chunk and for window.fetch( | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.F1 check-bundle CLI exits 0 when fetch( appears only in dist/sw.js | passing (regression guard, must stay green once the rule lands) |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.F1 check-bundle CLI exits 0 when page JS merely contains the word fetch without a call | passing (regression guard) |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 no real file under src/db or src/repo matches the whitespace-tolerant HARD_DELETE regex | passing |
| D-05 | 1 | `tests/unit/inspection/source-scan.test.ts` | D-05.4 no file under src/db or src/repo calls .%s( (whitespace tolerant) | passing |
| N-04 | 1 | `tests/unit/ui/router.test.ts` | N-04.5 malformed or unknown hash %j -> home | passing |
| P-01 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09 no file under src/ contains %s (XMLHttpRequest, WebSocket, sendBeacon, EventSource) [no network calls in source] | passing |
| P-01 | 1 | `tests/integration/pwa-shell.spec.ts` | P-09.S8 no CSP violation and only same-origin requests across a session (routes, offline, reload) | passing (CI and local WebKit) |
| P-01 | 1 | `tests/integration/pwa-shell.spec.ts` | P-09.S7 the built index.html carries a CSP as the first head child | passing (CI and local WebKit) |
| N-04 | 1 | `manual (system test)` | N-04.14 cold open on the iPhone < 2 s, online and offline, 5 runs each | manual – iPhone system test |
| N-02 | 1 | `manual (system test)` | N-02.7 phone setting followed; status bar and launch screen not bright in dark mode | manual – passed on the iPhone (PO, 2026-12-22, #77) |
| P-02 | 1 | `manual (system test)` | P-02.5 Add to Home Screen over HTTPS: standalone, offline in airplane mode | manual – passed on the iPhone (PO, 2026-12-22, #77) |
| P-01 | 1 | `manual (system test)` | P-01.M1 phone network log shows only the Pages origin | manual – iPhone system test |
| F-04 | 1 | `manual (system test)` | F-04.M1 two real deploys to Pages with a sleep timer running: the banner appears on Home, Reload applies it, the timer keeps its start, and no further update is offered | manual – passed on the iPhone (PO, 2026-12-11, #14) |
| P-09 | 1 | `manual (system test)` | P-09.M2 on the iPhone, with `connect-src 'none'`: app installs, logs, works offline in airplane mode, and Safari Web Inspector shows no CSP violations | manual – iPhone system test |
| P-09 | 1 | `tests/unit/inspection/ci-workflow.test.ts` | P-09 top level permissions is contents: read only | passing |
| P-09 | 1 | `tests/unit/inspection/ci-workflow.test.ts` | P-09 every actions/checkout step sets persist-credentials: false | passing |
| P-09 | 1 | `tests/unit/inspection/ci-workflow.test.ts` | P-09 every uses: is pinned to a 40-character hex commit SHA | passing |
| P-09 | 1 | `tests/unit/inspection/ci-workflow.test.ts` | P-09 #275 the only permission in the workflow is contents: read, and no job sets its own | passing |
| P-09 | 1 | `tests/unit/inspection/csp.test.ts` | P-09 index.html CSP has connect-src 'none' | passing |
| P-09 | 1 | `tests/unit/inspection/csp.test.ts` | P-09 built dist/index.html CSP has connect-src 'none' | passing |
| P-09 | 1 | `tests/unit/inspection/csp.test.ts` | P-09 index.html CSP has require-trusted-types-for 'script' (skipped: pending iOS WebKit evaluation and PM decision) | skipped |
| P-09 | 1 | `tests/integration/pwa-shell.spec.ts` | P-09.S9 under connect-src 'none' the service worker installs, precaches and serves offline | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.F2 exits 1 for fetch( in dist/foo.js | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.F2 exits 1 for fetch( in dist/nested/x.js and names the file | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.F2 exits 1 for fetch( in a .mjs file outside assets | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.F2 exits 0 when fetch( is only in dist/sw.js | passing |
| P-09 | 1 | `tests/unit/inspection/check-bundle.test.ts` | P-09.F2 a file named like sw.js in a subfolder is page JS, not exempt | passing |
| F-16 | 1 | `tests/unit/domain/text.test.ts` | F-16.4 %j becomes %j (spaces, controls and line breaks collapse to one space) | passing |
| F-16 | 1 | `tests/unit/domain/text.test.ts` | F-16.4 %s is removed | passing |
| F-16 | 1 | `tests/unit/domain/text.test.ts` | F-16.4 NFC: e + combining acute becomes the single code point U+00E9 | passing |
| F-16 | 1 | `tests/unit/domain/text.test.ts` | F-16.4 U+200D (zero-width joiner) inside an emoji sequence is kept | passing |
| F-16 | 1 | `tests/unit/domain/text.test.ts` | F-16.4 a lone surrogate becomes U+FFFD | passing |
| F-16 | 1 | `tests/unit/domain/text.test.ts` | F-16.4 normalising twice gives the same result (idempotent) | passing |
| F-16 | 1 | `tests/unit/domain/text.test.ts` | F-16.4 wellFormed keeps a valid surrogate pair and replaces only lone ones | passing |
| F-16 | 1 | `tests/unit/domain/text.test.ts` | F-16.21 false for %s | passing |
| F-16 | 1 | `tests/unit/domain/text.test.ts` | F-16.21 true for a letter and for an emoji | passing |
| F-16 | 1 | `tests/unit/domain/places.test.ts` | F-16.5 case and space variants share a key | passing |
| F-16 | 1 | `tests/unit/domain/places.test.ts` | F-16.5 different names have different keys | passing |
| F-16 | 1 | `tests/unit/domain/places.test.ts` | F-16.5 fullwidth letters fold to the plain letters (NFKC) | passing |
| F-16 | 1 | `tests/unit/domain/places.test.ts` | F-16.5 the typographic and straight apostrophes stay different (documented, design 3.2) | passing |
| F-16 | 1 | `tests/unit/domain/places.test.ts` | F-16.16 records that fail validatePlace are dropped, in input order | passing |
| F-16 | 1 | `tests/unit/domain/places.test.ts` | F-16.16 a deleted place is not usable | passing |
| F-16 | 1 | `tests/unit/domain/places.test.ts` | F-16.16 usablePlaces does not throw on any junk and does not mutate its input | passing |
| F-16 | 1 | `tests/unit/domain/validate-names.test.ts` | F-16.19 [%s] validatePlace: name with %s -> name/not-normalized | passing |
| F-16 | 1 | `tests/unit/domain/validate-names.test.ts` | F-16.19 [%s] validateEntry: location name with %s -> location/not-normalized | passing |
| F-16 | 1 | `tests/unit/domain/validate-names.test.ts` | F-16.19 [%s] a name with no visible character -> no-visible (place and entry) | passing |
| F-16 | 1 | `tests/unit/domain/validate-names.test.ts` | F-16.19 [%s] a zero-width-only name is rejected | passing |
| F-16 | 1 | `tests/unit/domain/validate-names.test.ts` | F-16.19 [%s] a normalised name validates and the old not-trimmed code is gone | passing |
| F-08 | 1 | `tests/unit/domain/validate-names.test.ts` | F-16.19 [%s] a comment with CR is rejected as comment/not-normalized | passing |
| F-08 | 1 | `tests/unit/domain/validate-names.test.ts` | F-16.19 [%s] a comment with LF and tab is valid | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.6 a case and space variant returns the existing place, created false, nothing written, casing kept | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.7 Home's current name in any case returns place home | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.8 a new name adds one place with a uuid id, normalised name, dirty 1, localSeq 1, rev null | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.8 a %s name is a ValidationError and nothing is written | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.9 a name matching only a removed place creates a new place with a new id; the tombstone is unchanged | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.9 addPlace of the name of a removed place is allowed | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.10 addPlace of a duplicate (case variant) -> ValidationError name/duplicate, nothing written | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.10 addPlace with the name of Home is a duplicate | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.10 renamePlace to another place's name -> duplicate, nothing written | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.10 renaming a place to a case variant of its own name is allowed | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.21 %s with only zero-width characters -> ValidationError no-visible | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.22 80 visible chars plus 10 zero-width chars is accepted and stored as 80 | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.22 81 visible chars is rejected even with zero-width padding | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.22 findOrAddPlace and renamePlace agree with addPlace on the same input | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.20 create stores "Park B" | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.20 update stores "Park B" | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.20 startSleep stores "Park B" | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.20 setTempLocation stores the normalised name | passing |
| F-08 | 1 | `tests/unit/repo/places.test.ts` | F-16.20 a comment with CRLF is stored with LF (normalizeComment) | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.16 listPlaces ignores them and leaves them unchanged | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.16 findOrAddPlace does not throw, ignores them (a bad name never matches) and leaves them unchanged | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.16 addPlace and renamePlace duplicate checks ignore them | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.16 resolveDefaultLocation does not throw: Home, or Home's default when the Home record is bad | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.16 a temp default pointing at a bad place record returns the stored snapshot, without throwing | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.18 home wins over an older place with the same key; no write | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.18 otherwise the oldest createdAt wins, whatever the id order | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.18 then the smallest id wins when createdAt is equal | passing |
| F-16 | 1 | `tests/unit/repo/places.test.ts` | F-16.18 addPlace's duplicate check still rejects, and listPlaces still lists every usable place | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.4 after a rename getTempLocation and getDefaultLocation return the new name | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.4 a removed temp place returns the stored snapshot | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.4 a placeId null temp returns the stored snapshot | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.5 create, startSleep and startBreastFeed all use the current name | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.6 removePlace of the current temp default -> ConflictError, nothing written; after clearing it succeeds | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.6 removing a place that is not the temp default is unaffected | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.13 %s reads as Home everywhere, never throws, record unchanged | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.13 a valid stored value is still honoured (regression guard) | passing |
| P-09 | 1 | `tests/unit/repo/places.test.ts` | P-09.S12 ValidationError, ConflictError and NotFoundError messages from place writes omit the sentinel | passing |
| P-09 | 1 | `tests/unit/repo/places.test.ts` | P-09.S12 entry writes with a sentinel place name and comment raise errors without it | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.11 selected first, then the default, then Home, then the rest by key | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.11 when the selection is the default, Home follows it, then the rest by key | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.11 default Home and selected Home: Home first, rest by key | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.11 every usable place is listed once, a removed place is not | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.11 a snapshot location not in the list appears as the selected chip, first | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.16 buildPlaceChips does not throw and lists only the usable places | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.16 matchPlace does not throw on bad records and never matches them | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.18 home first | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.18 then the oldest createdAt | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.18 then the smallest id | passing |
| F-16 | 1 | `tests/unit/ui/places-vm.test.ts` | F-16.18 the chip row still lists every usable place sharing a key | passing |
| F-19 | 1 | `tests/unit/ui/places-vm.test.ts` | F-19.7 set: visible with "At: X — default for new entries until cleared" | passing |
| F-19 | 1 | `tests/unit/ui/places-vm.test.ts` | F-19.7 null: hidden | passing |
| F-16 | 1 | `tests/integration/locations.spec.ts` | F-16.13 Settings > Location: Home first without Remove; add, duplicate message, rename, soft remove | passing |
| F-19 | 1 | `tests/integration/locations.spec.ts` | F-19.8 "Use as default" shows the banner on Home; not the shell banner on Settings, nor on a log route | passing |
| F-19 | 1 | `tests/integration/locations.spec.ts` | F-19.9 the banner and default stay after a reload, a closed and reopened page, and home midnight; an entry logged after it gets the place | passing |
| F-19 | 1 | `tests/integration/locations.spec.ts` | F-19.10 banner Clear is one tap, shows the Undo toast; Undo restores; without Undo the default is Home | passing |
| F-19 | 1 | `tests/integration/locations.spec.ts` | F-19.11 Remove on the temporary-default place is replaced by "Clear the default first" | passing |
| P-09 | 1 | `tests/integration/locations.spec.ts` | P-09.S11 place names are <bdi>: a right-to-left name does not reorder the surrounding words | passing |
| P-09 | 1 | `tests/integration/locations.spec.ts` | P-09.S12 a sentinel place name never appears in a console message or page error | passing |
| F-19 | 1 | manual (system test) | F-19.M1 set a temporary default in the evening, force-quit, reopen next morning: banner still shown, new entry defaults to it | manual – iPhone system test |
| F-16 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-16.12 an untouched form carries the default location that is shown (Home) | passing |
| F-16 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-16.12 with a temporary default, the form starts on that place | passing |
| F-16 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-16.12 saved: the ref is returned and findOrAddPlace is not called | passing |
| F-16 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-16.12 new: findOrAddPlace is called exactly once with the typed name and its place is used | passing |
| F-16 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-16.12 new with a case variant of a saved place uses the saved place (real repository: no second place) | passing |
| F-16 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-16.12 snapshot: the stored ref comes back unchanged (a null id too) and nothing is written | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.5 the offsets are exactly 5, 15, 30 and 60 minutes | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.5 now resolves to undefined so the repository stamps now() (start omitted) | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.5 an offset chip tapped at T gives T - %i min | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.5 a picker choice gives its instant unchanged | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.6 NOW is 2027-01-15T22:00 in New York and 2027-01-15T21:00 in Chicago | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.6 round trip in both zones (minute precision) | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.6 DST gap: 02:30 on 14 Mar 2027 (does not exist) becomes 03:30 EDT = 07:30Z | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.6 DST overlap: 01:30 on 7 Nov 2027 resolves to the earlier (EDT) instant, 05:30Z | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.6 %j is not a picker value: null | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.7 now + 5 min is accepted, now + 5 min + 1 ms is a future issue on the field | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.7 an undefined time (now) is always fine; the field name is passed through | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.7 a past time is fine | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.9 now mode reads "Now · 10:00 PM" for NOW in New York | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.9 15 min chip reads "9:45 PM · 15 min ago" | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.9 the label adds CST when the zone offset differs from home (Chicago vs New York) | passing |
| F-06 | 1 | `tests/unit/ui/time-vm.test.ts` | F-06.9 no abbreviation when the zone offset equals home | passing |
| F-16 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-16.22 %s: client check and findOrAddPlace accept or reject together | passing |
| F-16 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-16.22 issue codes: too long and empty are location/length, no visible char is location/no-visible | passing |
| F-08 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-08.2 whitespace only becomes an empty comment in the entry input | passing |
| F-08 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-08.2 the comment is trimmed and CRLF becomes LF | passing |
| F-08 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-08.2 1000 characters pass; 1001 give comment/too-long | passing |
| F-08 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-08.2 the cap is measured after normalising: 1000 chars plus 20 NULs pass, 1001 plus 20 do not | passing |
| F-08 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-08.2 1500 spaces are fine (empty after normalising) | passing |
| F-06 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-06.13 an untouched form is not dirty | passing |
| F-06 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-06.13 a time chip makes it dirty | passing |
| F-06 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-06.13 a different place, a new place, or the "until I clear it" box makes it dirty | passing |
| F-06 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-06.13 a comment makes it dirty | passing |
| F-06 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-06.13 going back to the initial values is clean again | passing |
| F-03 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-03.3 %s builds { kind: diaper, details: { type } } with the common fields | passing |
| F-03 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-03.3 time now omits start (the repository stamps now()) | passing |
| F-03 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-03.3 a 15 min chip tapped at NOW sets start = NOW - 15 min | passing |
| F-03 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-03.3 the built input is a valid diaper once the repository stamps it (user mode) | passing |
| F-06 | 1 | `tests/unit/ui/entry-form-vm.test.ts` | F-06.7 a future time on the form is a start/future issue | passing |
| F-06 | 1 | `tests/unit/ui/issue-text.test.ts` | F-06.14 %s/%s gives its sentence | passing |
| F-06 | 1 | `tests/unit/ui/issue-text.test.ts` | F-06.14 amount out of range names the range in the unit in use | passing |
| F-06 | 1 | `tests/unit/ui/issue-text.test.ts` | F-06.14 the not-normalized code reads as app text | passing |
| F-06 | 1 | `tests/unit/ui/issue-text.test.ts` | F-06.14 an unknown code falls back | passing |
| F-06 | 1 | `tests/unit/ui/form-guard.test.ts` | F-06.15 with no dirty form it returns true and asks nobody | passing |
| F-06 | 1 | `tests/unit/ui/form-guard.test.ts` | F-06.15 with no form at all it returns true | passing |
| F-06 | 1 | `tests/unit/ui/form-guard.test.ts` | F-06.15 with a dirty form it returns false and calls its confirmLeave once; its proceed runs the leave | passing |
| F-06 | 1 | `tests/unit/ui/form-guard.test.ts` | F-06.15 after the form unregisters, guardLeave returns true again and anyDirty is false | passing |
| F-06 | 1 | `tests/unit/ui/form-guard.test.ts` | F-06.15 isDirty is read at the time of the leave, not at registration | passing |
| F-08 | 1 | `tests/unit/domain/text-24.test.ts` | F-08.6 U+061C is removed from a comment | passing |
| F-08 | 1 | `tests/unit/domain/text-24.test.ts` | F-08.6 tag characters (U+E0000 block) are removed from a comment, so they cannot hide text | passing |
| F-08 | 1 | `tests/unit/domain/text-24.test.ts` | F-08.6 a comment of only tag characters becomes empty | passing |
| F-08 | 1 | `tests/unit/domain/text-24.test.ts` | F-08.6 ordinary text, line breaks and tabs are unchanged; the other bidi controls still go | passing |
| F-08 | 1 | `tests/unit/domain/text-24.test.ts` | F-08.6 validateEntry in both modes rejects a stored comment with U+061C or a tag character | passing |
| F-08 | 1 | `tests/unit/domain/text-24.test.ts` | F-08.6 the repository cleans a typed comment on create | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.23 normalizePlaceName removes U+061C and tag characters | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.24 hasVisibleChar is false for %s alone and in a run | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.24 a mix of the three is still not visible; one real letter makes it visible | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.24 existing rules still hold: letters and emoji visible; spaces, zero-width and a lone combining mark are not | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.24 validatePlace refuses such a name with no-visible, in both modes | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.24 findOrAddPlace, addPlace and renamePlace refuse a blank-looking name and write nothing | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.24 a name that is blank-looking plus a letter is kept as typed | passing |
| F-19 | 1 | `tests/unit/ui/temp-default.test.ts` | F-19.10 Clear then Undo restores the temporary default (place still exists) | passing |
| F-19 | 1 | `tests/unit/ui/temp-default.test.ts` | F-19.10 Clear, remove the place, then Undo keeps Home (no default pointing at a removed place) | passing |
| F-19 | 1 | `tests/unit/ui/temp-default.test.ts` | F-19.10 Undo after the place was removed leaves the stored setting as the cleared null, not the removed place | passing |
| F-19 | 1 | `tests/unit/ui/temp-default.test.ts` | F-19.10 when the Undo write fails, a second toast with app text only (no place name) is shown | passing |
| F-19 | 1 | `tests/unit/ui/temp-default.test.ts` | F-19.10 the failed Undo does not leave an unhandled rejection | passing |
| F-03, N-03 | 1 | `tests/integration/diaper.spec.ts` | F-03.4 / N-03 Home > Diaper > Wet / Dirty / Both: two taps each; type, Home, empty comment, start within 1 s | passing |
| F-06 | 1 | `tests/integration/diaper.spec.ts` | F-06.10 "-15 min" (1 tap) then Wet stores start = the chip tap time - 15 min | passing |
| F-06 | 1 | `tests/integration/diaper.spec.ts` | F-06.10 chip %i min stores start = now - %i min | passing |
| F-06 | 1 | `tests/integration/diaper.spec.ts` | F-06.11 "Other time" set to 3 h ago in the picker: stored start matches and startZone is the device zone | passing |
| F-06 | 1 | `tests/integration/diaper.spec.ts` | F-06.12 a picker time 10 min in the future shows "That time is in the future." and saves nothing | passing |
| F-06 | 1 | `tests/integration/diaper.spec.ts` | F-06.12 a picker time exactly 5 min ahead is accepted (tolerance) | passing |
| F-08 | 1 | `tests/integration/diaper.spec.ts` | F-08.3 a comment is stored trimmed; the textarea has maxlength 1000 | passing |
| F-08 | 1 | `tests/integration/diaper.spec.ts` | F-08.3 with no comment typed the stored comment is empty; whitespace only is also empty | passing |
| F-16 | 1 | `tests/integration/diaper.spec.ts` | F-16.14 one tap on a saved place chip selects it (aria-pressed); the entry has its placeId and name | passing |
| F-16 | 1 | `tests/integration/diaper.spec.ts` | F-16.15 "+ New" "Park" creates a place on save; next time "park" selects that place and adds none | passing |
| F-16 | 1 | `tests/integration/diaper.spec.ts` | F-16.15 a cancelled form leaves no place behind | passing |
| F-19 | 1 | `tests/integration/diaper.spec.ts` | F-19.8 a temporary default is the selected place on a new diaper; the entry is saved there (F-16 default applied) | passing |
| F-19 | 1 | `tests/integration/diaper.spec.ts` | F-19.10 (#24 item 3) after the banner Clear, a new diaper gets Home, not the cleared place | passing |
| F-19 | 1 | `tests/integration/diaper.spec.ts` | F-19.10 (#24 item 6) Clear, Remove that place, then Undo keeps Home | passing |
| F-19 | 1 | `tests/integration/diaper.spec.ts` | F-19.12 "until I clear it" + Wet saves at that place, shows the banner on Home, and the next entry defaults to it | passing |
| F-19 | 1 | `tests/integration/diaper.spec.ts` | F-19.12 without the box the default is not changed; a failed or unchecked save leaves no banner | passing |
| F-03 | 1 | `tests/integration/diaper.spec.ts` | F-03.5 a double tap on Wet stores exactly one entry | passing |
| F-06 | 1 | `tests/integration/diaper.spec.ts` | F-06.16 a dirty form + Back asks "Discard this entry?"; Keep editing stays; Discard leaves; history.back() is caught | passing |
| F-06 | 1 | `tests/integration/diaper.spec.ts` | F-06.16 a time chip alone makes the form dirty (leaving asks); a saved form leaves without asking | passing |
| F-04 | 1 | `tests/integration/diaper.spec.ts` | F-04.U6 N-01.15 the nav bar is present on every log route | passing |
| N-01 | 1 | `tests/integration/diaper.spec.ts` | N-01.1 every button, chip, input and textarea on the diaper form and its toast is at least 60 px tall; Wet/Dirty/Both and Home quick-log at least 72 | passing |
| N-01 | 1 | `tests/integration/diaper.spec.ts` | N-01.1 the "until I clear it" checkbox row is at least 60 px tall | passing |
| F-07 | 1 | `tests/integration/diaper-edit.spec.ts` | F-07.8 the toast Edit opens the edit form; Wet to Dirty then Save updates the one entry, no duplicate | passing |
| F-06 | 1 | `tests/integration/diaper-edit.spec.ts` | F-06.8 edit reads and writes the picker in the entry own zone (Chicago), not the device zone (New York); startZone is kept | passing |
| N-01 | 1 | `tests/integration/diaper-edit.spec.ts` | N-01.1 on the edit screen every button, chip, input and textarea is at least 60 px tall | passing |
| N-01 | 1 | `tests/integration/diaper-edit.spec.ts` | N-01.2 dark scan on the diaper form (comment open, a place selected so the default row shows) | passing |
| N-01 | 1 | `tests/integration/diaper-edit.spec.ts` | N-01.2 dark scan on the edit form | passing |
| N-01 | 1 | `tests/integration/diaper-edit.spec.ts` | N-01.2 dark scan on Settings | passing |
| F-19 | 1 | `tests/integration/diaper-edit.spec.ts` | F-19.14 an edit of an entry whose place was removed does not offer "until I clear it" (hidden or disabled) | passing |
| F-07 | 1 | `tests/integration/diaper-edit.spec.ts` | F-07.9 a deleted entry says exactly "This entry was deleted." (control case) | passing |
| F-07 | 1 | `tests/integration/diaper-edit.spec.ts` | F-07.9 the id of an entry of another kind says the wrong-kind message (cannot be edited on this screen) | passing |
| F-07 | 1 | `tests/integration/diaper-edit.spec.ts` | F-07.9 a load error says the load-error message (could not load this entry, try again) | passing |
| F-07 | 1 | `tests/integration/diaper-edit.spec.ts` | F-07.9 the wrong-kind message and the load-error message are different texts, each with a Home button | passing |
| P-09 | 1 | `tests/integration/diaper.spec.ts` | P-09.S10 a place named <b>x</b> and a comment <img src=x onerror=alert(1)> show as literal text; no element, no dialog | passing |
| P-09 | 1 | `tests/integration/diaper.spec.ts` | P-09.S11 every location chip name is a bdi element; a right-to-left place name does not reorder app text | passing |
| P-09 | 1 | `tests/integration/diaper.spec.ts` | P-09.S12 a sentinel place and comment never appear in a console message or page error, including on a validation error | passing |
| F-04 | 1 | `tests/integration/pwa-shell.spec.ts` | F-04.U6 the update banner stays hidden and the nav bar stays shown on the diaper form even with a dirty form (#6 form guard) | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 startBreastFeed("left", { start: now - 10 min }) stores one open left segment and the entry starting then, in zone() | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 the start takes the zone from zone() at the write (Chicago phone: startZone Chicago) | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 elapsed time counts from the stored start: 10 min offset plus 10 min after the tap = 20 min | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 start omitted still means now() (regression guard for the 2-tap quick log) | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 a start exactly 5 min ahead is accepted | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 a start 5 min + 1 ms ahead, or 1 h ahead, is a ValidationError and nothing is written | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 a non-integer start or one in seconds (before 2020) is a ValidationError | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 startSleep takes the same start: stored on the entry in zone() | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 startSleep with a start more than 5 min ahead is a ValidationError | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 a start does not bypass "one feed timer at a time": a second feed timer is still a ConflictError | passing |
| F-04 | 1 | `tests/unit/repo/feed-start.test.ts` | F-04.11 the start survives a restart and the timer can be stopped after it | passing |
| F-01 | 1 | `tests/unit/repo/feed-start.test.ts` | F-01.8 with no feed at all, and with only breast feeds, it is undefined | passing |
| F-01 | 1 | `tests/unit/repo/feed-start.test.ts` | F-01.8 it returns the newest bottle by start, with milk and amount as stored | passing |
| F-01 | 1 | `tests/unit/repo/feed-start.test.ts` | F-01.8 it skips a newer breast feed | passing |
| F-01 | 1 | `tests/unit/repo/feed-start.test.ts` | F-01.8 it skips a newer deleted bottle | passing |
| F-01 | 1 | `tests/unit/repo/feed-start.test.ts` | F-01.8 when the only bottle is deleted it is undefined | passing |
| F-01 | 1 | `tests/unit/repo/feed-start.test.ts` | F-01.8 it does not return the local-only fields (dirty, localSeq) | passing |
| F-01 | 1 | `tests/unit/repo/feed-start.test.ts` | F-01.8 a bottle logged through create is found, and a later one replaces it | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 us units: oz, step 0.5, from 0.5 to 32 | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 metric units: ml, step 10, from 5 to 1000 | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 oz text %j is %s | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 ml text %j is %s | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 blank text %j is the "required" issue (message "Enter the amount.") | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 oz text %j is out of range (amount must be positive, 0.5 to 32) | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 ml text %j is out of range (5 to 1,000) | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 non-numeric text %j gives an issue, never a number | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 the out-of-range message names the unit in use | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.13 no amount -> "required"; the form can not save | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.13 no milk chosen -> details.milk bad-value ("Choose breast milk or formula.") | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.13 both missing -> both issues | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.13 4 oz formula and 90 ml breast milk are clean | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.13 40 oz is out of range | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.13 4 oz formula builds { kind: feed, details: bottle } with the common fields and no timer fields | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.13 a time chip sets start; metric bottle keeps its unit exactly (no conversion) | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.13 the built input saves as a valid, non-running bottle (user mode), 4 oz formula | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.10 milk and amount are copied exactly; start is omitted (now); the chooser location and comment are used | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.10 the copy keeps the unit of the last bottle even when it is ml (no conversion) | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.10 the chooser time chip applies to the repeat (-15 min) | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.10 the input does not carry the old entry id, times or comment | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.10 the repeat saves as a second bottle equal to the first, and is valid | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.10 the label shows amount and milk: "Repeat last bottle · 4 oz formula" | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 same unit: amount and milk come from the last bottle | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 a decimal amount shows with a point | passing |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-13.9 last %s %s, %s form -> "%s" | passing (replaced by F-13.9) |
| F-01 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-01.9 no previous bottle: no milk chosen and no amount | passing |
| F-04 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-04.11 time "now" omits start, so the repository stamps now() (2-tap quick log) | passing |
| F-06 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-06.5 chip -%s min tapped at NOW gives start = NOW - that many minutes | passing |
| F-08 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-08.2 the comment is normalised (trimmed) and the location is passed through | passing |
| F-08 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-08.2 a whitespace-only comment is an empty comment | passing |
| F-04 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-04.11 the input starts a valid running feed when handed to startBreastFeed | passing |
| F-04 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-04.11 no start (now), a start 1 h ago and exactly 24 h ago are accepted | passing |
| F-04 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-04.11 24 h + 1 ms ago is refused with "Use Past feed for older feeds." | passing |
| F-04 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-04.11 a start 3 days ago is refused | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 segments are T-T+12 and T+12-T+22, and the input has no start or end (derived by the repository) | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 one row builds one segment | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 three rows with the same side twice stay in row order (L 5, R 6, L 4 = 15 min, contiguous) | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 the location and a normalised comment ride along | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 saved through the repository: ONE entry, start T, end T+22, left 12 min and right 10 min | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 addSide adds a row for the other side than the last row | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 a feed that started 1 h ago with Left 12 and Right 10 is clean | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 rows of 1 and 120 minutes are accepted | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 a row of %s minutes is refused | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 no rows is refused | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 the start is required: "now" is not a past feed start | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 a feed that ends more than 5 min in the future is refused (start 10 min ago, 22 min of feeding) | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 a start in the future is refused | passing |
| F-01 | 1 | `tests/unit/ui/feed-vm.test.ts` | F-01.11 a whole feed over 24 h is refused (13 rows of 120 min = 26 h) | passing |
| F-04 | 1 | `tests/unit/ui/timer-vm.test.ts` | F-04.12 title "Breast · Right", total elapsed, per-side ms with the open segment to now, "Switch to Left" | passing |
| F-04 | 1 | `tests/unit/ui/timer-vm.test.ts` | F-04.12 the open segment keeps growing with now: 1 minute later right is 11 min and total 26 min | passing |
| F-04 | 1 | `tests/unit/ui/timer-vm.test.ts` | F-04.12 a feed that has only one open left segment: "Breast · Left", right 0, "Switch to Right" | passing |
| F-04 | 1 | `tests/unit/ui/timer-vm.test.ts` | F-04.12 two segments on the same side add up (L 5 min, R 3 min, L open 4 min: left 9, right 3) | passing |
| F-04 | 1 | `tests/unit/ui/timer-vm.test.ts` | F-04.12 a clock behind the start never gives a negative time | passing |
| F-04 | 1 | `tests/unit/ui/timer-vm.test.ts` | F-04.12 overLimit: exactly 24 h is not over, 24 h + 1 ms is | passing |
| F-04 | 1 | `tests/unit/ui/timer-vm.test.ts` | F-04.12 a stopped feed handed to the card does not throw (a stale Home list never crashes the screen) | passing |
| D-10 | 1 | `tests/unit/ui/timer-vm.test.ts` | TZ-02 breast variant: Left starts in New York (02:00Z), the phone moves to Chicago, Right starts 03:00Z; at 03:30Z total 90 min, left 60, right 30 | passing |
| D-10 | 1 | `tests/unit/ui/timer-vm.test.ts` | TZ-04 spring forward mid-feed: start 06:30Z (1:30 AM EST), Switch 07:10Z (3:10 AM EDT), now 07:40Z (3:40 AM EDT): total 70 min, left 40, right 30 (wall clock would say 130) | passing |
| D-10 | 1 | `tests/unit/ui/timer-vm.test.ts` | TZ-04 fall back mid-feed: start 05:30Z (1:30 AM EDT), Switch 06:10Z (1:10 AM EST), now 06:40Z (1:40 AM EST): total 70 min, left 40, right 30 (wall clock would say 10) | passing |
| D-10 | 1 | `tests/unit/ui/timer-vm.test.ts` | TZ-04 a night feed that straddles the fall-back hour and never switches: 05:50Z to 06:50Z is 60 min, not 0 | passing |
| F-04 | 1 | `tests/unit/ui/timer-vm.test.ts` | F-04.12 kind sleep: elapsed from start, no sides, no switch label | passing |
| N-04 | 1 | `tests/unit/ui/router-variants.test.ts` | N-04.5 %s parses and formats back to the same hash | passing |
| N-04 | 1 | `tests/unit/ui/router-variants.test.ts` | N-04.5 the running-feed route #/log/feed/<uuid> is still an id route, not a variant | passing |
| N-04 | 1 | `tests/unit/ui/router-variants.test.ts` | N-04.5 %s is not a route, so Home | passing |
| D-10 | 1 | `tests/unit/tz/tz-feed.test.ts` | D-10.7 start 02:00Z New York, Switch 03:00Z Chicago, Stop 03:30Z Chicago: 90 min total, left 60, right 30; zones kept per segment | passing |
| D-10 | 1 | `tests/unit/tz/tz-feed.test.ts` | D-10.7 the zone change survives an app restart between Switch and Stop, and the running side is still right | passing |
| D-10 | 1 | `tests/unit/tz/tz-feed.test.ts` | TZ-04 / D-10 spring forward: 1:30 AM EST to 3:40 AM EDT is 70 min of real time (wall clock reads 130); left 40, right 30 | passing |
| D-10 | 1 | `tests/unit/tz/tz-feed.test.ts` | TZ-04 / D-10 fall back: 1:30 AM EDT to 1:40 AM EST is 70 min of real time (wall clock reads 10); left 40, right 30 | passing |
| D-10 | 1 | `tests/unit/tz/tz-feed.test.ts` | TZ-04 / D-10 a one-sided feed across the fall-back hour: 1:50 AM EDT to 1:50 AM EST is 60 min, not 0 | passing |
| D-10 | 1 | `tests/unit/tz/tz-feed.test.ts` | TZ-04 / D-10 a timer left running across spring forward and read after a restart: elapsed is real time | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.12 / F-04 Home > Feed > Left: two taps start a running feed with one open left segment | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.12 Right starts a right segment in two taps | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.12 Left, Switch to Right, reload, still Right; Stop: segments left then right, both closed, entry end = last segment end | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.12 switching sides several times keeps one entry with a segment per switch (L, R, L) | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.13 start a feed, close the page, move the clock 10 min, open a new page: the Home card shows 10:00 | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.13 the running screen after a reload also resumes from the stored UTC start (10:00 after 10 min) | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.21 from the Home card: Switch is one tap, Stop is one tap; Stop shows a toast with Edit | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.15 Stop with "Ended -5 min" stores end = the tap time - 5 min on the entry and on the last segment | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.15 an end before the start is refused with "The end is before the start." and the timer keeps running | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.20 Back from a running screen leaves at once (it saves as you go); the timer keeps running and shows on Home | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.19 a double tap on Left starts exactly one feed | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.14 with a feed running, the chooser shows it (side, Switch, Stop, Open) instead of Left and Right | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.14 a forced conflict (a feed already running that this screen did not know about): tapping Left shows "already running"; nothing is stopped without a tap | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.14 "Stop it and start new" stops the old feed and starts the new one on the chosen side; only one feed is running | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.14 "Open it" opens the running feed | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.14 a bottle can be logged while a breast feed is running (only one RUNNING feed; a bottle has no timer) | passing |
| F-06 | 1 | `tests/integration/feed.spec.ts` | F-06.17 chip -%s min then Left: the feed and its first segment start at the tap time - %s min | passing |
| F-06 | 1 | `tests/integration/feed.spec.ts` | F-06.17 the chooser time defaults to Now (pressed), the time chips are 5, 15, 30 and 60 minutes and a picker | passing |
| F-06 | 1 | `tests/integration/feed.spec.ts` | F-06.18 a picker time 3 h ago starts the feed then; startZone is the device zone | passing |
| F-06 | 1 | `tests/integration/feed.spec.ts` | F-06.18 a start 25 h ago says "Use Past feed for older feeds." and saves nothing | passing |
| F-06 | 1 | `tests/integration/feed.spec.ts` | F-06.12 a start 10 min in the future shows "That time is in the future." and saves nothing | passing |
| F-08 | 1 | `tests/integration/feed.spec.ts` | F-08.7 a comment typed on the chooser is stored trimmed on the new feed | passing |
| F-08 | 1 | `tests/integration/feed.spec.ts` | F-08.7 a comment typed on the running screen is saved when the field loses focus, without a Save button | passing |
| F-08 | 1 | `tests/integration/feed.spec.ts` | F-08.7 a comment typed on the bottle form is stored; whitespace only is stored as empty | passing |
| P-09 | 1 | `tests/integration/feed.spec.ts` | P-09.S10 a feed comment <img src=x onerror=alert(1)> shows as literal text; no element, no dialog | passing |
| F-19 | 1 | `tests/integration/feed.spec.ts` | F-19.8 a temporary default place is the default for a new breast feed and a new bottle | passing |
| F-16 | 1 | `tests/integration/feed.spec.ts` | F-16.14 one tap on a saved place chip on the chooser selects it; the new feed is saved there | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.13 Bottle...: Save without an amount shows "Enter the amount." and saves nothing | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.13 a first bottle with no milk chosen says "Choose breast milk or formula." and saves nothing | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.13 4 oz formula saves { value: 4, unit: oz }, milk formula, as a point in time with no timer | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.13 breast milk, and a decimal typed with a comma ("4,5") is 4.5 oz | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.13 the amount must be positive and at most 32 oz: 0, 0.4 and 40 are refused with the range message and save nothing | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.13 text that is not a number is refused and saves nothing | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.13 a double tap on Save stores exactly one bottle | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.13 a time chip applies to the bottle: -30 min stores start = tap time - 30 min | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.13 a dirty bottle form + Back asks "Discard this entry?"; Discard saves nothing | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.14 with units set to metric the bottle form is in ml, saves unit ml, and refuses over 1,000 ml | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.15 Repeat last bottle: two taps from Home; amount and milk equal the previous bottle; start within 1 s of the tap | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.15 Repeat last bottle is not offered before any bottle exists, and not after the only bottle is a breast feed | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.15 the label follows the newest bottle (breast milk 3.5 oz), skipping a newer breast feed | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.15 a new amount is 3 taps: Feed, Bottle..., Save, with the amount and milk prefilled from the last bottle | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.16 Past feed: start 1 h ago, Left 12, Right 10 saves ONE entry with two contiguous segments | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.16 a past feed that would end in the future is refused and saves nothing (start 10 min ago, 22 min of feeding) | passing |
| F-01 | 1 | `tests/integration/feed.spec.ts` | F-01.17 the feed screens offer breast and bottle only: no solids anywhere on the chooser, bottle form or past form | passing |
| F-07 | 1 | `tests/integration/feed.spec.ts` | F-07.10 the toast Edit on a bottle opens the edit form; 4 oz to 5 oz and Save updates the one entry | passing |
| F-07 | 1 | `tests/integration/feed.spec.ts` | F-07.11 a stopped breast feed opens the edit form with its segments read only; the comment can be changed and saved | passing |
| F-04 | 1 | `tests/integration/feed.spec.ts` | F-04.22 a feed running 25 h (raw data): the Home card says "Running over 24 h", its button opens the running screen, and a stop at a picked time inside 24 h saves | passing |
| F-06 | 1 | `tests/integration/feed.spec.ts` | F-06.16 a feed chooser with a typed comment + Back asks "Discard this entry?"; Discard leaves with no feed saved | passing |
| N-01 | 1 | `tests/integration/feed.spec.ts` | N-01.1 every button, chip, input and textarea on the feed chooser, running screen, bottle form and past form is at least 60 px tall; Left, Right and Repeat at least 72 | passing |
| D-10 | 1 | `tests/integration/feed.spec.ts` | D-10.7 TZ-02 breast variant: start in New York, relaunch in Chicago, Switch, Stop: 90 min; segment zones New York then Chicago | passing |
| D-10 | 1 | `tests/integration/feed.spec.ts` | D-10.9 TZ-04 breast variant, %s: Left, Switch after 40 min, Stop after 30 more: 70 min of real time, shown as 1:10:00 | passing |
| N-01 | 1 | `tests/integration/feed.spec.ts` | N-01.2 dark scan on the feed chooser, the bottle form, the past form, the running screen and the Home card | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.25 hasVisibleChar is false for %s alone, in a run and between spaces | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.25 a mix of all five blank-looking characters is not visible; one real letter makes it visible | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.25 validatePlace refuses such a name with no-visible, in both modes | passing |
| F-16 | 1 | `tests/unit/domain/text-24.test.ts` | F-16.25 findOrAddPlace, addPlace and renamePlace refuse these names and write nothing | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.15 a saved placeId that is not in the places table is refused; nothing is written | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.15 a place that was removed (soft-deleted) is refused; nothing is written | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.15 a refused call leaves the previous default in place | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.15 an existing saved place, a typed (null) place, place home and null are still accepted | passing |
| F-19 | 1 | `tests/unit/repo/places.test.ts` | F-19.15 the refusal message carries no user text (P-09.S12) | passing |
| F-15 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-15.3 %s -> %s | passing |
| F-15 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-15.3 tapping %s on an unrated sleep selects it; tapping it again clears it to null | passing |
| F-15 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-15.3 tapping another number changes the rating (3 -> 4, 1 -> 5) | passing |
| F-15 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-15.4 1 is "Went down easily" and 5 is "Very hard" | passing |
| F-15 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-15.4 %s shows its number only (no label text) | passing |
| F-15 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-15.7 %s -> ask at stop: %s | passing |
| F-17 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-17.2 blank and whitespace only give null (no value) | passing |
| F-17 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-17.2 typed %j is %s minutes | passing |
| F-17 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-17.2 typed %j (%s) is an issue on details.settleMinutes | passing |
| F-17 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-17.2 stepper from %j, direction %s gives %j (blank + gives 5; steps of 5; clamped 0..240) | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.3 no start (now), 1 h ago and exactly 24 h ago are accepted | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.3 24 h + 1 ms ago gives one issue that reads "Use Past sleep for older sleeps." | passing |
| F-04 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-04.16 "now" (undefined) is fine, and the -15 min chip tapped at NOW gives end = NOW - 15 min | passing |
| F-04 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-04.16 an end before the start is end/before-start; an end equal to the start is allowed (zero-length sleep) | passing |
| F-04 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-04.16 an end more than 24 h after the start is end/too-long; exactly 24 h is allowed | passing |
| F-04 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-04.16 stopping "now" on a timer older than 24 h is end/too-long (the Home card sends it to the running screen instead) | passing |
| F-04 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-04.16 an end more than 5 min ahead is end/future; exactly 5 min ahead is accepted | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.3 a night 8 h ago to 1 h ago is valid; so is a nap with the end left at now (undefined) | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.3 no type -> details.type/bad-value, shown as "Choose nap or night." | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.3 no start -> start/required, shown as "Set when the sleep started." | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.3 end before start -> end/before-start | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.3 end more than 24 h after the start -> end/too-long; exactly 24 h is valid | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.3 an end more than 5 min ahead is end/future, and a start more than 5 min ahead is start/future | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.3 a missing type and a missing start are both reported | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.6 start from the form, end "now" is the passed now, details and the normalised comment are carried | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.6 an end chosen with the -30 min chip tapped at NOW is NOW - 30 min | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.6 the input is accepted by create(): a valid, stopped sleep in the phone zone on both ends | passing |
| F-02 | 1 | `tests/unit/ui/sleep-vm.test.ts` | F-02.7 a night 10 PM to 6 AM spanning midnight: 03:00Z to 11:00Z is 8 h, listed on 15 and 16 Jan | passing |
| D-10 (TZ-04) | 1 | `tests/unit/ui/sleep-vm.test.ts` | TZ-04 / D-10 spring forward: 10 PM 13 Mar to 6 AM 14 Mar is 7 h (03:00Z to 10:00Z), not the 8 h of the wall clock | passing |
| D-10 (TZ-04) | 1 | `tests/unit/ui/sleep-vm.test.ts` | TZ-04 / D-10 fall back: 10 PM 6 Nov to 6 AM 7 Nov is 9 h (02:00Z to 11:00Z), not the 8 h of the wall clock | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 a running sleep with %s: startSleep succeeds and the bad record is untouched | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 a running sleep with %s: listRunning does not throw and returns only the valid timer | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 the new timer can be stopped, and then another sleep can start, with the bad record still in the table | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 a running feed with %s: startBreastFeed succeeds and the bad record is untouched | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 a running feed with %s: listRunning does not throw and returns only the valid timer | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 switchSide and stopTimer work on the new feed while the bad record is in the table | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 a valid running sleep still blocks a new one, even with a tampered running sleep beside it | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 a valid running feed still blocks a new one, even with a tampered running feed beside it | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 a valid sleep running 25 h (a forgotten timer, F-04.6) still counts as running and blocks a new one | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 a valid breast feed running 25 h still counts as running and blocks a new one | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 a tampered running sleep does not stop a feed from starting, and a tampered feed does not stop a sleep (kinds are independent) | passing |
| F-04 | 1 | `tests/unit/repo/tampered-running.test.ts` | F-04.23 a tampered running entry in another zone is still the same bad record after a restart (D-07, D-05) | passing |
| F-01 | 1 | `tests/unit/repo/bottle-min.test.ts` | F-01.18 %s is details.amount.value/out-of-range (user mode and import mode) | passing |
| F-01 | 1 | `tests/unit/repo/bottle-min.test.ts` | F-01.18 %s is accepted | passing |
| F-01 | 1 | `tests/unit/repo/bottle-min.test.ts` | F-01.18 the minimum is per unit: 5 oz is fine, 0.5 ml is not | passing |
| F-01 | 1 | `tests/unit/repo/bottle-min.test.ts` | F-01.18 create() of %s is a ValidationError (details.amount.value/out-of-range); the table stays empty | passing |
| F-01 | 1 | `tests/unit/repo/bottle-min.test.ts` | F-01.18 create() of %s is stored exactly as entered | passing |
| F-01 | 1 | `tests/unit/repo/bottle-min.test.ts` | F-01.18 update() of an existing bottle to %s is refused; the stored bottle is unchanged | passing |
| F-01 | 1 | `tests/unit/repo/bottle-min.test.ts` | F-01.18 update() to exactly 0.5 oz is accepted | passing |
| F-01 | 1 | `tests/unit/repo/bottle-min.test.ts` | F-01.18 the client range message and the repository agree on the boundary: 0.5 oz passes both, 0.49 oz fails both | passing |
| P-09 | 1 | `tests/unit/inspection/test-source-chars.test.ts` | P-09.S13 the scan finds the test files | passing |
| P-09 | 1 | `tests/unit/inspection/test-source-chars.test.ts` | P-09.S13 the scan itself catches each kind (zero-width, bidi, NBSP, narrow NBSP, line separator, combining mark) | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.4 Home > Sleep > Night: two taps start a running night sleep (end null, running 1, location Home, comment empty) | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.4 Home > Sleep > Nap: two taps start a running nap; no put-down prompt is shown for a nap | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.17 start a night sleep, close the page, move the clock 10 min, open a new page: the Home card shows 10:00; Stop on the card (one tap) stores end and running 0 | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.17 the running screen after a reload also resumes from the stored UTC start (10:00 after 10 min) | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.17 a nap started with the -30 min chip counts from the stored start: 30:00 at the tap, 40:00 ten minutes later | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.20 Back from a running sleep screen leaves at once (it saves as you go); the timer keeps running and shows on Home | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.19 a double tap on Night starts exactly one sleep | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.16 Stop with "Ended -5 min" stores end = the tap time - 5 min | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.16 an end before the start is refused with "The end is before the start." and the timer keeps running | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.16 an Ended time in the picker is typed in the device zone and stored as UTC | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.10 Change on "Started" edits the start of a running sleep: 9:00 PM EST, startZone kept, still running; Undo restores 10:00 PM | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.10 the running sleep shows "Started 7:00 PM" as read-only text with a Change button; no Started chip, Now or time input is there until Change | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.10 one tap on Change opens the time control and moves nothing: the stored start stays 3 h old and no Undo shows | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.10 Change then the Started chip %s: the start becomes tap time - %s min and Undo restores the exact original (3 h old, startZone kept) | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.10 / D-10 a night started in New York, edited on a phone in Chicago: the picker is in New York time, the typed time is read as New York, startZone stays New York; Undo restores | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.8 with a sleep running, the chooser shows it (Stop, Open) instead of Nap and Night | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.8 a forced conflict (a sleep already running that this screen did not know about): tapping Night shows "already running"; nothing is stopped without a tap | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.8 "Stop it and start new" stops the old sleep and starts the new one with the chosen type; only one sleep is running | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.8 "Open it" opens the sleep that is running | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.25 a sleep can start while a breast feed is running: both timers show on Home; stopping the sleep leaves the feed running | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.25 a breast feed can start while a sleep is running: the sleep keeps running | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.18 a sleep running 25 h (raw data): the Home card says "Running over 24 h", its button opens the running screen, and a stop at a picked time inside 24 h saves | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.9 chip -%s min then Night: the sleep starts at the tap time - %s min | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.9 the chooser time defaults to Now (pressed); the chips are 5, 15, 30 and 60 minutes and a picker | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.9 a picker time 3 h ago starts the sleep then; startZone is the device zone | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.9 a start 25 h ago says "Use Past sleep for older sleeps." and saves nothing | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.9 a start 10 min in the future shows "That time is in the future." and saves nothing | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.5 Nap <-> Night on the running screen updates details.type and keeps the rating and settle minutes | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.5 a night sleep prompts for the rating right after it starts: five buttons 1 to 5, labels on 1 and 5, and Skip | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.5 tapping 3 saves rating 3 in one tap; the selection shows; another number changes it; tapping the selected one clears it | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.5 Skip hides the prompt and leaves the rating null | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.6 a nap is never prompted: only the collapsed row "Rate put-down (optional)"; one tap expands it and one tap rates | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.6 the rating can be changed after the sleep is stopped, in the edit form (toast Edit): 2 -> 5; nothing else changes | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.8 skipped at the start, stopped on the running screen: the sleep is saved first, then the rating is asked; tapping 4 saves it | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.8 skipped at the start, app closed, stopped from the Home card in a new page: asked again; Skip leaves null and it is not asked a third time | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.8 a night rated at the start is not asked again at Stop | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.8 a nap that was never rated is not asked at Stop (the rating is optional for naps) | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.8 a toggle to Night with no rating is asked at Stop; a night toggled to Nap is not | passing |
| F-17 | 1 | `tests/integration/sleep.spec.ts` | F-17.3 Settle: blank saves null; the + button from blank gives 5; typing 20 saves 20; clearing the box saves null again | passing |
| F-17 | 1 | `tests/integration/sleep.spec.ts` | F-17.3 0 and 240 are accepted and saved as typed | passing |
| F-17 | 1 | `tests/integration/sleep.spec.ts` | F-17.4 settle "%s" is refused (digits only, 0 to 240): the box is marked invalid and the stored value stays 20 | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.3 Past sleep: Save with no type and no start shows "Choose nap or night." and "Set when the sleep started."; nothing is saved | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.7 Past night spanning midnight: 10:00 PM 15 Jan to 6:00 AM 16 Jan saves 03:00Z to 11:00Z, rating 4, settle 20, zone New York on both ends | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.6 Past nap with the Start chip -1 h and the End left at Now: start = tap - 60 min, end = the save tap, rating and settle null | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.3 Past sleep with the end before the start is refused: "The end is before the start." | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.3 Past sleep longer than 24 h is refused: "That's over 24 hours. Check the start and end." | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.3 Past sleep that ends in the future is refused: "That time is in the future." | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.9 the past form opens the rating prompt for a Night and only the collapsed row for a Nap | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.6 a double tap on Save stores exactly one past sleep | passing |
| F-06 | 1 | `tests/integration/sleep.spec.ts` | F-06.19 a dirty past-sleep form + Back asks "Discard this entry?"; Discard saves nothing | passing |
| F-02 | 1 | `tests/integration/sleep.spec.ts` | F-02.6 / D-10 start typed 8:00 PM CST = 02:00Z, end at Now (03:00Z): startZone and endZone are America/Chicago, 1 h | passing |
| D-10 | 1 | `tests/integration/sleep.spec.ts` | D-10.9 TZ-04 past night 10 PM to 6 AM, %s: %s h of real time (UTC %s to %s), not 8 h | passing |
| F-07 | 1 | `tests/integration/sleep.spec.ts` | F-07.12 the toast Edit after a stop opens the edit form; Nap to Night, rating 3, settle 10 and a comment save to the same entry; times and zones stay | passing |
| F-07 | 1 | `tests/integration/sleep.spec.ts` | F-07.13 / D-10 a sleep logged in Chicago and ended in New York: the edit form shows its start in its own zone and saves with no data loss | passing |
| F-07 | 1 | `tests/integration/sleep.spec.ts` | F-07.12 a stopped sleep with a dirty edit form + Back asks "Discard this entry?"; Keep editing stays | passing |
| F-07 | 1 | `tests/integration/sleep.spec.ts` | F-07.19 Edit sleep End 30 min earlier: end changes, start stays, endZone set; the Timeline row shows the new range and duration; Undo restores the old end (#64) | passing |
| F-07 | 1 | `tests/integration/sleep.spec.ts` | F-07.19 Edit sleep End equal to or before Start shows "The end is before the start." and saves nothing (#64) | passing |
| F-07 | 1 | `tests/integration/sleep.spec.ts` | F-07.19 a running sleep edit form has no End control (it is stopped with Stop) (#64) | passing (guard; holds before the fix) |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07.21 updating the start moves only the first segment start and the entry start; inner segments and zones stay (#83) | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07.21 updating the end moves only the last segment end and the entry end; inner segments and zones stay (#83) | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07.21 end may be extended up to now (not past it); a one-side feed changes that side duration (#83) | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07.21 start and end together in one update save as one write, one Undo restores the original entry exactly (#83) | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07.22 a start at or after the first segment end is rejected and saves nothing (#83) | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07.22 an end at or before the last segment start is rejected and saves nothing (#83) | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07.22 an end in the future is rejected and saves nothing (#83) | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07.22 a running breast feed refuses an end edit (it is stopped with Stop) and saves nothing (#83) | passing (guard; holds before the fix) |
| F-07 | 1 | `tests/integration/feed.spec.ts` | F-07.23 a stopped breast feed opened from the Timeline shows Start and End controls; End 8:30 PM saves, the row shows 30m, Undo restores (#83) | passing |
| F-07 | 1 | `tests/integration/feed.spec.ts` | F-07.24 a breast feed End at or before its Start shows a field error and nothing changes (#83) | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07.22 an end of null on a stopped breast feed is rejected and saves nothing (#83) | passing |
| F-07 | 1 | `tests/integration/feed.spec.ts` | F-07.22 a two-side feed End between its Start and the last side switch shows a field error on End and nothing changes (#83) | passing |
| F-08 | 1 | `tests/integration/sleep.spec.ts` | F-08.8 a comment typed on the chooser is stored trimmed on the new sleep | passing |
| F-08 | 1 | `tests/integration/sleep.spec.ts` | F-08.8 a comment typed on the running screen is saved when the field loses focus, without a Save button, and the timer keeps running | passing |
| F-08 | 1 | `tests/integration/sleep.spec.ts` | F-08.8 a comment typed on the past form is stored; whitespace only is stored as empty | passing |
| P-09 | 1 | `tests/integration/sleep.spec.ts` | P-09.S14 a sleep comment <img src=x onerror=alert(1)> shows as literal text on the running screen; no element, no dialog | passing |
| F-19 | 1 | `tests/integration/sleep.spec.ts` | F-19.8 a temporary default place is the default for a new sleep | passing |
| F-16 | 1 | `tests/integration/sleep.spec.ts` | F-16.26 one tap on a saved place chip on the chooser selects it; the new sleep is saved there | passing |
| F-16 | 1 | `tests/integration/sleep.spec.ts` | F-16.26 on the running screen a place chip saves as you go: the stored location changes and the timer keeps running | passing |
| F-06 | 1 | `tests/integration/sleep.spec.ts` | F-06.19 a sleep chooser with a typed comment + Back asks "Discard this entry?"; Keep editing stays; Discard leaves with no sleep saved | passing |
| F-04 | 1 | `tests/integration/sleep.spec.ts` | F-04.U6 N-01.15 the nav bar is shown and the update banner is absent on the sleep chooser, running screen and past form | passing |
| N-01 | 1 | `tests/integration/sleep.spec.ts` | N-01.3 every button, chip, input and textarea on the sleep chooser, running screen, past form, second-ask card and edit form is at least 60 px tall; Nap and Night at least 72 | passing |
| N-01 | 1 | `tests/integration/sleep.spec.ts` | N-01.3 the five rating buttons are each at least 60 x 60 px and sit in one row | passing |
| N-01 | 1 | `tests/integration/sleep.spec.ts` | N-01.3 the second-ask card (decision 100): all five rating buttons are at least 60 x 60 px, in one row, inside the card and inside the 390 px screen | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.10 skip, leave the running screen, reopen it: no prompt; Stop asks once more; Skip again and it is not asked a third time | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.10 a skip also holds after the app is closed and the running screen is opened in a new page | passing |
| F-15 | 1 | `tests/integration/sleep.spec.ts` | F-15.10 the skip belongs to one sleep: after skipping and stopping night 1, a new night is prompted at its start | passing |
| D-10 | 1 | `tests/integration/sleep.spec.ts` | D-10.8 TZ-02 through the UI: start a night sleep in New York, relaunch in Chicago, stop 2 h later: duration 2 h, startZone New York, endZone Chicago | passing |
| D-10 | 1 | `tests/integration/sleep.spec.ts` | D-10.11 TZ-02 midnight variant through the UI: start 11:30 PM EST, relaunch in Chicago, stop 12:30 AM CST (1:30 AM EST): duration 2 h across home midnight | passing |
| D-10 | 1 | `tests/integration/sleep.spec.ts` | D-10.8 TZ-02 on the running screen in Chicago: the start shows in its own zone (9:00 PM) and the elapsed time is 1:00:00 | passing |
| D-10 | 1 | `tests/integration/sleep.spec.ts` | D-10.9 TZ-04 running night timer, %s: started 10 PM, stopped 6 AM: %s h of real time, shown as %s | passing |
| N-01 | 1 | `tests/integration/sleep.spec.ts` | N-01.4 dark scan on the sleep chooser, the past form, the running screen (rating prompt open), the Home card, the second-ask card and the edit form | passing |
| F-04 | 1 | `tests/integration/hardening.spec.ts` | F-04.24 %s: Home still loads and a new %s starts in two taps; the bad record is left untouched | passing |
| F-04 | 1 | `tests/integration/hardening.spec.ts` | F-04.24 with a tampered running feed in the store, the feed chooser opens and shows Left and Right (no crash, no stale card) | passing |
| F-04 | 1 | `tests/integration/hardening.spec.ts` | F-04.24 with a tampered running sleep in the store, the sleep chooser opens and shows Nap and Night; a past sleep can still be saved | passing |
| F-01 | 1 | `tests/integration/hardening.spec.ts` | F-01.19 past feed minutes "%s" are refused ("Minutes are 1 to 120 for each side."), nothing is saved; "12" then saves | passing |
| F-01 | 1 | `tests/integration/hardening.spec.ts` | F-01.19 a bad value in the second row is refused too, and the first row stays as typed | passing |
| P-09 | 1 | `tests/unit/inspection/test-source-chars.test.ts` | P-09.S13 tests/%s has no literal invisible characters | passing |
| F-02 | 1 | `tests/integration/feed.spec.ts` | F-02.10 the running feed shows "Started 7:00 PM" as read-only text with a Change button; no Started chip, Now or time input is there until Change | passing |
| F-02 | 1 | `tests/integration/feed.spec.ts` | F-02.10 one tap on Change opens the time control on the running feed and moves nothing: the stored start stays 3 h old and no Undo shows | passing |
| F-02 | 1 | `tests/integration/feed.spec.ts` | F-02.10 running feed: Change then the Started chip %s sets the start to tap time - %s min and Undo restores the exact original (3 h old, startZone kept) | passing |
| F-02 | 1 | `tests/integration/feed.spec.ts` | F-02.10 / D-10 a feed started in New York, edited on a phone in Chicago: the picker is in New York time, startZone stays New York; Undo restores | passing |
| F-04 | 1 | `tests/integration/hardening.spec.ts` | F-04.23 / F-04.24 opening #/log/%s/<id> of %s directly: no crash, no running screen, a message and a way Home | passing |
| N-01 | 1 | `manual (system test)` | N-01.M2 on the iPhone, installed, light and dark: each chooser and the bottle form shows its main choices and Save without scrolling; Left and Right sit side by side and are easy to hit one-handed (design 10) | manual only – iPhone system test |
| N-01 | 1 | `tests/integration/layout.spec.ts` | (note) the three "sits in the lower half" tests in diaper.spec.ts, feed.spec.ts and sleep.spec.ts were removed; N-01.8 in layout.spec.ts replaces them | replaced by N-01.8 |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.13 the stored start equals ifStart: the new start is written, running and zone kept, localSeq bumped, dirty 1 | passing (already holds; pins the rule for #34/#35) |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.13 the stored start differs from ifStart: ConflictError with reason start-changed, and nothing is written (updatedAt, localSeq, dirty, start unchanged) | passing |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.13 the refusal message carries no user text: an entry with a sentinel comment and place name never shows it in the error | passing |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.13 with no opts, or no ifStart, update behaves as before (an absolute write succeeds whatever the stored start) | passing (already holds; pins the rule for #34/#35) |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.13 ifStart works on a running breast feed too: equal moves the first segment, different is refused with start-changed | passing |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.13 ifStart is only a guard on start: a comment patch with a different ifStart is refused too (nothing written) | passing |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.15 ifStart %s (own key present): ValidationError ifStart/bad-value and nothing is written | passing |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.15 an ifStart of 0 is a safe integer: it is compared (and refused as start-changed), not skipped as falsy | passing |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.15 {} as opts behaves as no ifStart | passing (already holds; pins the rule for #34/#35) |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.15 a deleted entry is ConflictError with NO reason, even when ifStart differs (the deleted check comes first) | passing (already holds; pins the rule for #34/#35) |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.15 a missing id is NotFoundError, with or without a valid ifStart | passing (already holds; pins the rule for #34/#35) |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.15 a bad ifStart on a missing id is a ValidationError: the ifStart check is rule 1, before the load | passing |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.15 a bad ifStart on a deleted entry is a ValidationError, not a ConflictError | passing |
| F-02 | 1 | `tests/unit/repo/update-if-start.test.ts` | F-02.15 the refusals leave localSeq and dirty exactly as they were | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 a rating patch keeps type and settle minutes; sets dirty, bumps localSeq, stamps updatedAt | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 a value written directly between the screen load and the call survives for every field not in the part | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 two calls started together ({ rating: 4 } and { settleMinutes: 20 }) both land | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 three calls started together for three different fields all land, whatever order they were issued in | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 works on a STOPPED sleep: the rating changes, end and zones stay | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 a missing id is NotFoundError and nothing is written | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 a deleted sleep is ConflictError and nothing is written | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 an entry of another kind (diaper, feed) is ConflictError and nothing is written | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 an invalid merged result (%s) is a ValidationError and nothing is written | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 the boundaries 0 and 240 minutes and ratings 1 and 5 are accepted | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.30 the patch survives a restart (it is stored, not held in memory) | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 a part with an extra key ({ rating: 3, foo: 1 }) is details/not-editable; nothing is written, not even the rating | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 an own __proto__ key (JSON.parse) is details/not-editable, and Object.prototype is untouched | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 other special own keys (constructor, prototype, toString) are details/not-editable | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 an inherited key is not read: a part whose prototype carries rating is "no key left" and writes nothing | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 an array, a string, a number, null and undefined are details/not-object | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 { rating: undefined } and {} write nothing: localSeq, dirty, updatedAt unchanged, and the entry comes back | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 a part equal to the stored values writes nothing | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 a no-op does not replace the undo result: the stored entry returned is the current one | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 a stored record whose details carry an extra key: after a valid patch the stored details have exactly type, rating, settleMinutes | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 stored details null is ConflictError and nothing is written (a damaged record is not repaired by a merge) | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 stored details that are an array or a string are ConflictError too | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 stored details that are damaged are refused even for a no-op part ({}): rule 5 comes before rule 6 | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 after every refused or no-op call Object.prototype has no new property and a fresh {} has no stray keys | passing |
| F-04 | 1 | `tests/unit/repo/update-sleep-details.test.ts` | F-04.35 error messages carry field and code only, never user text: a sentinel comment never appears in a refusal | passing |
| F-04 | 1 | `tests/unit/repo/running-feed-start.test.ts` | F-04.27 two segments after a Switch: the start moves segment 0 and the entry; startZone and the other segment are kept | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/unit/repo/running-feed-start.test.ts` | F-04.27 a start 1 min before the first switch (9:49 PM) is accepted | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/unit/repo/running-feed-start.test.ts` | F-04.27 a start past the first segment end (9:55 PM, switch at 9:50 PM): ValidationError details.segments[0].end/before-start, nothing written | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/unit/repo/running-feed-start.test.ts` | F-04.27 a start in the future (more than 5 min ahead) is a ValidationError and nothing is written | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/unit/repo/running-feed-start.test.ts` | F-04.27 a start exactly 5 min ahead is accepted (the same tolerance as every start) | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/unit/repo/running-feed-start.test.ts` | F-04.27 a single open segment: the start moves, the side and the open segment are kept | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/unit/repo/running-feed-start.test.ts` | F-04.27 start together with a details patch on a running feed is refused and nothing is written | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/unit/repo/running-feed-start.test.ts` | F-04.27 start together with a comment patch moves the start and sets the comment in one write | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/unit/repo/running-feed-start.test.ts` | F-04.27 on a STOPPED breast feed a start patch moves segments[0].start and the entry start only; zones and the other segment are kept (ADR 0042, replaces the derived-from-segments rejection) | passing |
| F-04 | 1 | `tests/unit/repo/running-feed-start.test.ts` | F-04.27 the moved start is stored: it survives a restart with the segments still contiguous | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 the cap is 20 ids | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 mark then was: true for that id, false for another id and false before any mark | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 the key lives in deviceMeta (device-local, no dirty or localSeq), not in sharedSettings | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 marking the same id twice keeps ONE copy | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 marking an id again moves it to the end: after 19 more ids the OLDEST other id is dropped, not the re-marked one | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 exactly 20 ids are all kept | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 the 21st id drops the oldest (the first one marked); 2 to 21 remain; the stored list never exceeds 20 | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 many more ids (50) never grow the stored list past 20; only the last 20 remain | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 the list survives a restart | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 a non-UUID id (%s) is a ValidationError id/bad-uuid and nothing is written | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 a bad id on an empty store writes no record at all | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 wasRatingSkipped never throws for a bad id: it is just false | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 a stored value that is %s reads as empty (no id is skipped, nothing throws) | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 marking an id over a stored value that is %s replaces it with a clean list of that one id | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 a list holding non-UUID items keeps only the valid ids: junk reads as not skipped and is dropped on the next mark | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/unit/repo/rating-skipped.test.ts` | F-15.11 a damaged list that is longer than the cap (30 valid ids) is cut to the last 20 by the next mark | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.31 a slow first write finishes before a fast second one starts; the log is A start, A end, B start, B end | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.31 never two at once: with five writes of different speeds the number running at a time never exceeds 1 | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.31 each run resolves to its own write result | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.31 a write queued after an earlier one finished still runs after the ones queued before it | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.31 a rejected write does not stop later writes: its own run rejects with its error, the next two still run | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.31 a write function that throws synchronously (not async) is also just a failed write: later ones run | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.31 idle() resolves only after everything queued so far has settled, a rejected write included | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.31 idle() on an empty queue resolves at once | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.31 idle() does not wait for writes queued after it was called | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.38 QUEUE_CLOSED is a symbol, so it can never be mistaken for a write result | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.38 writes queued before close() all run to the end and resolve with their results, in order | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.38 run after close() resolves to QUEUE_CLOSED and the write function is never called | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.38 a run after close() while an earlier write is still in flight is refused; the earlier write is not cancelled | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.38 a write that returns undefined resolves to undefined, not QUEUE_CLOSED; after close() every run gives the same signal | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.38 close() twice is harmless | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.38 idle() still resolves after close(), once the writes queued before it have settled | passing |
| F-04 | 1 | `tests/unit/ui/write-queue.test.ts` | F-04.38 a rejected write queued before close() still rejects its own caller, and close() still refuses new calls | passing |
| F-04 | 1 | `tests/unit/ui/can-edit.test.ts` | F-04.29 %s is ok on its own kind route | passing |
| F-04 | 1 | `tests/unit/ui/can-edit.test.ts` | F-04.29 a valid entry with a start in the future is still ok: structure only, no "not in the future" check | passing |
| F-04 | 1 | `tests/unit/ui/can-edit.test.ts` | F-04.29 a running timer that has run 25 h is ok (a forgotten timer must stay editable) | passing |
| F-04 | 1 | `tests/unit/ui/can-edit.test.ts` | F-04.29 %s on the %s route is wrong-kind | passing |
| F-04 | 1 | `tests/unit/ui/can-edit.test.ts` | F-04.29 the kind mismatch is reported before the validation: an INVALID diaper on the sleep route is wrong-kind, not unreadable | passing |
| F-04 | 1 | `tests/unit/ui/can-edit.test.ts` | F-04.29 %s is unreadable on its own route; canEdit is false | passing |
| F-04 | 1 | `tests/unit/ui/can-edit.test.ts` | F-04.29 %s on the %s route is unreadable (never throws) | passing |
| F-04 | 1 | `tests/unit/ui/can-edit.test.ts` | F-04.29 for every sample and every route kind: canEdit === (kind matches && validateEntry import is empty), and canEdit === (editBlock === ok) | passing |
| F-04 | 1 | `tests/unit/ui/can-edit.test.ts` | F-04.29 the guard does not write or change its input | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 a start after the first switch (9:30 PM, switch at 9:12 PM) gives start/after-first-switch | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 a start exactly at the first switch (9:12 PM) is refused too: at >= segments[0].end | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 a start 1 ms before the first switch is accepted | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 a start earlier than the current one (8:00 PM) is accepted | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 a single open segment has no first switch: any start is accepted by this check (nothing to compare) | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 with three segments only the FIRST switch matters: a start after segments[0].end is refused even if it is before the second switch | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 the check does not change its input | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 start/after-first-switch reads "The start must be before the first side switch." | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 the repository code details.segments[0].end/before-start gets the same text, never the fallback | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 the index is dropped before the lookup: [0] and [3] (and any index) give the one key details.segments.end/before-start | passing |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 an unknown code on an indexed segment field still falls back to "Please check this field." | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/unit/ui/running-feed-start.test.ts` | F-04.26 the existing texts are unchanged by the index rule | passing (already holds; pins the rule for #34/#35) |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 diaper chooser: Time, then Wet, Dirty, Both, then Optional (Location, Comment) | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 feed chooser (a bottle exists): Time; Left and Right; Repeat last bottle; Bottle... and Past feed...; then Optional | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 sleep chooser: Time; Nap, Night, Past sleep...; then Optional | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 bottle form: Time; amount, Breast milk, Formula; Save; then Optional | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 past feed form: Start; side rows and + Add side; Save; then Optional | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 past sleep form: Start and End first (like every other screen), then Nap/Night and the rating, then Save; Optional has Time to put down, Location, Comment | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 running feed: Started under the timer, then Switch, Ended right above Stop, then Optional (Location, Comment) | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 running sleep (night, prompt open): Started, rating prompt, Ended, Stop and save, then Optional (Time to put down, Location, Comment) | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 edit diaper: Time; Wet, Dirty, Both; Save; then Optional | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 edit bottle: Time; amount, Breast milk, Formula; Save; then Optional | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 edit sleep: Start; Nap/Night; Save; then Optional (Time to put down, Location, Comment) | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.5 edit stopped breast feed: its segments, then Save, then Optional (Location, Comment); no time control | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.6 diaper chooser at 390x844: Wet, Dirty and Both fit | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.6 feed chooser at 390x844 (no feed running, a previous bottle present): Left, Right, Repeat last bottle, Bottle... and Past feed... fit | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.6 sleep chooser at 390x844: Nap, Night and Past sleep... fit | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.6 bottle form at 390x844: amount, Breast milk, Formula and Save fit | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.6 running feed at 390x844: Stop fits | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.6 running sleep at 390x844, a rated night (prompt closed): Stop and save fits | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.6 running sleep at 390x844, a nap (prompt closed): Stop and save fits | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.6 running sleep at 390x844 with the night prompt open: all five rating buttons and Skip are fully visible | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.7 diaper chooser at 375x667: Wet, Dirty and Both fit | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.7 feed chooser at 375x667 (a previous bottle present): Left, Right, Repeat last bottle, Bottle... and Past feed... fit | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.7 sleep chooser at 375x667: Nap, Night and Past sleep... fit | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.7 bottle form at 375x667: amount, Breast milk, Formula and Save fit | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.8 thumb reach %s: Wet, Dirty and Both are not in the top third of the screen | passing (already holds; pins the rule for #34/#35) |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.8 thumb reach %s: Left, Right and Repeat last bottle are not in the top third | passing (already holds; pins the rule for #34/#35) |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.8 thumb reach %s: Nap and Night are not in the top third | passing (already holds; pins the rule for #34/#35) |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.8 thumb reach %s: Save on the bottle form is not in the top third | passing (already holds; pins the rule for #34/#35) |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.9 half-width pairs %s: Left and Right share a row (Left on the left, each at least 72 px tall and half the width); Bottle... and Past feed... share a row (each at least 60 x 60) | passing |
| N-03 | 1 | `tests/integration/layout.spec.ts` | N-03.2 two taps %s: Home > Feed > Left and Home > Feed > Right need no scrolling between the taps; the first segment has that side | passing |
| N-03 | 1 | `tests/integration/layout.spec.ts` | N-03.2 two taps %s: Home > Diaper > Wet and Home > Sleep > Night need no scrolling between the taps | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.9 feed chooser in dark mode at 390x844: the luminance checks pass with Left and Right side by side | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.9 feed chooser in dark mode at 375x667: the luminance checks pass | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.10 dark scan of the diaper chooser (Optional group visible) | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.10 dark scan of the sleep chooser (Optional group visible) | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.10 dark scan of the bottle form (Optional group visible) | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.10 dark scan of the running feed (Optional group visible) | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.10 dark scan of the running sleep with the rating prompt open (Optional group visible) | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.10 dark scan of the past sleep form (Night chosen, prompt open, Optional group visible) | passing |
| N-01 | 1 | `tests/integration/layout.spec.ts` | N-01.10 dark scan of the edit sleep form (Optional group visible) | passing |
| F-08 | 1 | `tests/integration/layout.spec.ts` | F-08.9 bottle form: a saved place chip and a comment set in the Optional group (below Save) are stored by Save | passing |
| F-08 | 1 | `tests/integration/layout.spec.ts` | F-08.9 bottle form: a NEW place name typed in the Optional group becomes the entry place (and is saved as a place) | passing |
| F-08 | 1 | `tests/integration/layout.spec.ts` | F-08.9 past sleep form: a saved place, a comment and Time to put down set below Save are stored by Save | passing |
| F-08 | 1 | `tests/integration/layout.spec.ts` | F-08.9 past sleep form: a NEW place name typed in the Optional group becomes the entry place | passing |
| F-08 | 1 | `tests/integration/layout.spec.ts` | F-08.9 an edit form: a comment typed in the Optional group is stored by Save (edit diaper) | passing |
| F-02 | 1 | `tests/integration/running-writes.spec.ts` | F-02.11 undo baseline on the running %s: Change, -15 min, close Change, Change again, -30 min, Undo restores the start from before the FIRST Change (zone kept); Undo then hides | passing |
| F-02 | 1 | `tests/integration/running-writes.spec.ts` | F-02.11 undo baseline on the running %s, after leaving and coming back: Undo is hidden until a new change, and the new baseline is the start at that visit's first Change | passing (already holds; pins the rule for #34/#35) |
| F-02 | 1 | `tests/integration/running-writes.spec.ts` | F-02.12 undo is compare-and-set on the running %s: two pages; A moves -15 min, B moves -30 min, A taps Undo: nothing is written, A explains why, Undo hides, A shows B's start | passing |
| F-02 | 1 | `tests/integration/running-writes.spec.ts` | F-02.14 no Undo without this visit's own write on the running %s: A opens Change and writes nothing, B changes the start: A shows no Undo and B's start stays stored | passing |
| F-02 | 1 | `tests/integration/running-writes.spec.ts` | F-02.10 running feed: Change then a picker time (9:00 PM EST) saves the new start at once: the first segment moves, the entry start follows, zone kept, still running; Undo restores the exact original | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.26 running feed: Left, Switch after 10 min, Change, a Started time after the switch shows "The start must be before the first side switch." under Started, writes nothing, and the control stays open | passing |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.26 a picker time after the first switch is refused with the same message and nothing is written | passing |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.32 running sleep: tap 3, Nap, type settle 20 and tap Stop and save without waiting: one stopped sleep with rating 3, type nap, settle 20, end set once, and no write after the stop | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.32 running feed: Change -15 min then Stop at once: the stored start is the -15 min value, the stop toast measures from it (15:00), and no write lands after the stop | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.33 no stale overwrite: two pages on the same running night; B rates 5; A (opened earlier) sets settle 20: stored rating 5 and settle 20, and A shows rating 5 without a reload | passing |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.33 no stale overwrite: B toggles Nap; A (still showing Night) rates 2: stored type nap and rating 2 | passing |
| F-15 | 1 | `tests/integration/running-writes.spec.ts` | F-15.12 the second ask patches one field: another page saved settle 30 and Nap meanwhile; tapping 4 stores rating 4 and keeps settle 30 and nap; a double tap is one write | passing (already holds; pins the rule for #34/#35) |
| F-15 | 1 | `tests/integration/running-writes.spec.ts` | F-15.12 the second ask on a sleep that was soft-deleted meanwhile (ConflictError): tapping 4 closes the card, shows "This sleep was deleted." and writes nothing | passing |
| F-15 | 1 | `tests/integration/running-writes.spec.ts` | F-15.12 the second ask on a sleep that is gone from the store (NotFoundError): tapping 4 closes the card, shows "This sleep was deleted." and writes nothing | passing |
| F-15 | 1 | `tests/integration/running-writes.spec.ts` | F-15.13 the edit form of a stopped night (rating 2) changes the type to Nap while another page set the rating to 4: Save says the entry changed and writes nothing; the other page's entry stays as saved | passing |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.34 running sleep: a settle typed (save pending), the entry is soft-deleted by a raw write and Back is clicked in the same task: Home stays on screen, one toast "A change to the running timer wasn't saved." with Open, no edit form over Home; Open goes to the running route | passing |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.34 running sleep with no conflict: a settle typed then Back (same task) is stored and nothing is shown | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.34 running feed: a comment typed (not blurred), the entry soft-deleted by a raw write and Back clicked in the same task: Home stays, one toast with Open, no edit form over Home | passing |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.34 running feed with no conflict: a comment typed then Back (same task) is stored and nothing is shown | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.36 page A on the running sleep has an unblurred comment and a pending settle 20; page B stops it: A shows the edit form and the stored entry has the comment and settle 20, with exactly one stop (end set once, by B) | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.37 a saved place chip tap and Stop and save in the same task: the stopped entry has that place and there is exactly one stop | passing |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.37 a "+ New" place name (Park) and Stop and save in the same task: the new place exists and is on the stopped entry | passing |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.39 a pending settle 20 is refused by validation (the stored type was made invalid by a raw write in the same task) and Stop is clicked: stopTimer is never called, an error shows, no "stopped" toast, the app does not go Home | passing (tightened in #40: focused typing, strict alert, no COULDNT_LOAD escape) |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.40 running sleep, %s: a pending settle 20 and an unblurred comment are stored without a blur or Back; the timer keeps running | passing |
| F-04 | 1 | `tests/integration/running-writes.spec.ts` | F-04.40 running feed, %s: an unblurred comment is stored without a blur or Back; the timer keeps running | passing |
| P-09 | 1 | `tests/integration/running-writes.spec.ts` | P-09.S20 the late-write toast (F-04.34 set-up) carries only app text; no img element, no dialog, no CSP violation | passing |
| P-09 | 1 | `tests/integration/running-writes.spec.ts` | P-09.S20 the refused Undo line on the running %s (F-02.12 set-up) is exactly the app text; no img element, no dialog, no CSP violation | passing |
| P-09 | 1 | `tests/integration/running-writes.spec.ts` | P-09.S20 the "Couldn't load this entry." screen for a damaged copy of the entry is exactly the app text and a Home button; no img element, no dialog, no CSP violation | passing (already holds; pins the rule for #34/#35) |
| P-09 | 1 | `tests/integration/running-writes.spec.ts` | P-09.S20 the after-first-switch message (F-04.26 set-up) is exactly the app text; no img element, no dialog, no CSP violation | passing |
| F-04 | 1 | `tests/integration/hardening.spec.ts` | F-04.28 opening #/log/%s/<id> of %s: "%s" and a Home button; no running screen, no edit form, no uncaught error, record unchanged | passing (already holds; pins the rule for #34/#35) |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.43 running feed: an unblurred comment, the entry soft-deleted by a raw write, then pagehide in the same task: the screen shows "This entry was deleted.", exactly ONE late toast with Open, and exactly one write attempt on entries after the raw delete (the comment write) | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.43 running sleep: a pending settle 20 and an unblurred comment, the entry soft-deleted by a raw write, then pagehide in the same task: "This entry was deleted.", exactly ONE late toast, and exactly two write attempts on entries after the raw delete (one per field) | passing |
| F-02 | 1 | `tests/integration/running-edges.spec.ts` | F-02.16 running %s: Change -15 min (saved), then a place chip, Undo and Back clicked in one task (the Undo waits behind the chip write): the start is restored or the late toast shows, never both unchanged and silent | passing |
| F-02 | 1 | `tests/integration/running-edges.spec.ts` | F-02.16 running %s: another page moved the start, then a place chip, Undo (refused by ifStart) and Back in one task: nothing is overwritten and the late toast says a change was not saved | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.44 running feed: in one task Stop is clicked and Switch is then read and clicked: Switch is disabled, the click writes nothing, and Home shows the "stopped" toast, not the late toast | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.44 running feed: a refused Stop (Ended typed before the start) re-enables Stop and Switch, stores nothing, and Switch then works | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.41 (a) running sleep, a real tap: a settle 20 typed in the focused box, then a real click on Stop (the blur queues the write first) and that write fails: Stop retries it, stores settle 20 and stops the timer in that one tap | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.41 (b) running sleep: a Nap tap whose write failed shows Night (the stored type) at once and after the refused Stop; a second Stop works and the stored type is the old one | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.41 (c) running sleep: a rating tap (4) whose write failed shows no rating selected (the stored one) at once and after the refused Stop; a second Stop works and the stored rating is the old one | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.41 (d) running feed: a place chip tap (Daycare) whose write failed shows Home (the stored place) pressed at once and after the refused Stop; a second Stop works and the stored place is Home | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.41 (e) running feed: a place chip tap that failed, then the same chip tapped again and stored, then Stop: stopped at the first Stop, with no error line | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.41 (f) running sleep: a rating 3 tap that failed, then 3 again and stored, then Stop: stopped at the first Stop, with no error line, stored rating 3 | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.41 (g) running sleep: a Nap tap that failed, then a rating tap that succeeds, then Stop: refused once (a success of another field does not clear the type failure); a second Stop works | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.42 (a) running %s: a place chip tap whose write fails leaves the stored place unchanged and shows the error; tapping the same chip again stores that place; a third tap writes nothing | passing (already holds; pins the rule, #40 rework) |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.42 (b) running %s: stored Home; Daycare then Home tapped in one task (Home is tapped while Daycare is in flight): the stored place ends as Home, after two place writes in that order | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.42 (c) running %s: stored Home; Daycare tapped twice in one task: one place write, stored Daycare | passing (already holds; pins the rule, #40 rework) |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.42 (d) running %s: stored Home; Daycare then Park tapped in one task with the Daycare write failing: Park is stored, and tapping Park again writes nothing | passing (already holds; pins the rule, #40 rework) |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.45 (a) running %s: a comment whose blur write failed, one more failure injected, then Stop: refused again with the error (the retry used the failure), nothing stored, the text still in the box, Stop enabled | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.45 (b) running %s: after (a), with storage recovered a second Stop stores the comment and stops the timer: exactly one stop, the comment written before end, the "stopped" toast, Home | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.45 (c) running %s: right after the failed blur the comment box is cleared (the saved comment is empty) and Stop tapped: the FIRST Stop stops the timer, no comment write, no error line | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.45 (d)(i) running %s: saved comment "a", "ab" typed and its blur write failed; the saved text "a" put back and Stop tapped: stopped at that tap, stored comment "a", no comment write | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.45 (d)(ii) running %s: saved comment "a", "ab" refused; Stop refused again; Back with the leaving retry failing (exactly one late toast); reopened, the box shows "a" and Stop stops with stored comment "a" | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.45 (e) running %s: after (a), Back with storage recovered stores the typed comment and shows no toast | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.45 (e) running %s: after (a), Back with the leaving retry failing leaves the stored comment unchanged and shows exactly one late toast with Open (never unchanged and silent) | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.45 running sleep, settle: a settle 20 blurred with a failed write stays in the box through a live update from another page (a rating set in page B); Stop with storage recovered stores settle 20 and stops | passing |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.46 running feed: a comment typed, the entry soft-deleted by a raw write, then blur and Stop in one task: one late toast with Open, the comment attempted once (Stop does not resend it), Stop not refused over it, the screen ends on the edit form "This entry was deleted." | passing (already holds; pins the rule, #40 rework) |
| F-04 | 1 | `tests/integration/running-edges.spec.ts` | F-04.46 running sleep: a settle 20 typed, the entry soft-deleted by a raw write, then blur and Stop in one task: one late toast with Open, the settle attempted once, Stop not refused over it, the edit form "This entry was deleted." | passing (already holds; pins the rule, #40 rework) |
| F-19 | 1 | `tests/integration/running-edges.spec.ts` | F-19.16 running %s: Daycare chosen with "until I clear it" while setTempLocation fails: the entry is at Daycare, no default is stored, the error shows; the choice made again applies the default with no second entry write; a further tap writes nothing; a new diaper defaults to Daycare | passing |
| F-02 | 1 | `tests/integration/running-edges.spec.ts` | F-02.16 running %s: Change -15 min (saved, Undo shown), then a new Started time -30 min, and in the same task Undo and Back: the new Change lands first, the Undo's captured ifStart no longer matches, so the stored start is -30 min and exactly one late toast shows | passing |
| F-02 | 1 | `tests/integration/running-edges.spec.ts` | F-02.17 running %s: Undo clicked twice in one task sends one write: the stored start is the original, no "changed on another screen" line, Undo hidden | passing |
| F-02 | 1 | `tests/integration/running-edges.spec.ts` | F-02.17 running %s: an Undo whose write fails is disabled while in flight, then enabled and still shown with the error; a second tap with storage recovered restores the start | passing |
| F-02 | 1 | `tests/integration/running-edges.spec.ts` | F-02.17 running %s: after a successful Undo a new Change (-5 min, saved) shows Undo again and enabled, and tapping it restores the start | passing (already holds; pins the rule, #40 rework) |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 a ValidationError on an input write is retryable: outcome { ok: false, retryable: true }, takeInputFailure() true, and its error is shown again | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 a plain Error (a rejected put, a quota error) on an input write is retryable: { ok: false, retryable: true }, takeInputFailure() true, shown again | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 ConflictError (with and without a reason) and NotFoundError are not retryable: { ok: false, retryable: false }, the late toast once, onConflict called, takeInputFailure() false | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 a second not-retryable failure gives no second toast (one late toast per screen) | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 a write on a closed queue (QUEUE_CLOSED) that carries input is not retryable: { ok: false, retryable: false } and the late toast once | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 a successful input write gives { ok: true, value } and calls onSettled({ ok: true }) | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 a failure of comment then a success of comment: takeInputFailure() is false (the later success of the same field deletes it) | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 a failure of rating then a success of comment: takeInputFailure() is true (a success of another field leaves it) | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 takeInputFailure() twice in a row: true, then false (the memory is cleared by the look) | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 one remembered failure per field: a newer failure of the same field replaces it, so it is shown again once, and every other field is shown too | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 after leave() any failure gives the late toast only and nothing is remembered or shown on the screen | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 (h) a comment write that rejects with a plain Error: the next queued closure sees onSettled({ ok: false, retryable: true }) already called and takeInputFailure() true | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 (h) the same with ConflictError: the next queued closure sees onSettled({ ok: false, retryable: false }) already called and takeInputFailure() false | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 (h) a NotFoundError and a success are visible to the next closure the same way | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 (i) a comment failure then clearFailure("comment"): takeInputFailure() is false | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 (i) clearFailure("rating") leaves a comment failure in place | passing |
| F-04 | 1 | `tests/unit/ui/running-writes.test.ts` | F-04.47 (i) clearFailure of a field with nothing remembered is harmless | passing |
| F-02 | 1 | `tests/unit/ui/started-change.test.ts` | F-02.18 (a) Change saved, Undo tapped, dispose(), then the queue runs: update(id, { start: baseline }, { ifStart: lastWritten }) with the values captured at the tap, and the old screen is not touched | passing |
| F-02 | 1 | `tests/unit/ui/started-change.test.ts` | F-02.18 (b) a Change queued, dispose(), then it lands: the old screen is not touched | passing |
| F-02 | 1 | `tests/unit/ui/started-change.test.ts` | F-02.18 (a) a newer Change that lands after dispose does not give an Undo tapped before it a newer ifStart than the one captured at its tap | passing |
| F-02 | 1 | `tests/unit/ui/started-change.test.ts` | F-02.18 (c) two Undo clicks before the queue runs make one update call, and Undo is disabled from the first click until that call settles | passing |
| F-02 | 1 | `tests/unit/ui/started-change.test.ts` | F-02.18 (c) after a successful Undo, a new Change shows Undo again and enabled | passing (already holds; pins the rule, #40 rework) |
| F-02 | 1 | `tests/unit/ui/started-change.test.ts` | F-02.18 (d) an Undo whose update rejects with a plain Error: Undo is enabled again and still shown; a second tap sends the same compare-and-set | passing |
| F-02 | 1 | `tests/unit/ui/started-change.test.ts` | F-02.18 (d) an Undo refused by ifStart (start-changed) hides Undo and shows the refused line; it is not enabled again | passing (already holds; pins the rule, #40 rework) |
| F-15 | 1 | `tests/unit/ui/rating-ask.test.ts` | F-15.14 a tap on 4 makes exactly one repository call, updateSleepDetails(id, { rating: 4 }), and no get, update or any other call | passing (already holds; pins the rule, #40 item 5) |
| F-15 | 1 | `tests/unit/ui/rating-ask.test.ts` | F-15.14 a second tap while the first write is still in flight adds no call | passing (already holds; pins the rule, #40 item 5) |
| F-15 | 1 | `tests/unit/ui/rating-ask.test.ts` | F-15.14 ConflictError (deleted or no longer a sleep) and RecordNotFoundError (gone) each close the card, toast "This sleep was deleted.", and make no second call | passing (already holds; pins the rule, #40 item 5) |
| F-15 | 1 | `tests/unit/ui/rating-ask.test.ts` | F-15.14 any other error keeps the card with "Couldn't save the rating. Try again."; tapping 5 makes exactly one more call, updateSleepDetails(id, { rating: 5 }) | passing (already holds; pins the rule, #40 item 5) |
| F-15 | 1 | `tests/unit/ui/rating-ask.test.ts` | F-15.14 Skip makes no repository call and closes the card | passing (already holds; pins the rule, #40 item 5) |
| F-15 | 1 | `tests/unit/ui/rating-ask.test.ts` | F-15.15 a failed write of 4 leaves 4 shown as selected; tapping 4 again sends rating 4 (not null), the card closes, and the stored rating ends as 4 | passing |
| N-07 | 1 | `tests/unit/db/version-guard.test.ts` | N-07.9 refuses a newer database with the same stores: rejects with a VersionError that classifies as db-too-new | passing |
| N-07 | 1 | `tests/unit/db/version-guard.test.ts` | N-07.9 nothing is written: entries, places, sharedSettings and deviceMeta are exactly as before (rows from the newer app, unchanged) | passing |
| N-07 | 1 | `tests/unit/db/version-guard.test.ts` | N-07.9 no seeding on refusal: a newer database with empty settings tables stays empty (no deviceId, no Home place, no homeZone, no persisted flag) | passing |
| N-07 | 1 | `tests/unit/db/version-guard.test.ts` | N-07.9 storage.persist() is not requested for a refused database | passing |
| N-07 | 1 | `tests/unit/db/version-guard.test.ts` | N-07.9 the refusal closes its own connection: no connection opened by openDb is still open when it rejects (fails if the guard omits db.close()) | passing |
| N-07 | 1 | `tests/unit/db/version-guard.test.ts` | N-07.9 after a refusal the newer app can still upgrade the database straight away | passing |
| N-07 | 1 | `tests/unit/db/version-guard.test.ts` | N-07.9 a patched current-version database (Dexie schema-patch missing the running index) opens normally and keeps its rows | passing |
| N-07 | 1 | `tests/unit/db/version-guard.test.ts` | N-07.9 control: a frozen v1 database still opens and keeps its rows | passing (guards the fix) |
| N-07 | 1 | `tests/unit/db/version-guard.test.ts` | N-07.9 control: a brand-new database opens at the current version and is seeded | passing (guards the fix) |

## #12 Export and import JSON and CSV (D-09): failing tests written before the code

Tests for `docs/design/export-import.md` section 13. They fail until #12 is built (missing modules under `src/io/`, `src/repo/backup.ts`, `src/domain/rebuild.ts`, `src/ui/files.ts`, `src/ui/view/*-vm.ts`, `src/ui/screens/import.ts`; the `.gitignore` line for the fixture guard). Exceptions: `tests/unit/repo/clean-details-parity.test.ts` pins today's repository output and passes before and after the `cleanDetails` move. Within `validate-bounds.test.ts` and `parent-name-normalise.test.ts` some cases pass today (they pin behaviour that must not change). The Playwright specs (`export.spec.ts`, `import.spec.ts`) were listed with `playwright test --list`, not run. Manual cases:

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.30 Export backup (JSON) then Save file: the shared File has the right name and type, its text passes the import check, "Last exported" shows the time and the check hint | passing |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.30 / D-09.15 share rejecting with AbortError (the sheet was closed): "Not saved.", the panel stays ready, lastExportAt is not set | passing |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.30 / D-09.15 share failing (not an abort): "Couldn't open the share sheet." with a Download button and the iCloud Drive warning; lastExportAt is not set until the download | superseded by ADR 0040 tests below |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.30 / D-09.15 with no navigator.share: Save file starts a download of the same file, the iCloud Drive warning shows, lastExportAt is set | superseded by ADR 0040 tests below |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.30 Cancel on the ready panel closes it and writes nothing | passing |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.13 if the file cannot be checked (JSON.stringify returns damaged text) the export fails: no file is offered and nothing is shared | passing |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.31 Export spreadsheet (CSV): the file has the BOM and current header, =1+1 becomes '=1+1, a deleted entry is not in it, and the panel says so | passing |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.34 Settings > Data: the three buttons are touch targets of at least 60 px and Import a backup opens #/settings/import | passing |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.34 the export panel buttons (Save file, Cancel) are touch targets of at least 60 px | passing |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.34 / N-02.3 Settings with the Data section and the ready export panel use the dark tokens | passing |
| P-09 | 1 | `tests/integration/export.spec.ts` | P-09.S22 export with {available, unavailable} sharing: every request is same-origin, none is a fetch, XHR, socket or beacon, no CSP violation | available passed; unavailable red for #71 |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.32 export from one phone, import into a fresh empty one: the stores are equal apart from dirty and localSeq, and nothing else on the phone changes | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.33 choose a file, see the summary, Cancel: every store is unchanged | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.33 after importing a file, choosing it again says everything is already here, with no Import button; nothing changes | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.33 the summary of a file made by this phone says so | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.34 %s: reason text, "Nothing was changed", no Import button, stores unchanged | passing |
| D-09, F-04 | 1 | `tests/integration/import.spec.ts` | D-09.34 F-04 a running timer on the phone and another phone's running sleep in the file: accepted, both run | passing |
| D-09, F-04 | 1 | `tests/integration/import.spec.ts` | D-09.34 F-04 a running sleep on the phone and 5 more from the same phone in the file: the running-timer text, nothing changed | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.34 a bad record is listed as app text with each variable part in a bdi, and Choose another file returns to the picker | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.34 touch targets on the import screen: the file chooser, Import, Cancel, Choose another file are at least 60 px | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.34 / N-02.3 the picker, the summary and a refusal use the dark tokens | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.35 export: a stored entry dated in the year 2200 is kept in the file as unreadable and the panel says the times are in the future and to check the date and time | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.35 import: a file with an entry dated in the year 2200 is refused with the same future-time text; nothing changes | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.37 a file that deletes 1 feed and 1 sleep shows the deletion block, "Import 1 new, delete 2", a second step, Back writes nothing, Delete and import writes | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.37 "Export this phone first" is shown when the plan updates or deletes, opens the export panel and writes no data; it is hidden when the file only adds | passing |
| D-09 | 1 | `tests/unit/ui/import-export-first.test.ts` | D-09.37 updates that are only untouched seed settings (localSeq 1, rev null): the offer is hidden | passing |
| D-09 | 1 | `tests/unit/ui/import-export-first.test.ts` | D-09.37 a repair of a damaged local record (local-unreadable): the offer is shown | passing |
| D-09 | 1 | `tests/unit/ui/import-export-first.test.ts` | D-09.37 a seed update together with a repair: the offer is shown | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.37 a file that only adds shows no deletion block and no second step: one tap imports | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.37 a seed change is listed: "Home time zone" to America/Chicago and "Home is renamed" to Casa | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.37 / P-09.S21 a valid file renaming Home to an img tag shows that literal text inside a bdi, with no img element and no dialog | passing |
| P-09 | 1 | `tests/integration/import.spec.ts` | P-09.S21 %s: only app text and numbers on the page, no img, dialog, CSP violation or console text with the sentinel | passing |
| P-09 | 1 | `tests/integration/import.spec.ts` | P-09.S21 the sentinel in a valid file (a comment, an unknown key) is stored as data but never shown on the import screen | passing |
| P-09 | 1 | `tests/integration/import.spec.ts` | P-09.S22 import of a valid file: every request is same-origin, none is a fetch, XHR, socket or beacon, no CSP violation | passing |
| P-09 | 1 | `tests/unit/domain/rebuild.test.ts` | P-09.S19 own returns an own property and undefined for an inherited one | passing |
| P-09 | 1 | `tests/unit/domain/rebuild.test.ts` | P-09.S19 own of %j (not an object) is undefined | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 a valid %s rebuilds to an equal object with exactly the 16 keys in canonical order | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 unknown keys at the top level, in details, location, amount and segments are dropped | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 a missing field stays undefined: no defaults are filled (sleep rating, segment endZone, comment) | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 nothing is normalised: an un-normalised comment and name are passed on as they are | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 a value that is not an object where one is expected is passed through for validation | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 breast segments that are not an array are passed through; a segment that is not an object is passed through | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 rebuildEntry(%j) does not throw | passing |
| P-09 | 1 | `tests/unit/domain/rebuild.test.ts` | P-09.S19 an inherited property is not read as data (top level, details, location, segment) | passing |
| P-09 | 1 | `tests/unit/domain/rebuild.test.ts` | P-09.S19 __proto__, constructor and prototype keys are never copied (entry, details, location, segment, amount) | passing |
| P-09 | 1 | `tests/unit/domain/rebuild.test.ts` | P-09.S19 place and setting rebuilds also ignore __proto__, constructor and prototype and inherited values | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 a place rebuilds to id, name, schemaVersion, createdBy, createdAt, updatedAt, rev, deleted; dirty, localSeq and extras are dropped | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 a setting rebuilds to key, value, schemaVersion, updatedAt, rev | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 a tempLocation value is rebuilt to { placeId, name }; null stays null; a parent name stays as is | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 diaper, sleep and bottle keep the per-kind keys and drop the rest | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 the new breast branch rebuilds { method, segments } and drops an unknown key in details and in a segment | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 the new breast branch does not fill a missing zone (that stays completeSegments in the repository) | passing |
| D-09 | 1 | `tests/unit/domain/rebuild.test.ts` | D-09.29 unrecognised shapes pass through for validation: a string, null, an unknown method, an unknown kind | passing |
| P-09 | 1 | `tests/unit/domain/rebuild.test.ts` | P-09.S19 cleanDetails reads own properties only | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 LATEST_TIME_MS is 2100-01-01T00:00:00Z | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 validateEntry reports too-late in %s mode | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 start = 8.7e15 (a safe integer Date and Intl cannot format) is too-late | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 start in the year 2200 is too-late | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 an end after LATEST_TIME_MS is too-late (start 2099-12-31T23:00Z, end 2100-01-01T01:00Z, a 2 h interval) | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 a breast-segment time after LATEST_TIME_MS is too-late | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 createdAt and updatedAt after LATEST_TIME_MS are too-late | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 a start of exactly LATEST_TIME_MS is not too-late and LATEST + 1 ms is | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 2099-12-31T23:59:59.999Z as start, createdAt and updatedAt is valid in import mode | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 a place with createdAt and updatedAt after LATEST is too-late (%s mode) | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 a place at 2099-12-31T23:59:59.999Z is valid | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 a shared setting with updatedAt after LATEST is too-late (%s mode) | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 a shared setting at 2099-12-31T23:59:59.999Z is valid | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.35 a shared setting with updatedAt 0 is too-early and 1.5 is not-integer | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 entry rev %s is bad-rev | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 place rev %s is bad-rev | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 setting rev %s is bad-rev | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 rev %s is accepted on an entry, a place and a setting | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 accepts the three key forms with good values | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 key %j is key/unknown-key | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 homeZone with a bad zone is value/bad-zone | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 tempLocation %s is value/bad-value | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 parentName follows the place-name rule: not-normalized, length, no-visible | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 schemaVersion other than SCHEMA_VERSION after migration is schemaVersion/mismatch | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 never throws on odd input and returns issues | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 home with deleted = 1 is deleted/home-permanent in %s mode | passing |
| D-09 | 1 | `tests/unit/domain/validate-bounds.test.ts` | D-09.29 a live home and a removed ordinary place are valid | passing |
| D-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | D-09.34 src/%s exists | passing |
| P-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | P-09.S22 the scan has files to look at (src/io has the design-11 modules, src/ui/files.ts exists) | passing |
| P-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | P-09.S22 no file in src/io or src/ui/files.ts uses %s | passing |
| P-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | P-09.S22 no URL literal (http://, https://, ws://, a protocol-relative //host/ string) in those files | passing |
| P-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | P-09.S22 the scan itself catches each kind | passing |
| P-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | P-09.S22 src/io/ is pure: it imports no Dexie, no repo, no ui and no db module except the migration runner | passing |
| P-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | P-09.S22 src/io/ has no DOM: no document, window, navigator, localStorage, indexedDB or HTMLElement | passing |
| P-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | P-09.S22 src/io/ does not eval: no eval( and no new Function | passing |
| D-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | D-09.27 the scanner finds a try, a catch and a .catch() inside a transaction callback, and ignores one outside | passing |
| D-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | D-09.27 backup.ts opens a write transaction, and its callback contains no try, catch or .catch() | passing |
| D-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | D-09.27 the errors are mapped outside the transaction: backup.ts has a catch (for write-failed) at all | passing |
| D-09 | 1 | `tests/unit/inspection/export-import-scan.test.ts` | D-09.27 backup.ts never hard-deletes (D-05.4: no delete, bulkDelete or clear on a table) | passing |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 there is no "!tests/fixtures/**" line (it would re-allow any file under tests/fixtures) | passing |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 every exception ("!" line) names one fixture file: no wildcard and no directory | passing |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 the ignore patterns for real exports are still there: *export*.json, *.csv, baby-tracker-*.json and .txt, *baby-tracker-[0-9]* | passing (#85) |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 there is at least the frozen v1-sample.json | passing |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 %s: every UUID is synthetic | passing |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 the id check accepts the design's two patterns and rejects an ordinary random v4 | passing |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 the guard finds a made-up real-looking export | passing |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 the scan finds the tracked files, inside tests/ and outside it | passing (#85) |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 no tracked file is named like an export (except the listed exceptions, none today) | passing (#85) |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 the name check flags the backup as .txt and every renamed copy of it | passing (#85) |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 git itself ignores each of those names, at the root and under tests/fixtures | passing (#85) |
| P-09 | 1 | `tests/unit/inspection/fixture-guard.test.ts` | P-09.S23 the name check flags the app's export names and any csv, and not ordinary files | passing (#85) |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 the file starts with a byte-order mark (U+FEFF) | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 the current header columns are in order (no deleted, rev or schema_version) | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 an empty database still gives the BOM and the header, and no rows | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 row ends are CRLF: outside quotes there is no bare LF and no bare CR | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 every data cell is quoted | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 a comment with quotes and a line break round-trips through an RFC 4180 reader | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 one row per live entry, sorted by start then id | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 a running sleep is a row with running "true" and empty end columns and duration_min | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 a tombstone is not a row; unreadable records are not rows and are counted | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 places and shared settings are not in the CSV | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.16 buildCsv never throws on a fuzzed snapshot of raw records | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.17 TZ-02 sleep with home New York: day 2027-01-14, 21:00 to 23:00 home, 22:00 Chicago local, 120 min | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.17 with home zone Los Angeles the home columns change (18:00 to 20:00 PST) and the UTC and local columns do not | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.17 the home day can differ from the UTC day: 2027-01-15T02:00Z is still 14 Jan in New York | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.17 TZ-04 spring forward night: 10 PM EST 13 Mar to 6 AM EDT 14 Mar is 420 min | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.17 TZ-04 fall back night: 10 PM EDT 6 Nov to 6 AM EST 7 Nov is 540 min | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.17 minute values are rounded to 2 decimals with no trailing zeros: 7.5 min and 12m20s = 12.33 | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.17 the CSV output does not depend on the host time zone: a diaper at 02:50Z shows 21:50 on 15 Jan in New York | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.18 a 4 oz bottle and a 120 ml bottle keep value and unit as entered (no conversion) | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.18 the data-model 2.4.1 breast feed: left 12, right 10, feeding 22, duration 25 and the segments cell | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.18 a running breast feed has "-" for the open end and empty minute columns | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.18 a segment whose zones differ keeps each zone in the segments cell (a Chicago stop) | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.18 sleep rating and settle_min: nap rating 3 settled in 10 min; unrated night has both empty | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.18 diaper subtype is wet, dirty or both; solids columns stay empty | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.18 location: Home gives name Home and place id home; a saved place gives its id; a typed place has an empty id | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.18 created_by is the device UUID; created_by_name comes from a valid parentName setting, empty otherwise | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.18 the CSV never converts units: oz and ml rows sit side by side and no converted column exists | passing |
| P-09 | 1 | `tests/unit/io/export-csv.test.ts` | P-09.S18 a value starting with %s gets a leading apostrophe and is quoted | passing |
| P-09 | 1 | `tests/unit/io/export-csv.test.ts` | P-09.S18 a value that is only a trigger character is neutralised too | passing |
| P-09 | 1 | `tests/unit/io/export-csv.test.ts` | P-09.S18 %j is only quoted, not changed | passing |
| P-09 | 1 | `tests/unit/io/export-csv.test.ts` | P-09.S18 inner quotes are doubled and the cell is wrapped in quotes; an empty value is "" | passing |
| P-09 | 1 | `tests/unit/io/export-csv.test.ts` | P-09.S18 a value that already starts with an apostrophe is not touched again | passing |
| P-09 | 1 | `tests/unit/io/export-csv.test.ts` | P-09.S18 end to end: location_name, comment and created_by_name starting with = are neutralised in the file | passing |
| P-09 | 1 | `tests/unit/io/export-csv.test.ts` | P-09.S18 end to end: every cell of every row that starts with a trigger character starts with an apostrophe | passing |
| P-09 | 1 | `tests/unit/io/export-csv.test.ts` | P-09.S18 an entry stored with startZone +01:00 gives the start_zone cell '+01:00 (the engine accepts the offset zone) | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.35 a stored entry with start = 8.7e15 does not throw, is not a row and is counted unreadable | passing |
| D-09 | 1 | `tests/unit/io/export-csv.test.ts` | D-09.35 a stored entry with start 2 days after now is left out of the CSV and counted unreadable | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.1 format, schemaVersion, exportedAt, exportedBy and appVersion | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.1 all 6 entries are there, including the tombstone and the running timer | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.1 both places (including the removed one) and both settings are there | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.1 no dirty or localSeq anywhere in the file | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.1 no deviceMeta value: the deviceId appears only as exportedBy and createdBy | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.1 counts: 1 diaper, 3 sleeps, 2 feeds, 1 deleted, 1 running, 2 places, 2 settings, 0 unreadable | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.1 with no bad records the unreadable key is absent | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.1 an empty database still gives a valid envelope | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.1 the stored records are not changed by the export | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.11 each entry has exactly the 16 canonical keys in order, whatever order the stored keys had | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.11 stray stored keys at the top level, in details, location and segments are not exported | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.11 entries are sorted by start then id; places home first then by id; settings by key | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.11 two exports of the same data are identical apart from exportedAt | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.12 the export does not throw and the readable records are unaffected | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.12 every bad record is in `unreadable` with its table, none is in `entries` | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.12 the unreadable copies are JSON-safe: [unsupported], epoch ms, null, [cycle], [truncated] | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.12 an unreadable record carries no dirty or localSeq | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.12 the whole file still serialises to JSON | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.12 an unreadable record is not imported later: the check counts it and refuses nothing | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.13 a mixed export is accepted and every count matches | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.35 a stored entry with start = 8.7e15 goes to unreadable, not to entries | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.35 a stored entry with start 2 days after now (exportedAt) is unreadable (rule 2) | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.35 a start exactly 1 day after now is readable; 1 day + 1 ms is not | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.35 createdAt or updatedAt more than 1 day after now also makes the record unreadable | passing |
| D-09 | 1 | `tests/unit/io/export-json.test.ts` | D-09.35 a breast-segment time 2 days after now makes the feed unreadable | passing |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.14 2026-12-10T14:30Z with home zone New York is baby-tracker-2026-12-10-0930.json | passing |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.14 the csv extension gives baby-tracker-2026-12-10-0930.csv | passing |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.14 the txt extension gives baby-tracker-2026-12-10-0930.txt | passing |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.14 it uses the home zone, not the host zone: %s | passing |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.14 the day changes with the home zone: 2027-01-16T03:00Z is 10:00 PM on 15 Jan in New York | passing |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.14 midnight is 0000 (not 2400): 2027-01-16T05:00Z is 00:00 EST on 16 Jan | passing |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.14 daylight saving: 2027-03-14T07:30Z is 3:30 AM EDT (02:00 EST was skipped); 06:59Z is 1:59 AM EST | passing |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.14 fall back: 2027-11-07T05:30Z is 1:30 AM EDT; 06:30Z is 1:30 AM EST (the repeated hour) | passing |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.14 %s %s .%s matches the name pattern and nothing else | passing |
| D-09 | 1 | `tests/unit/io/import-check-versions.test.ts` | D-09.9 a v2 envelope holding a v1 entry and a v2 entry imports both, each migrated from its own version | passing |
| D-09 | 1 | `tests/unit/io/import-check-versions.test.ts` | D-09.9 an envelope at version 3 (newer than this pretend app) is refused before any record is migrated | passing |
| D-09 | 1 | `tests/unit/io/import-check-versions.test.ts` | D-09.9 in a v1 envelope a record claiming version 2 is schemaVersion/newer-record (a record cannot be newer than its file) | passing |
| D-09 | 1 | `tests/unit/io/import-check-versions.test.ts` | D-09.9 a v1 envelope with only v1 records is migrated up from version 1 and accepted | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.5 schemaVersion = SCHEMA_VERSION + 1 is refused with reason newer | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.5 a much newer version (SCHEMA_VERSION + 50) is refused with reason newer | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.5 a file at the current version is accepted | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.9 a newer envelope whose arrays hold garbage is refused with `newer`, and migrateRecord is never called | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.9 envelope schemaVersion %s is bad-version | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.9 an envelope with no schemaVersion is bad-version | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.9 a record with schemaVersion above the envelope's is entries/schemaVersion/newer-record | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.9 a record with schemaVersion %s is schemaVersion/bad-version | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.9 a record with no schemaVersion is schemaVersion/bad-version (also a place and a setting) | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.9 every record is migrated from its OWN version (the spy sees the record's version, once per record, per table) | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.9 a migration that throws is record/migrate-failed, not a crash | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.9 a record that is not an object is record/not-object (a string, a number, null, an array) | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 invalid JSON is not-json, including a stack-overflow depth and a message-free refusal | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 %s is not-export | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 a wrong format (%s) is not-export | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 a missing format is not-export | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 %s is bad-envelope | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 more records than a cap is too-many-records, per list (small injected limits) | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 exactly at a cap is accepted; limits "none" lifts the caps | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 a leading BOM (U+FEFF) is accepted; two are not | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 unknown envelope keys are ignored | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 valid metadata is kept: schemaVersion, exportedAt, exportedBy, appVersion | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 exportedAt %s becomes null: no refusal | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 exportedAt at 2020-01-01 and at 2100-01-01 is kept | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 exportedBy %j becomes null | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 appVersion %j becomes null | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 appVersion %j is kept | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 an `unreadable` list is counted and never read: any garbage in it is fine | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 without an `unreadable` list unreadableInFile is 0 | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.19 a refusal at file level carries no problems and no text from the file | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.4 one bad entry among valid ones: bad-records, one problem at its index, and no CheckedFile | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.4 a bad place and a bad setting each refuse the file | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.4 problems from all three tables are collected together (the list is complete) | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.4 a file with only valid records yields a CheckedFile with the rebuilt records in file order | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.4 import mode: a record from a phone whose clock was ahead (a start a year later) passes the check itself | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.4 a time above LATEST_TIME_MS (year 2200) or 8.7e15 is a too-late problem | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 every problem has exactly table, index, kind, field and code; field is a fixed path | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 a record with kind "<img src=x>" (or any unknown kind) has kind null | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 the list stops at 50 problems and problemCount is the full count | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 a duplicate entry id is entries/id/duplicate; a duplicate place id and a duplicate setting key too | passing |
| D-09, F-04 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 F-04 2 and 5 running %s timers of one phone are accepted (ADR 0078) | passing |
| D-09, F-04 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 F-04 a 6th running %s timer of one phone is running/duplicate-timer at that record (ADR 0078) | passing |
| D-09, F-04 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 F-04 running timers are counted per kind and per creating phone: 5 of each are accepted (ADR 0078) | passing |
| D-09, F-04 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 F-04 deleted running timers are not counted toward the 5 (ADR 0078) | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 one running sleep and one running feed together are fine; a deleted running sleep does not count | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 a home place tombstone is places/deleted/home-permanent | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 an unknown setting key is sharedSettings/key/unknown-key | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 an un-normalised comment, location name or parentName is not-normalized (nothing is cleaned silently) | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 rev %s is bad-rev (entry, place, setting) | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 a breast segment without endZone is refused: no zone is filled in, no throw | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 a sleep without the rating key is refused (not filled with null) | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 breast `segments` that is an object, and a segment that is a string, are refused with no throw | passing |
| D-09 | 1 | `tests/unit/io/import-check.test.ts` | D-09.20 a refusal never changes anything it was given (the text is parsed fresh each time) | passing |
| P-09 | 1 | `tests/unit/io/import-check.test.ts` | P-09.S19 unknown keys at the top level, in details, location, segments, amount and the tempLocation value are dropped | passing |
| P-09 | 1 | `tests/unit/io/import-check.test.ts` | P-09.S19 the envelope and every record level holding __proto__, constructor and prototype keys import normally | passing |
| P-09 | 1 | `tests/unit/io/import-check.test.ts` | P-09.S19 entries with ids "__proto__", "constructor" and "hasOwnProperty" are refused with id/bad-uuid, never crash | passing |
| P-09 | 1 | `tests/unit/io/import-check.test.ts` | P-09.S19 settings with the keys "__proto__", "constructor" and "hasOwnProperty" are refused with key/unknown-key | passing |
| P-09 | 1 | `tests/unit/io/import-check.test.ts` | P-09.S19 two records whose id or key already failed validation are not also reported as duplicate | passing |
| P-09 | 1 | `tests/unit/io/import-check.test.ts` | P-09.S19 an entry whose id is a real id and a file with entries holding "__proto__" as the whole record are safe | passing |
| D-09 | 1 | `tests/unit/io/import-fuzz.test.ts` | D-09.39 the valid base file is accepted and plans (sanity for the generator) | passing |
| D-09 | 1 | `tests/unit/io/import-fuzz.test.ts` | D-09.39 2,000+ generated inputs: a result every time, nothing thrown, nothing written to the console | passing |
| D-09 | 1 | `tests/unit/io/import-fuzz.test.ts` | D-09.39 %s: a refusal (not-json, not-export, bad-envelope or bad-records), no throw | passing |
| D-09 | 1 | `tests/unit/io/import-fuzz.test.ts` | D-09.39 a 200,000-deep array inside `unreadable` is counted and never read: no throw | passing |
| D-09 | 1 | `tests/unit/io/import-fuzz.test.ts` | D-09.39 5 MB strings in a comment, a place name and a setting key and value are refused without a throw | passing |
| D-09 | 1 | `tests/unit/io/import-fuzz.test.ts` | D-09.39 planMerge on garbage instead of a CheckedFile, and on garbage locals, returns a PlanResult and does not throw | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 plain objects, arrays, strings, booleans, null and finite numbers are copied as they are | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 a number that is not finite becomes null | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 a Date becomes its epoch ms; an invalid Date becomes null | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 %s becomes "[unsupported]" | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 a cycle becomes "[cycle]" and the rest of the object is kept | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 the same object used twice (not a cycle) is copied both times | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 only own enumerable properties are copied | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 nesting beyond depth 16 becomes "[truncated]"; shallow nesting is kept whole | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 a 200,000-deep array does not overflow the stack and ends in "[truncated]" | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 an array of 1,000 items is kept; 1,001 items becomes "[truncated]" | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 an array of 5,000 items becomes "[truncated]" | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 an object with 200 keys is kept; 201 keys becomes "[truncated]" | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 a throwing getter, a revoked proxy and a symbol do not throw | passing |
| D-09 | 1 | `tests/unit/io/json-safe.test.ts` | D-09.12 the result of a mixed record is stable through JSON.stringify and JSON.parse | passing |
| P-09 | 1 | `tests/unit/io/json-safe.test.ts` | P-09.S19 a record with an own "__proto__" key does not pollute and the copy keeps the Object prototype | passing |
| N-10 | 1 | `tests/unit/io/limits.test.ts` | N-10.2 IMPORT_MAX_BYTES is 25 MiB | passing |
| N-10 | 1 | `tests/unit/io/limits.test.ts` | N-10.2 record caps in a file: 60,000 entries, 1,000 places, 6,000 settings, 10,000 unreadable | passing (#184) |
| N-10 | 1 | `tests/unit/io/limits.test.ts` | N-10.2 totals on the phone after the merge: 60,000 entries, 1,000 places, 1,000 settings other than pair records, 5,000 pair records | passing (#184) |
| N-10 | 1 | `tests/unit/io/limits.test.ts` | N-10.2 the storage budget is N-10's 100 MB (decimal: 100 * 1000 * 1000) | passing |
| N-10 | 1 | `tests/unit/io/limits.test.ts` | N-10.2 the plan-time future allowance is exactly one day | passing |
| N-10 | 1 | `tests/unit/io/limits.test.ts` | N-10.2 at most 50 problems are listed | passing |
| N-10 | 1 | `tests/unit/io/limits.test.ts` | N-10.2 the largest import (60,000 entries at about 1 KB each) fits N-10's budget with room to spare | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.3 an identical record is unchanged (the stored dirty and localSeq do not matter) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.3 a record whose comment differs is skipped (local-differs) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.3 clocks are not used: the file's updatedAt a year later, or a year earlier, changes nothing | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.3 a difference in %s is local-differs | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.3 the same holds for a place and a setting that differ (not seeds: localSeq 2) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.21 a file tombstone over a live local entry is updated (tombstone) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.21 a local tombstone against a live file copy is skipped (local-deleted) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.21 both deleted, other fields differ: unchanged (local bytes stay) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.21 both deleted and identical: unchanged | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.21 a tombstone for an id this phone has never seen is new, and counts in newDeleted | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.21 a place tombstone over a live place is updated (tombstone) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.21 a file tombstone for the place that is this phone's temporary default is skipped (temp-default) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.21 willDelete counts live local records the file marks deleted: per kind, places and total | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.22 a crafted file tombstone with rev 5 over a live local entry is still updated (tombstone) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.22 a file copy that differs from the local one only in rev is unchanged (either direction) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.22 rev never changes an outcome: file rev 5 vs local rev null with a different comment is skipped (local-differs) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.22 a new record with rev 7 is new (the rev is dropped when it is written, see backup tests) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.23 a fresh phone (Home "Home", New York, both localSeq 1, rev null) and a file with Casa and Chicago: both updated (seed) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.23 settingChanges lists "homeZone -> America/Chicago" and "homeName -> Casa" | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.23 after the parent renamed Home on the phone (localSeq 2) the file's Home is skipped and the name stays | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.23 a seed that has a server rev (not null) is not an untouched seed: skipped | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.23 an equal file (same name and zone as the seed) is unchanged, not updated | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.23 the seed rule is only for Home and homeZone: a place with localSeq 1 and another id is local-differs | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.23 a tempLocation and parent names that are new on this phone are new; settingChanges names them | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.24 a stored entry with the file's id but details null is updated (local-unreadable) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.24 %s is local-unreadable | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.24 a damaged local place and a damaged local setting are repaired the same way | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.38 a damaged local entry with own deleted 1 against a valid live file copy is updated (local-unreadable) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.38 a damaged `home` place with own deleted 1 is skipped (local-deleted): the result would be an invalid home tombstone | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.38 a damaged `home` place that is not deleted is updated (local-unreadable) | passing |
| D-09, F-04 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 F-04 this phone runs sleep A, the file has the same phone's running sleep B: B comes in beside it (ADR 0078) | passing |
| D-09, F-04 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 F-04 5 running sleeps of one phone, counted here and in the file together, are accepted (ADR 0078) | passing |
| D-09, F-04 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 F-04 running here %j and in the file %j is a 6th of one phone: refused (running-conflict) (ADR 0078) | passing |
| D-09, F-04 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 F-04 a timer on both sides counts once: 4 shared and 1 new is 5 (ADR 0078) | passing |
| D-09, F-04 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 F-04 the 5 are counted per kind and phone, and a deleted timer here is not counted (ADR 0078) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 a file tombstone for running sleep A: refused (running-conflict) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 a file copy of A with another comment: skipped (local-differs), no refusal | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 the same running sleep on both sides is unchanged | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 a file copy of running A that is unreadable locally is handled by row 3 (a damaged record is not a running timer) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 a running feed in the file while a sleep runs here is imported | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 a running sleep in the file while this phone runs a DELETED sleep (a tombstone that still says running) is imported | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 a running sleep in the file and no timer here is imported (restore onto a new phone) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.25 a file tombstone over a stopped local sleep is fine while another sleep runs here | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.36 start = now + 1 day + 1 ms is refused (future-time) with a problem for that record | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.36 start = now + 1 day exactly is accepted | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.36 an end, a segment time, createdAt and updatedAt at now + 1 day + 1 ms are each refused | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.36 one problem per record even when several of its times are too far ahead | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.36 a place or a setting stamped too far ahead is refused the same way | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.36 the rule uses the injected now: the same file is fine when now is a day later | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.19 (summary) an exportedAt later than now + 1 day becomes null in the summary; an earlier one is kept | passing |
| N-10 | 1 | `tests/unit/io/merge.test.ts` | N-10.2 TOTAL_ENTRIES_MAX 10: 8 stored + 3 new is storage-limit; 7 + 3 is accepted | passing |
| N-10 | 1 | `tests/unit/io/merge.test.ts` | N-10.2 only NEW records count: 9 stored + 3 in the file of which 2 already exist is 10 and accepted | passing |
| N-10 | 1 | `tests/unit/io/merge.test.ts` | N-10.2 TOTAL_PLACES_MAX 3: 2 stored + 2 new places is refused; 1 + 2 is accepted | passing |
| N-10 | 1 | `tests/unit/io/merge.test.ts` | N-10.2 TOTAL_SETTINGS_MAX 3: 2 stored + 2 new settings is refused; 1 + 2 is accepted | passing |
| N-10 | 1 | `tests/unit/io/merge.test.ts` | N-10.2 a storage-limit refusal carries no problems that echo anything from the file | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.10 counts by kind: new / updated / unchanged / skipped | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.10 newDeleted 1, willDelete (1 sleep, total 1), keptLocal 1, unreadableInFile 2 | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.10 settingChanges: home zone Chicago, Home renamed Casa, temporary default Park, 1 parent name | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.10 changesExisting is true and nothingToDo is false | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.10 fromThisPhone is true when exportedBy is this phone's deviceId, false for another phone; meta is carried | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.10 outcomes are in file order and one per record | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.10 a file that only adds: changesExisting false, nothingToDo false | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.10 a file identical to this phone: nothingToDo true, changesExisting false (the backup check) | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.10 a file where every difference is kept local (skipped) is nothingToDo true | passing |
| D-09 | 1 | `tests/unit/io/merge.test.ts` | D-09.10 an empty file (envelope only) plans to nothing | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.26 an entry added with one of the file's ids between the check and Import: refused (changed), nothing written | passing |
| D-09, F-04 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.26 F-04 a timer started here between the check and Import, beside a running sleep in the file: refused (changed), nothing written | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.26 a setting changed meanwhile (the parent chose a home zone): refused (changed), nothing written | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.26 when nothing changed meanwhile the same plan applies | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.26 applying the same checked file twice: the second time every record exists, so the plan has changed (changed) and nothing more is written | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.26 applyImport accepts only a CheckedFile made by checkImportText: a hand-built or copied object is refused at run time | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.26 a hand-built plan is not trusted either: garbage as the plan is refused, nothing written | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.27 (a) one bulkAdd item hits a ConstraintError: write-failed, nothing committed (not even the item that would have succeeded) | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.27 (b) QuotaExceededError when the transaction ends: write-failed, all tables unchanged | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.27 (b) the refusal carries no message text from the thrown error | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.27 (c) a versionchange (a second connection opens a higher version) during applyImport: write-failed, nothing written | passing |
| D-09 | 1 | `tests/unit/repo/backup-apply.test.ts` | D-09.27 applyImport never rejects: every failure above came back as a value | passing |
| N-10 | 1 | `tests/unit/repo/backup-apply.test.ts` | N-10.3 usage 99 MB and a 2 MB file is over-budget, and nothing is written | passing |
| N-10 | 1 | `tests/unit/repo/backup-apply.test.ts` | N-10.3 usage 50 MB and a 2 MB file is imported | passing |
| N-10 | 1 | `tests/unit/repo/backup-apply.test.ts` | N-10.3 the boundary: usage + file size = 100 MB exactly is allowed; one byte more is over-budget | passing |
| N-10 | 1 | `tests/unit/repo/backup-apply.test.ts` | N-10.3 %s: the check is skipped and the import proceeds | passing |
| N-10 | 1 | `tests/unit/repo/backup-apply.test.ts` | N-10.3 estimate is called once, before any transaction opens in applyImport (and never by the dry run) | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.21 a file tombstone over a live local entry: stored = this phone's record with deleted 1, rev null, dirty 1, localSeq + 1; it leaves listByDay | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.21 a local tombstone against a live file copy: skipped, still deleted, bytes unchanged | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.21 both deleted (other fields differ): unchanged, local bytes stay | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.21 a new tombstone is inserted deleted, and does not show in the day list | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.21 a file tombstone for the place that is this phone's temporary default is skipped (temp-default): the place stays live | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.21 a file tombstone for an ordinary place removes it from the list (soft: the record stays) | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.22 a crafted tombstone with rev 5 over a live entry is stored with rev null, and restore(id) then succeeds | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.22 new records with rev 7 are stored with rev null (entries, places, settings) | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.22 a file copy that differs from the local one only in rev is unchanged: local bytes stay | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.22 file rev 5 vs local rev null with a different comment: skipped, this phone's copy stays | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.23 a fresh database and a file with Home "Casa" and Chicago: both replaced; the app now reads Chicago and Casa | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.23 after the parent renamed Home on the phone (localSeq 2) the phone's name stays | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.24 a stored entry with the file's id but details null becomes the file's valid record (rev null, dirty 1, localSeq + 1) | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.24 a local record whose localSeq is not a safe integer restarts at 1 | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.38 a stored entry with the file's id, details null and own deleted 1, against a valid live file copy: stored deleted, not in the day list | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.38 with `deleted` only on the prototype (not an own property) the result is stored live | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.38 a damaged `home` place with own deleted 1: skipped (local-deleted), stored unchanged | passing |
| D-09, F-04 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.25 F-04 a 6th running sleep of one phone, here and in the file together: refused (running-conflict), nothing written | passing |
| D-09, F-04 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09 F-04 the backup is imported on an empty phone: both sleeps run | passing |
| D-09, F-04 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09 F-04 the backup is imported on the same phone: nothing new, both sleeps still run | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.25 a file tombstone for running sleep A is refused (running-conflict); the timer keeps running | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.25 a file copy of A with another comment is skipped: the timer is untouched and the import goes ahead | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.25 a running feed in the file while a sleep runs here is imported | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.36 start = now + 1 day + 1 ms is refused (future-time), a raw dump is unchanged; now + 1 day exactly is imported | passing |
| D-09 | 1 | `tests/unit/repo/backup-merge.test.ts` | D-09.36 the plan uses the injected clock, not the real one: the phone's now decides | passing |
| N-10 | 1 | `tests/unit/repo/backup-merge.test.ts` | N-10.2 TOTAL_PLACES_MAX 1,000: Home + 1,000 new places is storage-limit and nothing is written; Home + 999 is imported | passing |
| N-10 | 1 | `tests/unit/repo/backup-merge.test.ts` | N-10.2 TOTAL_SETTINGS_MAX 1,000: homeZone + 1,000 new settings is storage-limit; homeZone + 999 is imported | passing |
| N-10 | 1 | `tests/unit/repo/backup-merge.test.ts` | N-10.2 the same places already on the phone do not count twice: re-importing 999 places after importing them is fine | passing |
| N-10 | 1 | `tests/unit/io/storage-budget.test.ts` | N-10.3 the generator makes about 15,000 valid entries (none unreadable in the export) | passing |
| N-10 | 1 | `tests/unit/io/storage-budget.test.ts` | N-10.3 the JSON of 2 years is well under the budget even at 3x IndexedDB overhead | passing |
| N-10 | 1 | `tests/unit/io/storage-budget.test.ts` | N-10.3 the JSON backup of 2 years is under IMPORT_MAX_BYTES (25 MiB), so it can be imported | passing |
| N-10 | 1 | `tests/integration/storage-budget.spec.ts` | N-10.4 2 years of data: storage estimate under 100 MB, Home and the busy-day Timeline render within 2 s | passing (smoke for the cut F-11.24) |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.1 it returns every entry (live, tombstone, running), place (removed too) and setting, with dirty and localSeq | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.1 it also returns a damaged record as it is (the export decides what is readable) and writes nothing | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.1 an export built from the snapshot has the envelope and no deviceMeta (units, persisted, ratingSkipped, lastExportAt) | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.2 entries of every kind (one deleted, one running sleep), a renamed Home, home zone Chicago, a temporary default and a parent name deep-equal the originals | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.2 the frozen tests/fixtures/exports/v1-sample.json imports onto a fresh phone and the data equals the file | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.2 the backup gate: a fresh export of this phone checks as "everything is already here" (all unchanged) | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.4 a file with one invalid record is refused by the check; no CheckedFile exists; a raw dump is unchanged | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.10 a raw dump of all four tables before and after check + planImport is deep-equal | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.10 the summary read from the real tables is right (counts, newDeleted, willDelete, settingChanges, keptLocal, unreadable, fromThisPhone) | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.10 applyImport writes exactly the planned outcomes and nothing else | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.10 importing the same file again: nothing is new or updated, nothingToDo is true | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.3 an identical record and a record whose comment differs (even with a far later updatedAt) stay byte-equal after an import | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.15 it is null before any export, stored by setLastExportAt, read back, and survives a restart | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.15 it is stored as a deviceMeta row with no dirty or localSeq (never synced), and is not in an export | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.15 writing it does not touch entries, places or settings | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.28 inserts have rev null, dirty 1, localSeq 1 and the file's createdBy, createdAt and updatedAt; countPending rises by the records written | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.28 deviceMeta (deviceId, units, persisted, ratingSkipped, lastExportAt) is unchanged by an import | passing |
| D-09 | 1 | `tests/unit/repo/backup-roundtrip.test.ts` | D-09.28 records written by an import pass the repository's own validation: the stored copy is readable again | passing |
| D-09 | 1 | `tests/unit/repo/clean-details-parity.test.ts` | D-09.29 diaper: create stores exactly the fields of data-model 2.2 and no extra key from the input details | passing (pin: passes before and after the move) |
| D-09 | 1 | `tests/unit/repo/clean-details-parity.test.ts` | D-09.29 sleep: a stopped nap keeps type, rating and settleMinutes only | passing (pin: passes before and after the move) |
| D-09 | 1 | `tests/unit/repo/clean-details-parity.test.ts` | D-09.29 bottle: milk and amount { value, unit } only, amount rebuilt without extra keys | passing (pin: passes before and after the move) |
| D-09 | 1 | `tests/unit/repo/clean-details-parity.test.ts` | D-09.29 breast feed with omitted zones: completeSegments fills them from zone() (Chicago) before cleaning, and the entry mirrors the segments | passing (pin: passes before and after the move) |
| D-09 | 1 | `tests/unit/repo/clean-details-parity.test.ts` | D-09.29 breast feed update: omitted zones come from the segment at the same index, else the entry startZone (not zone()) | passing (pin: passes before and after the move) |
| D-09 | 1 | `tests/unit/repo/clean-details-parity.test.ts` | D-09.29 running breast feed: switching sides closes the open segment and opens the next; no stray keys; zones from zone() | passing (pin: passes before and after the move) |
| D-09 | 1 | `tests/unit/repo/clean-details-parity.test.ts` | D-09.29 sleep update (details replaced whole) drops an unknown key | passing (pin: passes before and after the move) |
| D-09 | 1 | `tests/unit/repo/parent-name-normalise.test.ts` | D-09.29 %s | passing |
| D-09 | 1 | `tests/unit/repo/parent-name-normalise.test.ts` | D-09.29 a name the repository stores passes the import rule (validateSharedSetting) in import mode | passing |
| D-09 | 1 | `tests/unit/repo/parent-name-normalise.test.ts` | D-09.29 a name with no visible character is refused (ValidationError) and nothing is stored | passing |
| D-09 | 1 | `tests/unit/repo/parent-name-normalise.test.ts` | D-09.29 a name longer than 80 characters after normalising is refused; exactly 80 is stored | passing |
| D-09 | 1 | `tests/unit/repo/parent-name-normalise.test.ts` | D-09.29 the refusal never echoes the name (P-09.S12) | passing |
| D-09 | 1 | `tests/unit/repo/parent-name-normalise.test.ts` | D-09.29 getParentName returns the stored normalised value; a second write replaces it and bumps localSeq | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.19 size 0 is empty and file.text is not called | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.19 size above the maximum is too-big and file.text is not called | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.19 exactly the maximum is read | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.19 a normal file gives its text and size | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.19 a read that fails is read-failed (a value, not a rejection) and the picked file name is nowhere in it | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.19 the injected maximum is used (a 3-byte limit refuses a 4-byte file) | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.30 canShare + share resolved: "shared", with a File of the right name and type | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.30 share rejecting with AbortError (the parent closed the sheet): "cancelled" | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.30 share rejecting with another error: "failed" (no rejection) | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.30 canShare false and no document (Node): the download fallback cannot run and ends in "failed", never a throw | superseded by ADR 0040 tests below |
| D-09 | 1 | `tests/unit/ui/router-import.test.ts` | D-09.34 parseRoute("#/settings/import") is { name: "import" } | passing |
| D-09 | 1 | `tests/unit/ui/router-import.test.ts` | D-09.34 formatRoute({ name: "import" }) is "#/settings/import" and the two round-trip | passing |
| D-09 | 1 | `tests/unit/ui/router-import.test.ts` | D-09.34 #/settings is still the settings route, and other paths under settings are home | passing |
| D-09 | 1 | manual (iPhone) | D-09.M1 backup gate procedure: Export backup (JSON), Save to Files, On My iPhone, then Import a backup shows "Everything in this file is already on this phone" | manual |
| D-09 | 1 | manual (iPhone) | D-09.M2 Phase 1 exit round trip: export from the installed app, import into a Safari Private Browsing tab, two sample days match | dropped by PO 2026-12-23: covered by other tests |
| D-09 | 1 | manual (iPhone) | D-09.M3 the CSV opens in Numbers: columns as section 3.2, times readable, a comment starting with = shows as text, no deleted entries | manual |

## #33 Solids (F-01 solids part, F-18)

Design: `docs/design/solids.md` (ADR 0024). Level: Vitest (V) or Playwright WebKit (P). Test names with `%s`, `%j` or `%f` are `test.each` rows.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-09 | 1 | `tests/unit/io/solids-io.test.ts` | D-09.6 the export holds solids entries with details exactly as stored, tombstone included | passing |
| D-09 | 1 | `tests/unit/io/solids-io.test.ts` | D-09.6 export, wipe (a new database), import: solids of both amount types and a tombstone deep-equal the originals | passing |
| D-09 | 1 | `tests/unit/io/solids-io.test.ts` | D-09.6 a v1 file (the frozen sample) imports into the current app: every record has the current schema version | passing |
| D-09 | 1 | `tests/unit/io/solids-io.test.ts` | D-09.6 unknown keys inside solids details and amount are dropped on import (decision 32), not refused | passing |
| D-09 | 1 | `tests/unit/io/solids-io.test.ts` | D-09.7 %s: refused as bad-records, nothing imported, even next to a good record | passing |
| D-09 | 1 | `tests/unit/io/solids-io.test.ts` | D-09.8 a solids row fills food, liking, reaction, amount_value, amount_unit, mixed_with with stored codes; subtype and bottle columns empty | passing |
| D-09 | 1 | `tests/unit/io/solids-io.test.ts` | D-09.8 a scale amount gives amount_unit scale; null liking, amount and mixedWith give empty cells | passing |
| D-09 | 1 | `tests/unit/io/solids-io.test.ts` | D-09.8 a food, a location name and a comment starting with = + - or @ get a leading apostrophe (#12 csvCell rule) | passing |
| D-09 | 1 | `tests/unit/io/solids-io.test.ts` | D-09.8 a food with a double quote is escaped by doubling | passing |
| D-09 | 1 | `tests/unit/io/solids-io.test.ts` | D-09.8 a deleted solids entry is left out of the CSV (live entries only) | passing |
| F-01 | 1 | `tests/unit/repo/solids.test.ts` | F-01.3 kind feed with details.method "solids" is details.method/bad-value | passing |
| F-05 | 1 | `tests/unit/repo/solids.test.ts` | F-05.4 with a bottle at 9:00 PM and solids at 10:00 PM, latestByKind(feed) is the bottle; latestByKind(solids) is the solids | passing |
| F-11 | 1 | `tests/unit/repo/solids.test.ts` | F-11.5 listByDay returns it on the home day of its start, among other entries; a deleted one is not returned | passing |
| F-11 | 1 | `tests/unit/repo/solids.test.ts` | F-11.5 a solids entry at 11:30 PM CST (05:30Z on 16 Jan) is on the next Eastern day, 16 Jan | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.20 Home shows a Solids button at least 72 px tall; it opens #/log/solids with Time on top and Location and Comment below the solids fields | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.21 each reaction None, S, M, L stores none, s, m, l; all other fields as entered | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.22 None is pressed when the form opens; saving without touching Reaction stores "none" | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.23 scale 3 and oz 1.5 store as entered; typing 2 oz then choosing 4 on the scale stores only the scale | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.23 with the metric setting (deviceMeta units, raw) the volume is ml and 30 ml stores { value: 30, unit: ml } | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.24a mixed-with Nothing saves | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.24b mixed-with Formula saves | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.24c mixed-with Breast milk saves | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.24d mixed-with Other saves | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.24e mixed-with untouched stores null | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.24f tapping the selected mixed-with chip again clears it and stores null | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.25 Save with no food, liking or amount shows the three messages, focuses Food, writes nothing | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.26 after logging Banana then Oatmeal the chips are Oatmeal, Banana; tapping Banana fills the input and marks it pressed; Save stores Banana | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.27 "-15 min" stores start = now - 15 min; "Now" stores the current time | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.28 location defaults to Home and a comment saves | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.29 toast "Solids logged · Banana · 10:00 PM"; Edit opens "Edit solids" prefilled; liking 2 and Save updates the same id | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.30 a dirty solids form asks "Discard this entry?" on Back; Keep editing keeps the values; Discard leaves with nothing written | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.31 an HTML-looking food and a right-to-left name show as text in the chip, toast and edit form (no img element, each in a bdi) | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.32 every control is at least 60 px tall; the five 1-5 buttons share one row at 393 px; dark mode passes | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.33 the edit route of a deleted entry says "This entry was deleted."; of a diaper id, "This entry can\'t be edited on this screen." | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.35 recent-food chips stop at 2 rows: long food names that would wrap to a 3rd row are not shown, newest kept | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.35 the chip rows are re-measured on resize: a narrower viewport shows fewer chips, a wider one more, never more than 8 or 2 rows | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.35 a food logged elsewhere while the form is open appears as the first chip, still within 2 rows | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.35 after a trim a tap fills the food and presses only that chip; a typed hidden food is pressed once its chip shows | passing |
| F-18 | 1 | `tests/integration/solids.spec.ts` | F-18.35 the chips are trimmed again on an orientation change | passing |
| F-18 | 1 | `tests/unit/domain/foods.test.ts` | F-18.14 foodKey(%j) = %j | passing |
| F-18 | 1 | `tests/unit/domain/foods.test.ts` | F-18.14 case, NFKC and space variants share one key | passing |
| F-18 | 1 | `tests/unit/domain/foods.test.ts` | F-18.14 distinct by key, newest spelling kept, newest first | passing |
| F-18 | 1 | `tests/unit/domain/foods.test.ts` | F-18.14 at most `limit` names | passing |
| F-18 | 1 | `tests/unit/domain/foods.test.ts` | F-18.14 non-object records and invalid or deleted solids records are skipped without throwing | passing |
| F-18 | 1 | `tests/unit/domain/foods.test.ts` | F-18.14 an empty list gives [] | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.1 the builder example (banana, liking 4, scale 3, formula, reaction none) is valid in both modes | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.1 a record with null liking, null amount and null mixedWith is valid ("not recorded") | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.2 reaction %j is accepted | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.2 reaction %j is details.reaction/bad-value | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.3 a record without reaction is details.reaction/bad-value (the default belongs to the repository) | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.4 scale %i is accepted | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.4 scale %j is details.amount.value/out-of-range | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.5 %f %s is accepted | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.5 %f %s is details.amount.value/out-of-range | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.5 1.234 oz is details.amount.value/too-many-decimals | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.6 unit g is details.amount.unit/bad-value | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.6 a string amount is details.amount/bad-value | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.7 mixedWith %j is accepted | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.7 mixedWith %j is details.mixedWith/bad-value | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.8 liking %j is accepted | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.8 liking %j is details.liking/bad-value | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.9 80 characters are accepted, 81 are details.food/length | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.9 an empty name is details.food/length | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.9 a name of only a blank braille character (U+2800) is details.food/no-visible | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.9 a number is details.food/not-string | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.9 a name with %s is details.food/not-normalized, in user and import mode | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.10 an end time is end/must-be-null | passing |
| F-18 | 1 | `tests/unit/domain/solids-validate.test.ts` | F-18.10 running = 1 is running/not-a-timer | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.1 saves, reads back after a restart field for field; end, endZone null, running 0, schemaVersion 2 | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.2 reaction %s is stored | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.2 an unknown reaction is a ValidationError and nothing is written | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.3 create without reaction stores "none" | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.4 amount %j is stored unchanged (no unit conversion) | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.6 an omitted amount, liking and mixedWith are stored as null | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.6 an amount with extra keys is stored as exactly { value, unit } | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.7 mixedWith %j is stored | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.9 %s is cleaned by create | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.9 a %s food is details.food/%s and nothing is written | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.9 80 characters are accepted and 81 are refused | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.10 stopTimer and switchSide on a solids entry are ConflictError | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.10 create with an end time is refused (end/must-be-null) | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.11 stored details keys are exactly food, liking, reaction, amount, mixedWith | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.12 details are replaced whole and persist after a restart; start, location, comment update | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.12 diaper details on a solids entry and solids details on a feed are ValidationError | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.12 a deleted solids entry cannot be updated | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.13 Banana, Oatmeal, "banana " in that order give [banana, Oatmeal]; [] with no solids | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.13 a deleted entry and a damaged record are skipped, not thrown on | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.13 at most 8 names by default and at most `limit` when given | passing |
| F-18 | 1 | `tests/unit/repo/solids.test.ts` | F-18.13 reads at most 200 records: under 200 newer "Food A" entries an older "Food B" is not returned | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.15 with nothing logged: scale type, unit from the units setting, reaction none, mixedWith null, empty food, no liking | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.15 the amount type comes from the last solids entry: volume -> volume, scale -> scale | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.15 a new form does not copy the last food, liking or amount value | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.15 edit state comes from the entry and keeps the stored unit even when units is metric | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.15 scale shown: saves only { value, unit: scale }, ignoring typed volume text; "Now" omits start | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.15 volume shown: saves only { value, unit: oz }, ignoring the scale choice | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.15 a picked offset time sets start | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.15 edit, tap Now, save stores the current time, not the old start | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.16 a complete form has no issues | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.16 empty food -> details.food/required; no liking -> details.liking/required; no scale choice -> details.amount/required | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.16 blank volume -> details.amount/required; "abc" -> bad-value | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.16 "1,5" oz is accepted as 1.5 | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.16 volume %s %s -> %s | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.16 a food with only invisible characters -> details.food/no-visible; 81 characters -> details.food/length | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.16 no issue carries the typed text | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.17 us: oz, step 0.25, 0.1 to 16, blank start 1; metric: ml, step 5, 3 to 500, blank start 30 | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.17 the bottle input is unchanged (0.5 to 32 oz, 5 to 1,000 ml) | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.18 liking 4, scale 3, formula, reaction m gives the four parts in order | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.18 reaction none and null fields are omitted | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.18 mixedWith %s -> "%s" | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.18 volume 1.5 oz -> "Ate 1.5 oz"; the food is never in the result | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.19 solids out-of-range names the solids limits; without kind the bottle text is unchanged | passing |
| F-18 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.19 %s/%s reads "%s" | passing |
| N-07 | 1 | `tests/unit/db/migrations-v2.test.ts` | N-07.5 %s: same record with schemaVersion 2, every other field equal, input not mutated | passing |
| N-07 | 1 | `tests/unit/db/migrations-v2.test.ts` | N-07.10 every raw record equals its v1 original except for the current version stamp; counts, tombstone and running timer kept | passing |
| N-07 | 1 | `tests/unit/db/migrations-v2.test.ts` | N-07.6 the upgrade is idempotent: opening again (still v2) changes nothing | passing |
| P-09 | 1 | `tests/integration/solids.spec.ts` | P-09.S17 tampered solids records show the load error (not the form), the chips skip them, a valid HTML-text food shows as text, and nothing throws | passing |
| P-09 | 1 | `tests/unit/domain/solids-validate.test.ts` | P-09.S17 %s gives issues and does not throw | passing |
| P-09 | 1 | `tests/unit/domain/solids-validate.test.ts` | P-09.S17 a valid name that looks like HTML (<b>x</b>) is just text and valid | passing |
| P-09 | 1 | `tests/unit/repo/solids.test.ts` | P-09.S15 a ValidationError from a solids write has field and code only, not the typed food | passing |
| P-09 | 1 | `tests/unit/ui/solids-vm.test.ts` | P-09.S17 %s: isUsableSolids is false and solidsSummary returns [] without throwing | passing |
| P-09 | 1 | `tests/unit/ui/solids-vm.test.ts` | P-09.S17 a valid record is usable; a deleted one and a non-solids one are not | passing |
| P-09 | 1 | `tests/unit/ui/solids-vm.test.ts` | P-09.S17 a valid but HTML-looking food is usable (shown as text only) | passing |
| F-18 | 1 | manual (iPhone) | F-18.34 log solids with a recent food in 5 taps (Solids, chip, liking, amount, Save); log one with a new food and an oz amount | dropped by PO 2026-12-23: covered by other tests |
| N-07 | 1 | `tests/unit/db/fixtures-v2.test.ts` | N-07.7 the sample is a v2 export with solids of every amount type, a solids tombstone and a running sleep | passing |
| N-07 | 1 | `tests/unit/db/fixtures-v2.test.ts` | N-07.7 every record of the sample passes validation with the current version stamp | passing |
| N-07 | 1 | `tests/unit/db/fixtures-v2.test.ts` | N-07.7 opening the v2 database preserves every raw field and local state except the version stamp | passing |
| N-07 | 1 | `tests/unit/db/fixtures-v2.test.ts` | N-07.7 the repository reads each v2 entry back equal to the fixture; the running sleep is still running; recent foods skip the tombstone | passing |
| N-07 | 1 | `tests/unit/db/fixtures-v2.test.ts` | N-07.7 the v2 sample passes the import check and every record comes out unchanged (migrating from v2 to the current version keeps every field) | passing |
| N-07 | 1 | `tests/unit/db/fixtures-v2.test.ts` | N-07.7 migrateRecord from version 2 to the current version only stamps the version | passing |
| N-07 | 1 | `tests/unit/db/migration-rollback.test.ts` | N-07.8 openDb rejects, classifies as db-upgrade-failed, the native version stays 10 and every raw record is byte-for-byte as before | passing |
| N-07 | 1 | `tests/unit/db/migration-rollback.test.ts` | N-07.8 a second attempt with the failure still in place fails the same way and changes nothing | passing |
| N-07 | 1 | `tests/unit/db/migration-rollback.test.ts` | N-07.8 once the cause is gone the same data upgrades: v1 records come out at the current version, nothing lost | passing |
| N-07 | 1 | not written | N-07.11 WebKit raw reads and 5,000-record upgrade time | not written (needs the real-device pass) |

Existing tests changed for #33 (solids.md 14, now expect schema version 2 or the new kind; fixed up with #33 as the code landed): `tests/unit/domain/validate.test.ts` (unknown kind is `medicine`), `tests/unit/ui/home-vm.test.ts` (quick list gains `solids`), `tests/unit/ui/boot-error.test.ts` (`db-upgrade-failed`), `tests/unit/db/version-guard.test.ts` (N-07.9: the newer database is native 30), `tests/unit/io/merge.test.ts`, `tests/unit/repo/clean-details-parity.test.ts`, `tests/unit/domain/text-24.test.ts`, `tests/integration/{feed,hardening,pwa-shell,sleep,support,import,export}` (seeds and expectations at version 2).

Existing #12 tests adjusted in the #33 code commit (a fourth entry kind and schema version 2; no assertion weakened): `tests/unit/io/export-json.test.ts`, `tests/unit/io/merge.test.ts`, `tests/unit/repo/backup-roundtrip.test.ts` (counts now carry `solids: 0`; a v1 file's records come back as schemaVersion 2), `tests/unit/io/import-check.test.ts` (the migrate spy sees version 2 for builder records), `tests/unit/io/solids-io.test.ts` (the CSV neutralising case no longer uses a comment that starts with a tab: comments are trimmed, so such a record never exists).

#9 units (F-13), tests written before code (decision 165); the V&V case is "oz<->ml, lb<->kg, F<->C correct to 2 decimals". F-13.2 in the data-model design (`summarizeDay` unit sums) belongs to the stats work and is not written. The old test "F-01.9 the last bottle is in the other unit: the amount is empty" in `tests/unit/ui/bottle-vm.test.ts` was removed: F-13.9 replaces that rule.

| Req | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-13 | 1 | `tests/unit/domain/units.test.ts` | F-13.1 the exact factors; F-13.1 ozToMl(%s) = %s; F-13.1 mlToOz(%s) = %s | passing |
| F-13 | 1 | `tests/unit/domain/units.test.ts` | F-13.4 lbToKg(%s) = %s; F-13.4 kgToLb(%s) = %s | passing |
| F-13 | 1 | `tests/unit/domain/units.test.ts` | F-13.5 fToC(%s) = %s; F-13.5 cToF(%s) = %s | passing |
| F-13 | 1 | `tests/unit/domain/units.test.ts` | F-13.6 results never have more than 2 decimals; negatives mirror positives; tiny negative is 0 not -0; round trips within tolerance; round trip of 4 oz | passing |
| F-13 | 1 | `tests/unit/domain/units.test.ts` | F-13.7 non-finite input throws RangeError (each function, and convertVolume) | passing |
| F-13 | 1 | `tests/unit/domain/units.test.ts` | F-13.8 convertVolume converts, is the identity for the same unit, does not change its argument | passing |
| F-13 | 1 | `tests/unit/ui/bottle-vm.test.ts` | F-13.9 last %s %s, %s form -> "%s"; milk still prefilled; same unit copied exactly; prefilled text parses | passing |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.3 Settings > Units: US is checked when nothing is stored | passing |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.10 choosing Metric saves at once; after a reload Metric is still checked and the Bottle form is in ml | passing |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.10 switching back to US shows oz in the Bottle form again | passing |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.11 changing the unit is a setting, not an entry | passing |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.12 last bottle saved in ml, then US: the Bottle form is prefilled in oz | passing |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.13 the edit screen keeps the stored unit | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.40 a JSON export of an upgraded phone with solids entries is made, and its text imports with the same counts | passing (#51) |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.40 the export of only one solids entry is made (nothing else in the file) | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.40 the detail lines count solids entries in the JSON and the CSV (live only in the CSV) | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.40 the self-check still refuses a file whose counts differ: a record the importer rejects is not offered | passing |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.40 a phone with a solids entry next to a diaper and a nap: Export backup (JSON) is offered with all 3 entries, and the file passes the import check (#51) | passing |

#10 / #23 home totals (F-05, S-13, D-11, F-13.2), tests written before code. The old S-13.5 'not written' row is replaced by the S-13.5 rows below; the F-13.2 rows are the reserved 'summarizeDay sums' case. `tests/unit/ui/home-vm.test.ts` now passes `homeZone` instead of `zone` (buildHomeVm input change, see the header of `home-vm-totals.test.ts`).

| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.0 the fixture day is 24 h from 05:00Z to 05:00Z | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.1 no entries: every field is zero, the volume is in the user unit | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.2 a nap inside the day counts in full: 10:00-11:30 EST = 90 min, all nap | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.2 a night that began the evening before is clipped at midnight: 21:00 (14th) to 06:00 EST counts 00:00-06:00 = 360 min | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.2 a night that ends after the day is clipped at the next midnight: 21:00 EST to 05:00 EST counts 21:00-24:00 = 180 min | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.2 the same night counts its other part on the next day: 02:00Z-10:00Z is 05:00Z-10:00Z = 300 min on the 16th | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.2 a running sleep counts up to now: started 01:00Z, now 03:00Z = 120 min (night) | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.2 a running sleep grows with now: the same entry at now + 30 min counts 150 min | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.2 a running sleep that began on the previous day, viewed at 03:00Z on the 16th, counts from 05:00Z on the 15th | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.2 a sleep wholly outside the day adds nothing | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.2 a sleep that ends exactly at the day start adds nothing (half-open day) | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.2 nap and night add up: 90 nap + 360 night (clipped) + 180 night (clipped) = 630 min, split 90 / 540 | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.3 feedCount counts bottles and breast feeds that START in the day: 3 feeds | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.3 a breast feed with two side segments is ONE feed | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.3 a bottle at 05:00Z exactly is in the day; one at 05:00Z the next day is not (half-open) | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.3 a feed that started the evening before is not counted on this day (start 04:59:59.999Z) | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.3 breastMs: left 12 min, right 10 min for the design 2.4.1 feed (9:00-9:12 left, 9:15-9:25 right) | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.3 breastMs: an open right segment counts up to now: left 12 min, right from 02:15Z to 03:00Z = 45 min | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.3 breastMs clips each segment to the day: left 04:50Z-05:10Z on the 15th gives 10 min; the feed itself is not counted (it started on the 14th) | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.3 a bottle does not add to breastMs | passing |
| F-13 | 1 | `tests/unit/domain/summary.test.ts` | F-13.2 US: 4 oz + 5 oz = 9 oz | passing |
| F-13 | 1 | `tests/unit/domain/summary.test.ts` | F-13.2 metric: 120 ml + 150 ml = 270 ml | passing |
| F-13 | 1 | `tests/unit/domain/summary.test.ts` | F-13.2 US with mixed units: 4 oz + 120 ml (= 4.06 oz; 120 / 29.5735 = 4.0576) = 8.06 oz | passing |
| F-13 | 1 | `tests/unit/domain/summary.test.ts` | F-13.2 metric with mixed units: 4 oz (= 118.29 ml; 4 x 29.5735 = 118.2941) + 120 ml = 238.29 ml | passing |
| F-13 | 1 | `tests/unit/domain/summary.test.ts` | F-13.2 the sum is a clean 2-decimal number (0.1 oz + 0.2 oz is 0.3, not 0.30000000000000004) | passing |
| F-13 | 1 | `tests/unit/domain/summary.test.ts` | F-13.2 only bottles that start in the day count: a bottle at 04:00Z on the 15th (the 14th, 23:00 EST) is left out | passing |
| F-13 | 1 | `tests/unit/domain/summary.test.ts` | F-13.2 breast feeds add no volume | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.4 wet, wet, dirty, both: total 4, wet 3, dirty 2 (both counts in wet and dirty) | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.4 one both diaper: total 1, wet 1, dirty 1 | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.4 midnight edges: 05:00Z on the 15th is in, 04:59:59.999Z is out, 05:00Z on the 16th is out | passing |
| D-05 | 1 | `tests/unit/domain/summary.test.ts` | D-05.2 a deleted diaper, bottle, nap and breast feed add nothing to any field | passing |
| D-05 | 1 | `tests/unit/domain/summary.test.ts` | D-05.2 a deleted running sleep does not count | passing |
| D-05 | 1 | `tests/unit/domain/summary.test.ts` | D-05.2 a deleted entry beside a live one: only the live one counts | passing |
| TZ-04 | 1 | `tests/unit/domain/summary.test.ts` | TZ-04 spring forward, NY 14 Mar 2027 is 23 h [05:00Z, 04:00Z next day): a night from 19:00 EST (00:00Z) to 08:00 EDT (12:00Z) counts 05:00Z-12:00Z = 420 min, not 8 h of wall clock | passing |
| TZ-04 | 1 | `tests/unit/domain/summary.test.ts` | TZ-04 fall back, NY 7 Nov 2027 is 25 h [04:00Z, 05:00Z next day): a night 04:00Z-12:00Z (00:00 EDT to 07:00 EST) counts 8 h of real time | passing |
| TZ-04 | 1 | `tests/unit/domain/summary.test.ts` | TZ-04 fall back: a running sleep since 22:00Z on the 6th, now 04:00Z on the 8th, counts the whole 25 h day minus the last hour = 24 h | passing |
| TZ-04 | 1 | `tests/unit/domain/summary.test.ts` | TZ-04 fall back: diapers at 05:30Z and 06:30Z are both 1:30 AM on the wall clock (EDT then EST) and both count, 2 diapers | passing |
| F-05 | 1 | `tests/unit/domain/summary.test.ts` | F-05.5 no entry of the kind: null | passing |
| F-05 | 1 | `tests/unit/domain/summary.test.ts` | F-05.5 bottle: since its start, 9:00 PM to 10:00 PM = 60 min | passing |
| F-05 | 1 | `tests/unit/domain/summary.test.ts` | F-05.5 a stopped breast feed measures from the START of its first segment (9:00 PM), not from its end (9:25 PM) | passing |
| F-05 | 1 | `tests/unit/domain/summary.test.ts` | F-05.5 a running breast feed is running since its start; a side switch does not move it | passing |
| F-05 | 1 | `tests/unit/domain/summary.test.ts` | F-05.5 diaper: since its start, 9:50 PM to 10:00 PM = 10 min | passing |
| F-05 | 1 | `tests/unit/domain/summary.test.ts` | F-05.5 a stopped sleep measures from its END (time awake): 7-9 PM sleep, now 10 PM = 60 min | passing |
| F-05 | 1 | `tests/unit/domain/summary.test.ts` | F-05.5 a running sleep is running since its start | passing |
| F-05 | 1 | `tests/unit/domain/summary.test.ts` | F-05.5 the value grows with now: the same diaper 25 h later is 90,000,000 ms ago | passing |
| F-05 | 1 | `tests/unit/domain/summary.test.ts` | F-05.5 DST: an 11:00 PM EST diaper (04:00Z on 14 Mar 2027) and now 08:00 EDT (12:00Z) are 8 h of real time apart, not 9 h | passing |
| F-05 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | F-05.6 nothing logged yet: each of feed, sleep and diaper is null | passing |
| F-05 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | F-05.6 fixture: bottle 9:00 PM, diaper 9:50 PM, sleep ended 9:00 PM, now 10:00 PM gives 60, 10 and 60 min | passing |
| F-05 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | F-05.6 a running sleep is state running | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.5 two solids add 2 to feedCount (1 bottle + 2 solids = 3), solids.count 2, last at 19:00Z; volume, breast, diapers, sleep unchanged | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.5 a solids entry with a scale amount: feedCount 2, bottleVolume stays 4 oz | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.5 a day with only solids: feedCount 1, solids.count 1, everything else as an empty day | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.5 solids outside the day (04:59:59.999Z) and deleted solids are not counted | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.5 breast and bottle counts: 1 bottle, 1 breast (two segments), 2 solids give bottleCount 1, breastCount 1, feedCount 4 | passing |
| S-13 | 1 | `tests/integration/home-totals.spec.ts` | S-13.30 N-02 each Feeds box has two lines, name with its bold count then the detail, read in that order, at 390 px and at 320 px with room to spare; with larger text nothing overflows | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.10 a 90 min nap and a 150 min nap that crosses midnight (22:00-00:30 EST) count in full: 2 naps, 240 min; a night, a nap from the day before and a deleted nap are left out | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.10 a running nap counts to now: started 20:00Z, now 22:00Z = 1 nap, 120 min | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.11 no night sleep in the window: null (also with only naps, only deleted ones, or no entries) | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.11 window edges by START: 15:59 EST (20:59Z) out, 16:00 EST (21:00Z) in, 11:59 EST (16:59Z) in, 12:00 EST (17:00Z) out | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.11 three sleeps 01:00-04:00Z (180), 06:00-09:30Z (210), 10:30-12:20Z (110): asleep 500 min, woke 2, longest 210, first 01:00Z, last end 12:20Z | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.11 a single sleep: woke 0, longest = asleep | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.11 a running night sleep counts to now with lastEnd null: started 13:00Z, now 15:00Z = 120 min | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.11 tonight: at 19:00 EST (00:00Z on the 16th) a night sleep started 18:30 EST (23:30Z) is "tonight", 30 min, not last night | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.11 at 19:00 EST with no sleep yet tonight, Home still shows last night: label last, 180 min | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.11 at 15:59 EST (20:59Z), before 16:00 home time, Home shows the current window as last night | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.13 PO case: two overlapping night sleeps plus one later = 536 min asleep (<= 566 min span), woke 1, longest 334, two merged segments | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.13 input order does not matter: the PO case reversed gives the same summary | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.13 an exact duplicate and a sleep fully inside another count once: 01:00-05:00Z twice plus 02:00-03:00Z = 240 min, woke 0, one segment | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.13 touching sleeps merge: 01:00-04:00Z then 04:00-07:00Z = 360 min, woke 0, longest 360, one segment | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.13 a running sleep overlapping a stopped one merges up to now: 12:00-14:00Z and running from 13:00Z, now 15:00Z = 180 min, woke 0, lastEnd null | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.13 sleeps with real gaps are unchanged: 01:00-04:00Z (180) and 05:00-06:30Z (90) = 270 min, woke 1, longest 180, two segments | passing |
| S-13 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | S-13.13 buildHomeVm night.segments are the merged intervals: overlapping 00:26-04:16Z and 03:00-06:00Z give one segment 00:26-06:00Z | passing |
| TZ-04 | 1 | `tests/unit/domain/summary.test.ts` | TZ-04 %s %s: window edges use wall-clock 16:00 and 12:00, so %s is in, one minute earlier out, %s is out, one minute earlier in (test.each: fall back 2026-11-01, spring forward 2026-03-08) | passing |
| TZ-04 | 1 | `tests/unit/domain/summary.test.ts` | TZ-04 fall back night (Nov 1 2026, 02:00 EDT to 01:00 EST): 20:00 EDT-01:00 EST (00:00Z-06:00Z, 360) + 06:30Z-13:00Z (390) = 750 min of real sleep, not the 690 wall clock | passing |
| TZ-04 | 1 | `tests/unit/domain/summary.test.ts` | TZ-04 spring forward night (Mar 8 2026, 02:00 EST to 03:00 EDT): 20:00 EST (01:00Z) to 06:00Z (300) + 06:30Z-12:00Z (330) = 630 min, not the 690 wall clock | passing |
| TZ-02 | 1 | `tests/unit/domain/summary.test.ts` | TZ-02 / D-11.7 membership uses the UTC start in the HOME zone whatever zone logged it: London 01:00Z in; Tokyo 10:00Z (19:00 JST, 05:00 EST) in; Tokyo 18:00Z (13:00 EST) out | passing |
| S-13 | 1 | `tests/integration/home-totals.spec.ts` | S-13.12 Home shows right-now tiles, last night with wake-ups and bar, naps, feeds with solids, diapers with wet and dirty | passing |
| N-02 | 1 | `tests/integration/home-totals.spec.ts` | N-02.9 in dark mode a Right now tile background is rgb(18, 27, 37) | passing |
| S-13 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | S-13.6 totals are summarizeDay of the home day: one 4 oz bottle, one wet diaper, a 2 h nap | passing |
| S-13 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | S-13.6 the unit follows the setting: 4 oz shows as 118.29 ml in metric | passing |
| S-13 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | S-13.6 empty day: zero totals | passing |
| S-13 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | S-13.6 a running sleep in the totals counts up to now: started 01:00Z, now 03:00Z = 2 h | passing |
| D-11 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | D-11.5 at 23:30 Eastern, today is 2027-01-15 whatever the host zone (run under npm run test:tz Asia/Kolkata) | passing |
| D-11 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | D-11.5 the totals use the Eastern day at 23:30: a diaper at 01:00Z on the 16th (20:00 EST on the 15th) counts; one at 04:00Z on the 15th (23:00 EST on the 14th) does not | passing |
| D-11 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | D-11.5 the vm follows the home zone it is given: the same instant is 2027-01-16 in Kolkata | passing |
| D-11 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | D-11.5 at 00:30 Eastern (05:30Z on the 16th) a new day has begun: 2027-01-16 | passing |
| F-05 | 1 | `tests/integration/home-totals.spec.ts` | F-05.7 fixture: bottle 65 min ago, diaper 10 min ago, sleep ended 30 min ago show in the Right now tiles | passing |
| F-05 | 1 | `tests/integration/home-totals.spec.ts` | F-05.8 nothing logged: all three tiles say None yet and the night card says No night sleep logged; a running sleep makes Awake read Asleep | passing |
| S-13 | 1 | `tests/integration/home-totals.spec.ts` | S-13.7 logging a diaper, a bottle and a nap updates the cards at once, without a reload, and they match the stored day | passing |
| S-13 | 1 | `tests/integration/home-totals.spec.ts` | S-13.8 a second bottle adds to the card while Home stays open: 4 oz + 3 oz = 7 oz; the diaper card does not change | passing |
| D-11 | 1 | `tests/integration/home-totals.spec.ts` | D-11.6 at 23:30 Eastern, today counts the Eastern day: a diaper at 01:00Z on the 16th counts, one at 04:00Z on the 15th (Eastern 14th) does not | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.6 a mixed day (diaper, bottle, breast, nap, solids): entries equal listByDay and nothing is damaged | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.6 a soft-deleted entry is in neither list | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.15 details null, start on the day: one damaged record, no entry; the day before shows nothing | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.15 a damaged record does not hide its good neighbours: the good diaper is still an entry | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.15 the damaged record is not written to by the read (stored bytes are unchanged) | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.16 running, details null, started 3 days ago: on today and on its start day, not on the days between | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.17 start as a string, a missing start and a NaN start: three damaged records on today, none yesterday | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.17 a start outside 2020..2100 (an out-of-range number) is also found on today | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.17 25 records with no start: the scan stops at the cap, 20 listed and moreDamaged is true | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.17 exactly 20 damaged records: all listed and moreDamaged is false (the cap is not a false alarm) | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.18 deleted "x" with a start on the day is shown as damaged; deleted 1 with details null is not | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.18 deleted true (not the number 1) and deleted undefined are also shown, not hidden | passing |
| F-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-11.30 25 damaged records with a start today: 20 listed, moreDamaged true; delete the 20 shown and the other 5 appear | passing |
| F-07 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-07.14 %s: only the four fields change and the record stays stored (each case) | passing |
| F-07 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-07.15 a feed with details null is soft-deleted, keeps its damaged fields, and leaves the timeline | passing |
| F-07 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-07.15 a record whose deleted flag is the string "x" can be deleted too | passing (already holds; pins the rule, #11) |
| F-07 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-07.16 stopTimer on a running feed with details null: ConflictError or ValidationError, and nothing is written | passing |
| F-07 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-07.16 switchSide on a running feed with details null: ConflictError or ValidationError | passing |
| F-07 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-07.16 stopTimer on a running feed whose details are a string or an array behaves the same | passing (already holds; pins the rule, #11) |
| F-07 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-07.19 a feed with details null, newer than a good bottle: the good bottle comes back, no TypeError | passing |
| F-07 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-07.19 only damaged feeds exist: undefined, not a throw | passing |
| F-07 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-07.19 the builder bottle (fixture sanity): a good bottle alone is returned | passing (already holds; pins the rule, #11) |
| D-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | D-11.11 spring-forward day: its first ms and the last ms before the next midnight are in; one ms either side is out | passing |
| D-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | D-11.11 fall-back day: 25 h long; the diaper at 2027-11-08T04:59:59.999Z is still on the 7th, 05:00Z is the 8th | passing |
| D-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | D-11.11 an overnight sleep (10 PM EST 13 Mar to 8:10 AM EDT 14 Mar) is on both days, not on the 12th or the 15th | passing |
| D-11 | 1 | `tests/unit/repo/timeline-day.test.ts` | D-11.14 home Eastern, phone in Chicago: a 11:30 PM CST entry (05:30Z on the 16th) is on the next Eastern day (the 16th) | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.6 undoLast(token) after create soft-deletes the entry; a second call returns null (slot emptied, no redo) | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.6 after a restart the slot is gone (memory only): undoLast returns null | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.7 every synced field equals before except updatedAt; rev unchanged; dirty 1; localSeq + 1 | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.8 after softDelete the entry is back (deleted 0) and listed again | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.8 after the delete of a running sleep, Undo makes it a running timer again with the same start | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.9 delete of a running sleep, another tab starts a new sleep: undo is refused with timer-running, nothing written, slot kept | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.9 stop of a feed, another tab starts a new feed: undo of the stop is refused with timer-running | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.9 a running timer of the OTHER kind does not block the undo | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.10 after stopTimer of a breast feed: running again, the open segment is back, end is null | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.11 after switchSide: the previous segment is open again and the new one is gone | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.12 two creates: undo of the first is refused with undo-stale, nothing written, and the slot still undoes the second | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.12 an autosave (an update of the same entry) after a create replaces the slot: the create Undo is stale | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.12 a token object that was never issued by this repository is refused as undo-stale | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.13 another tab edits the same entry: undo-changed, the other tab change stays, the slot is emptied | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.13 the record is gone from the store (raw delete): undo-changed, nothing is re-created | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.13 a raw change with a bumped localSeq (as a sync pull or import would leave it) is not overwritten | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.14 a committed import calls onImported; undoLast then returns null and the imported tombstone stays deleted | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.14 onImported runs after every committed import, also when 0 records changed (the same file twice) | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.15 a refused import (over budget) does not call onImported and keeps the slot: undoLast still works | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.15 forgetUndo empties the slot by itself: undoLast then returns null | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.16 updateSleepDetails then update with joinUndo: one Undo restores the original details and the original comment | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.16 updateSleepDetails also accepts joinUndo (the rating ask after a stop) | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.17 joinUndo with a stale token is a normal write with its own token (the old Undo stays stale) | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.17 joinUndo when the entry was changed elsewhere in between is a normal write | passing (already holds; pins the rule, #11) |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.18 softDelete of a tombstone is a no-op for the slot: the earlier Undo still works | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.18 restore of a live entry is a no-op for the slot | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.18 updateSleepDetails that changes nothing leaves the slot alone | passing |
| N-09 | 1 | `tests/unit/repo/undo.test.ts` | N-09.19 the rating ask after a stop joins the stop token: Undo gives a running night sleep with no rating | passing |
| F-09 | 1 | `tests/unit/repo/parent-name-clear.test.ts` | F-09.6 getParentName is null afterwards; the record is still stored with value null, dirty 1, localSeq + 1 | passing |
| F-09 | 1 | `tests/unit/repo/parent-name-clear.test.ts` | F-09.6 clearing a name that was never set writes a null record without throwing; the name is still null | passing |
| F-09 | 1 | `tests/unit/repo/parent-name-clear.test.ts` | F-09.6 a set after a clear works again; the name of another phone is untouched | passing |
| F-09 | 1 | `tests/unit/repo/parent-name-clear.test.ts` | F-09.10 validateSharedSetting accepts null for a parentName:* key and still rejects a number, an object, an array, a boolean | passing |
| F-09 | 1 | `tests/unit/repo/parent-name-clear.test.ts` | F-09.10 null is not accepted for a key that never allowed it (homeZone) | passing (already holds; pins the rule, #11) |
| F-09 | 1 | `tests/unit/repo/parent-name-clear.test.ts` | F-09.10 set a name, clear it, export: no unreadable record, the null setting is in the file; import it again: still cleared | passing |
| F-09 | 1 | `tests/unit/repo/parent-name-clear.test.ts` | F-09.10 onto a fresh phone the cleared name stays cleared (not "Parent A" from an older copy) | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.41 F-11.7 rows are newest first; equal starts: later createdAt first, then larger id first | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.7 a damaged record is in vm.damaged, not in vm.rows, and rows are unaffected | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.8 on the second day (15 Jan) the start is prefixed with its date: "Jan 14 9:00 PM – 6:10 AM", title with 9h 10m | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.8 on the first day (14 Jan) the end is prefixed: "9:00 PM – Jan 15 6:10 AM", the same full duration (not clipped) | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.8 across spring forward the duration comes from UTC: 10:00 PM EST 13 Mar to 8:10 AM EDT 14 Mar is 9h 10m, not 10h 10m | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.8 across fall back the duration is again real time: 11:00 PM EDT 6 Nov to 7:10 AM EST 7 Nov is 9h 10m | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.8 sleep rated null and settle null: no rating or settle part, the parent part is still there | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.9 running night sleep started 72 min before now: "Night sleep · running" and "1h 12m so far" | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.9 the elapsed time grows with now: 10 minutes later it says 1h 22m so far | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.9 a running sleep that started on the 14th is a row on today (15th): elapsed is the whole time, from UTC | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.10 running breast feed: the title shows the side that is open now (Right), elapsed from the first segment | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.10 after a switch back the title says Left | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.31 wet, dirty and both diapers; time is the start clock: 02:50Z = 9:50 PM | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.31 bottle: "Bottle · 4 oz formula"; breast milk and millilitres are shown as stored | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.31 stopped breast feed (left 12 min, right 10 min): "Breast feed · L 12m · R 10m" | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.31 solids: the food is user text (titleUser), the details start with the solids summary | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.11 Feeds shows the bottle, the breast feed and the solids; not the sleep or the diaper | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.12 Sleep shows only the nap; Diapers only the diaper; All shows all five | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.12 the chips are All, Feeds, Sleep, Diapers (no Other in Phase 1); only the chosen one is pressed | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.12 damaged records show under every filter | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.13 an empty day: "Nothing logged on this day." and no rows | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.13 a filter with no match names the filter: feeds, sleep, diapers | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.13 a day with rows has empty null | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.14 dayTitle: Today, Yesterday, and "Wed, Jan 13" for 13 Jan 2027 (a Wednesday) | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.14 on today next is null, prev is the day before; the title is Today and the zone label is ET | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.14 prev and next cross a month end and a year end (non-leap February) | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.14 "today" comes from now in the HOME zone: 00:30 on the 16th Eastern (05:30Z) is the new day, 23:30 on the 15th is not | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.19 a string comment and a string location name come as { user } parts, comment first | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.19 a comment that is %s gives no text (each case) | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.19 a non-string location name, or a location that is not an object, gives no text and does not throw | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.19 a comment with markup stays one literal { user } text (no other field carries it) | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.19 the kind word: "Sleep" for a known kind; null for an unknown kind, a non-string or markup | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.19 time: the usable start as a clock (15:00Z = 10:00 AM); a dash when there is none | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.20 canDelete is true for a string key and a numeric key; the key never appears in any shown text | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.20 a raw that is not an object at all still gives a deletable row without throwing | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.21 a running sleep whose only fault is a stale end can be stopped (end = now would be valid) | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.21 false for null details, for a stopped record, for a solids kind, for a non-running record | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.21 anything that is not an object gives false and does not throw | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.21 the Stop flag follows canStopDamaged in the row view model | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.22 a breast feed with 20 segments and a 1,000-character comment: no throw, the comment is kept whole | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.22 an entry with no comment has comment null | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.22 a record the row builder cannot read becomes a damaged row with no texts, and buildTimelineVm does not throw | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.23 Home is not shown; a saved place is a { user } part; a place with no id is shown too | passing |
| F-09 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-09.3 a set name is a { user } part, also for the phone that is not this one | passing |
| F-09 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-09.4 no name: this phone is "This phone", another id is "Other phone" | passing |
| F-09 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-09.5 an empty-string or non-string stored name falls back like F-09.4 | passing |
| F-09 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-09.3 the rows show the label: Parent A, Parent B, and an unnamed third phone is "Other phone" | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.7 New York is "ET" in winter and in summer; Los Angeles is "PT" | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.7 a zone with no generic short name still gives a non-empty label (the fallback is the abbreviation) | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.8 a Chicago entry shows the Eastern time and "(10:00 PM CST)"; a Detroit entry (same offset) shows no local time | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.9 an interval whose only the end is in another zone (TZ-02 shape) shows only the end local time: 5:10 AM CST | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.10 fall-back day (NY, 7 Nov 2027): 05:30Z is 1:30 AM EDT and 06:30Z is 1:30 AM EST | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.10 fall-back day: unambiguous clock faces get no suffix: 12:30 AM EDT, 2:30 AM EST, 3:00 PM EST | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.44 D-11.10 the rows (newest first) of the two 1:30 AM diapers and a 3 PM diaper on the fall-back day | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.11 spring-forward day (NY, 14 Mar 2027): no suffix anywhere | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.11 a plain winter day never has a suffix | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.12 London fall back (31 Oct 2027, 60 min): 00:30Z and 01:30Z are both 1:30 AM and get different suffixes | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.12 Lord Howe fall back (4 Apr 2027, 30 min): 14:45Z and 15:15Z of the 3rd are both 1:45 AM and differ; 1:15 AM has no suffix | passing |
| D-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | D-11.13 fixed input gives the same rows under any host zone (run with npm run test:tz -- Asia/Kolkata) | passing |
| N-09 | 1 | `tests/unit/ui/undo-vm.test.ts` | N-09.20 each reason maps to its design text | passing |
| N-09 | 1 | `tests/unit/ui/undo-vm.test.ts` | N-09.20 timer-running for a feed names the feed timer | passing |
| N-09 | 1 | `tests/unit/ui/undo-vm.test.ts` | N-09.20 an unknown error, a ConflictError with another reason, a plain Error and a non-error all give the generic text | passing |
| N-09 | 1 | `tests/unit/ui/undo-vm.test.ts` | N-09.20 no record value or error message ever reaches the text (P-09) | passing |
| N-09 | 1 | `tests/unit/ui/undo-vm.test.ts` | N-09.25 it shows the toast text once, with an undo attached, and does not call undoLast until Undo is tapped | passing |
| N-09 | 1 | `tests/unit/ui/undo-vm.test.ts` | N-09.25 tapping Undo calls undoLast with the very token object of the write, then shows "Undone." | passing |
| N-09 | 1 | `tests/unit/ui/undo-vm.test.ts` | N-09.25 null from undoLast says there is nothing to undo | passing |
| N-09 | 1 | `tests/unit/ui/undo-vm.test.ts` | N-09.25 a refusal shows its text (stale, changed) and a failure shows the generic text; nothing is thrown to the caller | passing |
| N-09 | 1 | `tests/unit/ui/undo-vm.test.ts` | N-09.25 the toast keeps its other parts: user text stays a { user } part and an Edit action is not lost | passing |
| F-07 | 1 | `tests/unit/ui/undo-vm.test.ts` | F-07.20 CONFIRM_DELETE is "running" (the PO may change it to "all"; change this one expectation then) | passing |
| F-11 | 1 | `tests/integration/timeline.spec.ts` | F-11.25 the arrows change the day in the URL and the rows; next is disabled on today; Back returns to the earlier day | passing |
| F-11 | 1 | `tests/integration/timeline.spec.ts` | F-11.26 tap a diaper row, edit Wet to Dirty, Save: back on the same timeline day with the change | passing |
| F-11 | 1 | `tests/integration/timeline.spec.ts` | F-11.27 a damaged record is never hidden; its markup comment is literal text in a bdi; Delete removes the row; the toast has no Undo | passing |
| F-11 | 1 | `tests/integration/timeline.spec.ts` | F-11.28 a damaged running sleep with a stale end offers Stop; after Stop the row is a normal sleep and the toast has no Undo | passing |
| F-07 | 1 | `tests/integration/timeline.spec.ts` | F-07.17 Delete on the edit screen of a diaper, bottle, nap and solids: the row leaves the timeline, the toast says deleted with Undo, no confirm | passing |
| F-07 | 1 | `tests/integration/timeline.spec.ts` | F-07.18 Delete on a running sleep asks first; Cancel keeps it; confirm removes the card from Home and Undo brings it back | passing |
| N-09 | 1 | `tests/integration/timeline.spec.ts` | N-09.21 the Undo button is in the toast of a logged diaper, the toast lasts 8 s (not 6), and tapping Undo hides it | passing |
| N-09 | 1 | `tests/integration/timeline.spec.ts` | N-09.22 Undo restores the timeline after a create (quick diaper), an edit (Wet to Dirty) and a delete | passing |
| N-09 | 1 | `tests/integration/timeline.spec.ts` | N-09.23 stop from the Home card, then Undo: the timer card is running again with the same start | passing |
| N-09 | 1 | `tests/integration/timeline.spec.ts` | N-09.24 two pages: edit in A, change the same entry in B, tap Undo in A: refused with the changed-since text and B keeps its change | passing |
| F-09 | 1 | `tests/integration/timeline.spec.ts` | F-09.8 entries from two named phones and one unnamed phone show Parent A, Parent B and Other phone | passing |
| F-09 | 1 | `tests/integration/timeline.spec.ts` | F-09.9 Settings: set "This phone's name" and this phone rows show it; saving it empty goes back to "This phone" | passing |
| D-11 | 1 | `tests/integration/timeline.spec.ts` | D-11.14 an entry logged at 11:30 PM CST is on the next Eastern day, with its local time | passing |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.14 the Units radios are off until the stored value is read; then the group is ready, enabled, and shows the stored Metric | passing (#56) |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.15 no section is shown before the Location list has painted, so the Units choice cannot move under a tap (#186) | passing (#186) |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.16 when the places read fails, every section is shown at once (#186) | passing (#186) |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.17 when the places read throws AbortError, every section is shown at once (#186) | passing (#186) |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.18 when the places read has its transaction aborted, every section is shown at once (#186) | passing (#186) |
| F-13 | 1 | `tests/integration/units.spec.ts` | F-13.19 when the places read never ends, every section is shown after 1 second (#186) | passing (#186) |
| F-13, S-07 | 1 | `tests/integration/units.spec.ts` | F-13.24 a stored birth date: the Baby section is hidden and shown with the others; shown once the Location list has painted (#186, S-07) | passing (#156) |
| F-13, S-07 | 1 | `tests/integration/units.spec.ts` | F-13.25 a stored birth date: the Baby section is hidden and shown with the others; shown once the 1 second limit has passed (#186, S-07) | passing (#156) |
| F-13, S-07 | 1 | `tests/integration/units.spec.ts` | F-13.26 a stored birth date: the Baby section is hidden and shown with the others; shown once the places read has failed (#186, S-07) | passing (#156) |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.41 a diaper, a bottle, a breast feed, a sleep and a solids entry: export JSON, import that file on a fresh phone, the counts and kinds match | passing (#56) |
| N-09 | 1 | `tests/integration/running-writes.spec.ts` | N-09.26 running feed screen: Switch shows "Switched to Right" with an Undo; Undo puts the feed back on Left | passing (#58) |
| N-09 | 1 | `tests/integration/units.spec.ts` | N-09.27 saving the edit form of a bottle with nothing changed says "No changes" and offers no Undo | passing (#58) |
| F-07 | 1 | `tests/unit/repo/timeline-day.test.ts` | F-07.16 stopTimer and switchSide on {method:"breast", segments: null / "x" / {}}: ConflictError or ValidationError, nothing written | passing |
| N-01 | 1 | `tests/integration/diaper.spec.ts` | N-01.11 Home quick log: Feed and Solids share the first row (Feed left), Sleep and Diaper (Sleep left) share the second, at 390 px and at 320 px, also with larger text, with no wrapped label or overflow | passing |
| N-04 | 1 | `tests/unit/ui/home-vm.test.ts` | N-04.5 empty state: four quick-log buttons in Feed, Solids, Sleep, Diaper order and no timers | passing (order changed by PO, #56/#58 task) |

## #71 Phase 1b test handoff

The status column is current (#123). The paragraphs below record the handoff run.

Observed on implementation baseline `4037467` plus test edits. The tests follow
the design reviewed at `aee3fea` and PO decision 248. Braces in test names list
parameterized variants. Browser cases that stop at a missing form, route or
preview have downstream assertions ready for the implementation pass. P-10 is
the #71 project rule against dosing advice, dose calculations and next-dose times.

`npm test -- --reporter=dot` recorded 15 expected failures, 2,808 passes and
2 pre-existing skips. The WebKit run
`npm run test:e2e -- phase-1b export.spec.ts import.spec.ts smoke.spec.ts --workers=4 --reporter=list,json`
recorded 44 expected failures and 43 passes, including three passing #71
browser cases. TypeScript checking passed. WebKit required browser subprocess
access after the sandbox rejected its launch.

| Requirements | Test file | Test name | Status |
| --- | --- | --- | --- |
| D-09, N-07 | `tests/unit/repo/phase-1b-backup.test.ts` | D-09 N-07 restores a released v{1,2} backup with a v3 version stamp and exact data | passing (red at the handoff) |
| D-09, F-20, F-21 | `tests/unit/repo/phase-1b-backup.test.ts` | D-09 F-20 F-21 JSON round trip preserves exact v3 pairs, weak links, tombstones and unused products | passing (red at the handoff) |
| D-09, D-05 | `tests/unit/repo/phase-1b-backup.test.ts` | D-09 D-05 refuses a readable same-UUID kind conflict even for a tombstone={false,true} | passing (red at the handoff) |
| D-09, F-21 | `tests/unit/repo/phase-1b-backup.test.ts` | D-09 F-21 refuses an incoming product UUID with a different exact display label | passing (red at the handoff) |
| D-09, N-09 | `tests/unit/repo/phase-1b-backup.test.ts` | D-09 N-09 invalidates a replacement preview after a concurrent change to {localSeq, content, damaged content} | passing (red at the handoff) |
| N-07, D-07 | `tests/unit/db/phase-1b-migration.test.ts` | N-07 D-07 upgrades the frozen v{1,2} database to the current version with a stamp-only change | passing (red at the handoff) |
| N-07 | `tests/unit/db/phase-1b-migration.test.ts` | N-07 rolls back the v3 database version and every table after a mid-upgrade exception | passing (red at the handoff) |
| D-09, P-09, F-13 | `tests/unit/io/phase-1b-csv.test.ts` | D-09 P-09 F-13 CSV appends the v3 columns and preserves signed numbers and formula-safe text | passing (red at the handoff) |
| D-09 | `tests/unit/io/phase-1b-csv.test.ts` | D-09 CSV remains export-only even when submitted to the JSON checker | passing |
| D-09, P-09 | `tests/unit/ui/files.test.ts` | D-09 P-09 canShare false for {application/json,text/csv} never attempts a browser download | passing (red at the handoff) |
| F-10, F-21, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-10 F-21 P-10 presets log manual doses and generic history never supplies a pair | passing (red at the handoff) |
| F-06, F-21, N-03, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-06 F-21 N-03 P-10 named formulation requires manual first dose and explicit two-tap exact repeat | passing (red at the handoff) |
| F-06, F-21, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-06 F-21 P-10 exact product and backdated event choose history and a unit change clears the copied amount | passing (red at the handoff) |
| F-21, D-09, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-21 D-09 P-10 an imported label collision via {zero-width joiner, compatibility character, variation selector} blocks previously confirmed local history | passing (red at the handoff) |
| F-21, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-21 P-10 rejects local product label {Tylenol with a joiner, blank braille with a joiner, Motrin with a variation selector} | passing (red at the handoff) |
| F-21, D-09, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-21 D-09 P-10 an unconfirmed imported winner blocks older history until explicitly reviewed and saved | passing (red at the handoff) |
| F-06, F-21, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-06 F-21 P-10 a pending medicine history lookup cannot replace a manually typed pair | passing (red at the handoff) |
| F-21, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-21 P-10 save rechecks the {initial, selected} medicine lookup when a different product becomes most recent | passing (red at the handoff) |
| F-21, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-21 P-10 save rechecks an unchanged visible medicine pair after a concurrent catalog collision | passing (red at the handoff) |
| F-21, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-21 P-10 a stale copied dose is cleared; tapping the medicine fills the earlier same-product pair, which needs another save | passing (red at the handoff) |
| F-10, F-13, F-20 | `tests/integration/phase-1b-temperature.spec.ts` | F-10 F-13 F-20 a repeat temperature starts empty, states the last reading as recorded and saves only what is entered | passing (local WebKit) |
| F-20, F-11 | `tests/integration/phase-1b-temperature.spec.ts` | F-20 F-11 a first temperature with method {Rectal, Forehead, Ear, Armpit, unspecified} is saved and appears in Timeline | passing (red at the handoff) |
| F-06, F-10, F-20 | `tests/integration/phase-1b-temperature.spec.ts` | F-06 F-10 F-20 a changed time or last reading leaves the entry alone, which saves as entered | passing (local WebKit) |
| S-18, D-11 | `tests/integration/phase-1b-temperature.spec.ts` | S-18 D-11 Home independently expires UTC event-time tiles across midnight and spring DST | passing (red at the handoff) |
| N-01, F-11 | `tests/integration/phase-1b-temperature.spec.ts` | N-01 F-11 Meds and Temp share a Home row and label the Timeline filters and entries | passing |
| F-21, F-07 | `tests/integration/phase-1b-temperature.spec.ts` | F-21 F-07 a changed link target requires reselecting the displayed reading before the dose saves | passing (red at the handoff) |
| F-07, D-05, N-09 | `tests/integration/phase-1b-temperature.spec.ts` | F-07 D-05 N-09 a stale {edit, delete} preserves the corrected row; undo restores the actual pre-write record | passing (red at the handoff) |
| F-07, N-09 | `tests/integration/phase-1b-temperature.spec.ts` | F-07 N-09 a medicine edit patches the transaction row and undo restores that exact pre-write snapshot | passing (red at the handoff) |
| F-21, D-05, N-09 | `tests/integration/phase-1b-temperature.spec.ts` | F-21 D-05 N-09 deleting and undoing a temperature changes link resolution without rewriting the medicine | passing (red at the handoff) |
| D-05, D-09 | `tests/integration/phase-1b-backup.spec.ts` | D-05 D-09 a single {medicine, temperature} tombstone requires two confirmations and writes only on the second | passing (red at the handoff) |
| D-09, D-10, D-11 | `tests/integration/phase-1b-backup.spec.ts` | D-09 D-10 D-11 legacy fixed-offset home zone works in Home, Timeline and both exports when Intl rejects raw offsets | passing (red at the handoff) |
| D-09 | `tests/integration/phase-1b-backup.spec.ts` | D-09 the file picker refuses CSV input without offering an import | passing |
| D-09, P-09 | `tests/integration/phase-1b-backup.spec.ts` | D-09 P-09 {JSON, CSV} share-only save shows guidance and handles {missing-share, missing-canShare, unsupported, capability-error} without a download | passing (red at the handoff) |
| D-09, P-09 | `tests/integration/phase-1b-backup.spec.ts` | D-09 P-09 {JSON, CSV} share-only save shows guidance and handles failed without a download | passing (red at the handoff) |
| D-09, P-09 | `tests/integration/phase-1b-backup.spec.ts` | D-09 P-09 JSON share-only save shows guidance and handles {cancelled, success} without a download | passing (red at the handoff) |
| D-09, P-09 | `tests/integration/phase-1b-backup.spec.ts` | D-09 P-09 CSV share-only save shows guidance and handles {cancelled, success} without a download | passing |
| P-09 | `tests/integration/export.spec.ts` | P-09.S22 export with unavailable sharing: every request is same-origin, none is a fetch, XHR, socket or beacon, no CSP violation | passing (red at the handoff) |

### Real-device checks pending

| Requirements | Device | Manual check |
| --- | --- | --- |
| D-09, N-07 | iPhone Home Screen PWA | Before deployment, confirm a current v2 JSON backup opens in preview. Cold-start the upgrade to v3 with existing data, then verify the data and a post-upgrade JSON backup round trip. |
| D-09, P-09 | iPhone | With synthetic medicine, temperature and a link, verify the local-save guidance before sharing JSON and CSV. Save JSON through **Save to Files → On My iPhone** and confirm that the file exists there. Exercise chooser cancellation. |
| D-09, D-05, D-01 | Android | Use **Settings → Import a backup** and select the saved JSON from the native file picker. Review the preview, confirm the new entries and link, repeat the import, verify that a conflicting local edit is kept, exercise single-deletion confirmation, and reopen offline. |
| F-10, F-20, F-21, N-03, P-10, S-18 | iPhone | Verify both two-tap repeat flows using synthetic entries, visible history timestamps, explicit save, entered units, and independent tile expiry. The finished-feature review also checks the absence of advice and dose or next-dose calculations. |
| N-01 (ADR 0045, device check D5) | iPhone Home Screen PWA | Switch apps while typing, come back with the keyboard closed: the bottom nav is visible, or returns after one tap. |

Secure transfer and OS save-destination enforcement are tracked in #76.
The Phase 1 exit (#14) was accepted by the PO on 2026-12-14; deferred device checks are in #77.

## #79 Meds and Temp selection highlight

Both WebKit checks failed on the original styling after confirming the expected
`aria-pressed` state. They passed after the forms adopted the shared chip style.

| Requirements | Test file | Test name |
| --- | --- | --- |
| F-21, N-02 | `tests/integration/phase-1b-temperature.spec.ts` | F-21 N-02 Meds highlights the filled medicine and unit and follows a new selection |
| F-20, N-02 | `tests/integration/phase-1b-temperature.spec.ts` | F-20 N-02 Temp highlights the picked method and follows a new selection in dark mode |

### Phase 1b form follow-up

| Requirements | Test file | Test name and additional coverage |
| --- | --- | --- |
| F-20, N-02 | `tests/integration/phase-1b-temperature.spec.ts` | F-20 N-02 Temp highlights the picked method and follows a new selection in dark mode. A second tap clears the method and saves `null`. |
| F-21, N-01, P-10 | `tests/integration/phase-1b-temperature.spec.ts` | F-21 N-01 P-10 the temperature picker stacks readings beneath date controls on a narrow phone. A prior-day selection survives Cancel and save, with the medicine and dose preserved. |
| F-21 | `tests/integration/phase-1b-temperature.spec.ts` | F-21 the temperature picker opens on the backdated dose day and excludes a reading moved to another day. |
| F-21, F-07 | `tests/integration/phase-1b-temperature.spec.ts` | F-21 F-07 an existing link can be cleared after a changed target prevents replacement. |
| F-06, F-21, N-03, P-10 | `tests/integration/phase-1b-medicine.spec.ts` | F-06 F-21 N-03 P-10 named formulation requires manual first dose and explicit two-tap exact repeat. Custom names use **Add medicine** even when a preset is selected. |

## Typed time entry (#87, #73, ADR 0043)

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-06 | 1 | `tests/unit/ui/time-typed.test.ts` | F-06.20 OFFSETS_MIN is exactly 5, 10, 15, 30 and 60 | passing |
| F-06 | 1 | `tests/unit/ui/time-typed.test.ts` | F-06.20 a -10 min chip tapped at T gives T - 10 min | passing |
| F-06 | 1 | `tests/unit/ui/time-typed.test.ts` | F-06.21 %j reads as hour %i minute %i (24-hour: %s) | passing |
| F-06 | 1 | `tests/unit/ui/time-typed.test.ts` | F-06.22 %j is not a time: null | passing |
| F-06 | 1 | `tests/unit/ui/time-typed.test.ts` | F-06.23 AM/PM on past days, explicit choice, 12 AM/12 PM, 24-hour ignores toggle (5 tests) | passing |
| F-06 | 1 | `tests/unit/ui/time-typed.test.ts` | F-06.24 AM/PM default on Today: later not-future, both-future error, midnight boundary (5 tests) | passing |
| F-06 | 1 | `tests/unit/ui/time-typed.test.ts` | F-06.25 resolution in America/Chicago vs New York (2 tests) | passing |
| F-06 | 1 | `tests/unit/ui/time-typed.test.ts` | F-06.26 DST parity with fromPickerValue: spring-forward 2:30, fall-back 1:30, after the gap (3 tests) | passing |
| F-06 | 1 | `tests/unit/ui/time-typed.test.ts` | F-06.27 resolveTime of { mode: at, via: typed } is its instant | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.28 Yesterday + type 745 + PM logs a diaper at 7:45 PM yesterday; the Timeline for yesterday shows 7:45 PM | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.29 the -10 min chip exists and stores start = the tap time - 10 min | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.30 typed text that is not a time shows "Type a time like 7:45" and Save stores nothing | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.31 "Other day…" is a date-only picker (max today) and a typed time logs on that date | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.32 the Edit screen End field of a stopped sleep accepts a typed time and saves it in the entry zone | passing |
| F-02, D-04 | 1 | `tests/integration/typed-time.spec.ts` | F-02.10 / D-04 running sleep|feed: typing 1030 key by key writes nothing until blur/Enter, then exactly one start | passing |
| F-02, D-04 | 1 | `tests/integration/typed-time.spec.ts` | F-02.10 / D-04 running sleep|feed: typing 1, clearing the box and blurring keeps the stored start and shows the error | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.33 Edit of a stopped sleep from 4 days ago: tap -10m (today), type 9:30 key by key, blur -> today in the result line and the saved Start | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.34 a new entry: tap Yesterday, type 9:30 key by key (no AM/PM tap) -> yesterday, PM by default | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.35 a new entry: Today with the AM/PM default, typed key by key: 9:30 -> 9:30 PM today; 1130 -> 11:30 AM today | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.36 a typed 7 after an invalid entry resolves on the current day (7:00 PM today), not years ahead | passing |
| F-07 | 1 | `tests/integration/feed.spec.ts` | F-07.11 a stopped breast feed opens the edit form with its segments read only (now counts exactly the Start and End typed boxes) | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.37 Edit of a stopped sleep: typing "9:" in End, blur, Save stores nothing, shows the error and focuses the box | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.38 Past sleep form: unreadable text in Start refuses Save, nothing is stored, the error shows | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.39 running sleep screen: an invalid Ended box refuses Stop, nothing is written, the error shows; fixed, Stop saves | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.39 running feed screen: an invalid Ended box refuses Stop, nothing is written, the error shows; fixed, Stop saves | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.40 Past feed form: an invalid Time box refuses Save, nothing is stored, the error shows; fixed, Save stores it | passing |
| F-06 | 1 | `tests/integration/typed-time.spec.ts` | F-06.41 new diaper form: an invalid Time box refuses Wet, nothing is stored, the error shows; fixed, the next tap logs | passing |

## Catch-up screen (#87 part B, F-22, ADR 0044)

Design: `docs/design/catch-up.md` 10. Written before the code; all passing now that the sw-engineer landed `catch-up-vm.ts`, `catch-up-flow.ts`, `createBatch`/`newBatchIds` and the screen. F-22.19, .35-.39 and .57 are unused numbers. F-22.01 to .18 and .50 to .53 are in the view-model file; F-22.20 to .30, .54 to .56 and .60 in the repository file; F-22.58, .59, .34 and the count part of .15 in the flow file; F-22.31 to .33 in the time zone file; F-22.40 to .49 and .61 in the Playwright spec.

| Req | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.01 %j is readable as %i:%i | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.01 %j is refused (the a/p suffix is not parsed) | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.01 only a 24-hour form carries an AM/PM; the digit forms ADR 0043 reads still agree with parseTyped | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.02 Today at 9 PM: 745 + PM -> 7:45 PM, toggle PM; 7:45 PM EST 15 Jan = 00:45Z 16 Jan | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.02 Today at 9 AM: the auto toggle starts AM and 745 -> 7:45 AM | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.02 Yesterday: 745 + PM = 7:45 PM (00:45Z 15 Jan); explicit AM = 7:45 AM (12:45Z 14 Jan) | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.02 an unreadable or empty start commits nothing (null) | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.03 sleep 7:30 PM to 610 (end toggle untouched) = 6:10 AM the next day, nextDay true, toggle shows AM | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.03 breast 6:10 PM to 625 = 6:25 PM the same day (23:25Z 14 Jan), nextDay false | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.04 endAt gives same-as-start when the wall times are equal | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.04 checkCatchUp blocks it with end/same-as-start and builds no input | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.05 a start 22:30 (explicit PM) when it is 10:00 PM is start/future; 22:05 is allowed | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.05 an end 10:30 PM after a 9:30 PM start (explicit) is end/future | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.05 Today, sleep 9p to 6a ends tomorrow: end/future with the "pick Yesterday" text; a plain future start says "in the future" | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.06 an empty start is start/required; unreadable start/end are start/unreadable and end/unreadable | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.06 a sleep or a breast row with no end is end/required | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.06 an issue is tied to its row key and field | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.07 a diaper without type is details/diaper-type; a sleep without type is details/sleep-type | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.07 bottle: %s blocks on the details field and builds no input | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.07 a valid bottle (0.5 oz and 32 oz are the limits) has no issue | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.08 by start instant, then kind (diaper, bottle, breast, sleep), then the order added | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.08 a row without a valid start stays last, in add order | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.08 sorting is a pure function of committed rows: the same input twice gives the same order and does not mutate the input | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.09 a gap of %i min joins: one feed with 2 segments | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.09 a gap of 16 min splits: two feeds | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.09 a diaper row between two sides does not split the feed | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.09 the same side twice in a row joins | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.09 three sides each within 15 min of the previous one end are one feed; a long chain is not cut | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.09 rows typed out of order are grouped in start order | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.10 two sides that overlap are start/overlaps-side; no feed input is built for them | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.11 segments in start order with each row side, no start/end on the input, no zones, no comment or location | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.12 two sleeps that overlap are start/overlaps-sleep; sleeps that touch end to start are fine | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.13 a diaper 10 min from an existing diaper warns; 11 min does not | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.13 a different kind at the same time does not warn | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.13 a bottle within 10 min of an existing bottle warns | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.13 two diaper rows at the same time warn (the same-kind rows of the list count) | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.13 a sleep overlapping an existing sleep warns; so does one overlapping a running sleep timer [start, now] | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.13 a breast feed overlapping a running breast feed warns | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.13 an existing breast feed overlapping a joined group warns once for the group | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.14 a sleep of exactly 14 h has no warning; 14 h 01 min warns | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.14 one breast side of exactly 60 min has no warning; 61 min warns | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.15 a joined feed counts once: 2 sides + diaper + bottle = 3 inputs; labels | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.16 the same rows on Yesterday and on Today give instants exactly one day apart (no DST in between), same wall times | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.17 a night row carries its rating 1-5 or null; a nap has rating null even if one was set; settleMinutes null; no comment or location | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.17 diaper and bottle inputs: kind, details and start only; the bottle amount is in the unit setting | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.18 rowsOf[i] lists the row keys behind inputs[i]; a joined feed lists both sides | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.50 wallFrom(%s, %s) = %i:%i | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.50 commitStart keeps the toggle half: 12:05 AM -> 0:05 AM, 12:05 PM -> 12:05 PM | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.51 first row Today: 9 AM -> AM, 3 PM -> PM; Yesterday -> PM | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.51 a later Start copies the previous row Start toggle | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.51 an auto toggle flips once when the chosen half is > 5 min ahead: 9 AM, 745 PM -> 7:45 AM | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.51 an auto toggle does not flip when the half is within 5 min ahead (9:05 AM when it is 9:00 AM) | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.51 an explicit toggle never flips: it commits PM and checkCatchUp gives start/future | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.52 the end toggle starts as the start toggle and is auto | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.52 auto follows first-match: 730 PM start, 610 -> AM next day | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.52 explicit PM: 610 PM the next day (18:10 EST 15 Jan = 23:10Z), 22 h 40 min, and a long warning | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.52 changing the start toggle re-resolves an auto end: 730 PM -> 7:30 AM start, end 610 becomes 6:10 PM the same day (10 h 40 min) | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.53 1945 with the toggle AM -> 7:45 PM, toggle PM (explicit) | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.53 0030 -> 12:30 AM (0:30), toggle AM, whatever the toggle was | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.53 hour 12 follows the toggle: 1230 AM = 0:30, 1230 PM = 12:30 | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-vm.test.ts` | F-22.53 a 24-hour form in a row marks its toggle explicit, so it is not flipped by the future rule | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.20 a diaper, a bottle, a sleep and a two-side breast feed give 4 records with the full sync-ready shape | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.20 the zones come from deps.zone() at the write: a phone in Chicago stores Chicago | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.20 ids passed in opts.ids are the stored ids, in order; newBatchIds mints UUIDv4 ids with deps.uuid() | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.21 no temporary default: Home on every record | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.21 a temporary default place: that place on every record | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.22 input 2 invalid: ValidationError with a batch[2] field, table unchanged, undo slot unchanged | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.22 issues of several inputs are all reported, each with its own index | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.23 deps.uuid returns an existing id for the 3rd entry: the add throws, table unchanged, slot unchanged | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.24 an empty list and 51 inputs are refused with batch/count and nothing is stored | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.24 exactly 50 inputs are accepted (BATCH_MAX) | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.24 medicine, temperature and solids are refused with not-in-batch | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.24 a sleep without end and a breast segment without end are refused with end/required | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.25 every entry gets deleted 1, dirty 1, localSeq 2, rev kept, nothing removed; a second Undo returns null | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.26 a newer write after the batch: Undo is undo-stale and nothing is deleted | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.27 one batch entry changed underneath: undo-changed, none deleted, slot emptied; the next Undo is null | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.27 a missing batch record is undo-changed too, and after forgetUndo() Undo is null | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.28 update(batch[0], patch, { joinUndo: batchToken }) gets its own token; the batch Undo is then undo-stale | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.29 a batch record has exactly the keys of a plain create; the JSON export of a batch imports cleanly | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.30 ValidationError and ConflictError messages carry no comment, place name or amount | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.54 changing or replacing the array the caller holds, or a token with another id in batch, does not change what Undo deletes | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.54 a different token object (a forged copy) is refused as undo-stale and deletes nothing | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.54 BatchResult.undo.batch and the entries list the same ids, and the two copies are both frozen | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.55 a diaper, a bottle and a sleep (with end) without start are refused with batch[i].start / required; nothing stored | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.56 equal to deps.zone(): stores | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.56 deps.zone() changed after the screen read it: ConflictError zone-changed, table and slot unchanged | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.60 no record has doseHistoryConfirmed; with a running sleep in the table, the batch Undo succeeds and the timer is unchanged | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.60 opts.ids of the wrong length, a non-UUIDv4 or a repeated id is refused with batch/ids; nothing stored | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.58a createBatch commits then rejects: the re-read finds the ids, treated as saved, no Undo, no second createBatch | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.58b a rejection without a commit: none found -> failed ("try again"); the retry passes the same ids and stores each row once | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.58c a late commit lands after the first failure: the retry hits the repeated id, nothing is doubled, and it is treated as saved | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.58d the re-read itself fails: kind unknown ("Check the timeline"), createBatch was called once, nothing retried | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.58 ids are minted once per attempt with newBatchIds(plan.inputs.length): a joined feed is one id | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.58 a ValidationError from the repository: shown on the rows (kind blocked), ids dropped so the next attempt mints new ones | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.59 warningSig is order-independent and built from key:code | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.59 the first tap shows the warning and writes nothing; the second tap with the same warnings writes | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.59 between the two taps existing gains an entry that adds a warning: no write, the new warnings shown, a third tap is needed | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.59 between the two taps a warning vanishes: the changed set is shown again, no write | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.15 any row change clears the confirmation: after clearConfirmation the next tap shows the warnings again | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.34 Save stops once with zone-changed, rows re-resolve in the new zone, and the next Save passes the new expectedZone | passing |
| F-22 | 1 | `tests/unit/ui/catch-up-flow.test.ts` | F-22.15 an issue returns blocked with the row key; createBatch and newBatchIds are not used | passing |
| F-22 | 1 | `tests/unit/tz/catch-up-tz.test.ts` | F-22.31 Yesterday 11:30p resolves in Chicago: 11:30 PM CST 14 Jan = 05:30Z 15 Jan = 12:30 AM EST on the NEXT Eastern day (15 Jan) | passing |
| F-22 | 1 | `tests/unit/tz/catch-up-tz.test.ts` | F-22.31 the zone note flag is true when the phone offset differs from home | passing |
| F-22 | 1 | `tests/unit/tz/catch-up-tz.test.ts` | F-22.31 the stored startZone is Chicago (the repository stamps deps.zone()) | passing |
| F-22 | 1 | `tests/unit/tz/catch-up-tz.test.ts` | F-22.32 Yesterday sleep 9p to 6a: 9 PM EDT 31 Oct (01:00Z 1 Nov) to 6 AM EST 1 Nov (11:00Z) = 10 h by UTC | passing |
| F-22 | 1 | `tests/unit/tz/catch-up-tz.test.ts` | F-22.32 Today 1:30a (the overlap) takes the earlier, EDT, instant: 05:30Z | passing |
| F-22 | 1 | `tests/unit/tz/catch-up-tz.test.ts` | F-22.33 Today 2:30a is in the gap: it moves to 3:30 AM EDT (07:30Z) and the box shows 3:30 AM | passing |
| F-22 | 1 | `tests/unit/tz/catch-up-tz.test.ts` | F-22.33 Yesterday sleep 10p to 6a: 10 PM EST 13 Mar (03:00Z) to 6 AM EDT 14 Mar (10:00Z) = 7 h by UTC | passing |
| F-22 | 1 | `tests/unit/tz/catch-up-tz.test.ts` | F-22.33 endAt is UTC subtraction across the gap: 10 PM start, 6 AM end | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.40 Home Catch up button -> Catch up opens #/catch-up: Cancel, title, Today pressed, Save all (0) disabled, nav bar shown | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.41 Yesterday: two breast sides, a wet diaper, a night sleep 730-610 and a bottle save as 4 entries; Undo toast; the timeline shows them | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.42 the toast Undo removes all four entries; the Home tiles are as before | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.43 block: a box with 7:6x stops the save with the time message; fixing it shows the missing diaper type; fixing that saves | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.44 warn: a diaper at 6:12 PM already exists, a row at 6:10 shows the warning and Save anyway; the second tap saves it | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.45 x removes a row and N drops; Cancel with rows asks "Discard these entries?"; Keep editing keeps them; Discard goes Home and saves nothing | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.46 a running sleep timer started before stays running and unchanged after Save all and after Undo | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.47 touch targets: + chips and Save all >= 60 px; time boxes, AM/PM toggles, chips, x and the More menu item >= 44 px (N-01) | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.48 the zone note shows; a saved row is stored in Chicago and the timeline shows its local time (CST) | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.49 offline: the screen opens and saves with the network blocked (P-01) | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.61 time box: numeric keypad; typing 1230 then tapping the toggle flips AM/PM at once; a 7:30 PM sleep ending 610 shows (next day) and an AM end toggle; end toggle to PM gives the long-time warning | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.62 an added but untouched row leaves the screen with no discard question (decision 266) | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.63 the catch-up screen with rows passes the dark luminance checks | passing |
| F-22 | 1 | `tests/unit/ui/undo-vm.test.ts` | F-22.64 a batch undo-changed gives UNDO_BATCH_CHANGED_TEXT; without batch it keeps the single-entry text | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.65 breast segment zones are the batch zone; a caller-supplied zone is ignored (design 6.1 rule 1) | passing |
| F-22 | 1 | `tests/integration/catch-up.spec.ts` | F-22.67 Home shows a direct "Catch up" button; one tap opens #/catch-up; no ⋯ menu (#104) | passing |
| F-22 | 1 | `tests/unit/repo/entries-batch.test.ts` | F-22.66 createBatch runs prepareDetails/cleanDetails like create: stored details are identical for the same diaper, bottle, sleep and breast inputs | passing |
| F-11 | 1 | `tests/unit/ui/timeline-overlap.test.ts` | F-11.32 two overlapping sleeps are both flagged | passing |
| F-11 | 1 | `tests/unit/ui/timeline-overlap.test.ts` | F-11.33 touching ends do not overlap | passing |
| F-11 | 1 | `tests/unit/ui/timeline-overlap.test.ts` | F-11.34 three sleeps, middle one overlapping; clear sleep unflagged | passing |
| F-11 | 1 | `tests/unit/ui/timeline-overlap.test.ts` | F-11.35 running sleep ends at now | passing |
| F-11 | 1 | `tests/unit/ui/timeline-overlap.test.ts` | F-11.36 a deleted sleep never counts | passing |
| F-11 | 1 | `tests/unit/ui/timeline-overlap.test.ts` | F-11.37 non-sleep ignored; nap vs night and identical times overlap | passing |
| F-11 | 1 | `tests/unit/ui/timeline-overlap.test.ts` | F-11.38 TZ: pair across the spring-forward night overlaps | passing |
| F-11 | 1 | `tests/unit/ui/timeline-overlap.test.ts` | F-11.39 rowVm overlapsSleep true/false | passing |
| F-11 | 1 | `tests/integration/timeline.spec.ts` | F-11.40 two overlapping sleeps show "Overlaps another sleep"; a separate sleep does not | passing |

### #68 Home, Timeline and shell polish (tests written first)

Design: `docs/design/shell-layout-and-polish.md` 9 and 10, ADR 0045. Existing rows changed by the design were updated above when the tests were written (they failed then; their status shows the current result). New rows below.

| Req | Phase | Test file | Test | Status |
| --- | --- | --- | --- | --- |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.42 same start and createdAt: the larger id is listed first (hand-ordered ids 1,2,3 give 3,2,1) | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.41 start descending beats createdAt: a later start with an earlier createdAt is still first | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.41 the damaged group stays above the rows (separate from vm.rows) | passing |
| F-11 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-11.43 overlap flags are the same for ascending and descending input (two overlapping naps flagged, a separate one not) (guard: passes before the change) | passing (guard: holds before the change) |
| N-01 | 1 | `tests/unit/ui/shell-css.test.ts` | N-01.14 .nav is position: fixed at the bottom with env(safe-area-inset-bottom) in its height and padding | passing |
| N-01 | 1 | `tests/unit/ui/shell-css.test.ts` | N-01.14 #app padding-bottom holds var(--nav-h) and env(safe-area-inset-bottom) | passing |
| N-01 | 1 | `tests/unit/ui/shell-css.test.ts` | N-01.14 .toast bottom holds var(--nav-h) and env(safe-area-inset-bottom) and it sits above the nav (z-index 20 over 10) | passing |
| N-01 | 1 | `tests/unit/ui/shell-css.test.ts` | N-01.14 --nav-h is 52px, and 48px under a max-height: 700px media query | passing |
| N-01 | 1 | `tests/unit/ui/shell-css.test.ts` | N-01.21 tokens.css defines --sp-1..4 as 4, 8, 12, 16 px and --nav-h | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.12 Home: scrolled to the end and back to the top, the nav bottom equals innerHeight and its top never moves | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.13 Home: at the end of the page the last element is at or above the nav top and is not covered by it | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.12 Timeline (25 rows): scrolled to the end and back to the top, the nav bottom equals innerHeight and its top never moves | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.13 Timeline (25 rows): at the end of the page the last element is at or above the nav top and is not covered by it | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.12 Settings: scrolled to the end and back to the top, the nav bottom equals innerHeight and its top never moves | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.13 Settings: at the end of the page the last element is at or above the nav top and is not covered by it | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.12 Import: scrolled to the end and back to the top, the nav bottom equals innerHeight and its top never moves | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.13 Import: at the end of the page the last element is at or above the nav top and is not covered by it | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.12 diaper form: scrolled to the end and back to the top, the nav bottom equals innerHeight and its top never moves | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.13 diaper form: at the end of the page the last element is at or above the nav top and is not covered by it | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.12 bottle form: scrolled to the end and back to the top, the nav bottom equals innerHeight and its top never moves | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.13 bottle form: at the end of the page the last element is at or above the nav top and is not covered by it | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.12 running sleep: scrolled to the end and back to the top, the nav bottom equals innerHeight and its top never moves | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.13 running sleep: at the end of the page the last element is at or above the nav top and is not covered by it | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.12 running feed: scrolled to the end and back to the top, the nav bottom equals innerHeight and its top never moves | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.13 running feed: at the end of the page the last element is at or above the nav top and is not covered by it | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.12 catch-up: scrolled to the end and back to the top, the nav bottom equals innerHeight and its top never moves | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.13 catch-up: at the end of the page the last element is at or above the nav top and is not covered by it | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.12 Home and the Timeline really do scroll at this height (the cases above are not vacuous) (guard) | passing (guard: holds before the change) |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.15 #/: nav visible with Home, Timeline, Settings; current is Home; each item at least 48 px tall | passing (guard: holds before the change) |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.15 #/timeline: nav visible with Home, Timeline, Settings; current is Timeline; each item at least 48 px tall | passing (guard: holds before the change) |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.15 #/settings: nav visible with Home, Timeline, Settings; current is Settings; each item at least 48 px tall | passing (guard: holds before the change) |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.15 #/settings/import: nav visible with Home, Timeline, Settings; current is Settings; each item at least 48 px tall | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.15 #/log/diaper: nav visible with Home, Timeline, Settings; current is none; each item at least 48 px tall | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.15 #/log/feed: nav visible with Home, Timeline, Settings; current is none; each item at least 48 px tall | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.15 #/log/sleep: nav visible with Home, Timeline, Settings; current is none; each item at least 48 px tall | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.15 #/catch-up: nav visible with Home, Timeline, Settings; current is none; each item at least 48 px tall | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.16 focus in the comment textarea hides the nav; blur brings it back within 400 ms | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.16 moving focus between two inputs never shows the nav in between (sampled at 50 ms) | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.16 focus on a button or a choice chip does not hide the nav (guard) | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.17 dirty diaper form: Timeline in the nav asks first; Keep editing stays, Discard leaves | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.17 clean diaper form: one tap on Timeline leaves, with no confirm | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.18 the "logged" toast with Undo is at or above the nav top; Undo is tappable, and the "Undone." toast is above the nav too | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.20 Home: header top padding 8 px; the cards are 8 px apart; quick-log buttons stay at least 72 px | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.20 Timeline: row top padding 8 px, list gap 6 px, row at least 60 px; the diaper form buttons stay at least 60 px | passing |
| N-03 | 1 | `tests/integration/shell-layout.spec.ts` | N-03.3 two taps log a wet diaper at 390x844: Home Diaper, then Wet; the quick button is hit-testable after scrolling, not covered by the nav | passing |
| N-03 | 1 | `tests/integration/shell-layout.spec.ts` | N-03.3 two taps log a wet diaper at 375x667: Home Diaper, then Wet; the quick button is hit-testable after scrolling, not covered by the nav | passing |
| N-03 | 1 | `tests/integration/shell-layout.spec.ts` | N-03.4 from #/timeline one tap on Home reaches Home and one tap on Timeline reaches the Timeline | passing (guard: holds before the change) |
| N-03 | 1 | `tests/integration/shell-layout.spec.ts` | N-03.4 from #/settings one tap on Home reaches Home and one tap on Timeline reaches the Timeline | passing (guard: holds before the change) |
| N-03 | 1 | `tests/integration/shell-layout.spec.ts` | N-03.4 from #/log/diaper one tap on Home reaches Home and one tap on Timeline reaches the Timeline | passing |
| N-03 | 1 | `tests/integration/shell-layout.spec.ts` | N-03.4 from #/log/sleep one tap on Home reaches Home and one tap on Timeline reaches the Timeline | passing |
| S-13 | 1 | `tests/integration/shell-layout.spec.ts` | S-13.14 Home has no .date element and no weekday or "Month d" text in the main area | passing |
| S-13 | 1 | `tests/integration/shell-layout.spec.ts` | S-13.15 with no timer the strip (Awake, Last feed, Last diaper) is the first element in main, within 16 px under the header; the cards follow in order | passing |
| S-13 | 1 | `tests/integration/shell-layout.spec.ts` | S-13.16 at home midnight the totals roll over to the new day, with no date element on Home | passing |
| F-11 | 1 | `tests/integration/timeline-polish.spec.ts` | F-11.45 a day with three entries lists the latest start first, on today and on a past day | passing |
| F-11 | 1 | `tests/integration/timeline-polish.spec.ts` | F-11.46 from a scrolled Home, tapping Timeline in the nav shows the first row at scrollY 0 | passing (guard: holds before the change) |
| F-11 | 1 | `tests/integration/timeline-polish.spec.ts` | F-11.46 from a scrolled Timeline, the previous-day and next-day arrows land at the top | passing (guard: holds before the change) |
| F-11 | 1 | `tests/integration/timeline-polish.spec.ts` | F-11.46 after an edit Save the Timeline opens at the top, not at the edited row | passing |
| F-11 | 1 | `tests/integration/timeline-polish.spec.ts` | F-11.46 a repaint from the minute tick does not scroll a Timeline the parent has scrolled (guard) | passing (guard: holds before the change) |
| F-11 | 1 | `tests/integration/timeline-polish.spec.ts` | F-11.47 every row kind: time above the title, same left edge, the main column spans the row; a 6 h range is on one line | passing |
| F-11 | 1 | `tests/integration/timeline-polish.spec.ts` | F-11.48 a sleep from Dec 10 7:44 PM to Dec 11 1:46 AM viewed on Dec 11 reads "Dec 10 7:44 PM – 1:46 AM" | passing (guard: holds before the change) |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.16 Enter in New place brings the nav back (the focused input is removed; WebKit fires no focusout) | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.16 a route change with a focused text field shows the nav on the next screen | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.17 a dirty Catch-up scrolled to the bottom: a nav tap shows "Discard these entries?" inside the viewport, not under the nav | passing |
| S-13 | 1 | `tests/integration/shell-layout.spec.ts` | S-13.15 while a timer runs the timers section is the first section on Home, before the strip | passing (guard: holds on the current build) |

N-01.19: the tests are the `N-01.6 …` and `N-01.7 …` rows above (`tests/integration/layout.spec.ts`, inside the `N-01.19 N-01.6 fit at 390 x 844` and `N-01.19 N-01.7 fit at 375 x 667` describes); there is no separate N-01.19 test name.

| Req | Phase | Test file | Test | Status |
| --- | --- | --- | --- | --- |
| N-01 | 1 | `tests/integration/no-app-header.spec.ts` | N-01.22 no app title line: "Baby Tracker" header is not shown on Home, Timeline, Settings or a log form | passing |
| F-07 | 1 | `tests/integration/back-after-save.spec.ts` | F-07.25 Timeline > edit > Save > Back does not reopen the edit form | passing |
| F-07 | 1 | `tests/integration/back-after-save.spec.ts` | F-07.26 Timeline > edit > Delete > Back does not reopen the deleted entry's form | passing |
| F-07 | 1 | `tests/integration/back-after-save.spec.ts` | F-07.27 Timeline > edit > Save with no change (No changes toast) > Back does not reopen the edit form | passing |
| F-07 | 1 | `tests/integration/back-after-save.spec.ts` | F-07.28 Timeline > edit > Back without saving returns to the Timeline; a dirty form asks first (guard unchanged) | passing |
| F-07 | 1 | `tests/integration/back-after-save.spec.ts` | F-07.29 Running sleep > Stop and save > Back does not reopen the running screen | passing |
| F-07 | 1 | `tests/integration/back-after-save.spec.ts` | F-07.30 Catch up > Save all > Back does not reopen Catch up | passing |
| F-07 | 1 | `tests/integration/back-after-save.spec.ts` | F-07.31 the form's own Back button leaves the form; system Back does not reopen it | passing |
| F-07 | 1 | `tests/integration/back-after-save.spec.ts` | F-07.32 a nav tap right after Save lands on the tapped screen | passing |
| F-07 | 1 | `tests/integration/back-after-save.spec.ts` | F-07.33 a dirty Feed chooser + "Bottle…" asks "Discard this entry?"; Cancel keeps the typed comment; Discard opens the Bottle form | passing |
| N-03 | 1 | `tests/integration/back-after-save.spec.ts` | N-03.5 Home > Diaper > Wet saves and returns Home; Back does not reopen the diaper form | passing |
| N-03 | 1 | `tests/integration/back-after-save.spec.ts` | N-03.6 Home > Feed > Bottle... > Save returns Home; Back skips both forms (new-entry form other than diaper) | passing |
| D-09, P-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.42 saveFile names the share error (NotAllowedError, InvalidStateError, DataError, TypeError); canShare false is cannot-share-file-type; odd or long names and non-objects become unknown; no message in the result | passing (#85) |
| D-09, P-09 | 1 | `tests/unit/ui/share-failed-text.test.ts` | D-09.42 the share failure line names the whitelisted error, otherwise unknown | passing (#85) |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.42 share rejecting with NotAllowedError: the panel names the error and stays ready | passing (#85) |

## #101 Playwright flakes: saves in flight and taps under the returning nav

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-18 | 1 | `tests/integration/save-in-flight.spec.ts` | F-18.36 the "Solids logged" toast shows only after the entry is stored, and a reload right after it keeps the entry | passing (pins the rule) |
| F-18 | 1 | `tests/integration/save-in-flight.spec.ts` | F-18.36 a tap on Timeline in the nav while the save is still being written asks first, and the save then finishes and goes Home | passing (pins the rule) |
| F-18 | 1 | `tests/integration/save-in-flight.spec.ts` | F-18.36 Discard after a tap on Timeline in the nav while the save is still being written: the parent stays on Timeline and the entry is stored once | passing (pins the rule) |
| F-18 | 1 | `tests/integration/save-in-flight.spec.ts` | F-18.36 the browser Back gesture while the save is still being written asks first, and the save then finishes and goes Home | passing (pins the rule) |
| F-18 | 1 | `tests/integration/save-in-flight.spec.ts` | F-18.36 Discard after the browser Back gesture while the save is still being written: the parent stays on Timeline and the entry is stored once | passing (pins the rule) |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.23 a press that starts on a form button still counts when the nav comes back during it | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.24 a cancelled pointer (a scroll) lets the nav come back | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.25 a release with no click lets the nav come back | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.26 with two fingers down the nav waits for the last one | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.27 the page going hidden mid-press lets the nav come back | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.28 a release that never arrives is forgotten at the next tap | passing |
| N-01 | 1 | `tests/integration/shell-layout.spec.ts` | N-01.29 a mouse released outside the page is noticed when it moves with no button down | passing |

## #111 The export panel comes into view

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-09, N-01, N-03 | 1 | `tests/integration/export.spec.ts` | D-09.49 {JSON, CSV}: the file name, details and Save file are above the nav without scrolling (390x844, 375x667) | passing (#111) |
| D-09, N-01 | 1 | `tests/integration/export.spec.ts` | D-09.50 the saved message is above the nav without scrolling | passing (#111) |
| D-09, N-01 | 1 | `tests/integration/export.spec.ts` | D-09.51 "Not saved." after the share sheet is closed is above the nav without scrolling | passing (#111) |
| D-09, N-01 | 1 | `tests/integration/export.spec.ts` | D-09.52 the share failure / the "Couldn't make the file" message is above the nav without scrolling | passing (#111) |
| D-09, N-01 | 1 | `tests/integration/export.spec.ts` | D-09.53 the view does not move when the panel is already in view, and is not scrolled while the file is being made | passing (#111) |
| D-09, N-01 | 1 | `tests/integration/import.spec.ts` | D-09.54 "Export this phone first" brings the export panel above the nav, and again for the saved message | passing (#111) |

## #75 Another tab holds the database (ADR 0047)

Design `docs/design/pwa-shell.md` 9.5 and the #75 table in 11. The `persisted` tests of `schema.test.ts` above were changed to match the accepted design.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| N-04 | 1 | `tests/unit/db/second-context.test.ts` | N-04.15 openDb resolves on a seeded database while another connection holds a read-only transaction on all four tables | passing |
| N-04, D-07 | 1 | `tests/unit/db/second-context.test.ts` | N-04.16 a second open of a seeded database starts no readwrite transaction, persist() answering %s: it is still asked once and the old persisted row is left as it was | passing |
| N-04 | 1 | `tests/unit/db/second-context.test.ts` | N-04.17 with a read-write transaction held on places, the watchdog rejects with BootTimeoutError at step check (db-timeout); after release a new openDb resolves | passing |
| N-04, D-07 | 1 | `tests/unit/db/second-context.test.ts` | N-04.18 an older-version connection that ignores versionchange: openDb reports blocked, the watchdog gives db-blocked and every record is unchanged | passing |
| N-04, D-07 | 1 | `tests/unit/db/second-context.test.ts` | N-04.18 an older-version connection that closes before the deadline: the steps are blocked, upgrade, check and openDb resolves with no error | passing |
| N-04 | 1 | `tests/unit/ui/boot-error-second-tab.test.ts` | N-04.19 a timeout at step blocked is db-blocked | passing |
| N-04 | 1 | `tests/unit/ui/boot-error-second-tab.test.ts` | N-04.19 a timeout at step %s is db-timeout | passing (#112 part 2: the `upgrade` case removed, see N-07.17) |
| N-04 | 1 | `tests/unit/ui/boot-error-second-tab.test.ts` | N-04.19 a timeout with no step is db-timeout | passing |
| N-04 | 1 | `tests/unit/ui/boot-error-second-tab.test.ts` | N-04.19 the step is read when the watchdog fires, not when it starts | passing |
| N-04 | 1 | `tests/unit/ui/boot-error-second-tab.test.ts` | N-04.19 the db-blocked and db-timeout texts are the ones in design 9.5 | passing |
| N-04, D-07 | 1 | `tests/unit/ui/boot-error-second-tab.test.ts` | N-04.19 the %s text lets the other tab finish before closing it, carries the keep line, claims nothing about safety, names Try again and offers no deletion | passing |
| D-07 | 1 | `tests/unit/db/second-context.test.ts` | D-07.3 two contexts that both see an empty database as missing the seeds still seed once: one deviceId, one Home, one homeZone, each localSeq 1 | passing |
| D-07 | 1 | `tests/unit/db/second-context.test.ts` | D-07.4 partly seeded, only %s missing: openDb adds that one and leaves the other records byte-equal | passing |
| D-07 | 1 | `tests/unit/db/second-context.test.ts` | D-07.5 a create held by a read transaction: waiting comes once at 5 s, the write stays pending; after release clear comes and exactly one entry is stored | passing |
| D-07 | 1 | `tests/unit/db/second-context.test.ts` | D-07.5 two slow writes give one waiting, and clear only when neither is left | passing |
| D-07 | 1 | `tests/unit/db/second-context.test.ts` | D-07.5 a write that is slow and then aborts gives failed, then clear, and stores nothing | passing |
| D-07 | 1 | `tests/unit/db/second-context.test.ts` | D-07.5 a normal save, and a write that fails at once, give no event | passing |
| D-07, D-09 | 1 | `tests/unit/db/second-context.test.ts` | D-07.7 an import that lands between the check and the seed is kept: the seed does not overwrite it | passing |
| N-07 | 1 | `tests/unit/db/second-context.test.ts` | N-07.12 onStep never reports check or seed, and all four tables are unchanged with the seeds missing | passing |
| F-04 | 1 | `tests/unit/sw/pending-write-reload.test.ts` | F-04.U7 decideUpdate: a pending write turns the running apply into offer | passing |
| F-04 | 1 | `tests/unit/sw/pending-write-reload.test.ts` | F-04.U7 apply() with a write pending posts nothing, and posts once the write has settled | passing |
| F-04 | 1 | `tests/unit/sw/pending-write-reload.test.ts` | F-04.U7 a write started after SKIP_WAITING delays the controllerchange reload until it settles, then one reload happens | passing |
| D-07 | 1 | `tests/unit/sw/pending-write-reload.test.ts` | D-07.12 a diaper with a new place is saving and the controllerchange reload is waiting: after release the place and the diaper are both stored, then exactly one reload | passing |
| D-07 | 1 | `tests/unit/sw/pending-write-reload.test.ts` | D-07.13 two queued running-screen writes, reload already waiting: after release both are stored, then exactly one reload | passing |
| D-07 | 1 | `tests/unit/sw/pending-write-reload.test.ts` | D-07.14 versionchange during a held write: no close and no reload while it waits; after release the entry is stored, then exactly one reload | passing |
| N-04 | 1 | `tests/integration/second-tab.spec.ts` | N-04.20 with a read transaction held on every table and persist() answering differently from the old row, the app reaches ready and writes nothing | passing (local WebKit) |
| N-04 | 1 | `tests/integration/second-tab.spec.ts` | N-04.21 with a write transaction held, the boot screen is db-timeout (check) with the other-tab text; close the other tab and it opens without a tap, with the same records | passing (local WebKit; no tap since #112 part 2) |
| N-04, D-07 | 1 | `tests/integration/second-tab.spec.ts` | N-04.22 with an older build holding the v2 database, the boot screen is db-blocked; close it and it opens without a tap, every v2 record upgraded | passing (local WebKit; no tap since #112 part 2) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.6 the "Not saved yet" dialog appears with focus inside and the page behind inert; after release it closes, the toast shows on Home and one diaper is stored | passing (local WebKit) |
| D-09 | 1 | `tests/integration/second-tab.spec.ts` | D-09.43 after a JSON import in the other tab, which stays open and holds a read transaction, the app opens and shows the imported entry | passing (local WebKit) |
| D-09 | 1 | `manual (system test)` | D-09.44 Android: import in a Chrome tab, leave it in the background 30 minutes, open the installed app; record the result and any code line; if "Not saved yet" appears, system Back leaves it open | manual – Android system test |
| N-07 | 1 | `tests/integration/second-tab.spec.ts` | N-07.13 as N-04.22 with 5,000 v2 records, reloading as soon as the older tab closes: ready, every record present once at the current version | passing (local WebKit; 5,000 records again since #112 part 2) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.8 the app is closed while its diaper save waits: nothing is stored, and logging it again stores exactly one | passing (local WebKit) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.8 the app is reloaded while its diaper save waits: nothing is stored, and logging it again stores exactly one | passing (local WebKit) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.9 while the dialog is open system Back keeps the same form and asks no Discard question, Escape does not close it, and one diaper is stored after release | passing (local WebKit) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.10 %s: left %s within 5 s, the dialog appears on Timeline; after release the logged toast shows, the parent stays there and one entry is stored | passing (local WebKit) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.11 %s: left within 5 s and the write fails on release: the "not saved" toast shows and nothing is stored | passing (local WebKit) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.11 %s: the write fails on release with the form still open: it keeps its values and shows its own error, the toast shows, and a retry stores exactly one | passing (local WebKit) |
| F-04 | 1 | `tests/integration/second-tab.spec.ts` | F-04.U8 with a worker waiting, a save held and Back to Home: Reload before the dialog does nothing; after release one entry is stored and Reload works | passing (local WebKit) |
| F-16 | 1 | `tests/integration/second-tab.spec.ts` | F-16.27 a diaper with a typed new place held on places: the dialog appears before any entry write; after release one place and one diaper are stored | passing (local WebKit) |
| F-16 | 1 | `tests/integration/second-tab.spec.ts` | F-16.27 reload during the wait for a new place and log again: still one place and one diaper | passing (local WebKit) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.15 a nav.go to the current hash while the dialog is open lets no later Back through | passing (local WebKit) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.16 controllerchange while a save is held: the booted app does not reload until the entry is stored, then reloads exactly once | passing (local WebKit) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.17 %s: left %s within 5 s, the dialog appears on Timeline; after release the logged toast shows, the parent stays there and one entry is stored | passing (local WebKit) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.18 %s: left within 5 s and the write fails on release: the "not saved" toast shows and nothing is stored | passing (local WebKit) |
| D-07 | 1 | `tests/integration/second-tab.spec.ts` | D-07.18 %s: the write fails on release with the form still open: it keeps its values and shows its own error, the toast shows, and a retry stores exactly one | passing (local WebKit) |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.1 same zone: home time and age, no second time | passing |
| D-11 | 1b | `tests/unit/ui/care-time-vm.test.ts` | D-11.15 a Pacific dose read in Eastern shows Eastern time and its labelled Pacific time | passing |
| D-11 | 1b | `tests/unit/ui/care-time-vm.test.ts` | D-11.16 across midnight: the date is the home date | passing |
| D-11 | 1b | `tests/unit/ui/care-time-vm.test.ts` | D-11.17 spring forward: the age is elapsed time, not the difference of the clock faces | passing |
| D-11 | 1b | `tests/unit/ui/care-time-vm.test.ts` | D-11.18 fall back: a clock time that occurs twice carries its zone, as on the Timeline | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.2 a dose from last year shows its year | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.3 the year is judged in the home zone, just after New Year | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.4 just now | passing |
| D-11 | 1b | `tests/unit/ui/care-time-vm.test.ts` | D-11.19 a picker row shows the home clock and the labelled local time | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.5 the picker day title names the year when it is not the current one | passing |
| D-11 | 1b | `tests/integration/phase-1b-medicine.spec.ts` | D-11.20 F-21.6 a Pacific dose read in Eastern shows both times and an age that moves on | passing |
| D-11 | 1b | `tests/integration/phase-1b-medicine.spec.ts` | D-11.21 F-21.7 the linked reading and the picker row show the labelled local time | passing |
| D-11 | 1b | `tests/integration/phase-1b-temperature.spec.ts` | D-11.22 F-21.8 a Pacific reading read in Eastern shows both times and an age that moves on | passing |
| D-07 | 1b | `tests/integration/second-tab.spec.ts` | D-07.19 %s: left, then the write fails inside 5 s: one message says the entry was not saved | passing |
| D-07 | 1b | `tests/integration/second-tab.spec.ts` | D-07.20 %s: left, then the write fails after 5 s: exactly one message | passing |
| D-07 | 1b | `tests/integration/second-tab.spec.ts` | D-07.21 medicine edit: left, then the write fails: the message says the changes were not saved | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.9 under 48 h the age is in hours and minutes | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.10 from 48 h the age is whole days, rounded down | passing |
| D-11 | 1b | `tests/unit/ui/care-time-vm.test.ts` | D-11.23 days are elapsed time, not calendar days, over a daylight saving change | passing |
| D-07 | 1b | `tests/integration/second-tab.spec.ts` | D-07.22 %s: left, then the delete fails inside 5 s: one message says the entry was not deleted | passing |
| D-07 | 1b | `tests/integration/second-tab.spec.ts` | D-07.23 %s: left, then the delete fails after 5 s: exactly one message | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.11 no newer entry: the source is the last one, and there is no second line | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.12 a newer entry after the form time: last before this time, and the newest as a fact | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.13 a newer entry at or before the form time: the shown one is only an earlier one | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.15 newer follows the lookup order: event time, then creation time, then ID | passing |
| F-21 | 1b | `tests/integration/phase-1b-medicine.spec.ts` | F-21.16 a backdated form says the dose is the last one before its time and states the newest | passing (local WebKit) |
| F-21 | 1b | `tests/integration/phase-1b-medicine.spec.ts` | F-21.17 a dose whose time passes changes the text only, and the old amount is not saved unseen | passing (local WebKit) |
| F-21 | 1b | `tests/integration/phase-1b-medicine.spec.ts` | F-21.18 a dose logged in another tab changes the text only, and the old amount is not saved unseen | passing (local WebKit) |
| F-21 | 1b | `tests/integration/phase-1b-medicine.spec.ts` | F-21.19 a newer dose never overwrites a typed amount | passing (local WebKit) |
| F-21 | 1b | `tests/integration/phase-1b-medicine.spec.ts` | F-21.20 a newer dose never overwrites a picked unit, and the copy is then called an earlier one | passing (local WebKit) |
| F-21 | 1b | `tests/integration/phase-1b-medicine.spec.ts` | F-21.21 the temperature picker left open past midnight stops saying Today | passing (local WebKit) |
| F-10, F-20 | 1b | `tests/integration/phase-1b-temperature.spec.ts` | F-10 F-20 a new temperature form has no reading and no method, and Save asks for the reading by the button | passing (local WebKit) |
| F-10 | 1b | `tests/integration/phase-1b-temperature.spec.ts` | F-10 a backdated temperature form states the newest reading and stays empty | passing (local WebKit) |
| F-10 | 1b | `tests/integration/phase-1b-temperature.spec.ts` | F-10 a reading whose time passes, or saved in another tab, changes the text only | passing (local WebKit) |
| F-10, F-20 | 1b | `tests/integration/phase-1b-temperature.spec.ts` | F-10 F-20 an entered reading and method stay while the last reading changes, and save as entered | passing (local WebKit) |
| F-10 | 1b | `tests/integration/phase-1b-temperature.spec.ts` | F-10 with no reading recorded the form says nothing about one until one appears | passing (local WebKit) |
| F-10 | 1b | `tests/integration/refused-save.spec.ts` | F-10 temperature: five taps {60, 200} ms apart on a new form store nothing; an entered reading then saves once on a double tap | passing (local WebKit) |
| F-10 | 1b | `tests/integration/phase-1b-gate.spec.ts` | F-10 an out-of-range last reading is shown as text only and is never filled in or saved | passing (local WebKit) |
| F-10, F-20 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-10.1 F-20 time, age, value, unit and method, worded as for reference | passing |
| F-10, F-20 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-10.2 in the same unit the value is as recorded, and no method is named when none was recorded | passing |
| F-10, F-13 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-10.3 F-13 after a unit switch the form unit comes first and the recorded value after it | passing |
| F-21 | 1b | `tests/integration/phase-1b-medicine.spec.ts` | F-21.24 a form opened with no dose to copy stays empty when one appears, and only says so | passing (local WebKit) |
| F-21 | 1b | `tests/integration/refused-save.spec.ts` | F-21.28 medicine: %s taps %s ms apart on a stale copy store nothing; an entered value then saves once | passing (local WebKit) |
| F-21 | 1b | `tests/integration/refused-save.spec.ts` | F-21.29 medicine: a double tap %s ms apart on a normal save stores exactly one entry | passing (local WebKit) |
| F-21 | 1b | `tests/integration/refused-save.spec.ts` | F-21.30 medicine: tapping the medicine again after a refusal fills its last dose, which then saves | passing (local WebKit) |
| F-21 | 1b | `tests/integration/refused-save.spec.ts` | F-21.33 medicine: the Newest and Earlier lines name the medicine | passing (local WebKit) |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.34 the Earlier and Newest lines name the medicine | passing |
| F-21 | 1b | `tests/unit/ui/care-time-vm.test.ts` | F-21.35 a refused dose says what was cleared and how to go on | passing |
| F-21 | 1b | `tests/integration/refused-save.spec.ts` | F-21.37 medicine: five taps on one spot of the screen store no unseen value | passing (local WebKit) |
| D-07 | 1b | `tests/integration/second-tab.spec.ts` | D-07.24 %s: another tab deleted it, then this delete is left and fails inside 5 s: the message says it was already deleted | passing (local WebKit) |
| D-07 | 1b | `tests/integration/second-tab.spec.ts` | D-07.25 %s: another tab deleted it, then this delete is left and fails after 5 s: the message says it was already deleted | passing (local WebKit) |

## #123 Phase 1b gate findings

| Requirements | Test file | Test name | Status |
| --- | --- | --- | --- |
| F-21, F-10 | `tests/integration/phase-1b-gate.spec.ts` | F-21 F-10 every refused medicine Save shows its message by Save (390x664, 375x667) | passing (local WebKit) |
| F-10 | `tests/integration/phase-1b-gate.spec.ts` | F-10 every refused temperature Save shows its message by Save (390x664, 375x667) | passing (local WebKit) |
| F-10 | `tests/integration/phase-1b-gate.spec.ts` | F-10 a refused time is also said by Save (390x664, 375x667) | passing (local WebKit) |
| F-01, F-02 | `tests/integration/phase-1b-gate.spec.ts` | F-01 F-02 a failed save on the diaper, bottle and feed forms is said above their buttons (390x664, 375x667) | passing (local WebKit) |
| F-21 | `tests/integration/phase-1b-gate.spec.ts` | F-21 tapping the same medicine keeps a typed dose and a picked unit, and fills an empty or copied one | passing (local WebKit) |
| F-21 | `tests/integration/phase-1b-gate.spec.ts` | F-21 a different medicine takes no typed dose over; a first choice keeps it | passing (local WebKit) |
| F-21, F-07 | `tests/integration/phase-1b-gate.spec.ts` | F-21 F-07 tapping the saved medicine on the edit form keeps the saved dose | passing (local WebKit) |
| F-21, D-09 | `tests/integration/phase-1b-gate.spec.ts` | F-21 D-09 a restored dose says that it must be entered and saved once | passing (local WebKit) |
| S-18, F-11 | `tests/integration/phase-1b-gate.spec.ts` | S-18 F-11 a long unbroken medicine name does not scroll Home, the Timeline or the form sideways ({390, 375, 320} px) | passing (local WebKit) |
| S-18, N-02 | `tests/integration/phase-1b-gate.spec.ts` | S-18 N-02 ordinary medicine names stay whole on Home, the Timeline and the form ({390, 375, 320} px, {light, dark}) | passing (local WebKit) |
| F-21 | `tests/integration/phase-1b-gate.spec.ts` | F-21 a parent who {types a dose, taps the medicine again} while the refusal loads can save at once | passing (local WebKit) |
| S-18, N-02 | `tests/integration/phase-1b-gate.spec.ts` | S-18 N-02 all text on the medicine and temperature tiles is at least 4.5:1 in {light, dark} mode | passing (local WebKit) |
| N-10 | `tests/integration/storage-budget.spec.ts`, `tests/unit/io/storage-budget.test.ts` | N-10.3, N-10.4: the two years of data include medicine and temperature entries | passing (local WebKit) |
| F-10, F-20 | `tests/unit/ui/reading-check.test.ts` | F-10 accepts %s %s (limits included) | passing |
| F-10, F-20 | `tests/unit/ui/reading-check.test.ts` | F-10 refuses %s %s, without rounding it into range | passing |
| D-09 | `tests/unit/ui/reading-check.test.ts` | D-09 an out-of-range reading stays valid for shared validation, import and export | passing |
| F-10, F-13 | `tests/integration/phase-1b-gate.spec.ts` | F-10 F-13 an unreasonable typed temperature is refused by Save and both limits save ({us, metric}) | passing (local WebKit) |
| F-07, D-09 | `tests/integration/phase-1b-gate.spec.ts` | F-07 D-09 an old out-of-range reading loads, takes a comment or method edit, and refuses a reading edit | passing (local WebKit) |
| D-09, F-11 | `tests/integration/phase-1b-gate.spec.ts` | D-09 F-11 an out-of-range reading imports and shows in the Timeline | passing (local WebKit) |
| F-10, P-10 | `tests/integration/phase-1b-gate.spec.ts` | F-10 P-10 a medicine dose has no such limit | passing (local WebKit) |

## #126 Refused Save said by the button

Each test runs at 390x664, 375x667 and 320x568 with the optional section open.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-06, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-06 N-01 diaper: a future or unreadable time is said by the type buttons | passing (local WebKit) |
| F-01, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-01 N-01 bottle: missing amount, missing milk and a future time are said by Save, and go once fixed | passing (local WebKit) |
| F-01, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-01 N-01 breast feed: a refused start is said above Left and Right | passing (local WebKit) |
| F-02, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-02 N-01 sleep: a refused start is said above Nap and Night | passing (local WebKit) |
| F-01, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-01 N-01 past feed: bad minutes and a future start are said by Save | passing (local WebKit) |
| F-02, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-02 N-01 past sleep: every field error is said by Save, the first one first | passing (local WebKit) |
| F-18, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-18 N-01 solids: missing food, liking and amount are said by Save | passing (local WebKit) |
| F-07, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-07 N-01 edit forms: diaper, bottle and solids say the reason by Save | passing (local WebKit) |
| F-07, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-07 N-01 edit forms: breast feed and sleep say a bad start or end by Save | passing (local WebKit) |
| F-01, F-02, F-06, F-18 | 1 | `tests/integration/form-errors.spec.ts` | {diaper, breast, sleep, bottle, past feed, past sleep, solids, medicine, temperature}: a press at the {top, centre, bottom} saves once | passing (local WebKit) |
| F-07 | 1 | `tests/integration/form-errors.spec.ts` | F-07 edit {diaper, bottle, breast feed, sleep, solids, medicine, temperature}: a press at the {top, centre, bottom} saves once | passing (local WebKit) |
| N-01 | 1 | `tests/integration/form-errors.spec.ts` | {form} N-01: an unreadable time is said by the button, with the box focused | passing (local WebKit) |
| F-01, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-01 N-01 a running timer card does not take the place of the form own reason | passing (local WebKit) |
| F-21, N-01 | 1 | `tests/integration/form-errors.spec.ts` | F-21 N-01 the same refusal written again is a new change, so it is announced again | passing (local WebKit) |

## #128 Running-timer screens, #129 typed place

The `form-errors.spec.ts` type-then-tap tests of #126 now also press by touch and check the stored values.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 {sleep, breast feed}: a corrected Ended time, then a {mouse, touch} press at the {top, centre, bottom} of Stop, stops once | passing (local WebKit) |
| F-04, N-01 | 1 | `tests/integration/running-stop.spec.ts` | F-04 N-01 {sleep, breast feed}: a failed Stop says Couldn't save by Stop, and the timer runs on | passing (local WebKit) |
| F-04, N-01 | 1 | `tests/integration/running-stop.spec.ts` | F-04 N-01 {sleep, breast feed}: an unreadable, early or future Ended time is said by Stop, and nothing changes | passing (local WebKit) |
| F-04, N-01 | 1 | `tests/integration/running-stop.spec.ts` | F-04 N-01 {sleep, breast feed} over 24 h: Stop says why, not the standing warning | passing (local WebKit) |
| F-07, N-01 | 1 | `tests/integration/running-stop.spec.ts` | F-07 N-01 {sleep, breast feed}: a failed Delete is said by Delete | passing (local WebKit) |
| F-02, N-01 | 1 | `tests/integration/running-stop.spec.ts` | F-02 N-01 sleep: a failed type tap says Couldn't save by the types | passing (local WebKit) |
| F-01, N-01 | 1 | `tests/integration/running-stop.spec.ts` | F-01 N-01 breast feed: a failed Switch says Couldn't save by Switch | passing (local WebKit) |
| F-04, N-01 | 1 | `tests/integration/running-stop.spec.ts` | F-04 N-01 {Home, Sleep screen, Feed screen} card: a failed Stop is said by the card's Stop, and the timer runs on | passing (local WebKit) |
| F-01, N-01 | 1 | `tests/integration/running-stop.spec.ts` | F-01 N-01 breast feed card: a failed Switch is said by the card's buttons | passing (local WebKit) |
| F-04, F-16 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-16 {sleep, breast feed}: a place typed without Use never blocks Stop, is not created, and the message says so | passing (local WebKit) |
| F-16, F-19 | 1 | `tests/integration/place-pending.spec.ts` | F-16 F-19 {every form}: Save with a typed place and no Use is refused by the button, then Use saves | passing (local WebKit) |
| F-16 | 1 | `tests/integration/place-pending.spec.ts` | F-16 a name of {0, 3} spaces counts as empty: Save stores Home | passing (local WebKit) |
| F-16 | 1 | `tests/integration/place-pending.spec.ts` | F-16 clearing the name clears the refusal, and Save then works | passing (local WebKit) |
| F-16 | 1 | `tests/integration/place-pending.spec.ts` | F-16 the refusal is said even while an older field message is still on screen | passing (local WebKit) |
| N-01 | 1 | `tests/integration/place-pending.spec.ts` | N-01 {edit, past sleep}: after a failed write, an unreadable time replaces the old Couldn't save line | passing (local WebKit) |
| N-01, F-06 | 1 | `tests/integration/typing.spec.ts` | N-01 F-06 {each log form, edit sleep} form: every box keeps the focus after a {mouse, touch} tap, and what is typed is stored | passing (local WebKit) |
| N-01, F-04 | 1 | `tests/integration/typing.spec.ts` | N-01 F-04 running {sleep, breast feed}: every box keeps the focus after a {mouse, touch} tap, and what is typed is stored | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 breast feed: a {mouse, touch} press at the {bottom, top} of Switch, as a Started message {goes, appears}, switches once | passing (local WebKit) |
| F-04, F-02 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-02 {sleep, breast feed}: an unreadable Started time refuses Stop, again and again; corrected, Stop saves it | passing (local WebKit) |
| F-04, F-02 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-02 {sleep, breast feed}: an emptied Started box refuses Stop; closing Change, Stop keeps the stored start | passing (local WebKit) |
| F-04, F-02 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-02 {sleep, breast feed}: closing Change drops an unreadable Started time: Stop keeps the stored start | passing (local WebKit) |
| F-04, F-02 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-02 {sleep, breast feed}: a future Started time refuses Stop; corrected, Stop saves | passing (local WebKit) |
| F-04, F-02 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-02 {sleep, breast feed}: a Started time that failed to store refuses Stop until the same time is typed again and stored | passing (local WebKit) |
| F-04, F-02 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-02 {sleep, breast feed}: Stop tapped while a Started write that fails is still running is refused | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 {sleep, breast feed}: Stop tapped straight from a typed Started time waits for it and saves both | passing (local WebKit) |
| F-04, F-07 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-07 {sleep, breast feed}: an Undo of the start that failed to store refuses Stop | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 {sleep, breast feed}: an emptied Ended box refuses Stop; after Now, Stop ends now | passing (local WebKit) |
| F-04, F-17 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-17 sleep: an invalid time to put down refuses Stop, again and again; corrected, Stop saves it | passing (local WebKit) |
| F-04, F-17 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-17 sleep: a cleared time to put down no longer refuses Stop | passing (local WebKit) |
| F-04, F-17 | 1 | `tests/integration/running-stop.spec.ts` | F-04 F-17 sleep: Stop tapped straight from a typed time to put down saves it | passing (local WebKit) |
| F-04, F-16 | 1 | `tests/integration/place-pending.spec.ts` | F-04 F-16 {breast feed, sleep}: refused for a typed place, then Use starts the new timer at that place | passing (local WebKit) |
| F-04, F-06, F-08 | 1 | `tests/integration/place-pending.spec.ts` | F-04 F-06 F-08 {breast feed, sleep}: the time and comment as changed after the conflict are used | passing (local WebKit) |
| F-04, F-06 | 1 | `tests/integration/place-pending.spec.ts` | F-04 F-06 {breast feed, sleep}: a time made refusable after the conflict stops nothing and starts nothing | passing (local WebKit) |
| D-11 | 1 | `tests/unit/ui/zone-vm.test.ts` | D-11.8 US zones come in plain names and this order | passing |
| D-11 | 1 | `tests/unit/ui/zone-vm.test.ts` | D-11.8 the other zones are every zone the phone knows except the seven US ones | passing |
| D-11 | 1 | `tests/unit/ui/zone-vm.test.ts` | D-11.8 this runtime offers its whole built-in list | passing |
| D-11 | 1 | `tests/unit/ui/zone-vm.test.ts` | D-11.8 with the built-in list %s, a short list of world zones and the phone zone is offered | passing |
| D-11 | 1 | `tests/unit/ui/zone-vm.test.ts` | D-11.9 a stored zone that is not in the list (from an import) is offered first among the others | passing |
| D-11 | 1 | `tests/unit/ui/zone-vm.test.ts` | D-11.9 a listed stored zone is not offered twice | passing |
| D-11 | 1 | `tests/unit/ui/zone-vm.test.ts` | D-11.8 plain words: the US name, or the zone id without underscores | passing |
| D-11 | 1 | `tests/unit/ui/zone-vm.test.ts` | D-11.10 the current zone line has the zone and its time now, across daylight saving | passing |
| D-11 | 1 | `tests/unit/repo/home-zone.test.ts` | D-11.11 the choice persists after a restart, whatever zone the phone is in | passing |
| D-11 | 1 | `tests/unit/repo/home-zone.test.ts` | D-11.2 an entry near midnight moves to the other day and back, and no stored record changes | passing |
| D-11 | 1 | `tests/unit/repo/home-zone.test.ts` | D-11.12 a running sleep keeps its start and duration across a change | passing |
| D-11 | 1 | `tests/unit/repo/home-zone.test.ts` | D-11.13 a spring-forward night after a change is still 7 h, split without gap in the new zone | passing |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.14 Settings shows the current zone in plain words with its time, the note, and US zones first | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.11 the choice applies at once and persists after a reload; the nav stays on screen | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.2 an entry near midnight moves to the other day on Home and Timeline and back; no stored record changes | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.12 a running sleep keeps its elapsed time and stored record across a change | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.13 a spring-forward night after a change: still 7 h, shown in the new zone | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.15 forms opened after a change label days and times in the new zone | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.16 the phone zone never changes the home zone; only the parent does | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.9 an imported zone outside the list (%s) is shown and kept until the parent picks another | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.17 a failed write says so and shows the stored zone | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.18 a CSV prepared before a change is dropped; the next one uses the new zone for day_home | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.19 offline: the whole list is there and a choice is saved (P-01) | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.20 an open Home follows a home zone change made in a second tab, and back | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.20 an open Timeline follows a home zone change made in a second tab, and back | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.21 a chosen zone survives importing a file with another zone | passing (local WebKit) |
| D-11 | 1 | `tests/integration/home-zone.spec.ts` | D-11.22 an untouched default zone is replaced by the zone of an imported file | passing (local WebKit) |

## #121 and #132 leftovers

| Requirement | Phase | Test file | Test name | Status |
|---|---|---|---|---|
| F-21, N-01 | 1b | `tests/integration/refused-save.spec.ts` | F-21.38 medicine: after a refused save the Save button has not moved (viewport {664, 520} px high) | passing (local WebKit) |
| N-01 | 1b | `tests/integration/refused-save.spec.ts` | N-01 medicine: the Dose given label is on its own line above its box | passing (local WebKit) |
| D-11 | 1b | `tests/unit/ui/care-time-vm.test.ts` | D-11.24, D-11.25, D-11.26 (home times labelled only when the phone is in another zone) | passing |
| D-11 | 1b | `tests/integration/phase-1b-medicine.spec.ts` | D-11.27 the source line, the picker row and the linked reading name the home zone | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 {sleep, breast feed}: Started moved before the Ended time, then Stop at once, stops the first time | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 {sleep, breast feed}: while Stop waits for a slow write the Ended box is locked, and the end is the time of the tap | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 {sleep, breast feed}: after a refused Stop the Ended box can be typed in again | passing (local WebKit) |
| F-04 | 1 | `tests/integration/place-pending.spec.ts` | F-04 {breast feed, sleep}: the old one is stopped but the new start fails: a second tap starts the new one | passing (local WebKit) |

## #137 Stop and Replace: two rare cases

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 breast feed: Switch then Stop at once stops the first time, with the side times of the two taps | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 breast feed: a second quick tap on Switch switches once, and the next one is stamped at its own tap | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 breast feed: Switch then Started moved past that tap is refused; an earlier Started keeps the switch time | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 breast feed: Switch then an Ended time before that tap is refused at Stop; Now then stops | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 breast feed: another tab already switched to that side: nothing more is stored and the side is shown | passing (local WebKit) |
| F-04 | 1 | `tests/integration/running-stop.spec.ts` | F-04 breast feed: another tab switched there and back after this tap: the Switch stores, with no side ending before it starts | passing (local WebKit) |
| F-04 | 1 | `tests/integration/place-pending.spec.ts` | F-04 {breast feed, sleep}: the other tab's slow write lands after the tap: the new timer is shown, not stopped; a second tap replaces it | passing (local WebKit) |
| F-04 | 1 | `tests/integration/place-pending.spec.ts` | F-04 {breast feed, sleep}: Open it opens the timer that was shown last | passing (local WebKit) |
| F-04 | 1 | `tests/integration/place-pending.spec.ts` | F-04 {breast feed, sleep}: the new timer appears between the stop and the start: it is shown, not stopped | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 {Nap, Night, Left, Right} on a stale screen, quick {mouse, touch} taps: the running {sleep, feed} is not stopped; a tap after the wait replaces it | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 {sleep, feed} bar redrawn for another timer, quick {mouse, touch} taps: the new {sleep, feed} is not stopped; a tap after the wait replaces it | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 {Nap, Night, Left, Right}, quick {mouse, touch} taps over Open it: the screen is not left; Open it works once the taps stop | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 Stop it and start new looks disabled until the wait is over | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 a press late in the wait holds it for 400 ms after that press | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 a press early in the wait does not add to it, and Open it waits only 400 ms | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 a press begun before the wait is over does not count when released after it | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 keyboard {Enter, Space}: refused during the wait and when held across it, taken after | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 {Sleep, Home}: a timer that was on screen all along stops at once | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 {Sleep, Home}: the card of a timer stopped behind its back says so when Stop is tapped | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 {Sleep, Home}: Switch on a card whose feed was already switched stores nothing and says so | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 Sleep: a card changed to another timer takes no quick {mouse, touch} taps, then acts on the timer it shows | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 Home: a card changed to another timer takes no press until it has been read, and Open goes to that timer | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 Home: after Switch the card of the same feed stops without a wait | passing (local WebKit) |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.8 switchSideTo the other side switches at the given instant | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.8 switchSideTo the side that is already open stores nothing and keeps the Undo of the last write | passing |
| F-04 | 1 | `tests/unit/repo/breast-feed.test.ts` | F-04.8 switchSideTo never ends a side before it started | passing |

| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 {Nap, Left}, {mouse, touch}: the bar is brought into view only after the burst, and its waits count from then | passing (local WebKit) |

| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 a press that turns into a scroll does not cost the next click that has no press | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 Home, quick {mouse, touch} taps on a sleep's Stop: the feed card that takes its place is not switched or stopped | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 Home: a card that stays put while the one below goes takes Switch and Stop at the first tap | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 Home: the card that moves up when the put-down question goes waits to be read | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 Home opened by Back: the card under that tap waits, and a second tap stays on Home | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 Feed opened by a tap away from the card: Switch and Stop work at the first tap | passing (local WebKit) |
| F-04 | 1 | `tests/integration/stop-unseen.spec.ts` | F-04 quick {mouse, touch} taps on Home's Feed: Switch and Stop on the screen that opens under them wait | passing (local WebKit) |

The `stop-unseen.spec.ts` bar tests run at 390x664, 375x667 and 320x568 on a paused page clock. The last row runs at
320x568 with 20 px body text; where a bar does not fit (that screen, or wider fonts as in CI) the other bar tests
first let it scroll into view.

## #143 Double taps: nothing is saved, changed or stopped unseen

"Wide font" is a constructed style sheet (Verdana or DejaVu Sans, plus 0.05em letter spacing), asserted in use. Before
PR #146's follow-up the app's CSP refused the injected `<style>`, so those cases had run in the normal font. ADR 0050.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-04 | 1 | `tests/integration/tap-burst.spec.ts` | F-04 {390x664, 375x667, 320x568} {mouse, touch} {normal, wide font}: quick taps on {Left, Right} start the feed on that side and do not switch it | passing (local WebKit) |
| F-15 | 1 | `tests/integration/tap-burst.spec.ts` | F-15 {every size, input and font}: quick taps on {Nap, Night} start the sleep and leave the rating alone | passing (local WebKit) |
| F-15 | 1 | `tests/integration/tap-burst.spec.ts` | F-15 {every size, input and font}: quick taps on a night's Stop at Home leave the put-down question unanswered | passing (local WebKit) |
| F-04 | 1 | `tests/integration/tap-burst.spec.ts` | F-04 {every size, input and font}: quick taps on Switch {on the running screen, on the card} switch once; {Switch works after a pause, Stop does not wait} | passing (local WebKit) |
| F-04 | 1 | `tests/integration/tap-burst.spec.ts` | F-04 {mouse, touch}: a quick burst does not get through Stop it and start new, steady taps 0.7 s apart do | passing (local WebKit) |
| F-04 | 1 | `tests/integration/tap-burst.spec.ts` | F-04 {mouse, touch}: steady taps 0.7 s apart on a waiting card's Stop stop the timer at the second | passing (local WebKit) |
| F-04 | 1 | `tests/integration/tap-burst.spec.ts` | F-04 a card that a refusal above it moves waits to be read | passing (local WebKit) |
| F-04 | 1 | `tests/integration/tap-burst.spec.ts` | F-04 a card that the place banner moves as it goes waits to be read | passing (local WebKit) |
| F-04 | 1 | `tests/integration/tap-burst.spec.ts` | F-04 a card that the update banner moves waits to be read | passing (local WebKit) |
| F-04 | 1 | `tests/integration/tap-burst.spec.ts` | F-04 a card that the conflict bar's scroll moves waits again from that scroll | passing (local WebKit) |
| F-02 | 1 | `tests/integration/tap-burst.spec.ts` | F-02 390x664 mouse: quick taps on Home's Sleep do not save through Night on the screen that opens | passing (local WebKit) |
| F-01 | 1 | `tests/integration/tap-burst.spec.ts` | F-01 {375x667, 390x664}: quick taps on Home's Feed do not save through {Left, Repeat last bottle} on the screen that opens | passing (local WebKit) |
| F-03 | 1 | `tests/integration/tap-burst.spec.ts` | F-03 375x667 touch wide font: quick taps on Home's Diaper do not save through Both on the screen that opens | passing (local WebKit) |
| N-09 | 1 | `tests/integration/tap-burst.spec.ts` | N-09 {320x568, 390x664}: quick taps on {Both, Save} do not reach the toast's Undo | passing (local WebKit) |
| N-09 | 1 | `tests/integration/tap-burst.spec.ts` | N-09 a double tap on Undo does not reach the Stop that the toast covered | passing (local WebKit) |
| F-07 | 1 | `tests/integration/tap-burst.spec.ts` | F-07 quick taps on a running timer's Delete do not reach its confirmation | passing (local WebKit) |
| F-19 | 1 | `tests/integration/tap-burst.spec.ts` | F-19 a burst does not reach the Undo of Clear that came up during it | passing (local WebKit) |
| F-22 | 1 | `tests/integration/tap-burst.spec.ts` | F-22 quick taps on a catch-up row's remove button remove one row | passing (local WebKit) |
| F-16 | 1 | `tests/integration/tap-burst.spec.ts` | F-16 quick taps on a place's Remove do not confirm it | passing (local WebKit) |
| D-09 | 1 | `tests/integration/tap-burst.spec.ts` | D-09 quick taps on Export do not reach "Save file" | passing (local WebKit) |
| N-01 | 1 | `tests/integration/tap-burst.spec.ts` | N-01 {every size, mouse and touch}: a diaper is 2 taps, {Wet, Dirty} 250 ms after Diaper (400 ms where that button lies under the first tap) | passing (local WebKit) |
| F-13 | 1 | `tests/integration/tap-burst.spec.ts` | F-13 five quick taps on a stepper count five | passing (local WebKit) |
| S-13 | 1 | `tests/integration/tap-burst.spec.ts` | S-13 quick taps on the timeline's Previous day go back a day each | passing (local WebKit) |
| F-15 | 1 | `tests/integration/tap-burst.spec.ts` | F-15 a rating tapped 150 ms after another is taken | passing (local WebKit) |
| F-04 | 1 | `tests/integration/tap-burst.spec.ts` | F-04 a click with no press of its own, as an assistive technology sends, is never ignored | passing (local WebKit) |
The parallel browser test jobs (#175) have no requirement ID; these tests are named by the issue. N-07 (data migrations) does not cover it. The deploy order tests (#144) went with the deploy job (#275).

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| none (#175) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #175 the shard numbers cover 1 to the total with no gap | passing |
| none (#175) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #175 the browser tests run only in the shards, once, and one failed shard does not cancel the rest | passing |
| none (#175) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #175 a shard never builds: it checks the downloaded dist and tests that | passing |
| none (#175) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #175 the shards download the dist that check:bundle scanned | passing |
| none (#175) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #175 no condition lets a job run after one it needs has failed | passing |
| none (#175) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #175 the test job runs every check, in order | passing |
| none (#175) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #175 the upload directly follows check:bundle, so nothing can change it in between | passing |
| none (#175) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #175 the workflow sets no env, so CI stays set and a shard never rebuilds | passing |
| none (#175) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #175 nothing runs on pull_request_target | passing |
| none (#180) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #180 #271 a shard is stopped after 15 minutes | passing |
| none (#271) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #271 push runs only on main, and every pull request runs | passing |
| none (#271) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #271 #144 a newer commit cancels only the older run of the same pull request, never a run on main | passing |
| none (#271) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #271 P-09 e2e uses the image of the locked @playwright/test version, pinned by digest | passing |
| none (#271) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #271 no other job has a container | passing |
| none (#271) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #271 e2e runs in bash as the runner user, with node from setup-node | passing |
| none (#271) | 1 | `tests/unit/inspection/ci-workflow.test.ts` | #271 e2e installs no browsers or system packages: the image has them | passing |

## #156a Preparation for weight and height (F-10, N-07, D-09)

No behaviour change. `decimal()` and `numberHint()` moved to `src/ui/view/number-text.ts`, and version 3 is frozen
(`tests/fixtures/schema/v3.ts`, `tests/fixtures/exports/v3-*.json`; outings-and-growth.md 2.1 condition 9).

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-10, F-21 | 3 | `tests/unit/ui/number-text.test.ts` | F-10 / F-21 accepts {plain digits, decimals, a leading point, a minus sign} | passing |
| F-10, F-21 | 3 | `tests/unit/ui/number-text.test.ts` | F-10 / F-21 refuses {blank, signs, comma, stray point, spaces, text, exponent and other forms, non-ASCII digits} | passing |
| F-10, F-21 | 3 | `tests/unit/ui/number-text.test.ts` | F-10 / F-21 very long input has no length limit and is read as Number() reads it | passing |
| F-10, F-21 | 3 | `tests/unit/ui/number-text.test.ts` | F-10 / F-21 {typed text}: the comma, trailing point or general hint | passing |
| N-07 | 3 | `tests/unit/db/fixtures-v3.test.ts` | N-07.47 the version is 4, and tables, keys and indexes are those of the snapshot | passing |
| N-07 | 3 | `tests/unit/db/fixtures-v3.test.ts` | N-07.47 control: {each frozen version 3 file} has its frozen hash | passing (control) |
| N-07 | 3 | `tests/unit/db/fixtures-v3.test.ts` | N-07.48 every raw record and local-only field is as it was, the dose history flag included | passing |
| N-07 | 3 | `tests/unit/db/fixtures-v3.test.ts` | N-07.48 the repository reads it: every entry, the running timers, the confirmed doses, and an export equal to the sample | passing |
| D-09 | 3 | `tests/unit/db/fixtures-v3.test.ts` | D-09.63 every entry kind, linked medicines, tombstones, running timers, places and settings | passing |
| D-09 | 3 | `tests/unit/db/fixtures-v3.test.ts` | D-09.63 the sample holds the values written out in this test | passing |
| D-09 | 3 | `tests/unit/db/fixtures-v3.test.ts` | D-09.63 every record passes validation with the current version stamp | passing |
| D-09 | 3 | `tests/unit/db/fixtures-v3.test.ts` | D-09.64 the check accepts every record unchanged | passing |
| D-09 | 3 | `tests/unit/db/fixtures-v3.test.ts` | D-09.64 on a new phone every record is stored as in the file | passing |
| N-07 | 3 | `tests/unit/db/fixtures-v3.test.ts` | N-07.48 a stored v3 database with a {cleared, typed} temporary location opens unchanged | passing |
| D-09 | 3 | `tests/unit/db/fixtures-v3.test.ts` | D-09.64 a {cleared, typed} temporary location imports onto a new phone | passing |

## #112 part 1: the stored version is checked before and on every open (ADR 0049, design data-model 7.4.6, 7.4.7)

Tests written first. N-04.14 (cold open on the phones with the extra read) stays the manual row above; N-04.10 guards the warm cost. Changed existing tests: N-04.19 (`tests/unit/ui/boot-error-second-tab.test.ts`), N-04.21 and N-04.22 (`tests/integration/second-tab.spec.ts`) now expect the keep line in place of "Entries already saved are safe."; `tests/unit/ui/boot-error.test.ts` "N-04.6 no help text offers to delete data (D-07)" sets aside the keep line, the one sentence that names deleting. N-07.16 to N-07.32, .34, .35 and .37 belong to part 2.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.15 with no database readNativeVersion returns 0 and leaves none behind | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.15 readNativeVersion reports %s as %s and changes nothing | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.15 no database yet: openDb reads first, then creates it at the current version and seeds it | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.15 the check itself creates nothing: with Dexie's own open failing, no database is left behind | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.15 the same version: the database opens, no upgrade or block, and every record is unchanged | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.15 an older (%s) database is read, then upgraded: every record kept, only schemaVersion changed | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.14 a newer database with %s: VersionError, and its version, stores, indexes and records are unchanged | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.14 another tab holds a write transaction on the newer database: refused at once, not after the hold, nothing changed | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.14 another tab's upgrade to a newer version is still waiting: openDb waits for it, then refuses, without opening at its own version | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.15 another tab holds an older database open: the read does not get in the way, blocked is still reported and nothing changes until it closes | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.33 a read that %s goes on to Dexie: the database opens with every record as it was | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.33 a read that %s on a newer database: the check on open still refuses it and nothing is written | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.33 a read that never answers is caught by the boot watchdog as db-timeout (open), and nothing changes | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.41 a newer database %s: VersionError, and nothing in it has changed | passing |
| N-07 | 1 | `tests/unit/db/version-read.test.ts` | N-07.41 control: a current database that lacks an index is still patched (30 to 31) and opens with its records | passing before the change (guard) |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.36 a read after the database became newer is refused: onReopenFailed once with a VersionError, nothing written, the newer app is not blocked | passing |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.36 a save that causes the reopen: onReopenFailed is called before db.writes.whenIdle() resolves, and nothing is stored | passing |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.36 reopening a newer database with %s leaves its version, stores, indexes and records unchanged | passing |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.36 control: closed by the browser and still the same version (back from the background): the app reads and saves as before | passing before the change (guard) |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.43 %s: one onReopenFailed, the save reports failure, nothing is written, no retry, and a fresh start has the same records | passing |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.42 a newer version asked during a save of two steps: the connection closes between them and the second is refused; no reload | passing |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.42 an app update's reload waiting on the same save is cancelled too | passing |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.42 with no failed reopen, a newer version reloads exactly once through the given reload, not location.reload | passing |
| N-07 | 1 | `tests/unit/repo/counted-writes.test.ts` | N-07.40 %s counts in db.writes.pending() until it settles, and whenIdle() waits for it | passing |
| N-07 | 1 | `tests/unit/ui/boot-error-keep-line.test.ts` | N-07.39 %s says its advice and then the keep line | passing |
| N-07 | 1 | `tests/unit/ui/boot-error-keep-line.test.ts` | N-07.39 %s claims nothing about the safety of the data | passing |
| N-07 | 1 | `tests/unit/ui/boot-error-keep-line.test.ts` | N-07.39 the newer-data screen says how to get the newer app | passing |
| N-07 | 1 | `tests/unit/ui/boot-error-keep-line.test.ts` | N-07.39 no boot error text offers deletion, clearing or reinstalling beyond the warning against it | passing before the change (guard) |
| N-07 | 1 | `tests/integration/version-check.spec.ts` | N-07.15 the same version: the app first reads the version without one, then opens; the records are unchanged | passing |
| N-07 | 1 | `tests/integration/version-check.spec.ts` | N-07.14 N-07.39 a newer database %s: the newer-data screen with the keep line, one read-only look, nothing changed | passing |
| N-07 | 1 | `tests/integration/version-check.spec.ts` | N-07.14 a newer database that another tab holds in a write transaction: the newer-data screen at once, nothing changed | passing |
| N-07 | 1 | `tests/integration/version-check.spec.ts` | N-07.33 a version read that fails: the app opens as before | passing |
| N-07 | 1 | `tests/integration/version-check.spec.ts` | N-07.33 a version read that never answers: the timeout screen db-timeout (open) with Try again, nothing changed | passing |
| N-07, N-04 | 1 | `tests/integration/version-check.spec.ts` | N-07.14 N-04 offline: a newer database gives the same screen from the cache, and nothing changes | passing |
| N-07, N-04 | 1 | `tests/integration/version-check.spec.ts` | N-07.15 N-04 offline: an older (v2) database is read, upgraded and shown with every record | passing |
| N-07 | 1 | `tests/integration/version-check.spec.ts` | N-07.41 the database becomes newer, without the places store, between the version read and the open: nothing in it changes | passing |
| N-07 | 1 | `tests/integration/version-check.spec.ts` | N-07.41 control: a current database that lacks an index is still patched (30 to 31) and the app opens with its records | passing before the change (guard) |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.38 opening a screen: it stays with the notice, no reload until Reload is tapped, then one, to the newer-data screen | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.38 back from the background and offline: the notice, then the newer-data screen from the cache after the tap | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.38 typed input, then Save: the form and its comment stay, and Reload asks before it drops them | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.38 typed input and the reopen comes from a read: the form keeps what was typed, and Reload asks first | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.38 a save with nothing typed: the screen, its failure message and the notice stay; nothing is stored | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.38 Stop on the running screen, which reads before it writes: the screen stays with the notice and the timer is still running | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.38 a change of units: Settings stays with the notice and the setting is not stored | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.36 reopening a newer database without %s: refused, and its version, stores, indexes and records stay as they were | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.36 a reopen refused while the app is still starting: the newer-data screen, not the notice, and nothing changed | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.43 %s: the save says it failed, the notice shows, and after the tap the app is ready with the same records | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.42 a newer version asked during a save of two steps, then the second step refused: no reload, the notice shows | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.42 an app update's reload waiting on a save of two steps, then the second step refused: no reload, the notice shows | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.44 the notice is wholly in view on every route, at the top and at the bottom, and covers nothing at the top | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.44 the notice follows the visible part of the screen when a keyboard moves it | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.44 after a failed Stop, "Couldn't stop. Try again." and the notice are both readable, neither over the other | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.44 the "New version ready" banner is gone once the notice shows, also after a route change | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.36 control: closed by the browser and still the same version: the next screen and the next save work, with no notice | passing before the change (guard) |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.46 a screen opened after a failed reopen never says that there are no entries | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.46 the temperature picker opened after a failed reopen says it could not load, not that there are no readings | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.36 a failed reopen checks for an app update, so that Reload can open the newer app | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.44 a scroll of the visible part alone moves the notice | passing |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.53 db.close() during a refused reopen: a read and a save are refused and the newer database is unchanged | passing |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.53 through versionchange, whenIdle and close: the close waits for the reopen and keeps no connection | passing |
| N-07 | 1 | `tests/unit/db/reopen.test.ts` | N-07.53 control: a compatible patch of this version, opened and reopened without a version, reads and saves | passing |
| N-07 | 1 | `tests/integration/reopen.spec.ts` | N-07.54 %s: the form whose own read meets the failed reopen says it could not be loaded, not that a save failed; one opened after the notice asks for a reload | passing |
| N-07 | 1 | `manual (system test)` | N-07.45 iPhone and Android, keyboard open, on a form and on a running timer: the notice is readable and Reload can be tapped (test build on a separate origin) | manual, not run |

## #112 part 2: a long upgrade runs to the end (ADR 0049, design data-model 7.4.2 to 7.4.6)

Tests written first, then built. No schema version 4 exists, so the upgrade under test ends at version 3. Changed existing tests: the `upgrade` case of N-04.19, N-04.21, N-04.22 and N-07.13 (rows above). N-07.32 is level V in the design but is a browser test: the design names no interface for the updating texts. The browser tests hold the upgrade at a chosen record (`tests/integration/updating-support.ts`), which relies on Dexie writing 200 records at a time. `updating.spec.ts` runs in both browser projects. Rows marked (guard) passed when written; each of those added after the reviews was seen to fail with the code it guards taken out.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.16 with no other tab, a version %i database gives open, upgrade, check, with one upgrade | passing |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.16 an older database with no records at all still reports upgrade, once | passing |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.16 control: a new database and a patched current one report no upgrade | passing (guard) |
| N-07 | 1 | `tests/unit/ui/upgrade-watchdog.test.ts` | N-07.17 stopped at upgrade it does not fire, even after 5 minutes | passing |
| N-07 | 1 | `tests/unit/ui/upgrade-watchdog.test.ts` | N-07.17 started afresh after a long upgrade it fires 4 s later, not sooner, and once | passing |
| N-07 | 1 | `tests/unit/db/upgrade-failures.test.ts` | N-07.18 %s is %s, and the version and every raw record are unchanged | passing |
| N-07, D-05, D-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.19 control: 5,000 version 2 records: aborted halfway nothing changes; opened again each is upgraded exactly once | passing (guard) |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.20 control: each frozen schema is contained in the next, and version 3 in the schema of the app | passing (guard) |
| N-07, N-04, D-07 | 1 | `tests/integration/updating.spec.ts` | N-07.21 5,000 records, the page clock moved past 4 s: the updating screen with no button, no error screen, and the app opens by itself with every record once | passing (local WebKit and Chromium) |
| N-07, D-07 | 1 | `tests/integration/updating.spec.ts` | N-07.22 control: reload during the upgrade: the next open finishes it, with every record once | passing (local WebKit and Chromium) (guard) |
| N-07, D-07 | 1 | `tests/integration/updating.spec.ts` | N-07.22 control: the app closed during the upgrade: the database is as it was, and the next open finishes it | passing (local WebKit and Chromium) (guard) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.23 db-blocked on screen and the other tab closes: the upgrade runs, a Try again tap as it starts does not reload, and the app opens without a tap | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.23 an upgrade that starts behind the db-timeout screen, after a late version read, replaces it and its Try again does nothing | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.24 during an upgrade a second tab opens and reloads, and a stray page error arrives: no error screen, and both tabs end up ready | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.27 $what: each record is written once, and ends as the steps one version at a time would leave it (version 1, and version 1 patched to 11) | passing |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.27 control: a version 2 database: each record is written once, and ends as the steps one version at a time would leave it | passing (guard) |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.28 control: step $to turns every record of the frozen version before it into the same bytes with that version | passing (guard) |
| N-07, D-07 | 1 | `tests/unit/db/upgrade-records.test.ts` | N-07.28 control: with a step that throws on one record nothing changes; corrected, phones one and two versions behind upgrade and the other records come out as before | passing (guard) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.29 control: after an upgrade that fails, Try again reloads and the upgrade runs again | passing (local WebKit and Chromium) (guard) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.29 an upgrade that fails for full storage says so, and Try again reloads | passing (local WebKit and Chromium) |
| N-07, N-04 | 1 | `tests/integration/updating.spec.ts` | N-07.29 N-07.17 the check hangs after a long upgrade: db-timeout (check) 4 s after the upgrade and not sooner, and Try again reloads | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.29 a failed upgrade checks for an app update, so that a fixed build is fetched | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.30 a stray error and rejection while blocked and then while upgrading end nothing: the app starts exactly once | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.30 after stray errors and a timeout, an upgrade that then fails shows its own error screen with a button | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.31 with %s the upgrade completes and no error screen appears (no wakeLock API; a request that throws) | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.31 a wake lock refused after the app has opened shows no error and leaves no unhandled rejection | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.31 the screen is kept on: asked for when the upgrade starts, again on return to the app, and released once it is open | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.31 a progress display that throws does not abort the upgrade | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.31 a wake lock granted only after the upgrade has ended is released at once | passing (local WebKit and Chromium) (guard) |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.31 an onStep that throws at upgrade and an onProgress that throws every time: the database is upgraded | passing |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.31 an onStep that throws at upgrade when the blocking connection closes does not abort it | passing (guard) |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.31 with no other tab, the listener is told of the upgrade outside its transaction | passing (guard) |
| N-07, D-07 | 1 | `tests/integration/updating.spec.ts` | N-07.32 the updating screen, also with the advice, carries the keep line and never offers deletion | passing (local WebKit and Chromium) |
| N-07, D-07 | 1 | `tests/integration/updating.spec.ts` | N-07.34 control: from version %i every raw record carries the current schema version after the upgrade | passing (local WebKit and Chromium) (guard) |
| N-07 | 1 | `tests/unit/db/upgrade-one-pass.test.ts` | N-07.35 from version %i the count rises to the number of records, each counted once | passing |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.35 the count rises; no advice while it rises, past 10 minutes; advice after 2 minutes without progress | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.35 the 2 minutes without progress start again when the app becomes visible again | passing (local WebKit and Chromium) |
| N-07 | 1 | `tests/integration/updating.spec.ts` | N-07.35 the advice goes when progress resumes, and comes back after another 2 minutes without it | passing (local WebKit and Chromium) (guard) |
| N-07, N-01 | 1 | `tests/integration/updating.spec.ts` | N-07.35 a screen reader is told the title with the body, and the advice, each in its own status region, and not the count; the screen is the main landmark | passing (local WebKit and Chromium) |
| N-07, D-07 | 1 | `tests/unit/db/upgrade-records.test.ts` | N-07.37 in a version 2 database a record left at version 1 gets every step from its own version | passing |
| N-07, D-07 | 1 | `tests/unit/db/upgrade-records.test.ts` | N-07.37 a place and a setting left at version 1 get every step too | passing |
| N-07, D-07 | 1 | `tests/unit/db/upgrade-records.test.ts` | N-07.37 control: in a version 2 database a record with $what gets the database steps and ends current | passing (guard) |
| N-07, D-07 | 1 | `tests/unit/db/upgrade-records.test.ts` | N-07.37 control: in a version 1 database a record already marked 2 gets the database steps | passing (guard) |
| N-07, D-07 | 1 | `tests/integration/updating.spec.ts` | N-07.86 another tab asks for a newer version halfway through: it waits, the upgrade commits whole, then one reload to the newer-data screen, with every record | passing (local WebKit and Chromium) (guard) |
| N-07 | 1 | `manual (system test)` | N-07.25 iPhone and Android: time the upgrade of 5,000 and 15,700 records and the longest gap between progress reports, which must stay well under 2 minutes; note the OS version and whether the screen stays on (test build on a separate origin) | manual, not run |
| N-07 | 1 | `manual (system test)` | N-07.26 iPhone and Android, during an upgrade: lock the phone, switch apps, force-close; each time the next open ends with every record present; note whether the wake lock held, the OS version, whether the screen stays on, and the longest gap between progress reports, which must stay well under 2 minutes | manual, not run |

## #57 Edit the sides of a stopped breast feed

Design `docs/design/outings-and-growth.md` 8 and 9.6, ADR 0054. Feeds A to D are in `tests/fixtures/feed-sides.ts`.
The rules are in `src/domain/feed-sides.ts` and `src/ui/view/feed-sides-vm.ts`, the screen part in `src/ui/components/feed-sides-editor.ts`.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.40 moving the first switch of A to 9:12 gives 9:00-9:12, 9:12-9:20, 9:20-9:31; the input is unchanged | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.40 setSide changes the side of that entry only; every time and zone stays to the millisecond | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.40 moveSwitch changes only the two times at that switch; the others keep their milliseconds | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.40 addSwitch in the first side of A splits it and gives the new part the other side | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.40 addSwitch in the last side of A | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.40 removeSwitch of a touching side: the side before runs on to its end | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.40 a feed of one side: setSide, addSwitch and removeSwitch of the added switch | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.40 a feed of two sides: move the switch and remove it | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.40 a feed of four sides: move a middle switch, remove a middle and the last one | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.41 moveSwitch %s is outside, with the limits 9:00 and 9:20 | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.41 moveSwitch one millisecond inside each limit is accepted | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.41 addSwitch %s is outside, with the start and end of the feed | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.41 addSwitch at the switch %sZ is on-switch | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.41 addSwitch inside the break of B is in-break | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.41 addSwitch on the edge of the break of B (%sZ) is refused and adds nothing | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.41 addSwitch is refused as too-many at 20 sides | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.41 addSwitch at 19 sides makes the 20th | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.42 on B, moving side 2 changes only its start | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.42 on B, side 2 at %sZ is outside the limits 9:10 and 9:40 | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.42 on B, one millisecond inside each limit is accepted and the first side still ends at 9:10 | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.42 a break before a side stays when a later switch moves | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.42 a 0-second side that is already stored gives no issue when another side or switch changes | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.43 A itself, and 20 sides, have no issue | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.43 a new 0-second first side (Start on the first switch) is start/after-first-switch | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.43 a new 0-second last side (End on the last switch) is end/after-last-switch | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.43 a new 0-second inner side (a switch on its neighbour) is details.segments/zero-length | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.43 a stored 0-second side does not excuse a new one somewhere else | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.43 0 sides and 21 sides are details.segments/count | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.43 an end up to 5 minutes ahead passes; 1 ms more is end/future | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.43 a start more than 5 minutes ahead is start/future | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.43 24 h from start to end passes; 1 ms more is end/too-long | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.44 setSide, setStart and setEnd keep the start zone and the end zone | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.44 a moved switch keeps the zone on each side of it, also when the two differ | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.44 an added switch takes the start zone of the side it splits; the new part keeps the old end zone | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.44 removing a touching switch takes the end and the end zone of the removed side | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.44 a switch in the repeated hour that nobody touched keeps its instant through every operation | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.48 on B, removing side 2 leaves Left 9:00-9:10: 10 minutes of Left, none of Right, never 40 | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.48 a later side that touches the removed one does not move back: only the removed side goes | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.48 a feed with several breaks: each removal | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.48 setSide and removeSwitch never enlarge the time covered by the sides of %s | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.51 setStart and setEnd never move a switch | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.51 with End moved to 9:50, a switch at 9:40 is accepted; before, it was outside | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.51 with Start moved to 9:05, a switch at 9:02 is refused, naming the new Start | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.51 a Start at %sZ, on or after the first switch, is start/after-first-switch | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.51 an End at %sZ, on or before the last switch, is end/after-last-switch | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.51 a Start past the stored first switch is allowed after that switch has moved | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.55 an unchanged list, or a change that was undone, gives null | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.55 only the first start gives start alone; only the last end gives end alone; both give both | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.55 a one-side feed with a new start gives start alone | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.55 %s gives details alone with the whole list and its zones, no start or end | passing |
| F-07 | 3 | `tests/unit/domain/feed-sides.test.ts` | F-07.55 removing the side after a break, which moves the end, gives details alone | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 9:15 on C gives 9:15 PM and 9:15 AM, earliest first | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 with AM or PM tapped there is one | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 21:15 gives one, whatever the toggle says | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 the limits are excluded: 9:00 is only the morning, 9:30 only the evening | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 midnight: 12:00 and 12:15 are just after midnight, not noon | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 a short feed over midnight (11:50 PM to 12:10 AM) | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 the time is read in the given zone: 8:15 in Chicago is 9:15 in New York | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 a candidate in the same UTC minute as the current time comes back as it, to the millisecond | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 a current time in another minute replaces nothing and is not added | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 the current time replaces the candidate before the limits are applied | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.50 1:30 on D gives 05:30Z (EDT) and 06:30Z (EST) | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.50 AM still gives both; PM gives none | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.50 times outside the repeated hour fit once | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.50 the current instant of a repeated time stays to the millisecond | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.50 a time the spring change skipped fits nothing, so it is never moved on silently | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.51 9:40 fits nothing before the End change and one instant after it | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.51 9:02 fits before the Start moves to 9:05 and not after | passing |
| F-07 | 3 | `tests/unit/time/instants-at.test.ts` | F-07.50 a repeated wall time gives both instants, earliest first | passing |
| F-07 | 3 | `tests/unit/time/instants-at.test.ts` | F-07.50 the minute before and the hour after the repeated hour give one | passing |
| F-07 | 3 | `tests/unit/time/instants-at.test.ts` | F-07.50 an ordinary evening time gives one | passing |
| F-07 | 3 | `tests/unit/time/instants-at.test.ts` | F-07.50 a skipped spring time gives one instant, moved forward (2:30 reads 3:30 EDT) | passing |
| F-07 | 3 | `tests/unit/time/instants-at.test.ts` | F-07.50 the zone given is used: Chicago repeats 1:30 an hour later in UTC | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.43 Start on the first switch (a new 0-second side) throws start/after-first-switch and saves nothing | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.43 End on the last switch throws end/after-last-switch and saves nothing | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.43 a switch on its neighbour throws details.segments/zero-length and saves nothing | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.43 a second 0-second side beside a stored one is refused | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.43 a stored 0-second side passes: another side can still be changed | passing (guard; holds before #57) |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.43 an end 6 minutes in the future is refused | passing (guard; holds before #57) |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.43 overlapping sides are refused | passing (guard; holds before #57) |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.43 21 sides are refused | passing (guard; holds before #57) |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.43 more than 24 hours from start to end is refused | passing (guard; holds before #57) |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.43 a running feed refuses a details patch | passing (guard; holds before #57) |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.44 a feed that started in Chicago and ended in New York keeps both after a switch is moved | passing (guard; holds before #57) |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.44 instants in the repeated autumn hour are stored unchanged | passing (guard; holds before #57) |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.54 gives the entry and its localSeq, which follows each write | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.54 a missing id is undefined | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.54 a deleted entry is undefined | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.54 an entry of another kind is undefined | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.54 an invalid record (%s) is undefined | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.45 from the Timeline: swap a wrong side, move a switch, add a forgotten one, remove a mistaken one; the row shows the new minutes; one Undo restores the feed | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.46 Start, End, sides, place and comment changed together are one save, and one Undo restores all | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.46 an {emptied, unreadable} "from" box blocks Save with its text and takes the focus | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.46 an unreadable "New switch time" box blocks Save with its text | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.46 an empty "New switch time" box closes and does not block Save | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.46 an unreadable box counts as unsaved input: Back asks before leaving | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.41 {an added switch beyond the end of the feed, on a switch, inside a break, a 21st side, a switch moved past the next one} is refused with its text, and Save is blocked | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.44 a side that started in Chicago shows and reads its switch time in Chicago, and keeps that zone | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.47 the sides are changed while the feed is changed in another tab: Save stores nothing and says so | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.52 with the entry changed elsewhere, a save that changes only {Start, End, the place, the comment} stores nothing | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.48 on B, removing side 2 leaves 10 minutes of Left and none of Right, and End moves back to 9:10 | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.48 with a later touching side, only the removed side goes and End stays | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.49 on C, adding a switch at 9:15 offers 9:15 PM and 9:15 AM; nothing changes and Save is blocked until one is tapped | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.49 moving a switch of a long feed to 9:15 asks which, also though the box shows PM; the tapped one is applied | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.49 once AM is tapped only the morning is tried: no question | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.49 an added time that fits two different sides asks which | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.49 retyping the minute a switch already has keeps its exact instant | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.50 on D, 1:30 offers EDT and EST; the new side shows both with its own pressed, and the other moves it one hour | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.50 a stored side that starts in the repeated hour shows both times with its own pressed, without typing | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.51 a refused box is read again when End moves later, and the switch after the old end is added | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.51 with Start moved later, a switch before it is refused, naming the new Start | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.51 a refused box is read again when another switch changes | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.51 Start on or after the first switch, and End on or before the last, show their texts and block Save | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.51 a Start past the stored first switch is accepted once that switch has moved | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.51 an End before a switch that has moved later is refused | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.51 with End on Now, the limit is the current time | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.53 the totals line follows each side, switch, removal, Start and End change before Save, and nothing is stored | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.53 the totals line follows End while the side list is closed | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.41 the minute of a switch is on-switch, with or without PM; the minute after it fits | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.41 %s is on-switch | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.41 between those minutes it is in-break, and addSwitch itself stays exact | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.41 a time beyond the end of the feed is outside, with its start and end | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.50 2:30 is refused as skipped, moved or added | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.50 with PM tapped nothing was skipped: 2:30 PM is outside | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.41 a switch added in the minute {of a switch, a break begins in, a break ends in} is refused as already there | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.50 a time the spring change skipped shows its message, moved or added, and nothing changes | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.51 an End after now is refused also when the sides change too | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.42 readMove of switch %i accepts its own time, which moveSwitch leaves unchanged | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.42 with the other half tapped it is not its own time | passing (guard) |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 the other reading is offered, never taken | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.49 once a half is tapped only its readings count | passing (guard) |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.51 %s: no times are listed, moved or added | passing |
| F-07 | 3 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07.43 details.segments/zero-length has its own sentence | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.54 a record with %s as localSeq is undefined | passing |
| F-07 | 3 | `tests/unit/repo/feed-sides.test.ts` | F-07.54 a stored feed dated in the future still opens | passing (guard) |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.40 a switch added at a Start that has passed the first switch gets its own row, and no box for side 1 | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.49 AM tapped from the "New switch time" box reads the typed text as AM, not first as PM | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.49 AM tapped from the box of an existing switch reads the typed text as AM | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.49 an old "Which time?" button of a new switch does nothing once newer text is typed | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.49 an old "Which time?" button of an existing switch does not override newer text | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.42 beside a stored 0-second side, a switch's own time can be typed back | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.49 one reading on a switch and one that fits ({AM or PM, the repeated autumn hour}): it says so and offers the other, adding nothing | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.51 with Start and End more than 24 hours apart no times are listed, and Save is blocked | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.52 Delete with the feed changed elsewhere deletes nothing and says so | passing |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.46 Back asks before discarding applied side changes | passing (guard) |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.48 an End on "Now" is cleared when the last side, after a break, is removed | passing (guard) |
| F-07 | 3 | `tests/integration/feed-sides.spec.ts` | F-07.46 a tap while a box still holds unread text is not lost when its message appears | passing (guard) |

## #85 Android backup file (ADR 0055)

Design `docs/design/export-import.md` 7.1 and 13.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.55 %s is apple | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.55 %s is other | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.56 apple: .json, application/json | passing (#85, pins existing behaviour) |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.56 other: .txt, type exactly text/plain, kind still json | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.56 the two JSON files are byte for byte equal and the .txt text passes checkImportText with the same counts | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.56 the CSV has the same name, type and bytes on both platforms | passing (#85, pins existing behaviour) |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.57 apple hint, JSON note and after-sharing text are unchanged | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.57 other hint | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.57 other JSON note | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.57 other after sharing, JSON and CSV | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.57 no other text says "iPhone", "iCloud" or "Saved" | passing |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.57 the CSV note about deleted entries is unchanged | passing (#85, pins existing behaviour) |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.58 JSON: the .txt name, the Android hint and note before Save, a download of that name, the after-saving text, lastExportAt set | passing (#222) |
| D-09, P-09 | 1 | `tests/integration/export.spec.ts` | D-09.58 JSON where sharing would fail with NotAllowedError: share is never called, the file is downloaded | passing (#222) |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.58 CSV: the Android hint before Save, a .csv download, and after it the CSV text | passing (#222) |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09.42 canShare false: the panel shows exactly the unavailable line with its code, stays ready, and share is not called | passing (#85, pins existing behaviour) |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.59 {iPhone, Android}: the accept attribute and the intro are exactly the design's | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.59 {iPhone, Android}: the same backup as x.txt, x (1).txt, x.json.txt, x with no type and x.json reaches the same summary | passing (#85, pins existing behaviour) |
| D-09, P-09 | 1 | `tests/integration/import.spec.ts` | D-09.59 P-09 {iPhone, Android}: {a .csv, a plain-text .txt} is not a backup: the two app lines, no text or name from the file, nothing changed | passing (#85, pins existing behaviour) |
| P-09 | 1 | `tests/integration/import.spec.ts` | P-09.S21 %s, picked as .txt (text/plain): only app text and numbers on the page, no img, dialog, CSP violation or console text with the sentinel | passing (#85, pins existing behaviour) |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.63 {an empty .txt, a .txt over the size limit (25 MiB + 1 byte)}: its reason, the file is not read, nothing changed | passing (#85, pins existing behaviour) |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.63 the read counter does count a .txt that is read (control) | passing (#85, pins existing behaviour) |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09.S24 in src/ only ui/components/export-panel.ts reads userAgent | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09.S24 the scan itself catches each way of reading it, and not a parameter of that name | passing (#85, pins existing behaviour) |
| D-09 | 1 | `manual (system test)` | D-09.M4 (#85) Android: the backup saves on the phone as .txt and imports; iPhone still .json | not run |

## #153 When another tab upgrades the database: Vitest rows (design data-model 7.4.8, ADR 0056)

N-07.55, .59 (V half), .60, .62, .63, .64, .71, .78, .79 and .80. The Playwright rows are listed separately. N-07.53 through `versionchange` (above) has a new expectation.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| N-07 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.55 control: the connection is closed once, reload is asked for once, and the newer version opens | passing before the change (guard) |
| N-07 | 1 | `tests/unit/ui/reload-rule.test.ts` | N-07.55 one close and one reload, and the app is not put into its stopped state | passing |
| N-07, F-04 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.59 F-04 %s: the entry is stopped at the tapped time, then the close, then one reload | passing |
| N-07 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.60 hold(): whenIdle() waits until each hold is released, releasing one twice counts once, and pending() stays 0 | passing |
| N-07 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.60 a read held open: whenIdle() waits, pending() is 0 and onSlow stays silent past 5 s; released when the read completes | passing |
| N-07 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.60 a read transaction that $ending: whenIdle() waits while it is open and resolves once it has ended | passing |
| N-07 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.60 a live query's read counts too | passing |
| N-07, F-04, D-05 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.62 F-04 D-05 the other tab's upgrade fails, so the reopen succeeds: the Stop is stored, then one close and one reload, and nothing is left open | passing |
| N-07, F-04 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.62 F-04 the reopen is refused: onReopenFailed once, before any reload is asked for, and the timer is left running | passing |
| N-07, F-04 | 1 | `tests/unit/ui/reload-rule.test.ts` | N-07.62 F-04 the rule drops the reload: onReopenFailed once, no reload | passing |
| N-07 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.63 control: one close and one reload call | passing before the change (guard) |
| N-07 | 1 | `tests/unit/ui/reload-rule.test.ts` | N-07.63 two upgrades asked for and a second event during the wait: one close, one reload, no showStopped | passing |
| N-07 | 1 | `tests/unit/ui/reload-rule.test.ts` | N-07.63 closedForUpgrade() twice reloads once | passing |
| N-07, D-05 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.64 D-05 the other tab's upgrade $upgrade, then the browser's late close event arrives: reads and saves are refused, no open reaches IndexedDB, and a further upgrade is not blocked | passing |
| N-07 | 1 | `tests/unit/ui/upgrade-form-guard.test.ts` | N-07.71 with no form it is false | passing |
| N-07 | 1 | `tests/unit/ui/upgrade-form-guard.test.ts` | N-07.71 a registration that is unsaved but not dirty counts for anyUnsaved() only, until it is released | passing |
| N-07 | 1 | `tests/unit/ui/upgrade-form-guard.test.ts` | N-07.71 without `unsaved` it asks isDirty; with one, a dirty registration can have nothing unsaved | passing |
| N-07, D-07 | 1 | `tests/unit/ui/reload-rule.test.ts` | N-07.71 D-07 a registration that is unsaved but not dirty: no reload; once it is gone, one | passing |
| N-07 | 1 | `tests/unit/ui/reload-rule.test.ts` | N-07.71 a dirty registration with nothing unsaved (a file being shared) does not hold back the update | passing |
| N-07 | 1 | `tests/unit/ui/reload-rule.test.ts` | N-07.71 once stopped by $stoppedBy, autoReload() never reloads | passing |
| N-07 | 1 | `tests/unit/ui/reload-rule.test.ts` | N-07.71 a failed reopen first: a later closedForUpgrade() does nothing at all | passing |
| N-07 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.78 creating a transaction throws: the read fails and whenIdle() still resolves | passing |
| N-07 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.78 a reopen is refused and onReopenFailed throws: whenIdle() still resolves | passing |
| N-07, D-07 | 1 | `tests/unit/db/upgrade-tab.test.ts` | N-07.79 D-07 the read's hold is released and whenIdle() resolves | passing |
| N-07, D-07 | 1 | `tests/unit/ui/upgrade-form-guard.test.ts` | N-07.80 D-07 an isDirty() that throws: anyDirty() is true and guardLeave asks instead of letting the screen go | passing |
| N-07, D-07 | 1 | `tests/unit/ui/upgrade-form-guard.test.ts` | N-07.80 D-07 an unsaved() that throws, or an isDirty() that throws with no unsaved(): anyUnsaved() is true | passing |
| N-07, D-07 | 1 | `tests/unit/ui/reload-rule.test.ts` | N-07.80 D-07 closedForUpgrade() keeps the screen: the notice once, no reload | passing |
| N-07, D-07 | 1 | `tests/unit/ui/reload-rule.test.ts` | N-07.80 D-07 with no app on screen it reloads | passing |

## #153 When another tab upgrades the database: Playwright rows (design data-model 7.4.8, ADR 0056)

N-07.56 to .59 (P half), .61, .65 to .70, .72, .74 to .77 and .81 to .85. Every test runs in both projects,
`webkit-iphone-13` and `chromium-android` (94 each). N-07.73 is manual. The new notice sentence is in
`tests/integration/version-support.ts`, so the `reopen.spec.ts` tests that read the notice check it too, under their
unchanged names.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.56 N-07.58 a diaper comment: kept when another tab upgrades; Save then fails twice and stores nothing | passing |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.57 a diaper comment: Reload asks; Keep editing keeps it; Discard reloads exactly once | passing |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.56 N-07.58 a bottle amount: kept when another tab upgrades; Save then fails twice and stores nothing | passing |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.57 a bottle amount: Reload asks; Keep editing keeps it; Discard reloads exactly once | passing |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.56 N-07.58 a catch-up row: kept when another tab upgrades; Save then fails twice and stores nothing | passing |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.57 a catch-up row: Reload asks; Keep editing keeps it; Discard reloads exactly once | passing |
| N-07, F-09, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.56 N-07.58 F-09 F-16 a place rename in Settings: kept when another tab upgrades; Save then fails twice and stores nothing | passing |
| N-07, F-09, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.57 F-09 F-16 a place rename in Settings: Reload asks; Keep editing keeps it; Discard reloads exactly once | passing |
| N-07, F-09, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.56 N-07.58 F-09 F-16 Add place in Settings: kept when another tab upgrades; Save then fails twice and stores nothing | passing |
| N-07, F-09, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.57 F-09 F-16 Add place in Settings: Reload asks; Keep editing keeps it; Discard reloads exactly once | passing |
| N-07, F-09, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.56 N-07.58 F-09 F-16 the phone's name in Settings: kept when another tab upgrades; Save then fails twice and stores nothing | passing |
| N-07, F-09, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.57 F-09 F-16 the phone's name in Settings: Reload asks; Keep editing keeps it; Discard reloads exactly once | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.59 F-04 running sleep: Stop between its read and its write is finished, then one reload | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.61 F-04 sleep: "Stop it and start new" with its first read held stops the old timer and starts the new one, then exactly one reload | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.59 F-04 running feed: Stop between its read and its write is finished, then one reload | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.61 F-04 feed: "Stop it and start new" with its first read held stops the old timer and starts the new one, then exactly one reload | passing |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.65 control: a form with a comment being saved: stored once, one reload, no notice | passing before the change (guard) |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.65 a form with a comment whose save is refused by a check inside it: the form, its message and the notice stay | passing |
| N-07, D-09 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.66 D-09 an import still waiting for the storage estimate: nothing is imported, it says so, and the notice stays with no reload | passing |
| N-07, D-09 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.66 D-09 control: an import whose write is running: everything is stored, then one reload | passing before the change (guard) |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running sleep with a time typed in the Started box, which has the focus when Reload is tapped: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running feed with a comment whose write failed: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running sleep with a chosen end time: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running sleep with an unreadable time to put down: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running sleep with a refused start time in the future: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running feed with a refused start time past the first switch: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 control: running sleep with the database open, Back never asks | passing before the change (guard) |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 control: running feed with the database open, Back never asks | passing before the change (guard) |
| N-07, F-09, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.68 F-09 F-16 Settings with all three fields typed: Reload asks, Keep editing keeps all three, Discard reloads once | passing |
| N-07, F-09, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.68 F-09 F-16 control: each Settings field typed and saved, then another tab upgrades: one reload, no notice, no question | passing before the change (guard) |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.68 control: untouched Settings showing the notice after a refused reopen: Reload reloads at once, without a question | passing before the change (guard) |
| N-07, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.69 D-07 update banner with a place rename in Settings typed: Reload asks; Keep editing posts nothing; Discard reloads once | passing |
| N-07, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.69 D-07 update banner with Add place in Settings typed: Reload asks; Keep editing posts nothing; Discard reloads once | passing |
| N-07, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.69 D-07 update banner with the phone's name in Settings typed: Reload asks; Keep editing posts nothing; Discard reloads once | passing |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.70 Back asks on the kept form; after Discard every screen says "Reload to see your entries." and nothing reloads until the tap | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 a place typed without Use: counts as typed, so no reload, and Back asks | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 a typed medicine name: counts as typed, so no reload, and Back asks | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 an unreadable time on a log form: counts as typed, so no reload, and Back asks | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 an unreadable time in Past sleep's Start: counts as typed, so no reload, and Back asks | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 an unreadable time in Past sleep's End: counts as typed, so no reload, and Back asks | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 an unreadable time in an edit form's End: counts as typed, so no reload, and Back asks | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 digits typed into a catch-up time box that still has the focus: counts as typed, so no reload, and Back asks | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 digits typed into an edit form's side time box that still has the focus: counts as typed, so no reload, and Back asks | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 another medicine chosen on a new dose form, nothing else touched: counts as typed, so no reload, and Back asks | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 a medicine added on a new dose form, nothing else touched: counts as typed, so no reload, and Back asks | passing |
| N-07, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-21 a medicine added on a dose edit form, nothing else touched: counts as changed once another tab has upgraded, so no reload, and Reload asks | passing |
| N-07, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-21 control: another medicine chosen on a new dose form, nothing else touched: with the database open, Back doesn't ask | passing before the change (guard) |
| N-07, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-21 control: a medicine added on a new dose form, nothing else touched: with the database open, Back doesn't ask | passing before the change (guard) |
| N-07, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-21 control: a medicine added on a dose edit form, nothing else touched: with the database open, Back doesn't ask | passing before the change (guard) |
| N-07 | 1 | `manual (system test)` | N-07.73 Android, with the test build of N-07.25: (a) a comment typed in the Chrome tab, then the installed app updates: the tab keeps it, with the notice; (b) Stop tapped in the tab and the installed app opened at once: the timer is stopped at the tapped time, or the tab says the Stop failed; (c) a second test build one schema version higher, the tab still open: the tab doesn't block the upgrade | manual, not run |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.74 control: Home with nothing typed: one reload, no notice | passing before the change (guard) |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.74 control: an untouched diaper form with nothing typed: one reload, no notice | passing before the change (guard) |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.74 control: Settings with nothing typed: one reload, no notice | passing before the change (guard) |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.74 control: a running sleep with nothing typed: one reload, no notice | passing before the change (guard) |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.75 F-04 (a) Stop while a reopen is pending, and the reopen succeeds: stopped at the tapped time, then one reload | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.75 F-04 (b) Stop while a reopen is pending, and the reopen is refused: the notice, the failure message, no reload | passing |
| N-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.76 control: a newer version asked while the app is still starting: one reload, no notice | passing before the change (guard) |
| N-07, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.77 D-07 (a) a comment typed on a log form before the new app takes over: no reload, and it can be saved | passing |
| N-07, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.77 D-07 (b) a comment typed on a running screen, not yet saved, before the new app takes over: no reload, and it can be saved | passing |
| N-07, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.77 D-07 control: nothing typed before the new app takes over: one reload | passing before the change (guard) |
| N-07, F-10, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.81 F-10 F-21 (a) a medicine form kept by a comment: within 2 s of the notice its last-recorded dose and "Linked: … ago" lines are gone, "Clear linked reading" stays | passing |
| N-07, F-10 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.81 F-10 (a) a temperature form kept by a comment: within 2 s of the notice its last-recorded line is gone | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.81 F-04 running sleep card on a kept sleep screen: within 2 s of the notice no elapsed time or side totals; title, Open and Stop stay | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.81 F-04 running feed card on a kept feed screen: within 2 s of the notice no elapsed time or side totals; title, Open and Stop stay | passing |
| N-07, F-10, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.81 F-10 F-21 (b) Home with both care tiles, then a refused reopen: the tiles are gone within 2 s of the notice, a running timer's card is unchanged | passing |
| N-07, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.82 D-07 Past sleep saved empty, then another tab upgrades: the screen and message stay; one tap reloads | passing |
| N-07, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.82 D-07 control: a diaper Save refused after a failed reopen: the screen and message stay; one tap reloads | passing before the change (guard) |
| N-07, F-21, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.83 F-21 D-07 a medicine edit refused with "The entry changed": kept with the notice; Reload asks; Discard reloads once | passing |
| N-07, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.83 F-21 control: a refused medicine edit with the database open: Back doesn't ask | passing before the change (guard) |
| N-07, F-04, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.85 F-04 D-07 running sleep, Stop's write fails, then another tab upgrades. (a) nothing typed: one tap reloads without a question | passing |
| N-07, F-04, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.85 F-04 D-07 running sleep, Stop's write fails, then another tab upgrades. (b) a comment typed afterwards: Reload asks | passing |
| N-07, F-04, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.85 F-04 D-07 running feed, Stop's write fails, then another tab upgrades. (a) nothing typed: one tap reloads without a question | passing |
| N-07, F-04, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.85 F-04 D-07 running feed, Stop's write fails, then another tab upgrades. (b) a comment typed afterwards: Reload asks | passing |
| N-07, D-09 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.84 D-09 (a) another tab upgrades while a share is open: no reload, and the panel stays also after the share ends | passing |
| N-07, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.84 D-07 control: (b) with the database open and a share open, the update banner's Reload applies the update: one reload | passing before the change (guard) |
| N-07, D-09 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.84 D-09 (c) another tab upgrades after a download: nothing holds the panel, one reload, and the file is whole | passing (#222; Android user agent; (a) and (b) use an iPhone one) |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running sleep with a place typed without Use: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running sleep with a time to put down still waiting to be saved: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running sleep with a time to put down whose write failed: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running sleep with digits in the Ended box, which has the focus: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running feed with digits in the Ended box, which has the focus: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 running feed with a chosen end time: notice and no reload; Reload and Back ask "Discard what you typed?" | passing |
| N-07, F-04, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 F-16 running sleep kept by a typed place, then Use fails: the name stays and Reload asks | passing |
| N-07, F-04, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 F-16 running feed kept by a typed place, then Use fails: the name stays and Reload asks | passing |
| N-07, F-04, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 F-16 running sleep, the browser closed the connection and Use meets a refused reopen: the typed name stays in the field with the notice, and Reload asks | passing |
| N-07, F-04, F-16 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.67 F-04 F-16 running feed, the browser closed the connection and Use meets a refused reopen: the typed name stays in the field with the notice, and Reload asks | passing |
| N-07, F-16, F-04, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.72 F-16 F-04 F-21 digits typed into a breast-feed edit's End box that still has the focus: counts as typed, so no reload, and Back asks | passing |
| N-07, D-07, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.77 D-07 F-21 a medicine edit refused with "The entry changed" before the new app takes over: the reload is dropped and the draft stays | passing |
| N-07, D-07, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.77 D-07 F-21 another medicine chosen on a new dose form before the new app takes over: no reload, and the choice and its dose stay | passing |
| N-07, D-07, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.77 D-07 F-21 control: a dose form opened before the new app takes over, nothing chosen: one reload | passing (control) |
| N-07, F-10, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.81 F-10 F-21 (c) once nothing can be saved, a copied dose not touched says "Dose filled in from an earlier entry", with no time or age | passing |
| N-07, F-10, F-21 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.81 F-10 F-21 (c) control: once nothing can be saved, a dose the parent typed is not said to be from an earlier entry | passing (control) |
| N-07, D-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.82 D-07 F-04 sleep screen, Stop on the running card refused, then another tab upgrades: the screen and message stay; one tap reloads | passing |
| N-07, D-07, F-04 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.82 D-07 F-04 feed screen, Stop on the running card refused, then another tab upgrades: the screen and message stay; one tap reloads | passing |
| N-07, D-07, F-22 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.82 D-07 F-22 a catch-up Save refused with a message inside a row, then another tab upgrades: the screen and message stay; one tap reloads | passing |
| N-07, D-07 | 1 | `tests/integration/upgrade-tab.spec.ts` | N-07.44 D-07 Settings kept by typed text and scrolled to the bottom: the notice is wholly in view, and the question Reload asks can be reached | passing |
| D-09 | 1 | `tests/integration/export.spec.ts` | D-09 Export backup (JSON) from the built app carries the version in package.json | passing |
| F-04, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-04.48 F-16.31 running sleep: a tap for "Add a comment" while the places load does not save another place | passing (#189) |
| F-04, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-04.49 F-16.32 running breast feed: a tap for "Add a comment" while the places load does not save another place | passing (#189) |
| F-04, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-04.50 F-16.33 running sleep: a tap for "+ New" while the places load opens New place and saves no other place | passing (#189) |
| F-04, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-04.51 F-16.34 running breast feed: a tap for "+ New" while the places load opens New place and saves no other place | passing (#189) |
| F-16, F-07 | 1 | `tests/integration/late-content.spec.ts` | F-16.35 F-07.56 editing a diaper: a tap for "Add a comment" while the places load does not change the place that Save stores | passing (#189) |
| F-18 | 1 | `tests/integration/late-content.spec.ts` | F-18.37 Solids: a tap for the liking while the recent foods load rates it and keeps the typed food | passing (#189) |
| F-18, F-07 | 1 | `tests/integration/late-content.spec.ts` | F-18.38 F-07.57 editing solids: a tap for the liking while the recent foods load keeps the food that Save stores | passing (#189) |
| F-04, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-04.52 F-16.36 running sleep: when the places read %s, Stop is still there and stops the timer | passing (guard) |
| F-04, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-04.53 F-16.37 running breast feed: when the places read %s, Stop is still there and stops the timer | passing (guard) |
| F-18 | 1 | `tests/integration/late-content.spec.ts` | F-18.39 Solids: when the recent foods read %s, the form can still be filled and saved | passing (guard) |
| F-18, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-18.40 F-16.38 editing solids: when the places read %s, Save is still there and saves | passing (guard) |
| F-04, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-16.39 F-04.54 running sleep: places that arrive after the time limit move nothing; a place added then shows | passing (#189; one chip for the typed place since #196) |
| F-18, F-07 | 1 | `tests/integration/late-content.spec.ts` | F-18.41 F-07.58 editing solids: recent foods that arrive after the time limit are left out and move nothing | passing (#189) |
| F-07, F-18 | 1 | `tests/integration/late-content.spec.ts` | F-07.59 F-18.42 editing solids: a double tap where Delete is still hidden does nothing when Delete shows between the taps | passing (#189) |
| F-07, F-18 | 1 | `tests/integration/late-content.spec.ts` | F-07.60 F-18.43 editing solids: a double tap where Save is still hidden does nothing when Save shows between the taps | passing (#189) |
| F-16, F-04 | 1 | `tests/integration/late-content.spec.ts` | F-16.40 F-04.55 running sleep: after late places, a tap on another place shows every place; a quick second tap changes nothing | passing (#189) |
| F-04, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-04.56 F-16.41 running sleep: when the places read %s, "+ New" is shown at once | passing (#189) |
| F-18 | 1 | `tests/integration/late-content.spec.ts` | F-18.44 Solids: when the recent foods read %s, the liking is shown at once | passing (#189) |
| F-07, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-07.61 F-16.42 editing medicine: Delete is hidden while the places are out and shown once they are in | passing (#189) |
| F-07, F-16 | 1 | `tests/integration/late-content.spec.ts` | F-07.62 F-16.43 editing temperature: Delete is hidden while the places are out and shown once they are in | passing (#189) |
| F-07, F-16 | 1 | `tests/unit/inspection/styles-support.test.ts` | F-07.63 F-16.44 no style sheet uses :has(), which needs Chrome 105 | passing (#189) |

## #156b Version 4: weight, height, outings and the baby setting, storage only

Design `docs/design/outings-and-growth.md` 2, 7.3, 7.4 and 9.5. The entry forms, Home buttons and screens are #156c and #157.
Tests marked "control" pass before the change.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.1 {both lb/in, weight only, height only, both kg/cm, mixed} is valid | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.1 neither weight nor height is refused as details/required | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.1 a weight or height value that is {…} is refused | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.1 a weight in the unit {…} is refused | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.1 a height in the unit {…} is refused | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.1 a weight or height that is {…} instead of null or a quantity is refused | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.1 a growth entry is a point in time: an end or a running flag is refused | passing |
| F-10, D-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.1 D-10 the zone rule is the one of sleep: an offset zone is accepted, a made-up one is not | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.5 a value {outside each form limit} is a valid record | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.11 {each overflowing value} is refused on write and on import | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.11 {largest usable values} still converts, so it is a valid record | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.10 extra keys at every level are dropped | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.10 null stays null | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.10 __proto__, constructor and prototype keys from a file reach neither the record nor a prototype | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.10 inherited properties are not data, at either level | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.10 a missing {…} stays undefined and is refused, not filled with null | passing |
| F-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-10.10 rebuildEntry gives exactly the fixed fields of a growth entry, in the usual order | passing |
| F-14 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-14.1 a stopped and a running {…} are valid | passing |
| F-14 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-14.1 a stopped outing needs an end, a running one has none | passing |
| F-14 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-14.1 exactly 24 h is accepted, one millisecond more is refused | passing |
| F-14 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-14.1 the type {…} is refused | passing |
| F-14 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-14.1 an end before the start is refused | passing |
| F-14, D-10 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-14.1 D-10 the zone rule is the one of sleep, so an odd phone zone never blocks Stop | passing |
| F-14 | 3 | `tests/unit/domain/v4-validate.test.ts` | F-14.1 rebuild keeps only the type: extra, inherited and __proto__ keys are dropped | passing |
| S-07 | 3 | `tests/unit/domain/v4-baby.test.ts` | S-07.1 accepts {female, male, a leap day, cleared} | passing |
| S-07 | 3 | `tests/unit/domain/v4-baby.test.ts` | S-07.1 refuses {impossible dates, other shapes, other sex, extra or missing keys} | passing |
| S-07 | 3 | `tests/unit/domain/v4-baby.test.ts` | S-07.2 extra keys are dropped | passing |
| S-07 | 3 | `tests/unit/domain/v4-baby.test.ts` | S-07.2 __proto__, constructor and inherited properties are dropped | passing |
| S-07 | 3 | `tests/unit/domain/v4-baby.test.ts` | S-07.2 control: null, a string and an array pass through for validation to judge | passing (control) |
| S-07 | 3 | `tests/unit/domain/v4-baby.test.ts` | S-07.2 control: the other settings come out as before | passing (control) |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.10 create stores exactly value and unit, and a point in time | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.10 create does not take inherited properties as data | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.10 update replaces the details with exactly value and unit | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.10 create with a missing weight or height is refused and stores nothing | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.1 clearing both values of a stored entry is refused and leaves it as it was | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.10 import stores exactly value and unit, whatever else the file holds | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.10 import refuses a file whose growth entry lacks a height key | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.10 export rebuilds a stored growth entry that holds more | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.11 {…} is refused by create, update and import, and nothing is written | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.11 a number too large for JSON (1e400, read as Infinity) is refused on import | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.11 a stored overflowing record goes to "unreadable" in the backup; the others stay readable | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.5 it loads, lists, exports and imports unchanged, and takes a comment edit | passing |
| F-14 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-14.1 create stores only the type, with both ends and zones | passing |
| F-14 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-14.1 create refuses a stopped outing without an end and one over 24 h | passing |
| D-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | D-10.30 {…} | passing |
| N-09 | 3 | `tests/unit/repo/v4-entries.test.ts` | N-09.30 Undo of Stop makes the outing run again | passing |
| N-09 | 3 | `tests/unit/repo/v4-entries.test.ts` | N-09.30 Undo of a type change and of a delete | passing |
| N-09 | 3 | `tests/unit/repo/v4-entries.test.ts` | N-09.30 Undo of a new growth entry and of a new past outing deletes it, keeping the record | passing |
| F-14 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-14.5 F-14.9 the stopped outing stays stopped and the text names the outing timer | passing |
| F-22 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-22 control: a catch-up batch refuses the kind {…} | passing (control) |
| S-13 | 3 | `tests/unit/repo/v4-entries.test.ts` | S-13 control: growth and outing entries count as no sleep, feed or diaper | passing (control) |
| D-09 | 3 | `tests/unit/repo/v4-entries.test.ts` | D-09.62 what the repository wrote comes back the same on another phone | passing |
| S-07 | 3 | `tests/unit/repo/v4-baby.test.ts` | S-07.4 it is not seeded: a new phone has no record and reads null | passing |
| S-07 | 3 | `tests/unit/repo/v4-baby.test.ts` | S-07.4 setBaby writes like the other settings, and getBaby reads it back | passing |
| S-07 | 3 | `tests/unit/repo/v4-baby.test.ts` | S-07.4 null clears it and keeps the record (D-05), with rev as it was | passing |
| S-07 | 3 | `tests/unit/repo/v4-baby.test.ts` | S-07.4 P-09 setBaby with {…} writes nothing and its error holds no date or sex | passing |
| S-07 | 3 | `tests/unit/repo/v4-baby.test.ts` | S-07.4 getBaby gives null for a stored value with {…}, and leaves the record | passing |
| D-09 | 3 | `tests/unit/io/v4-files.test.ts` | D-09.61 the old columns are unchanged and in place, then weight and height | passing |
| D-09 | 3 | `tests/unit/io/v4-files.test.ts` | D-09.61 growth rows carry the stored numbers and units, pounds as a decimal | passing |
| D-09 | 3 | `tests/unit/io/v4-files.test.ts` | D-09.61 an outing row uses subtype and duration_min; a running one has no duration; other rows leave the new cells blank | passing |
| D-09 | 3 | `tests/unit/io/v4-files.test.ts` | D-09.62 growth, outings, tombstones and a running outing go out and come back exactly, then nothing is new | passing |
| D-09 | 3 | `tests/unit/io/v4-files.test.ts` | D-09.62 the import preview counts and names them as Growth and Outings | passing |
| D-09 | 3 | `tests/unit/io/v4-files.test.ts` | D-09.62 the deletion warning names both kinds | passing |
| D-09 | 3 | `tests/unit/io/v4-files.test.ts` | D-09.62 a problem with a {…} record is named by its kind and carries no value from the file | passing |
| D-09 | 3 | `tests/unit/io/v4-files.test.ts` | D-09.62 the export panel counts them as entries and the file passes its own check | passing |
| F-14, D-09 | 3 | `tests/unit/io/v4-files.test.ts` | F-14.5 D-09 a file with 5 running outings of one phone is accepted; a 6th is refused at its record | passing |
| F-14, D-09 | 3 | `tests/unit/io/v4-files.test.ts` | F-14.5 D-09 a running outing in a file comes in beside one on the phone; a 6th is refused | passing |
| F-14 | 3 | `tests/unit/io/v4-files.test.ts` | F-14.5 a running outing comes in beside a running sleep and a running feed | passing |
| N-07 | 3 | `tests/unit/io/v4-files.test.ts` | N-07.52 a version {…} backup: every record is stored at version 4 and otherwise as in the file | passing |
| N-07 | 3 | `tests/unit/io/v4-files.test.ts` | N-07.52 the backup made before the update holds nothing new for the updated phone | passing |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.3 the JSON round trip keeps it | passing |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.3 control: the CSV holds neither the birth date nor the sex | passing (control) |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.3 the preview says what will be added, with both values | passing |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.3 the date is written from the text, not through a time zone (phone in {…}) | passing |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.3 an unreadable value on the phone is replaced, and the preview says so | passing |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.3 a null record from the file gets no line | passing |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.3 the phone keeps {…}, with no line | passing |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.3 the same value again changes nothing and gets no line | passing |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.2 an extra key in the file is dropped, not stored and not refused | passing |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.1 P-09 a file with {…} is refused, and no problem repeats the value | passing |
| N-07 | 3 | `tests/unit/db/v4-upgrade.test.ts` | N-07.50 from version {…}: every record and unknown field is kept, tombstones and running timers included, each written once | passing |
| N-07 | 3 | `tests/unit/db/v4-upgrade.test.ts` | N-07.50 from version 3 the upgrade is reported once, so the updating screen shows, and counts to the end | passing |
| N-07 | 3 | `tests/unit/db/v4-upgrade.test.ts` | N-07.50 control: from version {1,2} the upgrade is reported once, so the updating screen shows, and counts to the end | passing (control) |
| N-07 | 3 | `tests/unit/db/v4-upgrade.test.ts` | N-07.50 a version 3 database at a patched native version 31 upgrades to 4 too | passing |
| N-07 | 3 | `tests/unit/db/v4-upgrade.test.ts` | N-07.50 in a version 3 database a record left at version 1 or 2 ends at 4, unchanged otherwise | passing |
| N-07 | 3 | `tests/unit/db/v4-upgrade.test.ts` | N-07.50 the phone's version 3 data afterwards: confirmed doses, running timers, local settings, and an export equal to the old one | passing |
| N-07 | 3 | `tests/unit/db/v4-upgrade.test.ts` | N-07.50 after the upgrade the version 3 phone holds a growth entry, a running outing and the baby setting | passing |
| N-07 | 3 | `tests/unit/db/v4-upgrade.test.ts` | N-07.51 from version 3, {…}: still version 3 with every record, then it upgrades | passing |
| N-07 | 3 | `tests/unit/db/v4-upgrade.test.ts` | N-07.51 from version {…}, aborted halfway: still that version, then it upgrades to 4 in one go | passing |
| N-07 | 3 | `tests/unit/db/version-3-build.test.ts` | N-07.52 control: a version 4 backup is refused as newer, before any record is read | passing (control) |
| N-07 | 3 | `tests/unit/db/version-3-build.test.ts` | N-07.52 control: a version 4 database is refused as too new and nothing in it changes | passing (control) |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11 {…} opens its own route, and formats back | passing |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11 control: a variant the new kinds do not have opens Home | passing (control) |
| F-07 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-07 a {…} entry can be edited on its own route and no other | passing |
| F-14 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-14.7 a running outing of type {…} is titled {…}, not a feed | passing |
| F-14 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-14.7 after 24 h the card asks for the end time | passing |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11.50 weight and height: its own group and route, and no sleep wording | passing |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11.50 only what was measured is shown | passing |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11.50 tenths of an ounce are shown, and there is never "16 oz" | passing |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11.50 the place and the comment are shown as on other rows | passing |
| F-13 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-13.20 a kg and cm entry: as stored in metric, and converted in US units, with the record unchanged | passing |
| F-13 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-13.20 an lb and in entry shows kg and cm in metric | passing |
| F-10 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-10.11 a weight of {…} is left out, and the height still shows | passing |
| F-10 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-10.11 a height of {…} is left out, and the weight still shows | passing |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11 a stopped {…} of {…} minutes is its own row, not a nap | passing |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11 a running walk says so and how long | passing |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11.51 control: a day with only sleep and diapers has no Outings or Growth chip | passing (control) |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11.51 a day with growth or an outing has its chip, and only that one | passing |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11.51 a chosen {…} chip stays on a day without that kind | passing |
| F-11 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-11.51 each filter shows only its own rows | passing |
| F-14 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-14.6 control: an outing over a nap flags neither as overlapping | passing (control) |
| F-14 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-14.8 a damaged running outing has its kind word and can be stopped or deleted | passing |
| F-14 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-14.8 a damaged outing that a stop cannot mend offers only Delete | passing |
| F-14 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-14.8 a damaged growth entry has its kind word and no Stop | passing |
| F-14 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-14.10 a missing start and a missing type on an outing | passing |
| F-14 | 3 | `tests/unit/ui/v4-kinds.test.ts` | F-14.10 control: the sleep texts do not change | passing (control) |
| N-07 | 3 | `tests/integration/version-4.spec.ts` | N-07.34 from version 3 every raw record carries version 4 after the upgrade, and nothing else changed | passing |
| S-07 | 3 | `tests/integration/version-4.spec.ts` | S-07.5 Settings shows the line and Clear only when a value is stored; Clear asks, then stores null; no value is shown or logged | passing |
| F-14 | 3 | `tests/integration/version-4.spec.ts` | F-14.7 the card of a running walk says Walk, and so does the toast after Stop | passing |
| S-07 | 3 | `tests/unit/repo/v4-baby.test.ts` | S-07.4 none without a record and after clearing, saved for a readable value | passing |
| S-07 | 3 | `tests/unit/repo/v4-baby.test.ts` | S-07.4 unreadable for a stored value with {…}, and setBaby(null) removes it | passing |
| S-07 | 3 | `tests/unit/repo/v4-baby.test.ts` | S-07.4 an extra key that the export drops does not make a value unreadable | passing |
| S-07 | 3 | `tests/integration/version-4.spec.ts` | S-07.5 a birth date and sex that can't be read are named without their values, and Clear removes them | passing |

## #156c The weight and height form, its edit screen and the Home button

Tests written first. Design `docs/design/outings-and-growth.md` 3, 6 (Growth button), 9.1 and 9.4. The Timeline rows
and chips (F-11.50, F-13.20 rows) and the storage rules (F-10.1, .5, .10, .11) are under #156b. Outing buttons, forms and
rows are #157; "Outside today" is #158.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.2 12 lb 8 oz and 23.5 in are stored as 12.5 lb and 23.5 in | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.2 ounces may have decimals, down to 0 and just below 16 | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.2 every tenth of an ounce from 2 lb 0 oz to 60 lb 0 oz is shown as typed | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.2 control: 12.999 lb is shown as 13 lb 0 oz, never 16 oz | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.3 {…} is refused with its text | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.3 negative ounces are refused with the text for ounces of 16 or more | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.3 12.53 lb without ounces is accepted as typed | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.3 a weight only, a height only and both are saved, the other one null | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.4 {…} is accepted, limits included | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.4 {…} is refused without rounding it into range | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.4 pounds with ounces are limited by their sum | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.4 one bad value refuses the whole entry | passing |
| F-13 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-13 a new entry takes its units from the Settings unit | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.8 an edit keeps each stored unit with Settings on {…} | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.8 a value the entry does not have takes the Settings unit | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.8 the boxes show the stored values, pounds split into lb and oz | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.5 F-10.8 untouched boxes keep the stored numbers exactly: {…} | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.8 changing the height keeps an out-of-limits weight as stored | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.8 changing the ounces changes the weight and leaves the height | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.4 F-10.8 a changed value outside the limits is refused, also when the stored one was outside | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.8 one of two values can be cleared, not both | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.8 a missing value can be added, and is limit-checked | passing |
| F-13, F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-13.20 F-10.7 the US lines, as the design writes them | passing |
| F-13 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-13.20 the metric setting shows kg and cm, and the record does not change | passing |
| F-13 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-13.20 a kg and cm entry reads in lb, oz and in with the US setting | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.7 a reading under two days old says hours and minutes | passing |
| F-10, D-11 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.7 D-11 a reading just before home midnight is dated by the home day | passing |
| F-10, D-10, D-11 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.7 D-10 D-11 a reading logged in another zone also shows its local time | passing |
| F-10, D-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.7 D-10 across the spring clock change the age is elapsed time and the clock is each day its own | passing |
| F-10, D-11 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10.7 D-11 with the phone in another zone than home, the home clock names its zone | passing |
| F-10 | 3 | `tests/unit/ui/growth-vm.test.ts` | F-10 refusals and last lines say nothing about what a value means | passing |
| F-10 | 3 | `tests/unit/repo/v4-entries.test.ts` | F-10.7 of two readings at the same time, the one created later is the last, then the larger id | passing |
| F-10, N-03 | 3 | `tests/integration/growth.spec.ts` | F-10.6 N-03.10 Growth, type, Save: two taps store one entry with now, Home and the phone zone | passing |
| F-10, N-09 | 3 | `tests/integration/growth.spec.ts` | F-10 N-09 Undo on the toast takes the new entry away and keeps the record | passing |
| F-10, F-11 | 3 | `tests/integration/growth.spec.ts` | F-10 F-11 the saved entry is a Timeline row, and the row opens its edit screen | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10 the boxes open the decimal keypad and start empty, with nothing said about earlier readings on a new phone | passing |
| F-13 | 3 | `tests/integration/growth.spec.ts` | F-13 with the metric setting the form has kg and cm boxes and stores what was typed | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10 offline: an entry is logged with no network | passing |
| F-06 | 3 | `tests/integration/growth.spec.ts` | F-06 a form left open over home midnight saves the time of the Save, on the new day | passing |
| F-06 | 3 | `tests/integration/growth.spec.ts` | F-06 an earlier time is stored, a future one is refused by Save | passing |
| F-08, F-16 | 3 | `tests/integration/growth.spec.ts` | F-08 F-16 a comment and a new place are saved with the entry | passing |
| F-16 | 3 | `tests/integration/growth.spec.ts` | F-16 a new place typed without Use stops Save and is said by the button | passing |
| F-19 | 3 | `tests/integration/growth.spec.ts` | F-19 the temporary default place is the place of a new entry | passing |
| F-19 | 3 | `tests/integration/growth.spec.ts` | F-19 "Use for all new entries until I clear it" saves the entry there and makes it the default | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10 the form was left and the write then fails: a message says the entry was not saved | passing |
| F-10, D-10 | 3 | `tests/integration/growth.spec.ts` | F-10.6 D-10 the entry keeps the zone of the phone that logged it | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.7 weight and height come from different entries; a deleted or future one is skipped; the boxes stay empty | passing |
| F-13, F-10 | 3 | `tests/integration/growth.spec.ts` | F-13.20 F-10.7 the lines and the Timeline row follow the setting; the stored values do not change | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.7 an edit shows no last readings | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.7 the lines are read again while the form is open: a reading saved meanwhile shows, and the boxes keep what was typed | passing |
| F-10, D-11 | 3 | `tests/integration/growth.spec.ts` | F-10.7 D-11 the last reading is dated and timed in the home zone, which the line names | passing |
| N-07, F-10 | 3 | `tests/integration/upgrade-tab.spec.ts` | N-07.81 F-10 (a) a weight and height form kept by a comment: within 2 s of the notice its last-reading lines are gone | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10 the form says nothing about what a weight or height means | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.3 F-10.4 every refusal is shown directly above Save and nothing is stored ({…}x{…}) | passing |
| F-10, F-07 | 3 | `tests/integration/growth.spec.ts` | F-10 F-07 Back asks after typing in the {…} box; Keep editing keeps it; Discard stores nothing | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10 an app update that takes over while something is typed does not reload the form | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10 an untouched new form, and a box typed and emptied again, ask nothing on Back | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.8 an untouched edit asks nothing; a changed box does | passing |
| F-13 | 3 | `tests/integration/growth.spec.ts` | F-13 a number typed in lb stays in lb when the setting changes meanwhile; the next form is metric | passing |
| F-10, N-03 | 3 | `tests/integration/growth.spec.ts` | F-10 N-03 a quick double tap on Save stores one entry | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.5 F-10.8 editing the comment only of an entry outside the limits saves, numbers and time identical | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.8 changing one value keeps the other exactly, and Undo puts the old entry back | passing |
| F-10, F-13 | 3 | `tests/integration/growth.spec.ts` | F-10.8 F-13 an lb entry edited with the setting on metric shows the lb and oz boxes | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.8 one value can be cleared; clearing both is refused by Save and changes nothing | passing |
| F-06, F-07, D-10 | 3 | `tests/integration/growth.spec.ts` | F-06 F-07 D-10 a changed time is stored, and the entry keeps its own zone | passing |
| F-07, F-16, F-08 | 3 | `tests/integration/growth.spec.ts` | F-07 F-16 F-08 the place and comment of an entry can be changed | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.9 an edit from a stale screen saves nothing and says so by Save | passing |
| F-10, F-07 | 3 | `tests/integration/growth.spec.ts` | F-10.9 Delete on a stale screen deletes nothing and says so | passing |
| F-10, F-07 | 3 | `tests/integration/growth.spec.ts` | F-10 F-07 a quick double tap on Save changes the entry once | passing |
| F-07, N-09 | 3 | `tests/integration/growth.spec.ts` | F-07 N-09 Delete keeps the record as deleted, and Undo brings it back | passing |
| F-07 | 3 | `tests/integration/growth.spec.ts` | F-07 opening the edit screen of {…} says so and changes nothing | passing |
| N-01 | 3 | `tests/integration/growth.spec.ts` | N-01.35 Growth is at least 72 px tall, one line, half of the bottom row and reachable above the nav ({…}x{…}) | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10 Time, Weight, Height (length), last readings, Save, then Optional | passing |
| N-07, F-10 | 3 | `tests/integration/upgrade-tab.spec.ts` | N-07.56 N-07.58 a weight: kept when another tab upgrades; Save then fails twice and stores nothing | passing |
| N-07, F-10 | 3 | `tests/integration/upgrade-tab.spec.ts` | N-07.57 a weight: Reload asks; Keep editing keeps it; Discard reloads exactly once | passing |
| N-07, F-10 | 3 | `tests/integration/upgrade-tab.spec.ts` | N-07.56 N-07.58 a height: kept when another tab upgrades; Save then fails twice and stores nothing | passing |
| N-07, F-10 | 3 | `tests/integration/upgrade-tab.spec.ts` | N-07.57 a height: Reload asks; Keep editing keeps it; Discard reloads exactly once | passing |
| S-07 | 3 | `tests/unit/repo/v4-baby.test.ts` | S-07.4 unreadable for a damaged record with {…}; getBaby gives null and setBaby(null) removes it | passing |
| S-07 | 3 | `tests/unit/io/v4-files.test.ts` | S-07.3 {…} on the phone replaced by the file's "none" is said, without the values | passing |

## #157 Log an outing or a walk

Tests written first. Design `docs/design/outings-and-growth.md` 4, 6 (Outing button), 7.1 and 9.2. Already covered under
#156b (not repeated): F-14.1 validation and past outings, F-14.5 Undo and import, F-14.8, .9, .10, F-11.51, D-10.30 for
stored timers, N-09.30 except Undo of a start, and F-14.7 card titles.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-14 | 3 | `tests/unit/repo/outing-timer.test.ts` | F-14.2 startOuting({…}) stores a running entry with now, the zone, Home and no comment | passing |
| F-14, F-06, F-08 | 3 | `tests/unit/repo/outing-timer.test.ts` | F-14.2 F-06 F-08 startOuting takes an earlier start, a place and a comment | passing |
| F-14, F-04 | 3 | `tests/unit/repo/outing-timer.test.ts` | F-14.2 F-04 the running outing is still there, and counting, after the app is closed | passing |
| F-14 | 3 | `tests/unit/repo/outing-timer.test.ts` | F-14.1 startOuting refuses an unknown type and writes nothing | passing |
| F-14 | 3 | `tests/unit/repo/outing-timer.test.ts` | F-14.5 while a walk runs, starting a second one ({…}) is refused and nothing changes | passing |
| F-14 | 3 | `tests/unit/repo/outing-timer.test.ts` | F-14.6 an outing runs beside a sleep and a feed, and stopping it leaves them running | passing |
| D-10 | 3 | `tests/unit/repo/outing-timer.test.ts` | D-10.30 startOuting in New York, stop in Chicago: both zones are kept and the length is from UTC | passing |
| N-09 | 3 | `tests/unit/repo/outing-timer.test.ts` | N-09.30 Undo of startOuting deletes the outing and keeps the record | passing |
| F-14, N-03 | 3 | `tests/integration/outings.spec.ts` | F-14.2 N-03.10 Home, Outing, {…}: two taps store a running {…} at once, with now, Home and the phone zone | passing |
| F-14, F-04 | 3 | `tests/integration/outings.spec.ts` | F-14.2 F-04 the walk survives a reload: Home counts from the stored start | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.2 an outing starts and stops with the phone offline | passing |
| F-14, F-06 | 3 | `tests/integration/outings.spec.ts` | F-14.2 F-06 the -15 min chip on the chooser starts the outing then | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.2 with a walk running the chooser shows its card (Stop, Open) instead of the two types | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.5 a start refused because a walk runs already (another tab) shows its card instead of the two types | passing |
| F-14, F-06 | 3 | `tests/integration/outings.spec.ts` | F-14.2 F-06 a start over 24 h old on the chooser is refused and nothing is saved | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.2 a double tap on Walk / hike starts exactly one walk, and it keeps running | passing |
| F-14, F-06, F-08, F-16 | 3 | `tests/integration/outings.spec.ts` | F-14.3 F-06 F-08 F-16 change type, start, place and comment, Stop: the Timeline row shows them | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.3 Location stands above Stop on the running screen | passing |
| F-14, F-06 | 3 | `tests/integration/outings.spec.ts` | F-14.3 F-06 an Ended time before the start is refused and the walk keeps running | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.3 a change made elsewhere meanwhile does not make Stop fail | passing |
| F-14, F-08 | 3 | `tests/integration/outings.spec.ts` | F-14.3 F-08 Stop tapped while a comment write is under way still stops, and both are kept | passing |
| F-14, F-16 | 3 | `tests/integration/outings.spec.ts` | F-14.3 F-16 Stop tapped while a place write is under way still stops, and both are kept | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.3 a double tap on Stop stops once | passing |
| F-14, F-07, N-09 | 3 | `tests/integration/outings.spec.ts` | F-14.3 F-07 N-09 Delete on a running walk asks first, and Undo brings it back running | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.4 the chooser opens the past form: no type chosen, End on Now, and start and type are required | passing |
| F-14, F-06 | 3 | `tests/integration/outings.spec.ts` | F-14.4 F-06 Start, End at Now and a type, Save: one stopped outing with both zones | passing |
| F-14, D-10 | 3 | `tests/integration/outings.spec.ts` | F-14.4 D-10 a past outing over home midnight keeps its UTC times and shows 1h 15m | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.4 {…} is refused and nothing is saved | passing |
| F-14, F-16 | 3 | `tests/integration/outings.spec.ts` | F-14.4 F-16 a typed new place is saved with the outing | passing |
| F-14, F-16, F-08 | 3 | `tests/integration/outings.spec.ts` | F-14.4 F-16 F-08 a saved place and a comment are stored | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.4 Location stands above Save on the past form | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.4 a double tap on Save stores exactly one past outing | passing |
| F-07, N-09 | 3 | `tests/integration/outings.spec.ts` | F-07 N-09 the Timeline row opens it; type, end, place and comment save as one change that one Undo takes back | passing |
| F-07, D-10 | 3 | `tests/integration/outings.spec.ts` | F-07 D-10 an edit keeps the zone of each end | passing |
| F-07 | 3 | `tests/integration/outings.spec.ts` | F-07 {…} is refused on the edit screen | passing |
| F-07 | 3 | `tests/integration/outings.spec.ts` | F-07 a double tap on Save changes the outing once | passing |
| F-07 | 3 | `tests/integration/outings.spec.ts` | F-07 Save on a stale edit screen changes nothing and says so | passing |
| F-07 | 3 | `tests/integration/outings.spec.ts` | F-07 Delete on a stale edit screen deletes nothing and says so | passing |
| F-07, N-09 | 3 | `tests/integration/outings.spec.ts` | F-07 N-09 Delete keeps the record as deleted, and Undo brings it back | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.6 outing, nap and feed run together; stopping each leaves the others running; the nap is not flagged | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.7 an outing started on screen is titled Outing on Home, and its Stop toast says Outing | passing |
| F-14 | 3 | `tests/integration/outings.spec.ts` | F-14.7 after 24 h the card asks for the end time, and the running screen takes it | passing |
| F-16 | 3 | `tests/integration/outings.spec.ts` | F-16.30 the default is Home, and the Timeline row does not say it | passing |
| F-16, F-19 | 3 | `tests/integration/outings.spec.ts` | F-16.30 F-19 the temporary default is the place of a new outing | passing |
| F-16 | 3 | `tests/integration/outings.spec.ts` | F-16.30 a place picked for an outing does not change the default for other entries | passing |
| N-01 | 3 | `tests/integration/outings.spec.ts` | N-01.35 Outing and Growth are at least 72 px tall, side by side, one line each and reachable above the nav ({…}) | passing |

## #158 Time outside so far today on Home

Tests written first. Design `docs/design/outings-and-growth.md` 6 and 9.4. S-13.1 in `tests/unit/domain/summary.test.ts`
now also expects `outsideMs: 0` on an empty day.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-13 | 3 | `tests/unit/domain/summary.test.ts` | S-13.1 no entries: every field is zero, the volume is in the user unit | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.20 no entries: 0 | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.20 an outing of 40 min and a walk of 25 min make 65 min | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.20 two overlapping, 14:00-15:00 and 14:30-15:30, make 90 min, not 120 | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.20 one inside another, 14:30-15:00 inside 14:00-16:00, makes 120 min | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.20 two that touch at 14:30 make 60 min | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.20 the same hour logged on both phones counts once: 60 min | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.20 a long one covering a short one and reaching a later one: 14:00-18:00, 15:00-15:30, 17:00-19:00 make 300 min | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.20 a chain given out of order, 16:00-17:00, 14:00-14:45, 14:30-16:15, is one stretch 14:00-17:00 = 180 min | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.20 sleeps and diapers add nothing to time outside, and an outing changes no other total | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 a walk from 11:30 PM to 12:30 AM gives 30 min to the first day | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 and 30 min to the second day | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 two overlapping across midnight, 11:30-12:30 and 11:45-12:15, still give 30 min to each day | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 one that ends exactly at midnight gives the next day nothing | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 a running outing counts to now: started 9:30 PM, at 10:00 PM it is 30 min, at 10:15 PM 45 min | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 a running outing from 11 PM yesterday gives today only its part: 00:00 to 1:00 AM = 60 min | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 the same running outing gives yesterday its hour only, however late it is now | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 a running outing and a stopped one that overlap count once: 8:00-9:30 PM and running since 9:00 PM, at 10 PM = 120 min | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 an outing is cut to now: one stored as ending 30 min after now counts only to now (60 min) | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 an outing wholly after now adds nothing, and never a negative amount | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 an outing that lies wholly on the day before or the day after is not counted | passing |
| S-13, D-11 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 D-11 outings logged in Chicago are placed by the home day: 10:30-11:30 PM CST on the 14th is 30 min on each day | passing |
| S-13, D-11 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 D-11 with a Kolkata home day [14T18:30Z, 15T18:30Z), an outing logged in New York at 18:00Z-19:00Z counts 30 min | passing |
| S-13, D-10 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 D-10 start in New York, stop in Chicago: the length is from UTC, 60 min | passing |
| S-13, D-10 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 D-10 spring forward (23 h day, 14 Mar 2027): 1:30 AM EST to 3:30 AM EDT (06:30Z-07:30Z) is 60 min | passing |
| S-13, D-10 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 D-10 the 23 h day ends at 04:00Z: a walk 03:30Z-04:30Z (11:30 PM-12:30 AM EDT) gives 30 min to each side | passing |
| S-13, D-10 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 D-10 a running outing over the whole 23 h day counts 23 h | passing |
| S-13, D-10 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 D-10 fall back (25 h day, 7 Nov 2027): 1:30 AM EDT to 1:30 AM EST (05:30Z-06:30Z) is 60 min | passing |
| S-13, D-10 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 D-10 the 25 h day ends at 05:00Z: a walk 04:30Z-05:30Z (11:30 PM-12:30 AM EST) gives 30 min to each side | passing |
| S-13, D-10 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 D-10 a running outing over the whole 25 h day counts 25 h | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 deleted outings, stopped or running, are ignored, also where they would widen a live one | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 an outing whose details are damaged is left out and does not stop the totals | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.21 a walk that started 11:30 PM yesterday and a running one are both found for today: 30 + 30 = 60 min | passing |
| S-13 | 3 | `tests/unit/domain/time-outside.test.ts` | S-13.22 in the stored day a deleted outing, one with an unknown type and a stopped one without an end are left out | passing |
| S-13 | 3 | `tests/integration/time-outside.spec.ts` | S-13.23 without outings the card says None yet, on one line, after the Catch up button | passing |
| S-13 | 3 | `tests/integration/time-outside.spec.ts` | S-13.23 the card is always there: the quick buttons sit in the same place with None yet and with a time | passing |
| S-13 | 3 | `tests/integration/time-outside.spec.ts` | S-13.23 overlapping outings count once; a deleted one and a damaged one are left out | passing |
| S-13, F-04 | 3 | `tests/integration/time-outside.spec.ts` | S-13.23 F-04 starting, each minute and stopping update the card without a reload, offline | passing |
| S-13, F-07 | 3 | `tests/integration/time-outside.spec.ts` | S-13.23 F-07 editing the end of an outing and deleting it update the card | passing |
| S-13, D-11 | 3 | `tests/integration/time-outside.spec.ts` | S-13.23 D-11 at home midnight, with Home open, only the new day's part of a running walk is shown | passing |
| S-13, D-11 | 3 | `tests/integration/time-outside.spec.ts` | S-13.23 D-11 at home midnight, with Home open, yesterday's outing is gone: None yet | passing |
| S-13, D-11 | 3 | `tests/integration/time-outside.spec.ts` | S-13.23 D-11 the card adds up the Eastern day, not the phone day | passing |
| S-13, N-01 | 3 | `tests/integration/time-outside.spec.ts` | S-13.29 N-01.36 the card moves no quick button, with and without outings and a running timer ({…}x{…}) | passing |
| N-01, N-03 | 3 | `tests/integration/time-outside.spec.ts` | N-01.37 N-03.11 Sleep is wholly on screen above the nav when Home opens ({…}x{…}) | passing |
| F-14, F-16 | 3 | `tests/integration/late-content.spec.ts` | F-14.30 F-16.67 running outing: the button under Location does not move when the places land, and works | passing |
| F-14, F-16 | 3 | `tests/integration/late-content.spec.ts` | F-14.31 F-16.68 running outing: when the places read %s, the button under Location is %s and works | passing |
| F-14, F-16 | 3 | `tests/integration/late-content.spec.ts` | F-14.32 F-16.69 running outing: places that arrive after the time limit move nothing | passing |
| F-14, F-16 | 3 | `tests/integration/late-content.spec.ts` | F-14.33 F-16.70 past outing form: the button under Location does not move when the places land, and works | passing |
| F-14, F-16 | 3 | `tests/integration/late-content.spec.ts` | F-14.34 F-16.71 past outing form: when the places read %s, the button under Location is %s and works | passing |
| F-14, F-16 | 3 | `tests/integration/late-content.spec.ts` | F-14.35 F-16.72 past outing form: places that arrive after the time limit move nothing | passing |
| S-13, P-09 | 3 | `tests/unit/domain/time-outside-validation.test.ts` | S-13.23 P-09 five ticks over three outings validate three times | passing |
| S-13, P-09 | 3 | `tests/unit/domain/time-outside-validation.test.ts` | S-13.23 an invalid outing counts for nothing on every tick and is judged once | passing |
| S-13, P-09 | 3 | `tests/unit/domain/time-outside-validation.test.ts` | S-13.23 an entry changed by the next data load is judged again, both ways | passing |
| F-07, F-14 | 3 | `tests/integration/outings.spec.ts` | F-07 F-14 start %s, change to %s, Delete: "%s" | passing |
| F-07, F-14 | 3 | `tests/integration/outings.spec.ts` | F-07 F-14 on the edit screen a type tapped but not saved is not the one the delete message names | passing |
| F-14, F-08 | 3 | `tests/integration/outings.spec.ts` | F-14.3 F-08 type a comment, tap Stop at once: the comment is stored | passing |
| F-14, F-08 | 3 | `tests/integration/outings.spec.ts` | F-14.3 F-08 the comment write of that tap fails: Stop writes it again, stores it and stops | passing |
| F-14, F-16 | 3 | `tests/integration/outings.spec.ts` | F-14.3 F-16 type a new place, Use, Stop at once: the place is stored | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.7 first readings saved while the form is open move neither Save nor the boxes ({…}x{…}) | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.7 with a weight line shown, a first height reading saved meanwhile does not move Save | passing |
| F-10 | 3 | `tests/integration/growth.spec.ts` | F-10.7 a shown reading deleted meanwhile is no longer said, and Save does not move | passing |

## #177 Leaving Settings with typed text

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-16 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.47 a place being renamed: leaving by {the nav bar, Back} asks; Keep editing keeps the text and focus; Discard leaves and drops it | passing (#177) |
| F-16 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.48 a name typed in Add place: leaving by {the nav bar, Back} asks; Keep editing keeps the text and focus; Discard leaves and drops it | passing (#177) |
| F-09 | 1 | `tests/integration/settings-leave.spec.ts` | F-09.11 this phone's name: leaving by {the nav bar, Back} asks; Keep editing keeps the text and focus; Discard leaves and drops it | passing (#177) |
| F-16, F-09 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.49 F-09.12 the "Import a backup…" link leaves Settings too: it asks, and Discard goes to the import screen | passing (#177) |
| F-16, F-09 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.50 F-09.13 control: nothing typed, or text equal to what is stored: leaving asks nothing | passing (#177) |
| F-16, F-09 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.51 F-09.14 each field saved first, then leaving asks nothing; the stored name typed again asks nothing | passing (#177) |
| F-16, F-09 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.52 F-09.15 Save or Add tapped and Settings left before the write is done: no question, and it is stored | passing (#177) |
| F-16 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.53 a place rename: Settings left while the write is under way and the write fails: the screen reached says so | passing (#177) |
| F-16 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.54 Add place: Settings left while the write is under way and the write fails: the screen reached says so | passing (#177) |
| F-09 | 1 | `tests/integration/settings-leave.spec.ts` | F-09.16 this phone's name: Settings left while the write is under way and the write fails: the screen reached says so | passing (#177) |

## #196 One chip for a place typed on a running screen

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-16, F-04 | 1 | `tests/integration/new-place-chip.spec.ts` | F-16.45 F-04.57 running sleep: a place typed with "+ New" is one pressed chip once stored, and nothing moves | passing (#196) |
| F-16, F-04 | 1 | `tests/integration/new-place-chip.spec.ts` | F-16.46 F-04.58 running feed: a place typed with "+ New" is one pressed chip once stored, and nothing moves | passing (#196) |

## #189 (the rest) Late content, and #199 Settings typed text

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-13 | 1 | `tests/integration/late-rest.spec.ts` | F-13.21 Settings: "Last exported" arriving late does not move the export buttons | passing (#189) |
| F-13 | 1 | `tests/integration/late-rest.spec.ts` | F-13.22 Settings: the time zone and its time arriving late move neither the list of zones nor what is below | passing (#189) |
| F-21 | 1b | `tests/integration/late-rest.spec.ts` | F-21.39 medicine: choosing another medicine, the lines about its last dose do not move Save under a finger | passing (#189) |
| F-21 | 1b | `tests/integration/late-rest.spec.ts` | F-21.40 medicine: when that read never ends, Save is back after 1 s | passing (#189) |
| F-21 | 1b | `tests/integration/late-rest.spec.ts` | F-21.41 medicine: when that read fails (%s), Save is shown at once | passing (#189) |
| S-13, F-04 | 1 | `tests/integration/late-rest.spec.ts` | S-13.24 F-04.59 Home opening: a running timer card never moves a quick-log button that can be seen | passing (#189) |
| S-13, S-18 | 1 | `tests/integration/late-rest.spec.ts` | S-13.25 S-18.1 Home opening: the medicine and temperature tiles never moves a quick-log button that can be seen | passing (#189) |
| S-13 | 1 | `tests/integration/late-rest.spec.ts` | S-13.26 Home: when the read never ends, the buttons are there after 1 s and work | passing (#189) |
| S-13 | 1 | `tests/integration/late-rest.spec.ts` | S-13.27 Home: when the read fails (%s), the buttons are shown at once | passing (#189) |
| S-13, F-04 | 1 | `tests/integration/late-rest.spec.ts` | S-13.28 F-04.60 Home: a timer card that arrives after the 1 s limit takes no press until it could be read | passing (#189) |
| F-16 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.55 a new place name typed while the rename is saved stays in the box | passing (#199) |
| F-16 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.56 a name typed in Add place while the last one is saved stays in the box | passing (#199) |
| F-09 | 1 | `tests/integration/settings-leave.spec.ts` | F-09.17 this phone's name typed while it is saved stays in the box and is still asked about | passing (#199) |
| F-16 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.57 Rename on another place while a changed rename is open asks first | passing (#199) |
| F-16 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.58 Remove on another place while a changed rename is open asks first | passing (#199) |
| F-16, F-09 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.59 F-09.18 blanks only, a trailing space or an emptied rename: nothing is asked | passing (#199) |
| F-16 | 1 | `tests/integration/settings-leave.spec.ts` | F-16.60 leaving Settings leaves no focusin listener behind on the page | passing (#199) |
| F-16 | 1 | `tests/unit/ui/settings-vm.test.ts` | F-16.61 a rename: leaving asks nothing, and an app update does not reload | passing (#199) |
| F-16 | 1 | `tests/unit/ui/settings-vm.test.ts` | F-16.62 a new place: leaving asks nothing, and an app update does not reload | passing (#199) |
| F-09 | 1 | `tests/unit/ui/settings-vm.test.ts` | F-09.19 this phone's name: leaving asks nothing, and an app update does not reload | passing (#199) |
| F-09 | 1 | `tests/unit/ui/settings-vm.test.ts` | F-09.20 control: nothing typed: an app update reloads | passing (#199) |
| F-16 | 1 | `tests/unit/ui/settings-vm.test.ts` | F-16.63 blanks in Add place: nothing is asked | passing (#199) |
| F-09 | 1 | `tests/unit/ui/settings-vm.test.ts` | F-09.21 blanks as this phone's name, with none stored: nothing is asked | passing (#199) |
| F-16 | 1 | `tests/unit/ui/settings-vm.test.ts` | F-16.64 a trailing space in a rename: nothing is asked | passing (#199) |
| F-16 | 1 | `tests/unit/ui/settings-vm.test.ts` | F-16.65 an emptied rename: nothing is asked | passing (#199) |
| F-09 | 1 | `tests/unit/ui/settings-vm.test.ts` | F-09.22 a stored name cleared is a change | passing (#199) |
| F-16 | 1 | `tests/unit/ui/settings-vm.test.ts` | F-16.66 a rename changed by more than blanks is a change; the same text being saved is not | passing (#199) |

## #202 A deletion in an imported file keeps this phone's values

D-09.21 (`backup-merge.test.ts`) and the D-09.10 apply case (`backup-roundtrip.test.ts`) now expect this phone's record with `deleted: 1`.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-09, D-05 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 a corrected %s deleted by a file is stored with this phone's values and deleted 1; a second import writes nothing | passing (#202) |
| D-09, D-05 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 the local-only dose confirmation stays with the deleted record, as with a delete on this phone | passing (#202) |
| D-09, D-05 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 both directions settle and then write nothing (%s) | passing (#202) |
| D-09, F-21 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 F-21 a file that deletes only the linked temperature: the reading keeps this phone's value and the dose is untouched | passing (#202) |
| D-09, F-21 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 F-21 a file that deletes only the dose: it keeps its link to the reading, which is untouched | passing (#202) |
| D-09, D-05 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 an entry already deleted here stays byte-equal and is neither counted nor named | passing (#202) |
| D-09, F-04 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 F-04 a file that deletes a running entry is still refused and nothing is written | passing (#202) |
| D-09, D-05 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 a correction after the preview refuses the import; a new preview applies and keeps the correction | passing (#202) |
| D-09, D-05 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 a place deleted by the file takes the file's record, as before | passing (#202) |
| D-09, F-21 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.95 F-21 a damaged medicine entry on this phone takes the file's record and is named with the file's values | passing (#202) |
| D-09, F-21 | 1 | `tests/unit/repo/import-deletion.test.ts` | D-09.95 F-21 deletedMedicine holds only the medicine entries being deleted, with this phone's values, newest first | passing (#202) |
| D-09, F-21 | 1 | `tests/unit/ui/import-deletion-vm.test.ts` | D-09.95 name, dose, date and time in the home zone, and this phone | passing (#202) |
| D-09, F-09 | 1 | `tests/unit/ui/import-deletion-vm.test.ts` | D-09.95 the other phone, and a parent name as user text | passing (#202) |
| D-09, D-11 | 1 | `tests/unit/ui/import-deletion-vm.test.ts` | D-09.95 D-11 the date and time follow the home zone, and an entry logged in another zone shows its local time too | passing (#202) |
| D-09, D-10 | 1 | `tests/unit/ui/import-deletion-vm.test.ts` | D-09.95 D-10 a clock time that happens twice says which | passing (#202) |
| D-09, N-10 | 1 | `tests/unit/ui/import-deletion-vm.test.ts` | D-09.95 N-10 at most 50 lines, then how many more; the newest 50 are the ones shown | passing (#202) |
| D-09, D-05, F-21 | 1 | `tests/integration/import-deletion.spec.ts` | D-09.95 two medicines and a diaper: both medicines are named with dose and time in both steps, and keep this phone's values | passing (#202) |
| D-09, F-09, D-11 | 1 | `tests/integration/import-deletion.spec.ts` | D-09.95 F-09 D-11 parent names, the home time zone, and an entry logged in another zone | passing (#202) |
| D-09, P-09 | 1 | `tests/integration/import-deletion.spec.ts` | D-09.95 P-09 a name with HTML shows as text, and a damaged medicine entry is named with the file's values | passing (#202) |
| D-09, N-01 | 1 | `tests/integration/import-deletion.spec.ts` | D-09.95 N-01 51 medicines on a small screen: 50 named and one more, the confirmation is reached and pressed, and nothing moves under a finger | passing (#202) |
| D-09 | 1 | `tests/unit/ui/import-deletion-vm.test.ts` | D-09.95 the year shows when the date is not in the current year, by the home zone | passing (#202) |
| D-09, D-11 | 1 | `tests/unit/ui/import-deletion-vm.test.ts` | D-09.95 D-11 with the phone outside the home zone, the home time names its zone | passing (#202) |
| D-09 | 1 | `tests/unit/ui/import-deletion-vm.test.ts` | D-09.37 with nothing new it still says 0 new before deletions and updates | passing (#202) |
| D-09 | 1 | `tests/integration/import-deletion.spec.ts` | D-09.95 a failed read of this phone's names says so, shows nothing to confirm and changes nothing | passing (#202) |
| D-09, N-10 | 1 | `tests/integration/import-deletion.spec.ts` | D-09.95 N-10 names are read only for the 50 entries shown | passing (#202) |
| D-09, N-01 | 1 | `tests/integration/import-deletion.spec.ts` | D-09.95 N-01 a second tap 450 ms later, with "Delete and import" under the finger, deletes nothing | passing (#202) |

| N-07 | 3 | `tests/unit/build/trial-build.test.ts` | N-07 the release build carries no trace of the test marks | passing (#193) |
| N-07 | 3 | `tests/unit/build/trial-build.test.ts` | N-07 the trial has the same files, plus one stylesheet for its line | passing (#193) |
| D-07 | 3 | `tests/unit/build/trial-build.test.ts` | D-07 the trial script differs only in the backup file name, so storage code is the release code | passing (#193) |
| N-07 | 3 | `tests/unit/build/trial-build.test.ts` | N-07 index.html differs only in the title, the home-screen name, the loading heading, the line, its stylesheet and the script hash | passing (#193) |
| N-07 | 3 | `tests/unit/build/trial-build.test.ts` | N-07 the manifest differs only in id, name and short_name | passing (#193) |
| N-07 | 3 | `tests/unit/build/trial-build.test.ts` | N-07 every icon has another colour, at the same size | passing (#193) |
| N-07 | 3 | `tests/unit/build/trial-build.test.ts` | N-07 the line keeps the top safe area and has a dark palette | passing (#193) |
| D-07 | 3 | `tests/unit/build/trial-build.test.ts` | D-07 the trial worker precaches exactly the trial files, and is otherwise the release worker | passing (#193) |
| N-07 | 3 | `tests/unit/build/trial-build.test.ts` | N-07 CI publishes no test build (and none to Pages, #275), and dist-trial is git-ignored | passing (#193) |
| N-07 | 3 | `tests/trial/marks.spec.ts` | N-07 the line is on Home, a log form, the timeline, Settings and a running timer, and covers nothing (320, 390) | passing (#193; local only) |
| N-07 | 3 | `tests/trial/marks.spec.ts` | N-07 the nav and Save stay reachable (320, 390) | passing (#193; local only) |
| N-07, F-10, F-14 | 3 | `tests/trial/marks.spec.ts` | N-07 the line covers nothing on weight and height, outings, baby details and Outside today (320x568, 384x854, 390x844) | passing (#157, #158; local only) |
| N-07 | 3 | `tests/trial/marks.spec.ts` | N-07 the line stays when the app shows its stopped notice, and they do not overlap | passing (#193; local only) |
| N-07 | 3 | `tests/trial/marks.spec.ts` | N-07 the line is readable in light / dark mode and needs no looser policy | passing (#193; local only) |
| D-07 | 3 | `tests/trial/marks.spec.ts` | D-07 the test build works offline | passing (#193; local only) |
| N-07, D-09 | 3 | `tests/trial/marks.spec.ts` | N-07 D-09 backups of the test build are named TEST- | passing (#193; local only) |
| N-07, D-07 | 3 | `tests/trial/update.spec.ts` | N-07 D-07 D-09.106 a second test build takes over from the first, keeps the entries and imports the backup of the first | passing (#193; local only) |
| N-07 | 3 | `tests/unit/build/trial-build.test.ts` | N-07 the line stays sticky at the top, above the app, padded for the safe area and never hidden | passing (#193) |
| N-07 | 3 | `tests/unit/build/trial-build.test.ts` | N-07 a mark that cannot be made fails the build with its own error | passing (#193) |

#50 item 1 and #55: unit tests that pin behaviour already on main.

| Req | Phase | File | Test | Status |
| --- | --- | --- | --- | --- |
| F-13 | 1 | `tests/unit/domain/units.test.ts` | F-13.23 %s is 0, not NaN and not -0 | passing (#50) |
| F-13 | 1 | `tests/unit/domain/units.test.ts` | F-13.23 lbToKg(1e22) and lbToKg(-1e22) keep their size | passing (#50) |
| F-13 | 1 | `tests/unit/domain/units.test.ts` | F-13.23 the other conversions are finite for 1e22 too | passing (#50) |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.96 %s alone: counted once, and the JSON and CSV are made saying 1 entry | passing (#55) |
| D-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.96 one of each kind: the sum is the number of kinds | passing (#55) |

## #157 and #158 on top of main: main's rules for the new kinds

Main's #202 and #196 rules, checked for weight, height and outings. All of these passed as merged; no production code changed for them.
Case numbers both sides had used were moved on the version 4 branch: F-13.21 to .23 are now F-13.24 to .26, F-16.45 to .50 are
F-16.67 to .72, and S-13.24 (time outside) is S-13.29.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-09, D-05, F-10, F-14 | 3 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 a corrected {weight and height, outing} deleted by a file is stored with this phone's values and deleted 1; a second import writes nothing | passing |
| D-09, D-05, F-10, F-14 | 3 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 D-09.95 they are counted and said by kind, and none is listed as medicine | passing |
| D-09, F-04, F-14 | 3 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 F-04 a file that deletes a running outing is refused and nothing is written | passing |
| D-09, N-07 | 3 | `tests/unit/repo/import-deletion.test.ts` | D-09.94 N-07 a version 3 backup, as a 0.2.0 phone wrote it: its deletions keep this phone's values, and the new kinds stay as they are | passing |
| F-14, F-16 | 3 | `tests/integration/new-place-chip.spec.ts` | F-14.36 F-16.73 running outing: a place typed with "+ New" is one pressed chip once stored, and nothing moves | passing |

## #184 D-12: what storage version 4 reserves (same-event.md 6.1 to 6.4)

The tests were written before the code. `%i` and `%s` stand for the cases of a `test.each`.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| N-10 | 3 | `tests/unit/io/limits.test.ts` | N-10.2 a phone at both setting limits still fits the file cap: 1,000 + 5,000 = IMPORT_MAX_SETTINGS | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/domain/pair-keys.test.ts` | N-07.120 %s: true is valid | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/domain/pair-keys.test.ts` | N-07.120 %s: null (after an Undo) is valid | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/domain/pair-keys.test.ts` | N-07.121 %s is unknown-key | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/domain/pair-keys.test.ts` | N-07.121 a bad key with a bad value is reported for the key only | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/domain/pair-keys.test.ts` | N-07.121 %s on a good key is bad-value, for all four kinds | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-07.122 JSON export and import on an empty phone keep all four kinds, null ones too | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-07.122 the spreadsheet has no trace of them: the same text, and nothing counted as unreadable | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-07.122 the version 3 to 4 upgrade writes no pair record | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-07.122 an upgraded phone takes a file with pair records and backs them up | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-07.122 a version 3 file that holds pair records is accepted and migrated, like a version 3 file that holds growth, outing or baby records | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-07.122 a version 3 backup (0.2.0) imports as before onto a phone with pair records: they are untouched and no answers line shows | passing (#184) |
| N-07, D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-07.122 nothing in version 4 writes a pair record: logging, deleting, undoing, settings and an import leave none | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.10 949 others and 5,000 pair records: the medicine is added | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.10 950 others and 5,000 pair records: storage-limit, nothing added | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.10 the boundary without pair records: with 949 it is added, and then with 950 the next is refused | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.10 949 others, one medicine, then a parent name and units: the phone's own backup still imports | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.11 on an empty phone: all 6,000 settings arrive as they were | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.11 on itself: everything is unchanged and nothing is written | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.12 4,999 on the phone, 3 new in the file with an entry: 1 new, 2 pair-limit, the entry is stored, nothing is "kept" | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.12 file order decides which ones fit | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.12 the boundary: %i on the phone and one more in the file is %s, leaving %i | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.12 null records on the phone count: 5,000 of them leave no room | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.12 a null record from the file takes the last place like any other | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.12 records the phone already has use up no room | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.12 a file of %i pair records alone passes the limit and still brings in its entries (%i skipped) | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.12 the phone changed between preview and import: refused as changed, nothing written; a new preview applies | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.12 one of the file's own records arriving between preview and import: refused as changed | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.12 an unrelated pair record far below the limit does not make the preview stale | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.13 1,000 other settings in a file are accepted on an empty phone | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.13 1,001 other settings in a file: storage-limit, nothing written | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.13 a file of 6,000 settings (5,000 pair records and 1,000 others) is read and planned | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.13 %s: too-many-records, nothing written | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.13 pair records on the phone take no room from other settings: at 5,000 of them one more setting comes in | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.13 other settings take no room from pair records: at 1,000 others a pair record comes in | passing (#184) |
| N-10 | 3 | `tests/unit/repo/pair-settings.test.ts` | N-10.13 a phone at 1,000 others refuses one more, pair records included in the same file or not | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.90 %s: the same value with another updatedAt is unchanged and the stored row is untouched | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.90 %s: null here and true in the file, or the reverse: skipped, this phone's value stays | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.90 at 5,000 pair records a record the phone has is still unchanged, not pair-limit | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.90 the same key twice in one file (%s) is refused as a duplicate | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.90 one and back with the ids swapped are other keys, not duplicates | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.91 %s | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.91 also at 5,000 pair records | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.92 the text for %i | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.92 counted: new and repaired records with true. Not counted: null, unchanged and kept ones | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.92 records skipped at the limit are not counted | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.92 the line comes last in the settings that will change | passing (#184) |
| D-09 | 3 | `tests/unit/repo/pair-settings.test.ts` | D-09.92 no line at 0: only null, unchanged and kept records | passing (#184) |
| D-09 | 3 | `tests/integration/import-pair-answers.spec.ts` | D-09.93 the preview shows the line last, offline; the import succeeds and no other screen shows the records | passing (#184) |
| D-09 | 3 | `tests/integration/import-pair-answers.spec.ts` | D-09.93 a file that only adds one answer: the singular line, and the import succeeds | passing (#184) |

#208: a dose that arrives late is not saved unseen (ADR 0033).

| Req | Phase | File | Test | Status |
| --- | --- | --- | --- | --- |
| F-21 | 1b | `tests/integration/late-save.spec.ts` | F-21.60 after a change of {medicine, time}, a dose read {0, 300, 450, 990, 1010, 3000} ms late is never saved before it can be read | passing (#208; local WebKit) |
| F-21 | 1b | `tests/integration/late-save.spec.ts` | F-21.61 Save keeps the focus while it waits, ignores Enter and then takes it | passing (#208; local WebKit) |
| F-21 | 1b | `tests/integration/late-save.spec.ts` | F-21.62 after a refused save, a late dose makes Save wait and then it saves | passing (#208; local WebKit) |
| F-21 | 1b | `tests/integration/late-save.spec.ts` | F-21.63 a slow first opening of the form does not make Save wait | passing (#208; local WebKit) |
| F-21 | 1b | `tests/integration/late-save.spec.ts` | F-21.64 with a typed dose, typing a time and then tapping a {comment, place} loses neither the tap nor the focus | passing (#208; local WebKit) |

## #222 Android: the backup is downloaded (ADR 0063)

D-09.57 and D-09.58 above now expect the download texts and the download.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.97 %s: the blob itself under its name, clicked in the same call and the link removed, never shared | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.97 the object URL is kept for a slow phone and released later, once | passing |
| D-09, P-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.97 a click that throws: failed with the error name only, the link removed and the URL released | passing |
| D-09 | 1 | `tests/unit/ui/files.test.ts` | D-09.97 no object URL can be made: failed, and nothing is clicked | passing |
| D-09, P-09 | 1 | `tests/unit/ui/export-vm.test.ts` | D-09.98 it names a safe code and nothing else | passing |
| D-09, D-07 | 1 | `tests/integration/android-save.spec.ts` | D-09.99 D-07 Save file downloads the JSON backup and the CSV, and the downloaded backup imports again | passing (local Chromium and WebKit) |
| D-09 | 1 | `tests/integration/android-save.spec.ts` | D-09.100 Save file still shares the JSON backup and the CSV, and nothing is downloaded | passing (pins existing behaviour) |
| D-09 | 1 | `tests/integration/android-save.spec.ts` | D-09.101 a download that cannot be started: the line with its code, the panel stays ready, lastExportAt is not set | passing |
| D-09 | 1 | `tests/trial/marks.spec.ts` | D-09.102 N-07 downloaded backups of the test build are named TEST- | passing (local WebKit) |

## #216 The release refuses a backup of the test build

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.103 %s is a file of the test build | passing |
| D-09 | 1 | `tests/unit/io/file-names.test.ts` | D-09.103 "%s" is not | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.104 %s is refused before it is read, with no summary and nothing stored | passing |
| D-09 | 1 | `tests/integration/import.spec.ts` | D-09.105 %s still imports | passing |
| D-09 | 1 | `tests/trial/marks.spec.ts` | D-09.106 the test build imports a TEST- backup | passing (local only) |
| D-09 | 1 | `tests/trial/update.spec.ts` | N-07 D-07 D-09.106 a second test build takes over from the first, keeps the entries and imports the backup of the first | passing (local only) |

## #230 Phase 2, piece 1: ready for sync

D-09.22 above still holds for new records and for phone rows with no rev; D-09.107 adds the synced row.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| F-04, D-04 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-04.61 D-04 a %s that started 40 min ahead of this clock stops %s: end = start | passing |
| F-04 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-04.61 a start only 3 min ahead (inside the 5 min allowance) also stops, at the start | passing |
| F-04 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-04.62 a breast feed that started ahead: Stop closes the open side at its start, and the entry mirrors it | passing |
| F-04 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-04.62 only the current side started ahead: Stop ends that side at its start, and the earlier side is kept | passing |
| F-04 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-04.63 a feed that started ahead: %s ends the left side and starts the right at the left's start | passing |
| F-04 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-04.63 only the current side started ahead: a switch ends it at its start | passing |
| F-04 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-04.63 switch, switch again and Stop on a feed that started ahead: every side has zero length, nothing is refused | passing |
| F-04, D-10 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-04.64 D-10 a sleep over the spring-forward night (11 PM EST to 7 AM EDT) stops at now: 7 h | passing (pins existing behaviour) |
| F-04 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-04.64 a switch and a Stop use the tap time and updatedAt is now | passing (pins existing behaviour) |
| F-07, F-08 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-07.64 F-08 %s: a comment is saved, updatedAt = createdAt, and no stored time moves | passing |
| F-07, D-05 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-07.64 D-05 %s: Delete keeps the record, then restore brings it back; updatedAt = createdAt | passing |
| F-07, F-16 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-07.65 F-16 the location and the details of an entry ahead are saved | passing |
| F-07, F-15 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-07.65 F-15 the put-down rating of a sleep ahead is saved (updateSleepDetails) | passing |
| F-07 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-07.66 only createdAt is ahead (start in the past): edit and delete pass, updatedAt = createdAt | passing |
| F-07 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-07.66 only the start is ahead (created in the past): updatedAt is now | passing |
| F-07 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-07.67 a side of a stopped feed ahead can be changed: the unchanged times are not "in the future" | passing |
| F-07 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-07.67 a patch that repeats the stored start and end of a feed ahead, with a comment, is saved | passing |
| F-06 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-06.42 %s is refused as "future" and nothing is written | passing (pins existing behaviour) |
| F-06 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-06.42 a start ahead can be moved to a past time | passing |
| F-06 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-06.42 the start of a stopped sleep ahead moves to a past time; its untouched end stays ahead | passing |
| N-09 | 2 | `tests/unit/repo/sync-clocks.test.ts` | N-09.31 undo of an edit | passing |
| N-09 | 2 | `tests/unit/repo/sync-clocks.test.ts` | N-09.31 undo of a delete | passing |
| N-09 | 2 | `tests/unit/repo/sync-clocks.test.ts` | N-09.31 undo of a Stop starts the timer again | passing |
| N-09 | 2 | `tests/unit/repo/sync-clocks.test.ts` | N-09.31 undo of a Switch | passing |
| N-09 | 2 | `tests/unit/repo/sync-clocks.test.ts` | N-09.31 undo of a create made while this clock was later than now is now (clock moved back) | passing |
| F-16 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-16.74 can be renamed; updatedAt = createdAt | passing |
| F-16, D-05 | 2 | `tests/unit/repo/sync-clocks.test.ts` | F-16.74 D-05 can be removed; updatedAt = createdAt | passing |
| D-04 | 2 | `tests/unit/repo/sync-next-seq.test.ts` | D-04.3 %s: 7 becomes 8 | passing (pins existing behaviour) |
| D-04, D-07 | 2 | `tests/unit/repo/sync-next-seq.test.ts` | D-04.4 D-07 %s: %s becomes 1 | passing |
| D-04, N-09 | 2 | `tests/unit/repo/sync-next-seq.test.ts` | D-04.4 N-09 after an edit of a damaged row, Undo still works and raises it to 2 | passing |
| D-04 | 2 | `tests/unit/repo/sync-next-seq.test.ts` | D-04.5 new entry, past batch, import of a new record, new place and new medicine label start at 1 | passing (pins existing behaviour) |
| D-04, N-09 | 2 | `tests/unit/repo/sync-next-seq.test.ts` | D-04.5 N-09 Undo of a create and of a batch raise 1 to 2 | passing (pins existing behaviour) |
| D-09, D-04 | 2 | `tests/unit/repo/sync-import-rev.test.ts` | D-09.107 D-04 a deletion from the file over a synced entry: deleted, rev 7 kept, the file's rev 99 not taken | passing |
| D-09, D-04 | 2 | `tests/unit/repo/sync-import-rev.test.ts` | D-09.107 D-04 a removed place from the file over a synced place keeps rev 7 | passing |
| D-09 | 2 | `tests/unit/repo/sync-import-rev.test.ts` | D-09.108 a phone row with no rev stays null, whatever the file says | passing (pins existing behaviour) |
| D-09 | 2 | `tests/unit/repo/sync-import-rev.test.ts` | D-09.109 content rules are unchanged for synced rows: an unchanged and a differing copy leave the row byte for byte | passing (pins existing behaviour) |
| D-09 | 2 | `tests/unit/repo/sync-import-rev.test.ts` | D-09.110 %s: repaired from the file with rev null | passing (pins existing behaviour) |
| D-09 | 2 | `tests/unit/repo/sync-import-rev.test.ts` | D-09.111 new entries, places and settings from a file with rev 7 are stored with rev null | passing (pins existing behaviour) |
| F-07, F-08 | 2 | `tests/integration/sync-clocks.spec.ts` | F-07.68 F-08 the edit form of a %s that lies 40 min ahead saves a comment and keeps its times | passing |
| F-06 | 2 | `tests/integration/sync-clocks.spec.ts` | F-06.43 on an entry that lies ahead, a parent cannot type another future time; a past time is saved | passing |
| F-04 | 2 | `tests/integration/sync-clocks.spec.ts` | F-04.65 the running screen stops a %s that started 40 min ahead: end = start | passing |
| F-04 | 2 | `tests/integration/sync-clocks.spec.ts` | F-04.66 the Home card stops a %s that started 40 min ahead: end = start | passing |
| F-04 | 2 | `tests/integration/sync-clocks.spec.ts` | F-04.67 Switch on the %s of a feed that started ahead starts the right side at the left's start | passing |
| F-04 | 2 | `tests/integration/sync-clocks.spec.ts` | F-04.68 the comment on the running screen of a sleep that started ahead is saved | passing |
| F-07, D-05 | 2 | `tests/integration/sync-edit-guard.spec.ts` | F-07.69 D-05 %s form, the entry %s behind it: Save says so, writes nothing and keeps what the parent chose | passing |
| F-07, D-05 | 2 | `tests/integration/sync-edit-guard.spec.ts` | F-07.70 D-05 %s form, the entry changed behind it: Delete deletes nothing and says so | passing |
| F-07 | 2 | `tests/integration/sync-edit-guard.spec.ts` | F-07.71 %s form, nothing changed behind it: Save stores the change and Delete still works | passing (pins existing behaviour) |
| F-07, D-07 | 2 | `tests/integration/sync-edit-guard.spec.ts` | F-07.72 D-07 %s form with a stored localSeq that is text still opens and saves, and it restarts at 1 | passing |
| F-07, F-15 | 2 | `tests/integration/sync-edit-guard.spec.ts` | F-07.73 F-15 sleep form, %s edited while the entry changed behind it: neither of its two writes is made | passing |
| F-07, N-09 | 2 | `tests/integration/sync-edit-guard.spec.ts` | F-07.74 N-09 sleep form: rating and comment saved together with no conflict, and one Undo puts both back | passing (pins existing behaviour) |
| F-08, D-04 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-08.10 D-04 the running %s shows a comment added elsewhere | passing |
| F-16, D-04 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-16.75 D-04 the running %s shows a place changed elsewhere, and the old place can be tapped back | passing |
| F-08 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-08.11 a comment cleared elsewhere is cleared on the running screen | passing |
| F-08 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-08.12 after the screen shows the new comment, typing the old one again saves it | passing |
| F-08, D-07 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-08.13 D-07 leaving or stopping after a change elsewhere never writes the old values back | passing (pins existing behaviour) |
| F-08, D-07 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-08.14 D-07 a comment being typed is not replaced, and it is saved on leaving the box | passing (pins existing behaviour) |
| F-08, D-07 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-08.15 D-07 a typed comment that failed to save is still waiting: a change elsewhere does not replace it | passing (pins existing behaviour) |
| F-16 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-16.76 a new place name typed and not yet taken stays in its box when the place changes elsewhere | passing (pins existing behaviour) |
| F-16 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-16.77 an open, still empty new place box stays open and focused when the place changes elsewhere | passing |
| F-15, D-04 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-15.20 D-04 the running sleep shows the type, rating and time to put down changed elsewhere | passing (pins existing behaviour) |
| F-15 | 2 | `tests/integration/sync-running-refresh.spec.ts` | F-15.21 a time to put down being typed is not replaced by a change elsewhere | passing (pins existing behaviour) |

## #232 Server core: `store.py` and `decide.py` (Phase 2 piece 3)

pytest, from `server/`: `python -m pip install --require-hashes -r requirements-dev.txt`, then `python -m pytest` (`--long` runs 20 times as many random histories). The new CI job `server` runs the same. The tests were written before the code; all pass, with `--long` too. SYNC and BKP rows cover only the server's part; the V&V cases themselves run later with the app and the phones. Not covered here: the request limits, the call order and the HTTP codes (piece 4). Coverage was measured once with coverage.py outside the repo (not part of CI): `decide.py` 100% of lines and branches, `store.py` over the design's 90% of branches.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_1_a_record_the_server_never_saw_is_stored` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_1_an_offer_the_server_never_saw_is_stored_with_its_age` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_row_1_a_first_version_that_is_deleted_is_stored_deleted` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_2_the_newest_version_again_adds_nothing` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_2_rev_schema_version_and_key_order_are_ignored` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_2_true_is_not_the_number_1` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_2_an_offer_of_the_newest_version_adds_nothing` | passing |
| SYNC-07 | 2 | `server/tests/test_decide.py` | `test_SYNC_07_row_4_a_repeat_after_the_other_phone_edited_is_not_listed` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_4_an_older_edit_that_arrives_late_is_kept_and_listed` | passing |
| SYNC-07 | 2 | `server/tests/test_decide.py` | `test_SYNC_07_row_4_a_repeat_whose_values_were_taken_is_not_listed` | passing |
| SYNC-07 | 2 | `server/tests/test_decide.py` | `test_SYNC_07_row_4_a_repeat_of_a_deletion_whose_values_were_dropped_is_listed_again` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_row_4_a_deletion_wins_even_in_a_repeat` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_4_an_edit_number_used_before_the_base_is_not_a_repeat` | passing |
| SYNC-07 | 2 | `server/tests/test_decide.py` | `test_SYNC_07_row_4_with_no_base_any_earlier_rev_counts` | passing |
| N-07 | 2 | `server/tests/test_decide.py` | `test_N_07_row_5_an_older_data_version_cannot_replace_a_newer_one` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_6_an_edit_of_the_newest_version_is_stored` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_6_newer_versions_of_this_phone_alone_are_no_conflict` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_row_6_an_edit_of_a_deleted_entry_stays_deleted` | passing |
| F-04 | 2 | `server/tests/test_decide.py` | `test_F_04_row_6_undo_of_stop_starts_the_timer_again` | passing |
| SYNC-15 | 2 | `server/tests/test_decide.py` | `test_SYNC_15_row_11_after_a_new_phone_number_the_old_edits_count_as_another_phones` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_7_two_histories_the_server_copy_stays_and_the_other_is_listed` | passing |
| D-09 | 2 | `server/tests/test_decide.py` | `test_D_09_row_7_an_old_backup_the_server_has_seen_is_not_listed` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_row_7_a_deletion_with_unknown_values_is_taken_and_listed` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_row_7_a_deletion_of_a_copy_the_server_had_is_not_listed` | passing |
| SYNC-04 | 2 | `server/tests/test_decide.py` | `test_SYNC_04_row_8_a_deletion_of_the_old_values_keeps_the_new_ones` | passing |
| SYNC-04 | 2 | `server/tests/test_decide.py` | `test_SYNC_04_row_11_a_deletion_that_also_changed_values_takes_them` | passing |
| SYNC-03 | 2 | `server/tests/test_decide.py` | `test_SYNC_03_row_9_an_unchanged_copy_does_not_replace_an_edit` | passing |
| N-09 | 2 | `server/tests/test_decide.py` | `test_N_09_row_11_an_undo_after_a_lost_reply_is_a_real_edit` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_11_a_base_the_server_does_not_have_is_a_change` | passing |
| F-04 | 2 | `server/tests/test_decide.py` | `test_F_04_row_10_an_old_running_copy_does_not_restart_a_stopped_timer` | passing |
| F-04 | 2 | `server/tests/test_decide.py` | `test_F_04_row_11_two_edits_of_a_running_timer_are_an_ordinary_conflict` | passing |
| SYNC-03 | 2 | `server/tests/test_decide.py` | `test_SYNC_03_row_11_both_changed_it_and_the_later_arrival_wins` | passing |
| SYNC-06 | 2 | `server/tests/test_decide.py` | `test_SYNC_06_row_11_a_phone_clock_does_not_decide` | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_11_a_setting_without_deleted_or_running_follows_the_same_table` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_row_11_a_removed_place_stays_removed` | passing |
| BKP-02 | 2 | `server/tests/test_decide.py` | `test_BKP_02_offer_3a_a_newer_copy_than_the_servers_is_stored` | passing |
| SYNC-17 | 2 | `server/tests/test_decide.py` | `test_SYNC_17_offer_3a_the_age_is_was_where_there_is_one` | passing |
| SYNC-17 | 2 | `server/tests/test_decide.py` | `test_SYNC_17_offer_3b_an_equal_age_is_not_newer` | passing |
| BKP-02 | 2 | `server/tests/test_decide.py` | `test_BKP_02_offer_3b_a_copy_the_server_never_had_is_listed` | passing |
| BKP-02 | 2 | `server/tests/test_decide.py` | `test_BKP_02_offer_3c_an_older_copy_the_server_has_is_dropped_quietly` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_offer_3b_an_offered_deletion_always_wins` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_offer_3a_a_newer_offered_copy_never_brings_a_deleted_entry_back` | passing |
| D-04 | 2 | `server/tests/test_decide_against_model.py` | `test_D_04_random_histories_decide_as_the_model_does` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_a_record_of_each_known_form_is_accepted` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_every_kind_of_entry_is_accepted` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_the_details_of_a_kind_are_not_checked` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_an_unknown_table_kind_id_or_key_is_refused` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_an_entry_with_a_frame_field_missing_is_refused` | passing |
| N-07 | 2 | `server/tests/test_check_record.py` | `test_N_07_the_apps_own_data_version_is_accepted` | passing |
| N-07 | 2 | `server/tests/test_check_record.py` | `test_N_07_data_version_1_is_accepted` | passing |
| N-07 | 2 | `server/tests/test_check_record.py` | `test_N_07_a_data_version_that_is_not_1_or_more_is_refused` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_a_time_at_either_end_of_2020_to_2100_is_accepted` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_a_time_just_outside_2020_to_2100_is_refused` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_a_time_that_is_not_a_whole_number_is_refused` | passing |
| D-05 | 2 | `server/tests/test_check_record.py` | `test_D_05_a_flag_that_is_not_0_or_1_is_refused` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_the_longest_texts_the_app_writes_are_accepted` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_a_text_one_character_too_long_is_refused` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_a_text_field_that_is_no_text_of_sane_length_is_refused` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_a_record_of_16000_bytes_is_accepted` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_a_record_of_16001_bytes_is_too_big` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_the_size_is_counted_in_bytes_not_characters` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_a_number_json_does_not_have_is_refused` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_a_version_is_read_back_with_all_it_was_added_with` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_versions_are_read_oldest_first_and_for_one_table_and_id` | passing |
| D-05 | 2 | `server/tests/test_store.py` | `test_D_05_the_database_refuses_to_change_or_remove_a_version` | passing |
| D-05 | 2 | `server/tests/test_store.py` | `test_D_05_a_version_cannot_be_replaced` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_a_rev_is_the_server_time_when_that_is_ahead` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_revs_rise_within_one_millisecond` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_revs_rise_when_the_server_clock_is_set_back` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_revs_rise_after_a_restart_with_a_clock_set_back` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_the_server_time_of_a_version_is_kept_beside_its_rev` | passing |
| SYNC-11 | 2 | `server/tests/test_store.py` | `test_SYNC_11_after_a_restore_new_revs_are_above_the_lost_ones` | passing |
| SYNC-11 | 2 | `server/tests/test_store.py` | `test_SYNC_11_after_a_restore_and_a_clock_set_back_no_rev_is_used_twice` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_a_phone_that_was_given_nothing_has_lost_nothing` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_the_rev_of_any_version_is_not_lost` | passing |
| SYNC-11 | 2 | `server/tests/test_store.py` | `test_SYNC_11_an_empty_database_has_lost_what_a_phone_was_given` | passing |
| SYNC-11 | 2 | `server/tests/test_store.py` | `test_SYNC_11_a_rev_missing_below_the_newest_is_noticed_and_lowers_nothing` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_an_error_in_a_request_keeps_nothing` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_a_crash_in_the_middle_of_a_request_keeps_nothing` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_a_crash_after_a_request_loses_nothing` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_a_commit_waits_for_the_disk` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_an_unknown_phone_number_is_accepted` | passing |
| SYNC-07 | 2 | `server/tests/test_store.py` | `test_SYNC_07_a_request_that_knows_the_last_accepted_id_is_accepted` | passing |
| SYNC-15 | 2 | `server/tests/test_store.py` | `test_SYNC_15_a_phone_restored_to_an_older_day_needs_a_new_number` | passing |
| SYNC-07 | 2 | `server/tests/test_store.py` | `test_SYNC_07_a_request_that_arrives_late_is_refused` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_the_number_of_another_phone_is_refused` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_request_ids_are_kept_per_phone_number` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_request_ids_survive_a_restart` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_an_empty_file_gets_the_tables_of_the_design` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_a_database_keeps_its_id_and_each_new_one_has_another` | passing |
| N-07 | 2 | `server/tests/test_store.py` | `test_N_07_a_missing_step_runs_after_a_copy_of_the_file` | passing |
| N-07 | 2 | `server/tests/test_store.py` | `test_N_07_steps_that_fail_leave_the_database_as_it_was` | passing |
| N-07 | 2 | `server/tests/test_store.py` | `test_N_07_a_database_newer_than_the_program_is_refused_and_not_touched` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_a_second_writer_waits_and_then_sees_the_first` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_a_reader_sees_only_what_is_committed` | passing |
| D-04 | 2 | `server/tests/test_push.py` | `test_D_04_a_stored_record_answers_with_its_rev_and_edit_number` | passing |
| D-04 | 2 | `server/tests/test_push.py` | `test_D_04_a_version_keeps_the_phone_number_edit_number_and_base` | passing |
| D-04 | 2 | `server/tests/test_push.py` | `test_D_04_settings_and_places_are_stored_under_their_key_and_id` | passing |
| SYNC-07 | 2 | `server/tests/test_push.py` | `test_SYNC_07_the_same_edit_sent_again_adds_nothing` | passing |
| D-04 | 2 | `server/tests/test_push.py` | `test_D_04_a_kept_record_answers_with_the_newest_version_and_what_was_lost` | passing |
| D-04 | 2 | `server/tests/test_push.py` | `test_D_04_the_edit_number_answered_is_the_highest_this_phone_stored` | passing |
| D-10 | 2 | `server/tests/test_push.py` | `test_D_10_a_night_across_the_autumn_clock_change_comes_back_as_sent` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_one_bad_record_does_not_stop_the_good_ones` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_a_record_that_cannot_be_handled_does_not_stop_the_good_ones` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_a_record_that_is_too_big_is_refused_with_its_code` | passing |
| N-07 | 2 | `server/tests/test_push.py` | `test_N_07_an_edit_in_an_older_data_version_is_refused_as_newer_stored` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_a_database_at_its_size_cap_stores_nothing_more` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_a_database_just_below_its_size_cap_still_stores` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_a_full_database_still_answers_what_adds_nothing` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_an_id_that_cannot_be_sent_back_is_answered_without_it` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_the_size_counted_grows_with_what_is_stored` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_the_caps_are_200_MB_and_the_apps_own_numbers_of_records` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_a_new_record_over_its_tables_cap_is_refused_as_full` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_a_record_the_server_has_can_still_be_edited_at_the_cap` | passing |
| D-12 | 2 | `server/tests/test_push.py` | `test_D_12_pair_records_have_their_own_cap` | passing |
| SYNC-03 | 2 | `server/tests/test_push.py` | `test_SYNC_03_both_edit_offline_the_one_that_arrives_last_is_on_both` | passing |
| SYNC-04 | 2 | `server/tests/test_push.py` | `test_SYNC_04_an_edit_after_a_delete_stays_deleted` | passing |
| SYNC-04 | 2 | `server/tests/test_push.py` | `test_SYNC_04_a_delete_after_an_edit_deletes_and_keeps_the_edit` | passing |
| SYNC-04 | 2 | `server/tests/test_push.py` | `test_SYNC_04_nothing_sent_later_brings_a_deleted_entry_back` | passing |
| SYNC-06 | 2 | `server/tests/test_push.py` | `test_SYNC_06_a_phone_clock_10_minutes_fast_changes_nothing` | passing |
| D-12 | 2 | `server/tests/test_push.py` | `test_D_12_a_beaten_version_is_listed_until_the_phone_has_fetched_past_it` | passing |
| D-12 | 2 | `server/tests/test_push.py` | `test_D_12_the_notice_goes_by_the_phone_not_its_number` | passing |
| D-04 | 2 | `server/tests/test_push.py` | `test_D_04_an_empty_server_has_no_changes` | passing |
| D-04 | 2 | `server/tests/test_push.py` | `test_D_04_changes_are_the_newest_version_of_each_record_by_rev` | passing |
| D-07 | 2 | `server/tests/test_push.py` | `test_D_07_changes_come_in_pages` | passing |
| D-07 | 2 | `server/tests/test_push.py` | `test_D_07_one_reply_holds_at_most_500_records` | passing |
| N-07 | 2 | `server/tests/test_push.py` | `test_N_07_changes_end_before_the_first_record_the_app_cannot_read` | passing |
| D-07 | 2 | `server/tests/test_push.py` | `test_D_07_the_totals_of_an_empty_server_are_zero` | passing |
| D-07 | 2 | `server/tests/test_push.py` | `test_D_07_totals_count_each_record_once_with_its_newest_rev` | passing |
| SYNC-03 | 2 | `server/tests/test_model_phones.py` | `test_SYNC_03_a_history_from_a_review_finding_ends_without_a_fault` | passing |
| SYNC-02 | 2 | `server/tests/test_model_phones.py` | `test_SYNC_02_random_histories_of_two_phones_end_without_a_fault` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_a_seen_that_no_rev_can_be_is_an_error_and_writes_nothing` | passing |
| D-04 | 2 | `server/tests/test_store.py` | `test_D_04_the_highest_seen_allowed_still_lets_later_versions_be_added` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_a_database_with_an_index_row_missing_is_refused` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_a_database_whose_index_disagrees_with_its_table_is_refused` | passing |
| D-08 | 2 | `server/tests/test_store.py` | `test_D_08_a_file_that_is_no_sound_database_is_refused_and_not_touched` | passing |
| N-07 | 2 | `server/tests/test_store.py` | `test_N_07_another_programs_database_is_refused_and_not_touched` | passing |
| N-07 | 2 | `server/tests/test_store.py` | `test_N_07_a_broken_copy_from_an_earlier_start_does_not_block_the_next` | passing |
| N-07 | 2 | `server/tests/test_store.py` | `test_N_07_the_copy_gets_its_name_only_when_it_is_complete_and_on_disk` | passing |
| D-08 | 2 | `server/tests/test_check_record.py` | `test_D_08_a_location_without_its_place_id_is_refused` | passing |
| D-05 | 2 | `server/tests/test_check_record.py` | `test_D_05_a_setting_with_a_deleted_field_is_refused` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_a_base_or_seq_that_is_no_whole_number_refuses_that_item_only` | passing |
| D-08 | 2 | `server/tests/test_push.py` | `test_D_08_a_base_or_seq_at_either_end_is_stored` | passing |

## #238 Server API: `api.py` and `cli.py` (Phase 2 piece 4)

pytest, from `server/`, as for #232. All pass, with `--long` too. Coverage, measured once with coverage.py outside the repo: `api.py` 99% and `cli.py` 98% of lines and branches. Tried once by hand on a PC, with made-up data on 127.0.0.1: the built app opens and works with the server stopped, and a script pairs, syncs one entry and gets it back. Not covered here: everything on the Pi (the socket unit, the start command, `tailscale serve`, backup and restore; pieces 7 and 8) and the app's side (pieces 5 and 6).

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_the_first_sync_of_an_empty_server` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_a_reply_is_json_and_never_cached` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_one_call_stores_and_returns_what_was_sent` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_results_are_in_the_order_of_push_with_a_setting_named_by_its_key` | passing |
| SYNC-02 | 2 | `server/tests/test_api_sync.py` | `test_SYNC_02_the_other_phone_gets_the_records` | passing |
| F-09 | 2 | `server/tests/test_api_sync.py` | `test_F_09_a_record_keeps_who_logged_it_even_when_another_phone_sends_it` | passing |
| D-10 | 2 | `server/tests/test_api_sync.py` | `test_D_10_a_night_across_the_spring_clock_change_reaches_the_other_phone` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_unknown_fields_of_a_request_and_of_an_item_are_ignored` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_unknown_fields_of_a_record_are_stored_and_returned` | passing |
| D-07 | 2 | `server/tests/test_api_sync.py` | `test_D_07_an_accepted_request_notes_the_app_version_and_the_time` | passing |
| N-07 | 2 | `server/tests/test_api_sync.py` | `test_N_07_a_newer_data_version_gets_server_older_and_stores_nothing` | passing |
| N-07 | 2 | `server/tests/test_api_sync.py` | `test_N_07_a_newer_protocol_gets_server_older` | passing |
| N-07 | 2 | `server/tests/test_api_sync.py` | `test_N_07_an_older_protocol_gets_app_older_and_stores_nothing` | passing |
| N-07 | 2 | `server/tests/test_api_sync.py` | `test_N_07_an_older_app_is_taken_but_told_to_update_at_a_record_it_cannot_read` | passing |
| SYNC-11 | 2 | `server/tests/test_api_sync.py` | `test_SYNC_11_a_server_that_lost_changes_says_so_and_looks_at_nothing` | passing |
| SYNC-11 | 2 | `server/tests/test_api_sync.py` | `test_SYNC_11_lost_changes_saves_the_request_id_and_raises_the_rev_counter` | passing |
| D-04 | 2 | `server/tests/test_api_sync.py` | `test_D_04_another_database_gets_other_server_and_stores_nothing` | passing |
| SYNC-15 | 2 | `server/tests/test_api_sync.py` | `test_SYNC_15_a_request_without_the_last_accepted_id_gets_new_number` | passing |
| SYNC-15 | 2 | `server/tests/test_api_sync.py` | `test_SYNC_15_the_same_changes_under_a_new_phone_number_are_taken` | passing |
| D-04 | 2 | `server/tests/test_api_sync.py` | `test_D_04_the_phone_number_of_another_phone_gets_new_number` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_a_body_that_is_no_request_is_bad_request` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_every_field_of_the_request_must_be_there` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_every_field_of_an_item_must_be_there` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_a_field_of_the_wrong_shape_is_bad_request` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_an_unknown_table_is_bad_request` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_the_same_record_twice_in_one_request_is_bad_request` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_an_offer_without_a_base_is_bad_request` | passing |
| SYNC-11 | 2 | `server/tests/test_api_sync.py` | `test_SYNC_11_an_offer_with_a_base_is_taken` | passing |
| D-08 | 2 | `server/tests/test_api_sync.py` | `test_D_08_a_bad_record_is_refused_by_itself_with_status_200` | passing |
| D-08 | 2 | `server/tests/test_api_sync.py` | `test_D_08_a_record_over_16000_bytes_is_refused_as_too_big` | passing |
| D-08 | 2 | `server/tests/test_api_sync.py` | `test_D_08_a_full_server_refuses_with_full_and_status_200` | passing |
| D-08 | 2 | `server/tests/test_api_sync.py` | `test_D_08_a_bad_base_or_seq_refuses_that_item_only` | passing |
| D-08 | 2 | `server/tests/test_api_sync.py` | `test_D_08_the_largest_base_and_seq_are_taken` | passing |
| D-04 | 2 | `server/tests/test_api_sync.py` | `test_D_04_the_checks_run_in_the_order_of_the_design` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_200_records_are_taken` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_201_records_are_bad_request` | passing |
| D-04 | 2 | `server/tests/test_api_sync.py` | `test_D_04_1_to_500_request_ids` | passing |
| P-09 | 2 | `server/tests/test_api_sync.py` | `test_P_09_an_app_version_that_matches_the_pattern_is_taken` | passing |
| P-09 | 2 | `server/tests/test_api_sync.py` | `test_P_09_an_odd_app_version_is_bad_request` | passing |
| D-04 | 2 | `server/tests/test_api_sync.py` | `test_D_04_the_largest_since_is_taken_and_comes_back` | passing |
| D-04 | 2 | `server/tests/test_api_sync.py` | `test_D_04_a_seen_far_ahead_of_the_server_clock_is_bad_request_and_writes_nothing` | passing |
| D-04 | 2 | `server/tests/test_api_sync.py` | `test_D_04_a_seen_up_to_a_day_ahead_of_the_server_clock_is_taken` | passing |
| D-04 | 2 | `server/tests/test_api_sync.py` | `test_D_04_a_rev_the_server_gave_out_is_taken_after_its_clock_was_set_back` | passing |
| D-08 | 2 | `server/tests/test_api_sync.py` | `test_D_08_a_request_that_fails_at_the_end_keeps_nothing` | passing |
| SYNC-07 | 2 | `server/tests/test_api_sync.py` | `test_SYNC_07_the_same_request_again_adds_nothing` | passing |
| SYNC-07 | 2 | `server/tests/test_api_sync.py` | `test_SYNC_07_the_repeat_with_a_new_request_id_adds_nothing` | passing |
| SYNC-07 | 2 | `server/tests/test_api_sync.py` | `test_SYNC_07_a_request_that_arrives_late_changes_nothing` | passing |
| D-07 | 2 | `server/tests/test_api_sync.py` | `test_D_07_600_records_come_in_two_pages` | passing |
| D-07 | 2 | `server/tests/test_api_sync.py` | `test_D_07_nothing_newer_leaves_since_as_sent` | passing |
| D-07 | 2 | `server/tests/test_api_sync.py` | `test_D_07_without_pull_no_records_come_and_since_stays` | passing |
| SYNC-03 | 2 | `server/tests/test_api_sync.py` | `test_SYNC_03_a_replaced_version_is_listed_until_since_has_passed_it` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_sync_is_a_post` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_code_gives_a_token_the_device_id_and_the_server_id` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_every_phone_gets_its_own_token` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_every_code_is_new` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_code_works_once` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_code_is_valid_for_15_minutes` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_only_the_newest_code_of_a_name_works` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_code_still_works_after_4_wrong_tries` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_after_5_wrong_tries_every_open_code_is_void` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_code_made_after_the_wrong_tries_works` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_wrong_tries_leave_a_connected_phone_connected` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_an_odd_pair_request_connects_nothing` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_the_old_token_works_until_the_new_code_is_used` | passing |
| F-09 | 2 | `server/tests/test_api_pair.py` | `test_F_09_a_reinstalled_phone_gets_its_old_device_id_back` | passing |
| F-09 | 2 | `server/tests/test_api_pair.py` | `test_F_09_a_device_id_held_by_another_phone_is_refused` | passing |
| F-09 | 2 | `server/tests/test_api_pair.py` | `test_F_09_the_device_id_of_a_revoked_phone_is_free` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_missing_or_unknown_token_gets_401_and_stores_nothing` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_token_without_the_word_bearer_is_refused` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_revoked_phone_gets_401_and_the_other_stays` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_revoking_also_voids_an_open_code` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_revoked_phone_connects_again_with_a_new_code_and_token` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_the_database_holds_only_the_hash_of_a_token` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_the_database_never_holds_a_code` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_tokens_are_compared_in_constant_time` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_codes_are_compared_in_constant_time` | passing |
| N-05 | 2 | `server/tests/test_api_limits.py` | `test_N_05_a_body_of_exactly_1_MB_is_taken` | passing |
| N-05 | 2 | `server/tests/test_api_limits.py` | `test_N_05_one_byte_more_is_too_big_and_stores_nothing` | passing |
| N-05 | 2 | `server/tests/test_api_limits.py` | `test_N_05_a_huge_sync_body_is_cut_off_without_being_read_to_the_end` | passing |
| N-05 | 2 | `server/tests/test_api_limits.py` | `test_N_05_a_huge_pair_body_is_cut_off_too` | passing |
| P-05 | 2 | `server/tests/test_api_limits.py` | `test_P_05_without_a_token_no_body_is_read` | passing |
| N-05 | 2 | `server/tests/test_api_limits.py` | `test_N_05_the_size_is_checked_before_the_shape` | passing |
| SYNC-07 | 2 | `server/tests/test_api_limits.py` | `test_SYNC_07_a_connection_that_drops_midway_stores_nothing` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_no_error_reply_repeats_what_was_sent` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_no_log_holds_what_was_sent_or_a_token` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_no_log_holds_a_setup_code` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_a_code_sent_with_a_bad_request_is_not_repeated` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_half_a_character_in_a_record_is_refused_without_an_error` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_a_sync_writes_one_line_with_the_allowed_fields` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_every_other_request_writes_one_line_too` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_a_refused_request_writes_its_code` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_a_crash_logs_type_and_line_only` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_uvicorn_writes_no_log_of_its_own` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_the_server_lines_are_written_once_it_is_served` | passing |
| P-04 | 2 | `server/tests/test_api_privacy.py` | `test_P_04_the_server_listens_on_this_machine_only` | passing |
| N-06 | 2 | `server/tests/test_api_privacy.py` | `test_N_06_the_server_can_use_the_socket_that_systemd_holds` | passing |
| P-01 | 2 | `server/tests/test_api_privacy.py` | `test_P_01_nothing_is_measured_for_telemetry` | passing |
| P-01 | 2 | `server/tests/test_api_privacy.py` | `test_P_01_settings_in_the_environment_switch_no_telemetry_on` | passing |
| P-01 | 2 | `server/tests/test_api_files.py` | `test_P_01_the_root_redirects_to_the_app` | passing |
| P-01 | 2 | `server/tests/test_api_files.py` | `test_P_01_the_app_path_serves_the_index` | passing |
| P-01 | 2 | `server/tests/test_api_files.py` | `test_P_01_each_file_is_served_with_its_content_type` | passing |
| P-01 | 2 | `server/tests/test_api_files.py` | `test_P_01_what_is_not_a_file_of_the_app_is_not_found` | passing |
| P-05 | 2 | `server/tests/test_api_files.py` | `test_P_05_no_path_leads_outside_the_app_folder` | passing |
| P-09 | 2 | `server/tests/test_api_files.py` | `test_P_09_every_reply_has_the_security_headers` | passing |
| D-02 | 2 | `server/tests/test_api_files.py` | `test_D_02_nothing_under_api_is_cached` | passing |
| N-07 | 2 | `server/tests/test_api_files.py` | `test_N_07_the_service_worker_is_not_cached_for_long` | passing |
| P-01 | 2 | `server/tests/test_api_files.py` | `test_P_01_there_are_no_docs_pages` | passing |
| P-01 | 2 | `server/tests/test_api_files.py` | `test_P_01_no_other_origin_is_allowed_in` | passing |
| N-06 | 2 | `server/tests/test_api_files.py` | `test_N_06_health_says_ok_and_nothing_else_without_a_token` | passing |
| D-08 | 2 | `server/tests/test_api_files.py` | `test_D_08_without_a_database_the_api_answers_503_and_makes_none` | passing |
| D-08 | 2 | `server/tests/test_api_files.py` | `test_D_08_a_damaged_database_gets_503_and_is_left_as_it_is` | passing |
| D-08 | 2 | `server/tests/test_api_files.py` | `test_D_08_another_programs_database_gets_503` | passing |
| D-08 | 2 | `server/tests/test_api_files.py` | `test_D_08_a_database_another_program_holds_gets_503` | passing |
| P-05 | 2 | `server/tests/test_cli_phones.py` | `test_P_05_add_on_a_new_database_makes_it_and_prints_one_code` | passing |
| P-05 | 2 | `server/tests/test_cli_phones.py` | `test_P_05_list_names_only_the_phones_that_were_added` | passing |
| P-05 | 2 | `server/tests/test_cli_phones.py` | `test_P_05_list_shows_the_names` | passing |
| P-05 | 2 | `server/tests/test_cli_phones.py` | `test_P_05_list_shows_no_token_code_or_hash` | passing |
| P-05 | 2 | `server/tests/test_cli_phones.py` | `test_P_05_only_neutral_names_can_be_added` | passing |
| P-05 | 2 | `server/tests/test_cli_phones.py` | `test_P_05_revoking_a_phone_that_was_never_added_fails` | passing |
| D-04 | 2 | `server/tests/test_api_sync.py` | `test_D_04_a_seen_up_to_the_rev_counter_is_taken_when_the_clock_once_ran_ahead` | passing |
| D-08 | 2 | `server/tests/test_api_sync.py` | `test_D_08_a_value_nested_too_deeply_to_send_back_is_never_stored` | passing |
| D-08 | 2 | `server/tests/test_api_files.py` | `test_D_08_a_database_found_damaged_in_a_request_gets_503_and_is_checked_again` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_device_in_use_leaves_the_code_valid_but_counts_as_a_try` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_after_5_times_device_in_use_the_code_is_void` | passing |
| F-09 | 2 | `server/tests/test_api_pair.py` | `test_F_09_a_revoked_phone_loses_a_device_id_that_another_took_over` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_code_typed_in_small_letters_works` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_code_has_no_characters_that_look_alike` | passing |
| P-05 | 2 | `server/tests/test_cli_phones.py` | `test_P_05_list_shows_the_last_sync` | passing |
| D-08 | 2 | `server/tests/test_cli_phones.py` | `test_D_08_only_add_makes_a_database` | passing |
| D-08 | 2 | `server/tests/test_cli_phones.py` | `test_D_08_a_damaged_database_is_reported_and_left_as_it_is` | passing |
| D-08 | 2 | `server/tests/test_cli_phones.py` | `test_D_08_a_place_that_cannot_be_written_is_reported_without_a_traceback` | passing |

### Review findings on the API (#238)

A failing test first for each fix. The tests for mutations that had survived passed at once; each was seen to fail with its mutation in place. `test_D_04_a_seen_up_to_the_rev_counter_is_taken_when_the_clock_once_ran_ahead` replaces the test of the margin on the last rev, which the PM dropped. Memory, the 200 kB header and two phones loading the app's files were checked by a script outside the repo against a real server on 127.0.0.1.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-08 | 2 | `server/tests/test_api_files.py` | `test_D_08_an_empty_file_gets_503_and_stays_empty` | passing |
| D-08 | 2 | `server/tests/test_api_files.py` | `test_D_08_a_database_emptied_while_it_is_open_gets_503` | passing |
| D-08 | 2 | `server/tests/test_api_files.py` | `test_D_08_a_database_without_tables_gets_503_and_is_left_as_it_is` | passing |
| D-02 | 2 | `server/tests/test_api_files.py` | `test_D_02_a_post_to_an_unknown_call_is_not_found` | passing |
| D-02 | 2 | `server/tests/test_api_files.py` | `test_D_02_a_known_call_with_the_wrong_method_is_405` | passing |
| P-05 | 2 | `server/tests/test_api_limits.py` | `test_P_05_a_pair_body_of_1000_bytes_is_taken` | passing |
| P-05 | 2 | `server/tests/test_api_limits.py` | `test_P_05_a_pair_body_of_1001_bytes_is_too_big` | passing |
| P-05 | 2 | `server/tests/test_api_limits.py` | `test_P_05_a_body_that_stops_arriving_is_given_up_and_the_connection_closed` | passing |
| P-05 | 2 | `server/tests/test_api_limits.py` | `test_P_05_a_refused_body_does_not_keep_its_connection` | passing |
| P-05 | 2 | `server/tests/test_api_limits.py` | `test_P_05_a_body_that_fails_is_not_kept_in_memory` | passing |
| N-07 | 2 | `server/tests/test_api_pair.py` | `test_N_07_another_protocol_of_pair_in_a_new_shape_is_named` | passing |
| P-05 | 2 | `server/tests/test_api_pair.py` | `test_P_05_a_new_code_starts_with_no_wrong_tries` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_asyncio_prints_no_traceback_of_its_own` | passing |
| P-05 | 2 | `server/tests/test_api_privacy.py` | `test_P_05_the_server_takes_only_a_few_requests_at_once` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_a_bad_request_with_a_good_token_is_logged_with_the_phones_name` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_each_phone_is_logged_and_recorded_under_its_own_name` | passing |
| P-09 | 2 | `server/tests/test_applog.py` | `test_P_09_lines_name_their_level_and_caller` | passing |
| P-09 | 2 | `server/tests/test_applog.py` | `test_P_09_silent_until_started_and_after_stop` | passing |
| P-09 | 2 | `server/tests/test_applog.py` | `test_P_09_starting_again_doubles_no_line` | passing |
| P-09 | 2 | `server/tests/test_applog.py` | `test_P_09_nothing_is_written_to_a_file` | passing |
| P-09 | 2 | `server/tests/test_applog.py` | `test_P_09_other_programs_logs_are_silenced` | passing |
| P-09 | 2 | `server/tests/test_applog.py` | `test_P_09_where_gives_the_type_and_our_place_but_no_message` | passing |
| P-09 | 2 | `server/tests/test_applog.py` | `test_P_09_where_names_only_the_type_of_an_error_from_elsewhere` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_the_line_on_screen_has_the_time_the_level_and_the_caller` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_a_call_is_named_by_a_fixed_word_and_never_by_its_path` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_a_refusal_is_a_warning` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_an_unusable_database_is_an_error_without_a_place` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_a_phones_name_cannot_add_a_line_or_a_field` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_a_connected_phone_is_logged_by_its_name_only` | passing |
| P-09 | 2 | `server/tests/test_api_privacy.py` | `test_P_09_a_connected_phones_name_cannot_add_a_line_or_a_field` | passing |
| P-07 | 2 | `server/tests/test_api_privacy.py` | `test_P_07_closing_for_a_restore_and_opening_again_are_logged_once` | passing |
| P-09, P-06 | 2 | `server/tests/test_cli_log.py` | `test_P_09_P_06_a_backup_logs_its_steps_and_nothing_of_the_data` | passing |
| P-09, BKP-03 | 2 | `server/tests/test_cli_log.py` | `test_P_09_BKP_03_without_the_drive_the_log_warns_and_names_the_card_copy` | passing |
| P-09, P-07 | 2 | `server/tests/test_cli_log.py` | `test_P_09_P_07_a_restore_and_its_trial_log_their_steps` | passing |
| P-09, P-07 | 2 | `server/tests/test_cli_log.py` | `test_P_09_P_07_a_restore_over_a_damaged_database_warns` | passing |
| P-09 | 2 | `server/tests/test_cli_log.py` | `test_P_09_a_command_that_works_logs_no_failure_and_no_data` | passing |
| P-09 | 2 | `server/tests/test_cli_log.py` | `test_P_09_a_command_that_fails_logs_one_line_without_the_message` | passing |
| P-09, D-08 | 2 | `server/tests/test_cli_log.py` | `test_P_09_D_08_a_damaged_file_is_warned_of` | passing |
| P-09, N-07 | 2 | `server/tests/test_cli_log.py` | `test_P_09_N_07_table_steps_and_the_copy_before_one_are_logged` | passing |
| P-09, N-06 | 2 | `server/tests/test_cli_log.py` | `test_P_09_N_06_a_deploy_logs_its_steps` | passing |
| P-09 | 2 | `server/tests/test_cli_log.py` | `test_P_09_the_serve_command_logs_its_start_and_nothing_of_the_data` | passing |
| P-09 | 2 | `server/tests/test_cli_log.py` | `test_P_09_a_full_database_is_warned_of_once_for_all_that_was_sent` | passing |
| P-06 | 2 | `server/tests/test_cli_log.py` | `test_P_06_a_closed_stderr_stops_no_backup` | passing |
| P-06, P-07 | 2 | `server/tests/test_cli_log.py` | `test_P_06_P_07_a_broken_pipe_for_the_log_stops_nothing` | passing |
| N-07 | 2 | `server/tests/test_api_sync.py` | `test_N_07_another_protocol_in_a_new_shape_is_named` | passing |
| D-02 | 2 | `server/tests/test_api_sync.py` | `test_D_02_repeating_seen_cannot_move_the_rev_counter_past_a_day_ahead` | passing |
| P-05 | 2 | `server/tests/test_cli_phones.py` | `test_P_05_list_shows_that_a_phone_is_revoked_until_it_connects_again` | passing |

## #242 Sync in the app, without screens (Phase 2 piece 5, step a)

Vitest. Code: `src/sync/`, `src/repo/sync.ts`, `src/home.ts`, `vite.home.config.ts`. Written before the code. The server's replies are written by hand in each test, except in `real-server.test.ts`, which runs one round against the real server and is skipped without a Python that has the server's packages (so CI skips it). No SYNC, TZ or BKP case is passed by these rows alone; the simulation and the sync cases (step b) are in the next section. Guard rows passed before the code and must stay so.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 %s: rev is set, the row is sent, content and localSeq stay | passing |
| D-05 | 2 | `tests/unit/repo/sync-results.test.ts` | D-05 %s with a record (the entry was deleted): the row is replaced, localSeq + 1 | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 %s: the row is replaced by the record, rev set, sent, localSeq + 1 | passing |
| D-12 | 2 | `tests/unit/repo/sync-results.test.ts` | D-12 %s: the version that was not taken goes on the list | passing |
| D-07 | 2 | `tests/unit/repo/sync-results.test.ts` | D-07 refused: the row is left as it is, unsent, and the refusal is reported | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 a place is marked sent like an entry | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 a setting is found by its key, and a merged value replaces it | passing |
| D-07 | 2 | `tests/unit/repo/sync-results.test.ts` | D-07 %s: rev rises on the unsent row; the edit stays and is still unsent | passing |
| D-07 | 2 | `tests/unit/repo/sync-results.test.ts` | D-07 the next request sends the edit, based on the rev of the first answer | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 stored with rev %s, not higher than the row rev: rev is left | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 a row that never had a rev takes the first one | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 a row that is no longer unsent (another tab settled it) keeps its rev | passing |
| D-05 | 2 | `tests/unit/repo/sync-results.test.ts` | D-05 stored with a deleted record: the edit is not replaced; rev rises and the edit goes next | passing |
| D-07 | 2 | `tests/unit/repo/sync-results.test.ts` | D-07 %s: nothing changes, the next round settles it | passing |
| D-07 | 2 | `tests/unit/repo/sync-results.test.ts` | D-07 refused: nothing changes | passing |
| D-05 | 2 | `tests/unit/repo/sync-results.test.ts` | D-05 an entry deleted while it was being sent stays deleted and unsent | passing |
| F-04 | 2 | `tests/unit/repo/sync-results.test.ts` | F-04 a timer stopped while its start was being sent stays stopped and is sent | passing |
| D-07 | 2 | `tests/unit/repo/sync-results.test.ts` | D-07 changes while sending do not stop the other rows of the same reply from being marked sent | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 localSeq lower than the result seq: it becomes seq + 1 | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 localSeq equal to the result seq on a row changed meanwhile: it becomes seq + 1 | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 localSeq equal to the result seq on an unchanged row stays | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 a replaced row whose new localSeq is still lower than the result seq gets seq + 1 | passing |
| F-21 | 2 | `tests/unit/repo/sync-results.test.ts` | F-21 it stays when product, name and dose are unchanged | passing |
| F-21 | 2 | `tests/unit/repo/sync-results.test.ts` | F-21 it goes when the %s changed | passing |
| F-21 | 2 | `tests/unit/repo/sync-results.test.ts` | F-21 a record that claims it does not bring it | passing |
| D-12 | 2 | `tests/unit/repo/sync-results.test.ts` | D-12 each beaten version goes on the list, also when nothing was sent | passing |
| D-12 | 2 | `tests/unit/repo/sync-results.test.ts` | D-12 a beaten version of a place or a setting is not listed | passing |
| SYNC-07 | 2 | `tests/unit/repo/sync-results.test.ts` | SYNC-07 a lost reply: the next request repeats the same item with the same base and seq | passing |
| SYNC-07 | 2 | `tests/unit/repo/sync-results.test.ts` | SYNC-07 the same reply applied twice changes nothing the second time | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 a late reply to an older request does not undo a newer one: rows, since, seen and the id list | passing |
| SYNC-07 | 2 | `tests/unit/repo/sync-results.test.ts` | SYNC-07 a reply that arrives after the phone was connected again is thrown away whole | passing |
| SYNC-07 | 2 | `tests/unit/repo/sync-results.test.ts` | SYNC-07 the app closed after sending: the reply of the same request can still be applied after the restart | passing |
| D-10 | 2 | `tests/unit/repo/sync-results.test.ts` | D-10 the stored times are taken as they are: no time of this phone enters a synced record | passing |
| D-04 | 2 | `tests/unit/repo/sync-records.test.ts` | D-04 none here: added, sent, localSeq 1, with the rev of the reply | passing |
| D-05 | 2 | `tests/unit/repo/sync-records.test.ts` | D-05 none here and deleted: stored as a tombstone | passing |
| D-07 | 2 | `tests/unit/repo/sync-records.test.ts` | D-07 a damaged row is replaced | passing |
| D-05 | 2 | `tests/unit/repo/sync-records.test.ts` | D-05 a damaged row that was deleted stays deleted, and that is unsent | passing |
| D-07 | 2 | `tests/unit/repo/sync-records.test.ts` | D-07 a damaged row with an unsent change is replaced and listed as repaired | passing |
| D-11 | 2 | `tests/unit/repo/sync-records.test.ts` | D-11 an untouched Home is replaced although it is marked unsent: sent, localSeq + 1 | passing |
| D-11, SYNC-16 | 2 | `tests/unit/repo/sync-records.test.ts` | D-11 SYNC-16 an untouched home time zone takes the one chosen on the other phone | passing |
| D-11 | 2 | `tests/unit/repo/sync-records.test.ts` | D-11 a home time zone chosen here is not an untouched default: it is skipped and sent | passing |
| D-07 | 2 | `tests/unit/repo/sync-records.test.ts` | D-07 an unsent change is skipped, also by a higher rev | passing |
| D-04 | 2 | `tests/unit/repo/sync-records.test.ts` | D-04 rev %s is the same as or older than the row: skipped | passing |
| D-04 | 2 | `tests/unit/repo/sync-records.test.ts` | D-04 an equal record with a higher rev: only rev is set, localSeq stays | passing |
| D-04 | 2 | `tests/unit/repo/sync-records.test.ts` | D-04 any other record replaces the row and raises localSeq | passing |
| D-04, SYNC-06 | 2 | `tests/unit/repo/sync-records.test.ts` | D-04 SYNC-06 the order comes from rev alone: an older updatedAt with a higher rev replaces the row | passing |
| D-07 | 2 | `tests/unit/repo/sync-records.test.ts` | D-07 a stored localSeq that is not a whole number restarts at 1 when the row is replaced | passing |
| SYNC-02 | 2 | `tests/unit/repo/sync-records.test.ts` | SYNC-02 the same record fetched in two rounds is one row | passing |
| D-05 | 2 | `tests/unit/repo/sync-records.test.ts` | D-05 records are ignored when the request did not pull | passing |
| F-21 | 2 | `tests/unit/repo/sync-records.test.ts` | F-21 a fetched medicine entry never arrives with a confirmed dose | passing |
| D-04 | 2 | `tests/unit/repo/sync-records.test.ts` | D-04 since takes the reply value and seen the highest rev of the records | passing |
| D-04 | 2 | `tests/unit/repo/sync-records.test.ts` | D-04 seen also takes the rev of a result, and since does not | passing |
| D-04 | 2 | `tests/unit/repo/sync-records.test.ts` | D-04 seen never goes down | passing |
| D-04 | 2 | `tests/unit/repo/sync-records.test.ts` | D-04 the next request asks from the new since and names the highest rev seen | passing |
| D-07 | 2 | `tests/unit/repo/sync-records.test.ts` | D-07 its own rev, dirty, localSeq and dose confirmation are dropped: only the reply rev counts | passing |
| D-07 | 2 | `tests/unit/repo/sync-records.test.ts` | D-07 replacing a row: localSeq is the row number plus 1, not the record value | passing |
| D-07 | 2 | `tests/unit/repo/sync-records.test.ts` | D-07 the same holds for a record that comes back in a result | passing |
| D-05 | 2 | `tests/unit/repo/sync-records.test.ts` | D-05 the Timeline lists it as a record that cannot be read | passing |
| D-07 | 2 | `tests/unit/repo/sync-records.test.ts` | D-07 it is never sent and is counted as damaged | passing |
| D-07 | 2 | `tests/unit/repo/sync-records.test.ts` | D-07 a damaged row that is marked unsent is not sent either | passing |
| N-07, D-07 | 2 | `tests/unit/repo/sync-records.test.ts` | N-07 D-07 it survives a data upgrade: still there, same content, still sent, same rev and localSeq | passing |
| N-07 | 2 | `tests/unit/repo/sync-records.test.ts` | N-07 a version %s record is migrated on arrival | passing |
| N-07 | 2 | `tests/unit/repo/sync-records.test.ts` | N-07 an older record equal to the row after migration only sets rev | passing |
| N-07 | 2 | `tests/unit/repo/sync-records.test.ts` | N-07 a newer record is not stored, and since does not pass it | passing |
| N-07 | 2 | `tests/unit/repo/sync-records.test.ts` | N-07 a newer record in a result is not applied: the row stays unsent and the version not taken is listed | passing |
| N-07 | 2 | `tests/unit/repo/sync-records.test.ts` | N-07 stop update-app: what came before it is applied and the reply says stop | passing |
| D-02, P-01 | 2 | `tests/unit/repo/sync-request.test.ts` | D-02 P-01 prepare gives no request and writes nothing | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 the frame: protocol 1, data version 4, app version, server, phone number, since, seen, pull | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 an item: the table, the row rev as base, localSeq as seq, the record without rev, dirty, localSeq | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 a new record has base null, and a deletion is sent like any change | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 a sent row is not sent again | passing |
| D-02 | 2 | `tests/unit/repo/sync-request.test.ts` | D-02 settings go first, then places, then entries | passing |
| D-11 | 2 | `tests/unit/repo/sync-request.test.ts` | D-11 untouched defaults are not sent and do not count as waiting | passing |
| D-11 | 2 | `tests/unit/repo/sync-request.test.ts` | D-11 a default that was changed is sent and counts | passing |
| D-07, SYNC-05 | 2 | `tests/unit/repo/sync-request.test.ts` | D-07 SYNC-05 rows logged before connecting, and before a restart, are all sent | passing |
| D-07 | 2 | `tests/unit/repo/sync-request.test.ts` | D-07 the request is read in one go: it names the localSeq it read, not a later one | passing |
| D-02 | 2 | `tests/unit/repo/sync-request.test.ts` | D-02 450 unsent entries go as 200, 200 and 50, each once | passing |
| D-02 | 2 | `tests/unit/repo/sync-request.test.ts` | D-02 a smaller limit is kept (after a 413) | passing |
| D-02 | 2 | `tests/unit/repo/sync-request.test.ts` | D-02 a byte limit is kept, counted as UTF-8 | passing |
| D-07 | 2 | `tests/unit/repo/sync-request.test.ts` | D-07 a skipped (refused) record does not stop the others | passing |
| D-12 | 2 | `tests/unit/repo/sync-request.test.ts` | D-12 a pair record goes in one request with the unsent entry it names | passing |
| D-12 | 2 | `tests/unit/repo/sync-request.test.ts` | D-12 both entries of one answer go with its pair record | passing |
| D-12 | 2 | `tests/unit/repo/sync-request.test.ts` | D-12 150 pair records and their 150 entries: never over 200, never a record without its entry | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 the id is saved before the request leaves, at the end of the list | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 unanswered requests stay in the list, also over a restart | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 an applied reply drops the ids before the answered one, and keeps that one and the later | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 the answered id is no longer in the list: nothing is dropped | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 a lost-changes reply also drops the earlier ids | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 499 ids: one more is added and the phone number stays | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 500 ids: the phone takes a new number and starts the list again before the request | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 new-number: a new phone number and an empty list; rows, since, seen and offerFrom stay | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 new-number for a request made under an older number changes nothing | passing |
| P-05 | 2 | `tests/unit/repo/sync-request.test.ts` | P-05 the first connection stores token, server, a phone number, and starts from 0 | passing |
| F-09 | 2 | `tests/unit/repo/sync-request.test.ts` | F-09 a reinstalled phone takes over the device id the server has for its name | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 connecting again: new number and empty list; since, seen, offerFrom and the rows stay | passing |
| P-05 | 2 | `tests/unit/repo/sync-request.test.ts` | P-05 after %s nothing is prepared until the phone is connected again | passing |
| D-08 | 2 | `tests/unit/repo/sync-request.test.ts` | D-08 another server: nothing is stored until the parent chooses to join | passing |
| D-08 | 2 | `tests/unit/repo/sync-request.test.ts` | D-08 joining another server starts as after lost-changes, with a new number | passing |
| D-07 | 2 | `tests/unit/repo/sync-request.test.ts` | D-07 an applied reply stores when it was, by this phone clock, and the server backup time | passing |
| BKP-02 | 2 | `tests/unit/repo/sync-restore.test.ts` | BKP-02 since and seen become 0, offers start, and no row changes | passing |
| BKP-02 | 2 | `tests/unit/repo/sync-restore.test.ts` | BKP-02 what is unsent goes first, without offers in between, and with pull false | passing |
| BKP-02 | 2 | `tests/unit/repo/sync-restore.test.ts` | BKP-02 then every clean row is offered, with its rev as base: entries, deleted ones, places | passing |
| BKP-02 | 2 | `tests/unit/repo/sync-restore.test.ts` | BKP-02 damaged rows and untouched defaults are not offered | passing |
| BKP-02 | 2 | `tests/unit/repo/sync-restore.test.ts` | BKP-02 450 rows are offered once each, in three requests, then the phone pulls from 0 | passing |
| SYNC-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | SYNC-07 a lost reply to an offer: the same rows are offered again, also after a restart | passing |
| D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 something logged during the offers is sent before the next offers | passing |
| D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 an offered row edited while the offer was under way is sent as a change | passing |
| D-04 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-04 seen rises again with the results of the offers, so a second restore is noticed | passing |
| BKP-02, D-12 | 2 | `tests/unit/repo/sync-restore.test.ts` | BKP-02 D-12 an offered copy that the server does not take is replaced and listed | passing |
| BKP-02 | 2 | `tests/unit/repo/sync-restore.test.ts` | BKP-02 a second lost-changes during the offers starts them again | passing |
| D-07, SYNC-14 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 SYNC-14 equal counts and sums: no full round, and the time of the check is stored | passing |
| D-07, SYNC-14 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 SYNC-14 a count that differs starts one full round: since 0, offers, seen stays | passing |
| D-07, SYNC-14 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 SYNC-14 the same count with another sum starts a full round too | passing |
| D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 a damaged row with a rev starts a full round although the totals agree | passing |
| D-07, SYNC-14 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 SYNC-14 still different after the full round: reported, no second round, no data changed | passing |
| D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 no check while something is unsent | passing |
| D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 no check while there are more pages | passing |
| D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 the check is made once a day: %s after the last one | passing |
| D-07, BKP-02 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-07 BKP-02 it is made after the offers of a restore, although the last check was just now | passing |
| D-11 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-11 an untouched Home does not count, a fetched one does | passing |
| F-21 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-21 by a fetched record: listed with the values it had here | passing |
| F-21 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-21 by a result: an edit sent here meets a deletion | passing |
| F-21 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-21 OK takes it off the list and changes no entry | passing |
| F-21 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-21 %s is not listed | passing |
| F-21 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-21 a deletion made on this phone is not listed when it comes back from the server | passing |
| F-21, N-09 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-21 N-09 Bring back makes a live copy with a new id and its pair:back; the deletion stays | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 a version with the same values as the entry is not listed | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 a beaten version that comes again makes one notice | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 an answered beaten version is not listed again, also after a restart | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 a lost version equal to one already listed for the entry is not listed again | passing |
| D-07 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-07 the list survives a restart | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 Keep as it is changes no entry | passing |
| D-12, D-04 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 D-04 Use the other version is an ordinary edit: its values, rev kept, unsent, localSeq + 1 | passing |
| F-04 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-04 a running copy of a stopped timer is not offered | passing |
| N-09, D-05 | 2 | `tests/unit/repo/sync-notices.test.ts` | N-09 D-05 on a deleted entry the answer is Bring back, with the values of the other version | passing |
| F-21 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-21 medicine comes first | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 at most 50: the oldest goes | passing |
| F-21 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-21 when the list is full, a medicine notice is never the one that goes | passing |
| N-09 | 2 | `tests/unit/repo/sync-local.test.ts` | N-09 a sync does not empty Undo: after "stored" the last entry can still be undone | passing |
| N-09, D-05 | 2 | `tests/unit/repo/sync-local.test.ts` | N-09 D-05 Undo of a create while it is being sent: the deletion is not marked sent and goes next | passing |
| N-09, D-07 | 2 | `tests/unit/repo/sync-local.test.ts` | N-09 D-07 Undo of an edit while it is being sent: the old values stay and go next | passing |
| N-09, D-04 | 2 | `tests/unit/repo/sync-local.test.ts` | N-09 D-04 Undo is refused after a sync replaced the entry | passing |
| N-09 | 2 | `tests/unit/repo/sync-local.test.ts` | N-09 once connected, Undo of a delete makes a copy also when nothing of it was ever sent | passing |
| N-09, SYNC-04 | 2 | `tests/unit/repo/sync-local.test.ts` | N-09 SYNC-04 once connected, Undo of a delete makes a copy, %s | passing |
| N-09, F-04 | 2 | `tests/unit/repo/sync-local.test.ts` | N-09 F-04 once connected, Undo of a delete is refused when the copy would be a second running timer | passing |
| D-09 | 2 | `tests/unit/repo/sync-local.test.ts` | D-09 an export holds unsent and sent records alike and changes no send state | passing |
| P-09 | 2 | `tests/unit/repo/sync-local.test.ts` | P-09 the token is in neither export | passing |
| D-09, P-05 | 2 | `tests/unit/repo/sync-local.test.ts` | D-09 P-05 an import leaves the sync state as it is | passing |
| D-09, D-05 | 2 | `tests/unit/repo/sync-local.test.ts` | D-09 D-05 a deletion imported while the entry is being sent is not lost | passing |
| D-09 | 2 | `tests/unit/repo/sync-local.test.ts` | D-09 records imported while a request is under way are not marked sent by its reply | passing |
| D-09, D-04 | 2 | `tests/unit/repo/sync-local.test.ts` | D-09 D-04 an import skips a damaged row that has a rev and starts a full round | passing |
| D-09 | 2 | `tests/unit/repo/sync-local.test.ts` | D-09 an import repairs a damaged row without a rev from the file | passing |
| F-04 | 2 | `tests/unit/repo/sync-local.test.ts` | F-04 the other phone timer runs here, with whose it is | passing |
| F-04 | 2 | `tests/unit/repo/sync-local.test.ts` | F-04 either phone can stop it, and the stop is sent based on what was fetched | passing |
| F-04 | 2 | `tests/unit/repo/sync-local.test.ts` | F-04 each started one while apart: both run, none is stopped, and no third can start | passing |
| F-04 | 2 | `tests/unit/repo/sync-local.test.ts` | F-04 both stopped it: the later arrival is shown and this phone version is listed | passing |
| TZ-02, F-04 | 2 | `tests/unit/repo/sync-local.test.ts` | TZ-02 F-04 a sleep started on Eastern on the other phone and stopped here on Central lasts 2 h | passing |
| TZ-04 | 2 | `tests/unit/repo/sync-local.test.ts` | TZ-04 a night sleep over %s is fetched with its UTC times | passing |
| D-07, SYNC-07 | 2 | `tests/unit/repo/sync-local.test.ts` | D-07 SYNC-07 applying a reply: a failure at any write leaves everything as it was | passing |
| D-07 | 2 | `tests/unit/repo/sync-local.test.ts` | D-07 an id that cannot be saved means no request | passing |
| D-07 | 2 | `tests/unit/repo/sync-local.test.ts` | D-07 an answer to a notice: a failure at any write leaves entry and list as they were | passing |
| D-07 | 2 | `tests/unit/repo/sync-local.test.ts` | D-07 connecting: a failure at any write leaves the phone as it was | passing |
| D-07 | 2 | `tests/unit/repo/sync-local.test.ts` | D-07 the other phone home zone and places arrive in the same step as its entries | passing |
| D-02, P-01 | 2 | `tests/unit/sync/engine.test.ts` | D-02 P-01 opening, coming back, saving, leaving, waiting and syncing send nothing | passing |
| D-02, SYNC-01 | 2 | `tests/unit/sync/engine.test.ts` | D-02 SYNC-01 when the app is usable after opening | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 when the app comes back to the front or online | passing |
| D-02, SYNC-01 | 2 | `tests/unit/sync/engine.test.ts` | D-02 SYNC-01 one second after a saved change, not sooner | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 several saves within a second make one request | passing |
| D-02, SYNC-01 | 2 | `tests/unit/sync/engine.test.ts` | D-02 SYNC-01 every 2 minutes while on screen | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 after failures: 5 s, 15 s, 60 s, then every 2 minutes | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 a success starts the delays again at 5 s | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 stop cancels every timer | passing |
| D-07, SYNC-07 | 2 | `tests/unit/sync/engine.test.ts` | D-07 SYNC-07 a change saved while a request is under way follows it without another trigger | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 it is sent at once with keepalive | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 also while another request is under way | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 the keepalive body stays within 60,000 bytes | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 nothing unsent: nothing is sent, and the 2 minute timer stops | passing |
| D-07, SYNC-07 | 2 | `tests/unit/sync/engine.test.ts` | D-07 SYNC-07 its reply is lost: the next start sends the same again, and nothing is lost | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 more pages are fetched at once, from the last rev | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 450 unsent entries are all sent in one go | passing |
| D-07 | 2 | `tests/unit/sync/engine.test.ts` | D-07 %s: the status says so, rows and the id list are kept, nothing is resent at once | passing |
| D-07 | 2 | `tests/unit/sync/engine.test.ts` | D-07 a success clears the problem and keeps the time of the last one until then | passing |
| D-07 | 2 | `tests/unit/sync/engine.test.ts` | D-07 %s: it tries again later and the entry then arrives | passing |
| P-05 | 2 | `tests/unit/sync/engine.test.ts` | P-05 %s stops everything, also after a restart | passing |
| N-07 | 2 | `tests/unit/sync/engine.test.ts` | N-07 app-older looks for the app update | passing |
| N-07 | 2 | `tests/unit/sync/engine.test.ts` | N-07 stop update-app: what was sent is taken, it stops, says so and looks for the update | passing |
| D-04 | 2 | `tests/unit/sync/engine.test.ts` | D-04 409 new-number: a new phone number, and the unsent rows are sent again at once | passing |
| BKP-02 | 2 | `tests/unit/sync/engine.test.ts` | BKP-02 stop lost-changes: it goes on at once with offers, without pulling first | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 413 halves the batch until it is taken, and everything arrives | passing |
| D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-02 413 for a single record ends the round with the problem, without looping | passing |
| D-07 | 2 | `tests/unit/sync/engine.test.ts` | D-07 a refused record does not stop the others, and is named in the status | passing |
| D-07 | 2 | `tests/unit/sync/engine.test.ts` | D-07 a refused record is not sent again until the next start | passing |
| D-07 | 2 | `tests/unit/sync/engine.test.ts` | D-07 an id that cannot be saved: nothing is sent, and it does not fail loudly | passing |
| D-07, SYNC-07 | 2 | `tests/unit/sync/engine.test.ts` | D-07 SYNC-07 a reply that cannot be stored leaves the rows unsent; the next round repeats them | passing |
| D-04, SYNC-06 | 2 | `tests/unit/sync/engine.test.ts` | D-04 SYNC-06 a clock %s | passing |
| D-06 | 2 | `tests/unit/sync/engine.test.ts` | D-06 the last backup | passing |
| D-07 | 2 | `tests/unit/sync/engine.test.ts` | D-07 damaged rows are counted | passing |
| P-05 | 2 | `tests/unit/sync/engine.test.ts` | P-05 one pair call: protocol, code and device id, no token; then the phone syncs with the token | passing |
| F-09 | 2 | `tests/unit/sync/engine.test.ts` | F-09 the device id of the reply is taken over | passing |
| P-05 | 2 | `tests/unit/sync/engine.test.ts` | P-05 %s: the phone stays unconnected | passing |
| D-08 | 2 | `tests/unit/sync/engine.test.ts` | D-08 another server: nothing changes until join is chosen | passing |
| P-05 | 2 | `tests/unit/sync/engine.test.ts` | P-05 connecting again after 401 lets the phone sync again, unsent rows included | passing |
| P-09 | 2 | `tests/unit/sync/engine.test.ts` | P-09 it is in no log, status, problem or request body, whatever happens | passing |
| P-01 | 2 | `tests/unit/sync/http.test.ts` | P-01 %s is a POST to api/<call> with no host: the app server only | passing |
| P-09 | 2 | `tests/unit/sync/http.test.ts` | P-09 the token is only in the Authorization header | passing |
| P-05 | 2 | `tests/unit/sync/http.test.ts` | P-05 without a token there is no Authorization header | passing |
| D-02 | 2 | `tests/unit/sync/http.test.ts` | D-02 keepalive is passed on | passing |
| D-07 | 2 | `tests/unit/sync/http.test.ts` | D-07 the reply is its status and its JSON | passing |
| D-07 | 2 | `tests/unit/sync/http.test.ts` | D-07 a body that is not JSON gives null | passing |
| P-09 | 2 | `tests/unit/sync/http.test.ts` | P-09 a network error rejects with nothing of the request in it | passing |
| D-07 | 2 | `tests/unit/sync/http.test.ts` | D-07 it gives up after 30 s, not sooner | passing |
| D-07 | 2 | `tests/unit/sync/http.test.ts` | D-07 a good reply is taken, with fields it does not know | passing |
| BKP-02 | 2 | `tests/unit/sync/http.test.ts` | BKP-02 lost-changes comes with empty lists although something was sent | passing |
| D-07 | 2 | `tests/unit/sync/http.test.ts` | D-07 %s is refused | passing |
| P-01 | 2 | `tests/unit/build/home-build.test.ts` | P-01 no field of the wire or token header in any file, and no server call path in the page code | passing (guard) |
| P-09 | 2 | `tests/unit/build/home-build.test.ts` | P-09 only the service worker has a fetch | passing (guard) |
| D-02 | 2 | `tests/unit/build/home-build.test.ts` | D-02 the page code has %s | passing |
| D-02 | 2 | `tests/unit/build/home-build.test.ts` | D-02 the page code has its one fetch | passing |
| P-09, D-02 | 2 | `tests/unit/inspection/source-scan.test.ts` | P-09 D-02 src/sync/http.ts is where the page fetches | passing |
| D-07 | 2 | `tests/unit/inspection/source-scan.test.ts` | D-07 src/sync/ reaches storage only through src/repo/sync.ts: it imports no Dexie and no db module | passing (guard) |
| D-11 | 2 | `tests/unit/repo/sync-first-settings.test.ts` | D-11 the home time zone chosen on the other phone | passing |
| F-16, F-19, F-09, D-12 | 2 | `tests/unit/repo/sync-first-settings.test.ts` | F-16 F-19 F-09 D-12 home name, temporary place, baby, parent names and pair answers, as the import lists them | passing |
| D-09 | 2 | `tests/unit/repo/sync-first-settings.test.ts` | D-09 settings equal to this phone's, other places and entries give nothing | passing |
| D-11, D-07 | 2 | `tests/unit/repo/sync-first-settings.test.ts` | D-11 D-07 nothing is listed while pages are left; the list comes with the last one, also after a restart | passing |
| D-11 | 2 | `tests/unit/repo/sync-first-settings.test.ts` | D-11 a setting of this phone that the server does not take is listed with the server's value | passing |
| D-11 | 2 | `tests/unit/repo/sync-first-settings.test.ts` | D-11 a phone whose own settings are stored is told nothing | passing |
| D-11, D-02 | 2 | `tests/unit/repo/sync-first-settings.test.ts` | D-11 D-02 a later sync lists no setting | passing |
| D-11, D-12 | 2 | `tests/unit/repo/sync-first-settings.test.ts` | D-11 D-12 OK takes it off the list and leaves the setting | passing |
| D-08, D-11 | 2 | `tests/unit/repo/sync-first-settings.test.ts` | D-08 D-11 joining another server is a first sync with it | passing |
| D-09, D-04 | 2 | `tests/unit/repo/sync-import-rev.test.ts` | D-09 D-04 it is skipped, byte for byte, and a full round starts; the rest of the file is imported | passing |
| D-09 | 2 | `tests/unit/repo/sync-import-rev.test.ts` | D-09.110 a damaged row without a rev is still repaired from the file, and no full round starts | passing |
| F-21 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-21 more than 50 medicine notices are all kept | passing |
| F-21, D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | F-21 D-12 with 50 medicine notices a new one that is not medicine is left out | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 a new notice pushes out the oldest that is not medicine, also when that is the only one | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 the values of a newer version's record: not listed | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 a newer version's record with other values: listed | passing |
| D-07, D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-07 D-12 a record that can't be read, so nothing to compare with: listed | passing |
| D-02, SYNC-01 | 2 | `tests/unit/repo/sync-saved-hook.test.ts` | D-02 logging, editing, deleting and saving a setting | passing |
| D-02 | 2 | `tests/unit/repo/sync-saved-hook.test.ts` | D-02 the entry is stored as ever | passing |
| D-02 | 2 | `tests/unit/repo/sync-saved-hook.test.ts` | D-02 what a sync stores as sent or fetched is not one | passing |
| D-04, D-05 | 2 | `tests/unit/sync/real-server.test.ts` | D-04 D-05 log, edit on both, delete: the same records on both phones and on the server | passing |

## #242 Simulation and sync cases (Phase 2 piece 5, step b)

Vitest, `npm run sim` (CI job `sync`; skipped by `npm test` without the server's Python). Two app databases with the real repository code and the real server, started by `tests/sim/`. The simulation takes random steps from a seed, checks after every step that no unsent change is lost, revs never fall and `dirty` is right, and after a quiet end the four checks of design section 13. `npm run sim:long` runs new seeds for minutes. The faults of #245 are fixed, so the random runs leave nothing out: joining an unrelated server is one of their steps. Not covered: damaged local rows, a real browser and service worker, a phone's app upgrade, the nightly backup and restore commands (piece 7), D-12 pair answers, two requests inside the server at the same moment.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-04, D-05, D-07, D-02 | 2 | `tests/unit/sync/simulation.test.ts` | SYNC D-04 D-05 D-07 nothing is lost, silently changed or brought back | passing |
| D-04 | 2 | `tests/unit/sync/simulation.test.ts` | a seed repeats a run exactly | passing |
| D-09, F-04 | 2 | `tests/unit/sync/simulation.test.ts` | SYNC D-09 F-04 seed 267067: a phone can import the backup it made | passing |
| SYNC-08, D-04, D-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-08 D-04 D-07 a lost answer, then an edit on the other phone | passing |
| SYNC-09, D-09, D-12 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-09 D-09 D-12 first sync with a shared id that differs: the first one stays, the other is listed | passing |
| SYNC-10, F-04, D-04 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-10 F-04 D-04 one timer, started and stopped on different phones: %s | passing |
| SYNC-11, D-04, P-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-11 D-04 P-07 the server is restored from yesterday: %s | passing |
| SYNC-11, D-04, D-09 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-11 D-09 D-04 a restored copy with a new server id: nothing is lost after both phones join it | passing |
| SYNC-12, D-07, D-10, N-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-12 D-07 D-10 N-07 an old app against a new server: its entries are taken, newer records are left alone | passing |
| SYNC-13, D-09, D-05 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-13 D-09 D-05 an old backup imported on a reinstalled phone %s replaces nothing newer | passing |
| SYNC-14, D-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-14 D-07 the daily check finds a row that is missing on a phone | passing |
| SYNC-15, D-04 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-15 D-04 a phone restored to an older day, edited twice and tried offline before it syncs | passing |
| SYNC-16, D-11 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-16 D-11 a home time zone chosen on one phone reaches the other | passing |
| SYNC-17, D-04, P-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-17 D-04 P-07 the server is restored twice in a row | passing |
| SYNC-18, D-04, P-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC-18 D-04 P-07 the server is restored and a phone is connected again before it syncs | passing |
| D-09, D-04 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC D-09 D-04 FAULT joining an unrelated server: a synced entry replaces a different one without a word | passing |
| D-09, D-04 | 2 | `tests/unit/sync/sync-cases.test.ts` | SYNC D-09 D-04 FAULT joining an unrelated server: an unsent edit replaces a different entry without a word | passing |
| D-04, N-09 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-04 N-09 FAULT an Undo while the change is on its way is dropped without a word, and the change comes back | passing |
| D-04, F-04 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-04 F-04 FAULT a Stop is undone by sync when the start was still on its way: the timer runs again | passing |
| D-05, F-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-05 F-07 FAULT deleting an entry this app cannot read never reaches the other phone | passing |
| D-04, D-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-04 D-07 FAULT server restored twice: one parent's edit replaces the other's and nobody is told | passing |
| D-04, D-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-04 D-07 FAULT a new server id after the server clock ran ahead: an old copy replaces an unsent edit | passing |
| D-09, F-04 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-09 F-04 FAULT a backup made while each phone's nap timer runs cannot be imported | passing |
| D-07, D-05 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-07 D-05 FAULT a deletion that matches the server's entry: the app rejects the whole reply | passing |
| D-04, D-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-04 D-07 FAULT a reply from before a server restore arrives late and puts an old rev back | passing |
| D-09, F-04 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-09 F-04 a phone with its own running nap imports a backup with another phone's: both run, each can be stopped | passing |
| D-04, D-07 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-04 D-07 a lower rev in a reply that is not late is taken: a new server after a clock that ran ahead | passing |
| D-05, D-04 | 2 | `tests/unit/sync/sync-cases.test.ts` | D-05 D-04 deleting a row that is damaged on this phone only: the server deletes its own version and keeps the values | passing |
| D-07, D-05 | 2 | `tests/unit/sync/engine.test.ts` | D-07 D-05 is read for a deletion, and refused for a record that was not one or for `kept` | passing |
| D-09, F-04 | 2 | `tests/unit/io/import-check.test.ts` | D-09.20 D-09 F-04 two running sleeps that two phones started are accepted (ADR 0076) | passing |
| D-09, F-04 | 2 | `tests/unit/io/merge.test.ts` | D-09.25 F-04 this phone runs sleep A, the file has another phone's running sleep B: B comes in beside it (ADR 0076) | passing |
| F-04, N-09 | 2 | `tests/unit/repo/two-timers.test.ts` | F-04 N-09 one is switched and stopped, and each Undo works while the other runs | passing |
| F-04, N-09 | 2 | `tests/unit/repo/two-timers.test.ts` | F-04 N-09 a timer started after the Stop still refuses its Undo, also beside an older one | passing |
| F-04, D-09 | 2 | `tests/integration/two-timers.spec.ts` | F-04 D-09 two running feeds from a backup both show on Home; each is switched, stopped and undone | flaky (#245): the spec reloads before the import has finished; alone it failed 7 of 10 times |

## #245 The corrected sync rules in the app, the server and the simulation

Sync design 3.3, 4.1, 5.3 and 8 (ADRs 0074, 0075): `src/repo/sync.ts`, `server/baby_server/decide.py`, `tests/sim/`. One test for each changed rule, written before the code. `test_decide_against_model.py` and `test_model_phones.py` now run with all the model's rules; the FAULT cases of #242 above pass.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-04, N-09 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 N-09 a request that a later one overtook: the number and the list stay, and the phone sends again | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 a refused request whose id a later answered one has already dropped changes nothing | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 every row with a rev gets 1,500,000,000,000 taken off, also a damaged one; dirty and localSeq stay | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 a row that is moved already is not moved again | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 connecting again to the same server, or not joining, moves nothing | passing |
| D-04, D-07 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 D-07 the revs move in the transaction that saves the new server: a write that fails changes nothing | passing |
| D-04 | 2 | `tests/unit/repo/sync-request.test.ts` | D-04 an unsent change sends the moved number as base; an offer adds the number again | passing |
| D-05 | 2 | `tests/unit/repo/sync-request.test.ts` | D-05 the deletion of a row this app cannot read is still sent with base 1 after joining | passing |
| D-04 | 2 | `server/tests/test_decide.py` | `test_D_04_row_6_a_base_the_server_does_not_have_proves_nothing` | passing |
| N-09 | 2 | `server/tests/test_decide.py` | `test_N_09_row_6_an_undo_of_stop_wins_over_this_phones_own_stop_after_the_other_phone_edited` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_row_6_this_phones_own_deletion_on_top_is_not_an_ordinary_edit` | passing |
| N-09 | 2 | `server/tests/test_decide.py` | `test_N_09_row_9_after_a_new_phone_number_an_undo_is_still_a_real_edit` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_row_8_after_a_new_phone_number_a_delete_of_the_old_values_is_a_real_edit` | passing |
| D-05 | 2 | `server/tests/test_decide.py` | `test_D_05_offer_an_unread_deletion_with_base_1_only_deletes` | passing |
| BKP-02 | 2 | `server/tests/test_decide.py` | `test_BKP_02_offer_3a_a_newer_copy_than_the_servers_is_stored` (now records `beat`) | passing |
| D-04 | 2 | `server/tests/test_model_phones.py` | `test_D_04_a_history_of_issue_245_ends_without_a_fault` (the histories of the model's `CASES_245` this server can be given) | passing |

Long run of 2026-12-30: 25 minutes, 4 processes, seeds from 245000: 2,875 runs, 365,597 steps, six faults. Five were in the simulation's own checks, now corrected. One stays open, and the text of the design has it too:

- Seed 246297 (`BT_SIM_SEED=246297`): a connected phone loses a row (not by the app) and then imports a backup that holds it. The import starts the edit number at 1 again, row 4 of 4.1 takes it for a repeat, and the imported version is neither stored nor listed. **Fixed** in the next section.
- Found by reading, not by a seed: a phone joins a restored copy while the server is full. Its offer of a newer copy is refused, the fetch then replaces it with the older one, and there is no notice (5.3). **Fixed** in the next section.

## #242, #245 Findings of the second sync reviews

| Requirement | Phase | Test file | Test | Status |
|---|---|---|---|---|
| D-05 | 2 | `tests/unit/repo/sync-results.test.ts` | D-05 it is thrown away: a delayed edit, answered by a restored server, brings no deleted entry back | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04 the row is unsent again, so a fetched record does not replace it | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 a first sync with 60 differing shared entries lists all 60 | passing |
| D-12 | 2 | `tests/unit/repo/sync-notices.test.ts` | D-12 a beaten version that is then lost too is kept from then on | passing |
| D-11 | 2 | `tests/unit/repo/home-zone.test.ts` | D-11 the default is used, and the stored value stays | passing |
| P-09 | 2 | `tests/unit/sync/http.test.ts` | P-09 500 records of 16,000 bytes are taken | passing |
| P-09 | 2 | `tests/unit/sync/http.test.ts` | P-09 %s is refused (501 records, records over 16,000 bytes, rev, seq and since after 2100) | passing |
| P-09 | 2 | `tests/unit/sync/http.test.ts` | P-09 a body over the cap is dropped while it is read, not to the end | passing |
| D-09 | 2 | `server/tests/test_decide.py` | `test_D_09_row_4_a_repeat_of_a_stored_edit_number_with_values_no_version_has_is_listed` | passing |
| F-04, D-09 | 2 | `tests/integration/two-timers.spec.ts` | (waits for the import to end before leaving the screen) | passing |

The simulation has a `chain` step (fixed histories that random steps almost never make), does not count versions of an abandoned server, and allows a later change to give way after a new phone number only if the numbers differ.

## #250 Phase 2, piece 2: ask about events logged twice (D-12, same-event.md 2 to 5, 8 and 9)

`{case}` stands for the cases of a `test.each` or a loop. Not covered here: D-12.60 to .63
(sync, piece 6) and D-12.M1 to .M3 (on the phones). The browser cases run in WebKit (iPhone) only, as the import specs do.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.1 the diaper and bottle window is 10 minutes | passing (pins existing behaviour) |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.1 {case}: starts at the limit are alike | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.1 {case}: starts 1 ms over the limit are not | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.1 {case}: shared time of exactly half the shorter entry is alike | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.1 {case}: 1 ms under half is not | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.1 {case}: one inside the other is alike, however far apart they start | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.1 {case}: entries that only touch are not | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.2 {case} | passing |
| D-12, F-21 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.3 F-21 the same name with two product ids is alike | passing |
| D-12, F-21 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.3 F-21 another dose is alike | passing |
| D-12, F-21 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.3 F-21 another name is not | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.4 temperature {case} | passing |
| D-12, F-10 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.4 F-10 {case} | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.5 two live look-alikes from two phones: asked | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.5 the card that starts first is `a`, and each keeps its localSeq | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.5 entries of one phone are not asked about | passing |
| D-12, F-04 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.5 F-04 a running entry is not asked about | passing |
| D-12, D-05 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.5 D-05 a damaged entry ({case}) is skipped and nothing throws | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.5 two live copies made by Bring back are asked about, also from one author | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.5 one copy and one other entry of the same author are not | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.5 kept as two: not asked again | passing |
| D-12, D-11 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.6 D-11 11:58 PM and 12:03 AM are alike | passing |
| D-12, D-10 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.6 D-10 one instant logged in two zones is alike | passing |
| D-12, D-10 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.6 D-10 the same clock face in two zones, an hour apart, is not | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.6 spring forward: 1:55 EST and 3:03 EDT are 8 minutes apart, alike | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.6 fall back: 1:30 EDT and 1:30 EST are an hour apart, not alike | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.6 fall back: 1:55 EDT and 1:03 EST are 8 minutes apart, alike | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.6 {case}: overlap of sleeps is measured in real time | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.7 the nearest pairs are taken first, whatever the order of the input ({case}) | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.7 three alike: one question, the third is named beside it | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.7 at most three others are named, live or deleted | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.7 equal differences are settled by id, the same on both phones | passing |
| D-12, F-21 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.7 F-21 medicine comes first, then the newest | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.8 before any answer a1 and b are asked about | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.8 keep a1: no question left | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.8 keep b: no question, b is matched with that phone | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.8 keep both: b and a2 are asked about next | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.8 one long sleep against pieces of another phone still asks | passing |
| D-12, N-10 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.9 N-10 60,000 equal starts: at most 20 comparisons for each entry | passing |
| D-12, N-10 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.9 N-10 15,000 entries with 200 pairs: all 200 are found within 2 s | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 both gone, from two phones: asked | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 one deleted and one live: nothing is asked | passing |
| D-12, F-21 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 F-21 both gone from one phone: asked for medicine | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 both gone from one phone: not asked for a diaper | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 both gone, both copies of one author: asked | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 both have pair:two: asked as kept as two, not as both gone | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 both have pair:gone: not asked | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 only one has pair:gone: still asked | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 a live entry that replaced one of them accounts for both | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 a live look-alike that no parent chose does not account for them | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 a live entry with pair:two with one of them does not account for them | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 a live copy of {case} answers the question | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 a deleted copy is not asked about while its original has no pair:gone | passing |
| D-12, F-04 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 F-04 running entries are never asked about | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 kept as two, one deleted: asked | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 kept as two, the deleted one has pair:gone: not asked | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 kept as two, the other entry is not on this phone: the deleted one is shown alone | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 kept as two is found when the two no longer look alike | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 replaced, but the two differ now: asked | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 replaced, changed, and pair:gone: not asked | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 replaced and still alike: not asked | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12.11 replaced, changed, but a live copy answers it | passing |
| D-12, D-05 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.20 D-05 the other entry is deleted, the kept one is untouched, and pair:one names the removed one first | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.20 keeping the second removes the first | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.20 keeping an entry that is not one of the pair writes nothing | passing |
| D-12, D-07 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.20 D-07 {case}: when the pair record cannot be written, nothing is | passing |
| D-12, D-07 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.20 D-07 leave deleted: the second record fails, so the first is not kept either | passing |
| D-12, N-10 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.20 N-10 at the limit keep only one still removes the entry, without its record | passing |
| D-12, N-10 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.20 N-10 at the limit {case} is refused and nothing is written | passing |
| D-12, F-07 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.21 F-07 Delete of one of a pair writes no pair record | passing (pins existing behaviour) |
| D-12, F-07 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.21 F-07 Delete of one of a pair leaves no question | passing |
| D-12, N-09 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.22 N-09 keep only one: the entry is live again, pair:one is null and the question is back | passing |
| D-12, N-09 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.22 N-09 keep both: pair:two is null and the question is back | passing |
| D-12, N-09 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.22 N-09 leave deleted: both records are null and the question is back | passing |
| D-12, N-09 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.22 N-09 bring back: the copy is deleted, pair:back stays, and the first question comes back once | passing |
| D-12, N-09 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.22 N-09 bring back of "kept as two": Undo also takes back the pair:two of the copy | passing |
| D-12, N-09 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.22 N-09 {case}: Undo is refused, with nothing changed, when an entry changed since | passing |
| D-12, N-09 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.22 N-09 after a later save, the Undo of an answer is refused | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.23 {case}: entry {case} (card {case}) is refused with nothing written | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.23 bring back is refused when a live copy is there by now | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.23 edited in a second tab: refused there, and the edit stays | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.23 two tabs keep different entries at the same moment: one wins and one entry is left | passing |
| D-12, N-09 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.23 N-09 the same keep only one twice in a row (a quick second tap): the second is refused | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.23 two bring backs of one question in a row make one copy | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.20 only the cards are marked: an entry on the "Also deleted" line is asked about next | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.20 deleted copies of the marked entries are marked too | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.20 the other entry of a "kept as two" stays live and unmarked | passing |
| D-12, F-09 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.26 F-09 the copy equals the original except id, deleted and rev | passing |
| D-12, F-21 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.26 F-21 a copied dose is not a prefill until it is confirmed again | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.30 the new entry stands for the event, so no "Deleted" question after its twin is removed | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.31 the kept one was moved: asked | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.31 the removed one was moved: asked | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.31 {case} changed: not asked | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.31 only the dose changed: not asked | passing |
| D-12, F-21 | 2 | `tests/unit/repo/pair-answers.test.ts` | F-21.65 F-21 a live reading is the one linked | passing |
| F-21, D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | F-21.65 D-12 the removed reading shows its look-alike, and the medicine entry is byte-equal | passing |
| F-21, D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | F-21.65 D-12 a brought-back copy is found | passing |
| D-12, F-21 | 2 | `tests/unit/repo/pair-answers.test.ts` | F-21.65 F-21 no live look-alike: none | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.32 before any full search the numbers are 0 | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.32 a full search counts the questions with both starts more than 7 days ago, medicine apart | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.32 one start within 7 days does not count as older | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.32 0 after the answers | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.32 a number that is too high after an ordinary Delete is corrected by the next full search | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.32 the number is not in a backup | passing |
| D-12, F-21 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.10 F-21 the medicine pair is found behind 5,000 diaper pairs and 1,000 newer diapers, {case} | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.10 a range holds the entries that start in it | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.10 an entry that a pair record names outside the range is fetched by id | passing |
| D-12, D-05 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.10 D-05 a damaged stored row is skipped and nothing throws | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.10 no entries: no question | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 1: B keeps b, A imports: b and a deleted, and the import names a | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 2: B deletes a with an ordinary Delete, A imports | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 {case} | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 5: A deletes a, B removes b, one import into A: A is asked | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 6: as 5, both ways: both are asked | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 7: A keeps a, B keeps b, both ways: both are asked | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 8: after 6, A brings back a: the question of B goes away | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 9 and D-12.27: both bring back a: two copies, and one question about them | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 10: A brings back a and B brings back b: the two are asked about | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 11: A keeps both, B keeps b: both phones say kept as two | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 12: A keeps both then deletes a, B keeps a: both are asked | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 13: three alike, all removed: asked, the third on the "Also deleted" line | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 14: b over a, then c over b, c {case} | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 15: a1, a2 and b: A keeps a1, B keeps b: asked, a2 beside them | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 16: A keeps a then undoes, B keeps b | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 17: as 16, with the backup of A made before the Undo: B is asked | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 18: both undo: asked again on both | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 19: A moves a by 3 hours, B keeps b: A is named the move and asked; Bring back keeps it | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 20: A corrects b, B keeps b: each keeps its own b | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 21: A brings back, undoes, leaves deleted; B brings back: the copy of B stays | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 22: one phone logged a dose twice, each parent deletes a different one: both asked | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 23: A answers two doses, B deletes a: A is named a and both say kept as two | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 24: a chosen entry that was also kept as two with b does not account for b | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 25: two copies with different doses are asked about | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 26: each removes the copy of the other: asked again about a and b | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 27: two names for one medicine: each import names what it deletes, no question | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 row 28: diapers 16 days old, both removed: asked, and counted for Home | passing |
| D-12, D-05 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.28 D-05 older and newer backups from the other phone leave the copy live | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.29 {case}: asked, and Bring back does not lead to "Logged twice?" | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.29 with the other entry deleted too: bring both back, one at a time, without "Logged twice?" | passing |
| D-12, D-09 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.24 D-09 {case} is still answered after export and import, on an empty phone and on one with both entries | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.25 medicine, seed {case}: no value is copied and no dose disappears unseen | passing |
| D-12 | 2 | `tests/unit/repo/pair-phones.test.ts` | D-12.25 diapers, seed {case}: every event has a live entry, a question or an answer | passing |
| D-12 | 2 | `tests/unit/ui/twice-texts.test.ts` | D-12.47 the screen and its view model exist and ask "one dose or two?" | passing |
| D-12, F-21 | 2 | `tests/unit/ui/twice-texts.test.ts` | D-12.47 F-21 no text says duplicate, too much, too soon, safe or overdose | passing |
| D-12 | 2 | `tests/unit/ui/twice-texts.test.ts` | D-12.44 #/twice goes through all questions | passing |
| D-12 | 2 | `tests/unit/ui/twice-texts.test.ts` | D-12.44 #/twice/<id> shows the one with that entry | passing |
| D-12 | 2 | `tests/unit/ui/twice-texts.test.ts` | D-12.44 anything else under it goes Home | passing (pins existing behaviour) |
| F-22, D-12 | 2 | `tests/unit/ui/twice-catch-up.test.ts` | F-22.70 the window is the constant of the D-12 rule | passing (pins existing behaviour) |
| F-22, D-12 | 2 | `tests/unit/ui/twice-catch-up.test.ts` | F-22.70 a diaper of another type 10 minutes away still warns | passing (pins existing behaviour) |
| F-22, D-12 | 2 | `tests/unit/ui/twice-catch-up.test.ts` | F-22.70 1 ms over 10 minutes does not | passing (pins existing behaviour) |
| F-22, D-12 | 2 | `tests/unit/ui/twice-catch-up.test.ts` | F-22.70 a bottle of the other milk still warns | passing (pins existing behaviour) |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.41 the question shows both entries, offline, with the buttons of the design | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.41 keep only 2: one entry is left; Undo brings both back and asks again | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.41 keep both: both stay, the toast says so, and a reload does not ask again | passing |
| D-12, D-07 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.41 D-07 a write to {case} that fails says so and changes nothing | passing |
| D-12, D-07 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.41 D-07 keep only: the entry that cannot be written stays live | passing |
| D-12, F-21 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.44 F-21 medicine comes first and states what was logged | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.44 a press in the first 800 ms does not count | passing |
| D-12, F-21 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.44 F-21 removing a dose asks once more, with name, dose, time and phone; Cancel writes nothing | passing |
| D-12, F-21 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.44 F-21 the confirmation removes that dose only | passing |
| D-12, F-21 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.44 F-21 leaving doses deleted asks once more, with both | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.44 bring back: the entry is back and Undo takes it away again | passing |
| D-12, N-09 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.44 N-09 Back writes nothing and returns where the parent came from | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.44 #/twice/<id> shows that question and returns to the Timeline of its day | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.44 nothing to ask: the screen says so | passing |
| D-12, N-09 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.45 N-09 a double tap settles one question, not the next | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.46 changed meanwhile without the screen knowing: nothing is written and the new values show | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.46 edited in a second tab: the screen follows, and the answer keeps the edit | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.50 "Also logged then" names the third entry | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.50 "Also deleted" names a deleted third entry | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.50 two copies of one entry | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.50 two copies of two entries | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.50 kept as two: the deleted card says so and only it can be brought back | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.50 replaced, but changed since | passing |
| D-12, F-21 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.50 F-21 medicine from one phone, both deleted | passing |
| D-12, D-11 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.50 D-11 a date shows when the two are on different days | passing |
| D-12, N-01, N-02 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.48 N-01 N-02 {case} px {case}: buttons at least 60 px, long names wrap, also with larger text | passing |
| D-12 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.48 no button is highlighted over the others | passing |
| D-12, N-01 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.48 N-01 keyboard and screen reader: named buttons, Enter answers, focus stays on the screen and on no answer | passing |
| P-09, D-12 | 2 | `tests/integration/twice-screen.spec.ts` | P-09.S40 HTML in a food, place and comment shows as text and the console stays empty | passing |
| P-09, D-12 | 2 | `tests/integration/twice-screen.spec.ts` | P-09.S40 HTML in a medicine name shows as text, also in the second question | passing |
| D-12, S-13 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 S-13 Home has nothing about pairs without a question | passing (pins existing behaviour) |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 one pair: the button, its second line, 60 px; a tap opens the screen | passing |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 two pairs: the plural | passing |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 only a deleted one | passing |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 both sorts: "3 events to check" | passing |
| D-12, F-21 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 F-21 medicine, {case}: its own button near the top, above the night card | passing |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 a question older than 7 days shows on Home after the screen was closed | passing |
| D-12, F-21 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 F-21 older medicine: "Medicine: older entry to check" | passing |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 an older number that is too high is corrected by opening the screen | passing |
| D-12, F-11 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.43 F-11 both rows say it, each with a 60 px Check, which returns to the same day | passing |
| D-12, F-21 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.43 F-21 medicine rows say "One dose or two?" | passing |
| D-12, D-11 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.43 D-11 a twin on the day before is found, on either day | passing |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.43 deleted entries are not on the Timeline, and a day without a pair says nothing | passing (pins existing behaviour) |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 Settings, Data: "Events to check" lists every question, older ones too | passing |
| D-12, D-09 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.40 D-09 after an import of the other phone's backup the pair is named, both stay, and Keep both is remembered | passing |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.40 many pairs from one import: the number, and questions older than 7 days on Home | passing |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.49 row 6 through the import screen: asked on "done" and on Home; Bring back 2 shows its dose; one row on the Timeline | passing |
| D-12, D-09 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.40 D-09 an answer survives export and import into a new app | passing |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.40 an import with no look-alike says nothing about it | passing (pins existing behaviour) |
| D-12, N-10 | 2 | `tests/integration/twice-many.spec.ts` | D-12.9 N-10 200 pairs: the first question and each next one show within 2 s, and the place in the list is kept | passing |
| D-12, S-13 | 2 | `tests/integration/twice-many.spec.ts` | D-12.9 S-13 Home opens within 2 s with two years of entries, and then counts the recent pairs | passing |
| D-12 | 2 | `tests/integration/twice-many.spec.ts` | D-12.9 after the screen is closed Home counts every open question | passing |
| D-12, N-09 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.45 N-09 {case}: a press in the first 800 ms does not count | passing |
| D-12, N-09 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.45 N-09 the next question also waits | passing |
| D-12, N-09 | 2 | `tests/integration/twice-screen.spec.ts` | D-12.45 N-09 the wait is counted from when the question is on screen, not from when it was built | passing |
| D-12 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.42 a question older than 7 days that was on the phone before the update shows on Home | passing |
| D-12, D-09 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.40 D-09 leaving while the import runs: the older question still shows on Home | passing |
| D-12, D-09 | 2 | `tests/integration/twice-entry.spec.ts` | D-12.40 D-09 an import marks a full search as due before it writes, so a closed app still gets one | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.42 the first time after the update it runs, whatever Home found; then not again | passing |
| D-12, D-09 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.42 D-09 it runs again after an import that no search followed | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.42 the first search writes no row where it finds nothing, and is not repeated | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.42 after a search it runs again only when more than a day has passed | passing |
| D-12, D-07 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.42 D-07 a search with no question and no stored number opens no write transaction | passing |
| D-12 | 2 | `tests/unit/repo/pair-answers.test.ts` | D-12.42 with nothing stored, only a question that Home found sets the day to look back from | passing |

## #253 Connect the phones, header line, Settings, notices (sync-and-server.md section 13, piece 6)

`{case}` stands for the cases of a `test.each`. The browser tests run with `npm run test:home`.

| Requirement | Phase | Test file | Test | Status |
| --- | --- | --- | --- | --- |
| D-06 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-06 a phone that was never connected, or was disconnected by a parent, has no line | passing |
| D-06 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-06 connected: Synced 2 min ago, and nothing about waiting when nothing waits | passing |
| D-06 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-06 connected with unsent changes: the number waiting | passing |
| D-06 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-06 just now, and connected before the first reply | passing |
| D-06 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-06 offline: the time of the last sync in the home zone, and what waits | passing |
| D-06, D-11 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-06 D-11 offline since before midnight: the day is said | passing |
| D-06 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-06 minutes are counted across midnight | passing |
| D-06, D-10 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-06 D-10 the fall-back night: elapsed time, not the clock faces (1:30 EDT to 1:32 EST is 1 h 2 min) | passing |
| D-06 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-06 {case}: the words of section 2 | passing |
| D-06, P-05 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-06 P-05 not connected offers Connect; connected offers Disconnect | passing |
| P-05 | 2 | `tests/unit/ui/sync-vm.test.ts` | P-05 {case} offers Connect again, with the words of section 2 | passing |
| D-07 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-07 server full and other refused records: how many and the code | passing |
| P-09 | 2 | `tests/unit/ui/sync-vm.test.ts` | P-09 a code that is not a known word is never shown | passing |
| D-07 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-07 damaged rows are counted | passing |
| D-04 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-04 the clock line, fast and slow; none while the clocks agree | passing |
| D-07 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-07 the check of 3.4: both counts, with a thousands separator | passing |
| P-06 | 2 | `tests/unit/ui/sync-vm.test.ts` | P-06 the last backup | passing |
| P-06 | 2 | `tests/unit/ui/sync-vm.test.ts` | P-06 No backup since: only when the last one is more than 2 days old | passing |
| P-06 | 2 | `tests/home-app/sync.spec.ts` | D-06 SYNC-01 D-02 F-09 two phones: a logged diaper reaches the server within 5 s and then the other phone (Home says the server has no backup yet) | passing |
| P-05 | 2 | `tests/unit/ui/sync-vm.test.ts` | P-05 each way a setup code can fail has its own words | passing |
| F-09, D-09 | 2 | `tests/unit/ui/sync-vm.test.ts` | F-09 D-09 asked for a backup of another id, before connecting, on a phone with no entries of its own | passing |
| F-09, D-09 | 2 | `tests/unit/ui/sync-vm.test.ts` | F-09 D-09 not asked when {case} | passing |
| D-12, F-21 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-12.63 F-21 a deleted medicine entry is named: medicine, dose, time | passing |
| D-12, P-09 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-12.63 P-09 the medicine name is user text | passing |
| D-12 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-12.63 an older dose says its day | passing |
| D-12, F-21 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-12 F-21 facts only: no advice about the dose | passing |
| D-04, D-12 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-04 D-12 changed on both: both versions and the two answers | passing |
| D-05 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-05 changed on both, entry deleted: the second answer is Bring back | passing |
| D-04 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-04 only the answers the notice has are offered | passing |
| D-07 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-07 a repaired entry | passing |
| D-11 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-11 a setting changed by the first sync, in the import's words: {case} | passing |
| D-12 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-12 nothing to check, no button | passing |
| D-12, F-21 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-12.63 F-21 a deleted medicine entry has the medicine button | passing |
| D-12 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-12 questions and notices are counted together | passing |
| D-12 | 2 | `tests/unit/ui/sync-vm.test.ts` | D-12 without notices it says what it said before | passing |
| P-05, D-07 | 2 | `tests/unit/sync/connect.test.ts` | P-05 D-07 a 401 removes the token and keeps every entry and unsent change | passing |
| D-06, P-05 | 2 | `tests/unit/sync/connect.test.ts` | D-06 P-05 disconnect removes the token and keeps every entry; nothing more is sent, also after a restart | passing |
| D-04, D-06 | 2 | `tests/unit/sync/connect.test.ts` | D-04 D-06 a reply that arrives after disconnecting changes nothing and brings no token back | passing |
| D-06 | 2 | `tests/unit/sync/connect.test.ts` | D-06 connecting again to the same server keeps since and seen, and sends what waited | passing |
| P-09 | 2 | `tests/unit/sync/connect.test.ts` | P-09 a refusal code that is not a known word is not kept: {case} | passing |
| P-06 | 2 | `tests/unit/sync/connect.test.ts` | P-06 backupAt {case} is accepted | passing (pins existing behaviour) |
| P-06 | 2 | `tests/unit/sync/connect.test.ts` | P-06 backupAt {case} is outside 2020 to 2100: the reply is applied and the time counts as unknown | passing |
| P-09, P-05 | 2 | `tests/unit/sync/connect.test.ts` | P-09 P-05 {case} is sent with credentials 'omit' | passing |
| F-09, D-09 | 2 | `tests/unit/sync/connect.test.ts` | F-09 D-09 the phone is then that id, for new entries, after a restart and when it connects | passing |
| F-09 | 2 | `tests/unit/sync/connect.test.ts` | F-09 refused on a connected phone | passing |
| F-09 | 2 | `tests/unit/sync/connect.test.ts` | F-09 refused once the phone has an entry of its own | passing |
| N-04 | 2 | `tests/unit/inspection/check-bundle-home.test.ts` | N-04 195 kB passes and over 200 kB fails as the Pages build too | passing |
| N-04 | 2 | `tests/unit/inspection/check-bundle-home.test.ts` | N-04 over 200 kB fails as the home build | passing |
| N-04 | 2 | `tests/unit/inspection/check-bundle-home.test.ts` | N-04 195 kB passes as the home build | passing |
| P-09, D-02 | 2 | `tests/unit/inspection/check-bundle-home.test.ts` | P-09 D-02 the page may fetch in the home build only | passing |
| P-09, P-01 | 2 | `tests/unit/inspection/check-bundle-home.test.ts` | P-09 P-01 an outside address still fails the home build | passing (pins existing behaviour) |
| P-01 | 2 | `tests/unit/inspection/check-bundle-home.test.ts` | P-01 package.json has one script per build | passing |
| P-01 | 2 | `tests/unit/inspection/check-bundle-home.test.ts` | P-01 CI checks the home bundle and runs the browser tests against the home server | passing (pins existing behaviour) |
| P-09 | 2 | `tests/unit/build/home-build.test.ts` | P-09 the policy has connect-src 'none' | passing (pins existing behaviour) |
| P-01 | 2 | `tests/unit/build/home-build.test.ts` | P-01 nothing of Connect is in any file | passing (pins existing behaviour) |
| D-06 | 2 | `tests/unit/build/home-build.test.ts` | D-06 the home build has Connect: {case} | passing |
| P-09, P-01 | 2 | `tests/unit/build/home-build.test.ts` | P-09 P-01 the home policy allows connections to its own origin only, and is otherwise the Pages policy | passing |
| P-09, N-04 | 2 | `tests/unit/build/home-build.test.ts` | P-09 N-04 the built home app passes its bundle check, within 200 kB | passing |
| D-06, SYNC-01, D-02, F-09 | 2 | `tests/home-app/sync.spec.ts` | D-06 SYNC-01 D-02 F-09 two phones: a logged diaper reaches the server within 5 s and then the other phone | passing |
| P-05 | 2 | `tests/home-app/sync.spec.ts` | P-05 a wrong code connects nothing and says so; the right one then works | passing |
| P-05, D-07 | 2 | `tests/home-app/sync.spec.ts` | P-05 D-07 a phone cut off keeps its entries, drops its token, and sends them after a new code | passing |
| D-06, N-09 | 2 | `tests/home-app/sync.spec.ts` | D-06 N-09 a change that arrives while a parent is typing keeps the typed text, and Save does not overwrite it | passing |
| D-12, F-21 | 2 | `tests/home-app/sync.spec.ts` | D-12.63 F-21 a medicine entry deleted by the other phone is named on Home until tapped away, before other events | passing |
| D-12 | 2 | `tests/home-app/sync.spec.ts` | D-12.60 D-12.62 the same diaper on both phones: both ask; settled on one it is gone on the other; Undo brings both back on both | passing |
| F-09, D-09 | 2 | `tests/home-app/sync.spec.ts` | F-09 D-09 "Was this backup made on this phone?": Yes takes over the old id, also for what is sent | passing |
| N-01 | 2 | `tests/home-app/sync.spec.ts` | N-01 the header line and the Settings part fit 320 px | passing |
| N-04 | 2 | `tests/home-app/sync.spec.ts` | N-04 Home of a connected phone opens within 2 s | passing; on a busy PC it can exceed 2 s (the reload interrupts the first upload of 200 entries) |
| P-06, D-07 | 2 | `tests/unit/sync/connect.test.ts` | P-06 D-07 a backupAt out of bounds does not stop syncing | passing |
| D-12 | 2 | `tests/unit/sync/same-event-sync.test.ts` | D-12.61 row {6, 7, 11, 12, 19, 21 to 28}: each in both orders of sync (`npm run sim`) | passing |
| D-12, D-07 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-12 D-07 the entry changed since: refused, nothing is written and the notice stays | passing |
| D-12, D-04 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-12 D-04 both versions of a notice can be read on the screen | passing |
| D-12, D-05 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-12 D-05 Bring back is not offered while a copy is live, so a dose is not doubled | passing |
| D-12, D-05 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-12.62 {case}: the removed entry comes back as a copy, the deletion stays | passing |
| D-12 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-12 a sync that brought an entry older than 7 days asks for the full search; a newer one does not | passing |
| F-09 | 2 | `tests/unit/repo/sync-connect.test.ts` | F-09 a phone with no entries of its own says so | passing |
| D-07, N-09 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-07 N-09 "Keep as it is" and "Use the other version" undone {at once, after a sync}; "Bring back" undone; an OK undone | passing |
| D-07, D-05 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-07 N-09 after a sync {changed, deleted} the entry: "Keep as it is" undone brings the notice back; "Use the other version" and "Bring back" leave the entry and list the notice again | passing |
| F-04 | 2 | `tests/unit/repo/sync-connect.test.ts` | F-04 Undo or "Bring back" never starts a second timer | passing |
| D-05 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-05 a deleted notice offers no Bring back while a copy is live | passing |
| D-05, SYNC-04 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-05 SYNC-04 a connected phone undoes the delete of an entry with rev null with a copy | passing |
| F-09 | 2 | `tests/unit/repo/sync-connect.test.ts` | F-09 a new id before connecting (every entry stays); refused once connected | passing |
| P-06 | 2 | `tests/unit/ui/sync-vm.test.ts` | P-06 connected, told by the server, and no backup yet | passing |
| F-09 | 2 | `tests/unit/ui/sync-vm.test.ts` | F-09 a phone id the server has under the other name: only what is known, and when to stop | passing |
| D-07, N-09 | 2 | `tests/home-app/sync.spec.ts` | D-07 N-09 an answer to a notice can be undone: the other version is offered again | passing |
| P-05 | 2 | `tests/home-app/sync.spec.ts` | P-05 Settings: the code is left as typed by the phone, goes once another server answers it, and Cancel keeps the focus | passing |
| F-09 | 2 | `tests/home-app/sync.spec.ts` | F-09 a phone that holds the other phone's ID is told when to stop, and can take an ID of its own | passing |
| N-04 | 2 | `tests/home-app/sync.spec.ts` | N-04 Home opens within 2 s with 16,666 entries unsent and no connection | passing |
| D-12, F-09 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-12 the same dose from the other phone is asked about{, the clock set back}; what came in by import keeps its author | passing |
| D-12, F-09 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-12 F-09 an import after a new id works and notes nothing as taken | passing |
| D-06 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-06 the app's own untouched Home and time zone are not counted | passing |
| D-07 | 2 | `tests/unit/repo/sync-connect.test.ts` | D-07 the server's next word of the same version is not dropped as answered | passing |

## #256 Start command, deploy, backup and restore (Phase 2 piece 7)

pytest, from `server/`. The commands, options and file names assumed are listed at the top of `server/tests/ops.py`. Tests of file modes and of the socket from systemd are skipped on Windows and run in CI on Linux. Real systemd, a real drive and the README on a Pi are left to piece 8 (design §13).

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| P-06, BKP-01 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_BKP_01_three_nights_give_three_dated_readable_copies` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_a_new_drive_is_marked_with_this_databases_server_id` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_new_drive_never_takes_over_another_databases_drive` | passing |
| BKP-01 | 2 | `server/tests/test_cli_backup.py` | `test_BKP_01_the_name_is_the_utc_date_also_at_midnight_and_on_dst_nights` | passing |
| BKP-01 | 2 | `server/tests/test_cli_backup.py` | `test_BKP_01_a_second_backup_on_one_day_keeps_one_good_copy_of_that_day` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_an_empty_database_is_backed_up_too` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_a_missing_database_is_refused_and_not_made` | passing |
| BKP-03 | 2 | `server/tests/test_cli_backup.py` | `test_BKP_03_a_missing_drive_gives_a_copy_on_the_sd_card` | passing |
| BKP-03 | 2 | `server/tests/test_cli_backup.py` | `test_BKP_03_a_folder_that_is_not_a_mount_point_gets_nothing` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_a_drive_without_this_databases_marker_gets_nothing` | passing |
| BKP-03 | 2 | `server/tests/test_cli_backup.py` | `test_BKP_03_a_full_drive_or_a_damaged_copy_leaves_the_drive_as_it_was` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_a_copy_with_fewer_records_than_the_last_good_one_is_not_taken` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_a_copy_with_a_lower_highest_rev_than_the_last_good_one_is_not_taken` | passing |
| P-06, BKP-02 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_BKP_02_the_first_backup_after_a_restore_of_an_older_copy_succeeds` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_entries_written_while_it_copies_give_a_whole_copy` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_it_takes_the_entries_that_are_only_in_the_wal_file` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_it_keeps_the_newest_30_by_count_not_by_date` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_a_failed_night_removes_none_of_the_30` | passing |
| BKP-03 | 2 | `server/tests/test_cli_backup.py` | `test_BKP_03_a_week_without_the_drive_keeps_the_newest_3_on_the_sd_card` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_backupAt_is_null_until_a_backup_was_made` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_backupAt_is_the_time_of_the_last_good_copy_on_the_drive` | passing |
| BKP-03 | 2 | `server/tests/test_cli_backup.py` | `test_BKP_03_a_failed_backup_and_the_sd_copy_leave_backupAt_as_it_was` | passing |
| P-06 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_a_damaged_status_file_gives_no_backup_time_and_sync_still_works` | passing |
| P-06, BKP-01 | 2 | `server/tests/test_cli_backup.py` | `test_P_06_BKP_01_killed_at_any_step_the_drive_holds_only_whole_copies` | passing |
| P-05 | 2 | `server/tests/test_cli_backup.py` | `test_P_05_copies_and_the_status_file_can_be_read_by_their_owner_only` | passing in CI (Linux only) |
| P-07, BKP-02 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_BKP_02_the_data_is_the_backups` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_the_old_database_is_moved_aside_never_deleted` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_a_second_restore_keeps_what_the_first_one_put_aside` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_after_a_power_cut_the_wal_file_is_moved_with_its_database` | passing |
| D-04, P-07 | 2 | `server/tests/test_cli_restore.py` | `test_D_04_P_07_the_same_server_keeps_its_id_and_the_larger_rev_counter` | passing |
| D-04, P-07 | 2 | `server/tests/test_cli_restore.py` | `test_D_04_P_07_the_backups_counter_is_kept_when_it_is_the_larger` | passing |
| D-04, P-07 | 2 | `server/tests/test_cli_restore.py` | `test_D_04_P_07_a_clock_that_once_ran_ahead_does_not_lock_the_phones_out` | passing |
| D-04, P-07 | 2 | `server/tests/test_cli_restore.py` | `test_D_04_P_07_without_a_readable_file_of_the_same_server_the_server_gets_a_new_id` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_without_the_drive_it_restores_the_sd_card_copy` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_a_backup_that_is_no_good_stops_everything` | passing |
| P-07, BKP-02 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_BKP_02_the_running_server_lets_go_and_answers_503_until_the_answer` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_after_restore_the_server_writes_into_the_restored_file` | passing |
| P-07, BKP-02 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_BKP_02_killed_at_any_step_it_can_be_run_again` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_check_accepts_a_sound_database_and_changes_nothing` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_check_refuses_what_is_no_sound_database` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_check_does_not_make_a_missing_database` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_restore_test_opens_no_port_and_leaves_no_copy` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_restore_test_fails_on_a_bad_newest_copy_and_still_cleans_up` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_restore_test_takes_the_newest_copy` | passing |
| P-07 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_restore_test_without_a_copy_to_read_says_so` | passing |
| P-05 | 2 | `server/tests/test_cli_restore.py` | `test_P_05_the_restored_and_the_moved_files_can_be_read_by_their_owner_only` | passing in CI (Linux only) |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_serve_starts_the_server_with_the_apps_files` | passing |
| P-09, P-05 | 2 | `server/tests/test_serve_deploy.py` | `test_P_09_P_05_serve_opens_only_the_named_port_on_127_0_0_1` | passing |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_serve_without_a_database_answers_503_and_makes_none` | passing |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_serve_with_a_damaged_database_still_starts_and_answers_503` | passing |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_serve_without_a_port_or_a_socket_from_systemd_is_refused` | passing |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_serve_without_a_port_uses_the_socket_that_systemd_holds` | passing in CI (Linux only) |
| P-05 | 2 | `server/tests/test_serve_deploy.py` | `test_P_05_phones_add_makes_a_database_only_its_owner_can_read` | passing in CI (Linux only) |
| P-05 | 2 | `server/tests/test_serve_deploy.py` | `test_P_05_every_command_runs_with_umask_077` | passing in CI (Linux only) |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_deploy_switches_to_a_release_that_starts` | passing |
| N-06, N-07 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_N_07_deploy_copies_the_database_before_the_update` | passing |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_a_release_that_does_not_start_leaves_the_old_one_running` | passing |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_deploy_refuses_what_is_no_release_and_restarts_nothing` | passing |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_deploy_does_not_update_over_a_damaged_database` | passing |
| P-05 | 2 | `server/tests/test_serve_deploy.py` | `test_P_05_each_service_runs_as_its_own_user_with_umask_077` | passing |
| P-09 | 2 | `server/tests/test_serve_deploy.py` | `test_P_09_no_service_has_a_way_out_of_the_pi` | passing |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_each_service_runs_its_command` | passing |
| N-06 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_the_server_restarts_after_a_crash_and_has_a_memory_limit` | passing |
| P-06 | 2 | `server/tests/test_serve_deploy.py` | `test_P_06_every_unit_that_runs_a_command_keeps_no_output_back` | passing |
| N-06, P-05 | 2 | `server/tests/test_serve_deploy.py` | `test_N_06_P_05_the_socket_unit_holds_the_port_on_127_0_0_1_only` | passing |
| P-06, P-07 | 2 | `server/tests/test_serve_deploy.py` | `test_P_06_P_07_the_timers_make_a_missed_run_up` | passing |
| N-08, P-07 | 2 | `server/tests/test_serve_deploy.py` | `test_N_08_P_07_the_readme_shows_how_to_run_each_command` | passing |
| P-01, P-05 | 2 | `server/tests/test_repo_files.py` | `test_P_01_P_05_git_ignores_databases_and_the_host_file` | passing |
| P-01, P-05 | 2 | `server/tests/test_repo_files.py` | `test_P_01_P_05_no_committed_file_names_the_real_machine_or_a_home_folder` | passing |
| P-05 | 2 | `server/tests/test_repo_files.py` | `test_P_05_the_deploy_files_hold_no_port_number` | passing |
| D-12 | 2 | `server/tests/test_beaten_cap.py` | `test_D_12_beaten_is_capped_and_every_replaced_version_is_still_told` | passing |
| D-12, BKP-02 | 2 | `server/tests/test_beaten_cap.py` | `test_D_12_BKP_02_what_offers_replace_is_all_told_although_offers_do_not_fetch` | passing |
| P-06 | 2 | `server/tests/test_cli_faults.py` | `test_P_06_a_copy_that_holds_more_is_kept_when_the_day_is_copied_again` | passing |
| P-06 | 2 | `server/tests/test_cli_faults.py` | `test_P_06_without_a_status_file_the_newest_copy_on_the_drive_is_the_measure` | passing |
| P-06 | 2 | `server/tests/test_cli_faults.py` | `test_P_06_a_damaged_copy_of_the_same_day_is_replaced` | passing |
| BKP-03 | 2 | `server/tests/test_cli_faults.py` | `test_BKP_03_when_the_card_fails_too_it_says_that_there_is_no_backup_at_all` | passing |
| BKP-03 | 2 | `server/tests/test_cli_faults.py` | `test_BKP_03_an_sd_copy_of_a_database_that_lost_entries_pushes_no_older_copy_out` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_no_backup_while_a_restore_is_unfinished` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_no_phone_command_while_a_restore_is_unfinished` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_the_database_itself_is_not_taken_as_a_copy` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_a_busy_database_stops_the_restore_and_it_can_be_run_again` | passing |
| D-04, P-07 | 2 | `server/tests/test_cli_faults.py` | `test_D_04_P_07_an_unreadable_note_gives_a_new_id` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_a_move_that_keeps_failing_says_what_to_do_and_loses_nothing` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_a_file_that_is_gone_before_it_is_moved_is_no_fault` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_an_error_in_the_middle_says_how_to_go_on` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_a_marker_that_cannot_be_written_is_put_right_by_the_next_backup` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_a_note_of_another_release_never_keeps_the_server_closed` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_the_note_stays_until_the_marker_and_the_status_file_are_written` | passing |
| N-06 | 2 | `server/tests/test_cli_faults.py` | `test_N_06_serve_refuses_a_folder_without_the_app` | passing |
| P-05 | 2 | `server/tests/test_cli_faults.py` | `test_P_05_root_is_refused_at_another_users_database` | passing |
| N-06 | 2 | `server/tests/test_cli_faults.py` | `test_N_06_deploy_leaves_a_real_folder_in_the_links_place_alone` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_no_deploy_while_a_restore_is_unfinished` | passing |
| P-05 | 2 | `server/tests/test_cli_faults.py` | `test_P_05_deploy_changes_nothing_unless_funnel_is_surely_off` | passing |
| P-05 | 2 | `server/tests/test_cli_faults.py` | `test_P_05_funnel_off_lets_the_deploy_go_on` | passing |
| N-06 | 2 | `server/tests/test_cli_faults.py` | `test_N_06_a_restart_command_that_fails_or_is_missing_counts_as_not_started` | passing |
| N-06 | 2 | `server/tests/test_cli_faults.py` | `test_N_06_without_a_database_a_release_that_answers_503_has_started` | passing |
| N-06 | 2 | `server/tests/test_cli_faults.py` | `test_N_06_health_is_the_status_or_nothing` | passing |
| N-07 | 2 | `server/tests/test_cli_faults.py` | `test_N_07_the_newest_3_copies_from_before_updates_are_kept` | passing |
| P-07 | 2 | `server/tests/test_cli_faults.py` | `test_P_07_restore_test_fails_on_a_copy_that_lacks_a_table` | passing |
| P-07, BKP-04 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_BKP_04_a_phone_cut_off_since_the_copy_stays_out_without_a_question` | passing |
| P-07, BKP-04 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_BKP_04_a_lost_phones_token_does_not_come_back_with_a_new_phone_of_its_name` | passing |
| P-07, BKP-04 | 2 | `server/tests/test_cli_restore.py` | `test_P_07_BKP_04_an_interrupted_restore_keeps_the_server_closed` | passing |
| P-05 | 2 | `server/tests/test_cli_review.py` | `test_P_05_as_root_deploy_works_in_the_servers_folder_as_its_owner` | passing |
| P-05 | 2 | `server/tests/test_cli_review.py` | `test_P_05_the_readme_shows_how_to_cut_off_a_lost_phone_and_after_disconnect` | passing |
| N-08, P-07 | 2 | `server/tests/test_cli_review.py` | `test_N_08_P_07_the_readme_covers_a_dead_card_a_replugged_drive_and_a_failed_update` | passing |
| P-07 | 2 | `server/tests/test_cli_review.py` | `test_P_07_a_copy_whose_tables_are_not_exactly_ours_is_refused` | passing |
| P-07 | 2 | `server/tests/test_cli_review.py` | `test_P_07_check_refuses_a_meta_table_that_is_not_valid` | passing |
| P-07 | 2 | `server/tests/test_cli_review.py` | `test_P_07_check_refuses_a_file_larger_than_the_server_makes_them` | passing |
| BKP-03 | 2 | `server/tests/test_cli_review.py` | `test_BKP_03_a_database_that_is_not_quite_right_still_gets_a_copy_on_the_sd_card` | passing |
| P-05 | 2 | `server/tests/test_cli_review.py` | `test_P_05_install_runs_python_isolated_and_from_the_root_folder` | passing |
| N-06, N-07 | 2 | `server/tests/test_cli_review.py` | `test_N_06_N_07_deploy_prints_the_restore_line_when_no_release_answers` | passing |
| P-07 | 2 | `server/tests/test_cli_review.py` | `test_P_07_restore_works_without_a_drive` | passing |
| N-06 | 2 | `server/tests/test_cli_review.py` | `test_N_06_each_release_brings_its_own_libraries` | passing |
| BKP-03 | 2 | `server/tests/test_cli_review.py` | `test_BKP_03_copies_of_another_database_on_the_card_are_left_alone` | passing |
| P-07 | 2 | `server/tests/test_cli_review.py` | `test_P_07_while_a_restore_is_unfinished_every_refusal_says_how_to_finish` | passing |
| P-06, BKP-01 | 2 | `server/tests/test_cli_review.py` | `test_P_06_BKP_01_a_copy_with_a_broken_index_is_refused` | passing |
| P-07 | 2 | `server/tests/test_cli_review.py` | `test_P_07_restore_refuses_a_copy_with_a_broken_index` | passing |
| P-07 | 2 | `server/tests/test_cli_review.py` | `test_P_07_the_wal_file_of_an_unreadable_database_is_moved_aside` | passing |
| P-07 | 2 | `server/tests/test_cli_review.py` | `test_P_07_a_request_already_under_way_saves_nothing_once_a_restore_began` | passing |
| P-06, BKP-01 | 2 | `server/tests/test_cli_review.py` | `test_P_06_BKP_01_a_copy_is_flushed_before_it_gets_its_name_and_its_folder_after` | passing |
| P-06 | 2 | `server/tests/test_cli_review.py` | `test_P_06_a_backup_time_from_a_clock_that_was_ahead_is_forgotten` | passing |
| N-07 | 2 | `server/tests/test_cli_review.py` | `test_N_07_deploy_keeps_its_new_copy_when_the_clock_is_behind` | passing |
| P-06 | 2 | `server/tests/test_cli_review.py` | `test_P_06_new_drive_on_another_databases_drive_says_what_to_do` | passing |
| P-06 | 2 | `server/tests/test_cli_review.py` | `test_P_06_a_restore_during_a_backup_keeps_its_own_starting_point` | passing |

## #260 A TEST copy of the server beside the real one (Phase 2 piece 8)

`install.sh` runs for real in a temporary folder, with stand-ins for the commands that need root. Real systemd and a real TEST install on the Pi are not covered. `npm run build:home:trial` has no test of its own; `check-bundle --home` passes on its output.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| N-06 | 2 | `server/tests/test_test_copy.py` | `test_N_06_the_real_server_keeps_its_names` | passing in CI (Linux only) |
| P-05, P-06, N-06 | 2 | `server/tests/test_test_copy.py` | `test_P_05_P_06_N_06_a_TEST_copy_shares_nothing_with_the_real_server` | passing in CI (Linux only) |
| P-05 | 2 | `server/tests/test_test_copy.py` | `test_P_05_install_refuses_any_other_name_and_changes_nothing` | passing in CI (Linux only) |
| P-05, P-06 | 2 | `server/tests/test_test_copy.py` | `test_P_05_P_06_a_TEST_copy_never_takes_the_real_drive_or_port` | passing in CI (Linux only) |
| N-06 | 2 | `server/tests/test_test_copy.py` | `test_N_06_printed_commands_are_for_the_server_whose_database_it_is` | passing |
| N-06 | 2 | `server/tests/test_test_copy.py` | `test_N_06_the_wrong_user_is_told_the_right_one` | passing |
| N-06 | 2 | `server/tests/test_test_copy.py` | `test_N_06_deploy_restarts_and_names_only_its_own_server` | passing |
| P-05, N-06 | 2 | `server/tests/test_test_copy.py` | `test_P_05_N_06_deploy_refuses_one_servers_database_with_the_others_link` | passing |
| N-06 | 2 | `server/tests/test_test_copy.py` | `test_N_06_the_restore_line_after_a_failed_deploy_uses_the_new_releases_code` | passing |
| P-07 | 2 | `server/tests/test_test_copy.py` | `test_P_07_a_restore_without_a_drive_does_not_ask_about_the_drive` | passing |
| P-05, P-06 | 2 | `server/tests/test_test_copy.py` | `test_P_05_P_06_the_real_server_installed_second_takes_nothing_of_the_TEST_copy` | passing in CI (Linux only) |
| P-05, P-06, N-06 | 2 | `server/tests/test_test_copy.py` | `test_P_05_P_06_N_06_install_reads_every_setting_strictly_and_changes_nothing` | passing in CI (Linux only) |
| N-06 | 2 | `server/tests/test_test_copy.py` | `test_N_06_a_missing_last_newline_and_comments_are_fine` | passing in CI (Linux only) |
| P-05, N-06 | 2 | `server/tests/test_test_copy.py` | `test_P_05_N_06_install_refuses_an_app_that_does_not_fit_the_name` | passing in CI (Linux only) |
| N-06 | 2 | `server/tests/test_test_copy.py` | `test_N_06_a_unit_that_cannot_be_written_stops_the_install` | passing in CI (Linux only) |
| P-05, N-06 | 2 | `server/tests/test_test_copy.py` | `test_P_05_N_06_deploy_refuses_a_release_from_the_other_servers_folder` | passing |

## #266 Both phones are told of a conflict (server part, ADR 0077)

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-12 | 2 | `server/tests/test_beaten.py` | `test_D_12_70_both_phones_are_told_until_their_since_has_passed_it` | passing |
| D-12 | 2 | `server/tests/test_beaten.py` | `test_D_12_71_a_version_replaced_by_the_same_values_is_not_told` | passing |
| D-12 | 2 | `server/tests/test_beaten.py` | `test_D_12_72_a_conflict_of_one_phone_under_two_numbers_is_told_to_both` | passing |
| D-12 | 2 | `server/tests/test_beaten_cap.py` | `test_D_12_73_the_phone_that_sent_nothing_also_gets_all_in_several_replies` | passing |
| D-12 | 2 | `server/tests/test_beaten_cap.py` | `test_D_12_73_a_version_that_is_left_out_takes_no_room` | passing |
| D-12 | 2 | `server/tests/test_beaten.py` | `test_D_12_74_the_answer_to_a_question_is_accepted` | passing |
| D-12, N-07 | 2 | `server/tests/test_beaten.py` | `test_D_12_74_N_07_older_conflicts_of_a_database_at_step_1_are_told_to_both` | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.75 the entry id with its last 12 digits replaced by the rev | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.75 valid on the phone and for the server with rev %i | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.75 D-12 asks the same with and without such records | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.76 Keep as it is: the pair record, unsent, and the entry byte for byte as it was | passing |
| D-12, D-04 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.76 D-04 Use the other version: the pair record and the edit on the row's rev | passing |
| D-12, D-05 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.76 D-05 Bring back: the pair record, the copy and its pair:back | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.76 D-12 two versions of the same JSON: one notice, one record for each, and one of them hides it | passing |
| D-12, D-07 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.76 D-07 %s: a failure at any write changes nothing | passing |
| N-09, D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | N-09.40 D-12.76 Undo of %s sets the pair record back to null, unsent, and the question is back | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.76 an answer to a Deleted notice writes no conflict record | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.82 answered on the other phone: %s writes nothing | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.82 the entry has the other version's values by now: nothing is written | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.82 an answer taken back (null) does not hide the question | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 hidden between two pages of a fetch, and no tap is taken | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 settled by the second page: never shown | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 the flag survives a restart and a reply that only takes offers | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 an app too old for a record: the question shows, it is not hidden until the update | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 a refused record does not keep the question hidden | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 hidden until the first sync is finished | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 hidden while the entry is not on this phone yet | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.84 60 settled questions and one older open one, over several pages: the open one is there | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.84 not cut after %s | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.84 not cut after a reply that only takes offers | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.84 answered ones go first, not those hidden for equal values or a missing entry | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.84 the replaced phone gets the conflict on one page and the entry on the next: it asks | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.84 values made equal by hand: hidden, and back when they differ again | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.84 a version this phone's change lost is shown, also once the entry has those values | passing |
| D-12, N-07 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.86 N-07 the listed question is shown and answered; the answered one stays answered | passing |
| D-12, N-10 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.87 N-10 %s works, and its Undo | passing |
| D-12, F-21 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.88 F-21 asks on both phones as medicine, and one answer takes it from both | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.89 a conflict on one lists nothing | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.92 Use the other version, and its Undo: one request with the entry edit | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.92 Bring back, and its Undo: the record, the entry and the copy | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.92 two questions on one entry answered: the entry goes once, with the first | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.92 a request with room for one item still takes both | passing |
| D-12, D-07, F-21 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.93 a diaper: the list is read, not an error | passing |
| D-12, D-07, F-21 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.93 a medicine: the list is read, not an error | passing |
| D-12, D-07, F-21 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.93 an answer that a sync brings, with no entry changed, takes the question from the list | passing |
| D-12, D-04 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.77 D-04 both phones ask about one conflict | passing |
| D-12, D-04 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.77 D-04 %s on phone %s: gone on the other after one sync | passing |
| D-12, D-04 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.78 D-04 apart: %s on Alex's phone, %s on Robin's, %s syncs first | passing |
| D-12, D-04 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.79 D-04 a third edit on phone %s, which knows the winner: the one question stays | passing |
| D-12 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.79 D-12.81 a third edit not knowing the winner: two questions, each settled by itself | passing |
| D-12, D-04 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.79 D-04 Use the other version against an unseen edit: one new question, the first stays settled | passing |
| D-12, D-05 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.80 D-05 the entry deleted %s the conflict: Bring back on one phone | passing |
| D-12, D-05 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.80 D-05 Bring back on both while apart: two copies, and "Logged twice?" asks | passing |
| D-12, D-07 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.83 D-07 a wiped phone shows nothing before its first sync is finished, then only what is open | passing |
| D-12, D-07 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.83 D-07 a phone restored to an older day shows only what is open, also between two pages | passing |
| D-12 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.83 D-12 a new number, and connecting again, change nothing | passing |
| D-12, D-09 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.83 D-09 a backup with answers, imported on a new phone: only what is open | passing |
| D-12, BKP-02 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.85 BKP-02 restored to between a conflict and its answer, %s syncs first | passing |
| D-12, BKP-02 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.85 BKP-02 restored to before the conflict: an open question stays listed, a settled one stays settled | passing |
| D-12, BKP-02 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.85 BKP-02 restored to before the conflict and the replaced phone offers first: both are asked once more | passing |
| D-12, BKP-02 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.85 BKP-02 restored with a new server id: what was settled is not asked again, what was open once | passing |
| D-12, F-04 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.90 F-04 both stop one timer: both ask, and one answer settles it | passing |
| D-12, F-04 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.90 F-04 a running copy of a stopped timer is not offered | passing |
| N-09 | 2 | `tests/unit/sync/conflict-sync.test.ts` | N-09.40 Undo of %s, %s the other phone synced: the question is back on both | passing |
| N-09 | 2 | `tests/unit/sync/conflict-sync.test.ts` | N-09.40 apart, %s and %s, the first takes its own back (%s syncs first, it had synced: %s) | passing |
| D-12, D-07 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 between two pages of a fetch, then %s: shown and answered | passing |
| D-12, D-07 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 disconnected during the first sync: shown | passing |
| D-12, D-07 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 connected again: hidden until the rest of the fetch is here | passing |
| D-12, D-07 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.83 the first sync alone hides: offers still under way after joining another server, no page to come | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.84 answered medicine questions go too, so a new question is listed | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.84 unanswered medicine questions never go: the list grows with them | passing |
| D-12 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.84 stays, although the entry has its values | passing |
| N-09 | 2 | `tests/unit/repo/sync-conflict.test.ts` | N-09.40 Use the other version, a third edit, Undo: the answer is null and the question is back | passing |
| D-12 | 2 | `server/tests/test_beaten_cap.py` | test_D_12_73_the_cap_takes_them_in_the_order_of_the_conflicts | passing |

## #266 A conflict question on both phones: simulation (ADR 0077)

The simulation's random steps include answers to a question (Keep as it is, Use the other version, Bring back) and their Undo. After the quiet end it checks, by `notices()`, that an open question is on both phones and a settled one on neither (design section 4.5). Checked with two temporary mutants, each of which the check reports as `question-hidden`: conflict questions always hidden, and the answer not written as a `pair:gone:` record. Not judged in a run where a list was full or a newer app's record is on the server.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-04, D-07, D-12, N-09, SYNC-19 | 2 | `tests/unit/sync/simulation.test.ts` | SYNC D-04 D-05 D-07 nothing is lost, silently changed or brought back | passing |

Long run of 2026-12-30: 20 minutes, 3 processes, seeds from 266000: 1,390 runs, 176,824 steps. Its faults in the check of the questions were mistakes of the check, corrected, but one seed. Open (`BT_SIM_SEED=n` replays each):

- Seed 266072, `question-hidden`, closed: a parent answers, the phone is backed up, the parent presses Undo, and the phone is restored to that backup. The phone still holds the answer as given and does not ask; the server holds no answer, so the other phone asks. Accepted in section 4.5; the simulation allows that case only, and the seed now passes.
- Seeds 266040 and 267356 (`silently-replaced`, another server), 266136 (`rev-fell`, a place), 267067 (the app cannot import its own export: `duplicate-timer`): each also happens with the simulation as it was at 1d065d1.

## #266 A conflict question on both phones: two browsers (D-12.91)

Playwright, the home build and the real local server (`npm run test:home`). First failed: Home did not show the question in WebKit or Chromium, because `notices()` threw `PrematureCommitError` inside Home's live query (the transaction was lost through `async` helpers awaiting one another) and `home.ts` turned that into no notices. `notices()` now awaits only Dexie inside its transaction; `home.ts` writes a failed read to the console and these tests fail on it. Passing in WebKit (the suite) and, run by hand, in Chromium.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-12, D-04, P-09, SYNC-19 | 2 | `tests/home-app/conflict.spec.ts` | D-12.91 SYNC-19 D-04 P-09 both Homes ask; the phone whose change was replaced taps "Keep as it is" and the button goes on the other phone | passing |
| D-12, D-04, P-09, SYNC-19 | 2 | `tests/home-app/conflict.spec.ts` | D-12.91 SYNC-19 D-04 P-09 both Homes ask; the phone whose change won taps "Use the other version" and the button goes on the other phone | passing |

## #275 The old copy on Pages (D-07, P-01, N-07)

Written before the code: failing until `old/`, `vite.old*.config.ts`, the npm scripts and the CI steps exist. The Playwright spec is run by hand (`npm run test:e2e:old`), not in CI. Step 3 of #275 (main stops deploying) is tested by the rows added below. "Shows the line after its next start" on the real phones is a system test.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| N-07 | 2 | `tests/unit/build/old-build.test.ts` | N-07 #275 the release build carries no trace of the mark | passing |
| D-07 | 2 | `tests/unit/build/old-build.test.ts` | D-07 #275 the old copy has the release files under the same names, plus one stylesheet | passing |
| D-07 | 2 | `tests/unit/build/old-build.test.ts` | D-07 #275 app script, assets, manifest and icons are byte-identical, so storage and backup file names are the release ones | passing |
| D-07, P-01 | 2 | `tests/unit/build/old-build.test.ts` | D-07 P-01 #275 index.html differs only by the line above the app and its stylesheet, and keeps the CSP | passing |
| P-01 | 2 | `tests/unit/build/old-build.test.ts` | P-01 #275 neither the line nor its stylesheet holds an address or a link | passing |
| D-07 | 2 | `tests/unit/build/old-build.test.ts` | D-07 #275 the line keeps the top safe area of the phone | passing |
| D-07 | 2 | `tests/unit/build/old-build.test.ts` | D-07 #275 the worker precaches the new stylesheet and has another version than the release, so an installed app updates | passing |
| D-07 | 2 | `tests/unit/build/old-build.test.ts` | D-07 #275 apart from version and precache list the worker is the release worker | passing |
| P-01 | 2 | `tests/unit/build/old-build.test.ts` | P-01 #275 the old copy passes the bundle check of the Pages build, with its size limit | passing |
| D-07 | 2 | `tests/unit/inspection/ci-workflow.test.ts` | D-07 #275 build:old builds the app and its worker, test:e2e:old runs its browser tests, and dist-old is git-ignored | passing |
| P-01 | 2 | `tests/unit/inspection/ci-workflow.test.ts` | P-01 #275 the jobs are test, e2e, server and sync: none deploys | passing |
| P-01 | 2 | `tests/unit/inspection/ci-workflow.test.ts` | P-01 #275 no step uploads a Pages artifact or builds the old copy | passing |
| D-07, N-07 | 2 | `tests/old/old-copy.spec.ts` | D-07 N-07 #275 the line is at the top of Home, a log form, Timeline and Settings and covers no control (320, 390) | failing (red at the handoff) |
| D-07 | 2 | `tests/old/old-copy.spec.ts` | D-07 #275 an entry can be logged and is still there after a reload (320, 390) | failing (red at the handoff) |
| D-07 | 2 | `tests/old/old-copy.spec.ts` | D-07 #275 the old copy works offline, line included | failing (red at the handoff) |
| D-07, N-07 | 2 | `tests/old/old-copy.spec.ts` | D-07 N-07 #275 the update shows the line, keeps the entry and still exports it | failing (red at the handoff) |
| D-09 | 2 | `tools/paper_logs/tests/test_convert.py` | test_d09_* (#246): the table is read, anything with two meanings is refused, ids are pinned and made from all an entry stores, one backup file per table that is replaced in one step or not at all, no option to choose a file, row order warning, zone and folder checks, messages and the command | passing |
| F-01 | 2 | `tools/paper_logs/tests/test_convert.py` | test_f01_diaper (#246) | passing |
| F-02 | 2 | `tools/paper_logs/tests/test_convert.py` | test_f02_* (#246): sleeps, next-day End, daylight saving, long nap, long night and overlap warnings | passing |
| F-03 | 2 | `tools/paper_logs/tests/test_convert.py` | test_f03_* (#246): bottle, breast and the older minute columns | passing |
| D-09, F-01, F-02, F-03 | 2 | `tests/unit/io/paper-logs-import.test.ts` | D-09 F-01 F-02 F-03 a backup made from paper logs (#246) | passing |
| D-05 | 2 | `tools/paper_logs/tests/test_convert.py` | test_d05_* (#246): every entry ever made stays in the file, rows gone or changed as deleted, deleted ids are never used again, versions never imported, undo without the table, two tables in one folder, foreign, damaged and older-version files left alone and ids checked against the entry, same time zone, a table with no unchanged row refused, warning for identical rows, a random chain | passing |
| F-16 | 2 | `tools/paper_logs/tests/test_convert.py` | test_f16_* (#246): the Place column, Home, names cleaned and limited as in the app, two spellings, counts per place | passing |
| D-05, D-09 | 2 | `tests/unit/io/paper-logs-import.test.ts` | D-05 D-09 one backup file of paper logs, changed and undone, against the real import (#246) | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.40 night 8 PM to 6 AM and nap 5 to 7 AM: night 6 h, nap 1 h, total 7 h on the day | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.40 a deleted night takes nothing from the nap; a deleted nap adds nothing to the night (D-05) | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.40 a nap that only touches the night end (night to 6 AM, nap 6 to 7 AM) stays a whole nap | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.40 a night inside a long nap splits its minutes, not its count: nap 1 to 5 PM, night 2 to 3 PM = total 4 h, night 1 h, one nap of 3 h | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.40 overlapping night sleeps count once in the day too: 1 to 3 AM and 2 to 4 AM = 180 min of night | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.41 naps 1:00 to 2:00 and 1:30 to 2:30: 90 min, count 1, naps.ms 90 min | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.41 the same nap from two phones, one in Chicago time, counts once (D-10) | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.41 touching naps (1 to 2 and 2 to 3) are one nap of 2 h; a gap of 1 minute keeps two | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.41 midnight: naps 11:30 PM to 12:30 AM and 11:45 PM to 1 AM merge to 90 min of naps.ms, 30 min on the day | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.42 adds 0 min and no nap; the total is the night | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.42 a nap with the same start and end as the night is not counted either | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.42 inside two touching nights (00:00-03:00 and 03:00-06:00) a 2 to 4 AM nap is wholly inside night sleep | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.42 a nap inside a night that began the evening before is not counted | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.43 300 random sets of sleeps (seed 274), on days of 23, 24 and 25 h | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.43 a $hours h day covered twice over (two nights and a nap) is exactly $hours h | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.44 a running night since 1 AM and a running nap since 3 AM: 6 h of night, no nap | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.44 a running nap since 5 AM and a running night since 6 AM: total 2 h, night 1 h, one nap of 1 h | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.44 a nap started this moment still counts as 1, with 0 min | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.45 day totals skip sleeps with a start or end that is not a number | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.45 the night card skips them too: one segment of 2 h, woke 0 | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.45 night card unchanged: overlapping 00:26-04:16Z and 03:00-06:00Z plus 06:30-09:52Z = 536 min, woke 1, longest 334; a nap over them changes nothing | passing |
| F-05 | 1 | `tests/unit/domain/last-feed.test.ts` | F-05.20 solids after a bottle are the last feed | passing |
| F-05 | 1 | `tests/unit/domain/last-feed.test.ts` | F-05.20 a bottle after solids is the last feed | passing |
| F-05 | 1 | `tests/unit/domain/last-feed.test.ts` | F-05.20 the start decides, not the end: solids 9:10 PM beat nursing 9:00 to 9:25 PM | passing |
| F-05 | 1 | `tests/unit/domain/last-feed.test.ts` | F-05.20 a running nursing timer wins over solids logged after it started | passing |
| F-05 | 1 | `tests/unit/domain/last-feed.test.ts` | F-05.20 only one of them: that one | passing |
| F-05 | 1 | `tests/unit/domain/last-feed.test.ts` | F-05.20 neither: undefined | passing |
| F-05 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | F-05.20 view model: solids 20 min ago after a bottle 1 h ago give 20 min | passing |
| F-05 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | F-05.20 view model: only solids logged: their time, not None yet | passing |
| F-05 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | F-05.20 view model: a running nursing timer still shows as running after later solids | passing |
| F-05 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | F-05.20 view model: solids older than the bottle change nothing | passing |
| S-13 | 1 | `tests/integration/home-totals.spec.ts` | S-13.46 two overlapping naps show as one nap with its merged time on Home | passing |
| F-05 | 1 | `tests/integration/home-totals.spec.ts` | F-05.21 solids logged after a bottle reset Last feed on Home; deleting them brings the bottle time back | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.45 day totals skip a finished sleep that ends before it starts: no extra nap of 0 min | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.45 the night card skips a finished night that ends before it starts: no extra segment | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.45 day totals skip a running sleep whose start is not a number | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.45 the night card skips a running night whose start is not a number | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.47 alone it adds nothing to the day or the night card | passing |
| S-13, S-01 | 1 | `tests/unit/domain/summary-overlap.test.ts` | S-13.47 it does not hide a real nap it overlaps | passing |
| F-05 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | F-05.22 view model: a nursing timer running 1 h, then a bottle and solids: still running since its start | passing |
| F-05 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | F-05.22 view model: two running feeds: the later start, in either order | passing |
| F-05 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | F-05.22 view model: a running sleep does not count as a running feed | passing |

## #283 Phase 4 piece 2: days, range reading and sleep figures (S-01, D-10, D-11)

Design stats-and-charts.md sections 3, 4.1, 4.2 and 7.1, table S-01.1 to S-01.9. The tests were written before the code (`src/domain/stats/days.ts` and `sleep.ts`, `src/repo/stats-read.ts`, `EntryRepository.statsRange`, the zone cache). The rows for the points the PM decided afterwards (design 3.3, 4.2, 7.1) came with the code. No screen yet, so no browser test; the chart of S-01 and S-08 are piece 3. Made-up entries: `tests/fixtures/stats.ts`.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.3 the week is seven contiguous days, oldest first, from 05:00Z to 05:00Z (D-11) | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.3 / TZ-04 the spring-forward day is 23 h and keeps 6, 12 and 18 by the clock | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.3 / TZ-04 the fall-back day is 25 h and keeps 6, 12 and 18 by the clock | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.3 one day, a year boundary, a leap day and 30 days | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.7 midnight edges: the first instant belongs to the day, the end to the next one | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.7 an instant before or after the range has no day | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.7 another home zone moves the same instant to another day (D-11) | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 sleep: before, first, counted, none, partial, partial, today | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 %s: before, first, counted, none, partial, partial, today | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 %s: a day with any entry is a real zero; no entry of any kind is none; no first or partial | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 a week with feeds and no sleep is none for sleep and counted for feeds | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 an empty log: %s is before on every finished day, and today is today | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 today stays today when the first entry is today | passing |
| S-01, D-05 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 deleted entries make no state (D-05) | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 sleep, evening half: a sleep that %s | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 sleep, night half: a sleep that %s | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 feeds and diapers: %s | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 / TZ-04 on the spring-forward day the evening of sleep starts at 4 PM by the clock | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 / TZ-04 on the fall-back day noon and 6 PM are by the clock | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.5 only counted days are in the mean, and the days left out are counted | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.5 a counted 0 is a real value | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.5 a counted day without a value is not in the mean | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.5 no counted day gives null, never 0 | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.1 total, night before, naps and longest stretch per day, with sleeps across midnight | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.1 S-19 the state of each day of the week, in each chart | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.1 the naps of each day, without their night minutes | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.1 a nap on the last day of a range sees the night that starts the next day | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.1 the first day of a range gets the whole night that began before it, and its stretch | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.1 nap plus night is the total on every day of the week | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.5 the averages: sleep per day over the full days 11 and 13, the longest stretch over 10 to 13 | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.2 8 PM to 6 AM is 10 h on the morning day and not on the evening day | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.2 the same 10 h from two %s entries | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.2 a gap of one minute keeps two stretches | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.2 a sleep ending one minute before or after midnight | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.2 a sleep ending exactly at midnight is the stretch of one of the two days, once, at full length | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.2 a counted day on which no stretch ended has none and is not in that average; its bar can pass 24 h | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.3 / TZ-04 spring forward: 10 PM to 6 AM is 7 h, all in the bar of the 14th | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.3 / TZ-04 fall back: 10 PM to 6 AM is 9 h, all in the bar of the 7th | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.3 / TZ-04 a %s h day: the night at its full length, and 12 h of naps without the night minutes | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.6 a night running since this evening is the stretch so far; it is tonight, not in the bar of today | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.6 a running night across midnight is whole in the bar of today, as is the stretch so far | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.6 a timer running exactly 24 h still counts | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.6 a timer running longer than 24 h is left out of every figure and reported | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.6 a long nursing timer is not reported as a sleep timer | passing |
| S-01, D-05 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.6 deleted entries are ignored, running and forgotten ones too (D-05) | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.6 an entry that starts after now is left out until its time comes | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.6 a sleep that is neither nap nor night is in no figure | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.5 an empty log: every figure is empty and every average is null | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.7 naps logged in Tokyo and Los Angeles fall on the day of the New York clock (D-10, D-11) | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 an empty store | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 live entries of all kinds, by start, with the clock reading | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 finds sleeps and feeds that began before the range, up to 2 days before | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 finds a running timer whatever its age | passing |
| S-01, D-05 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 / D-05 deleted entries are not returned, running ones neither | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 counts the entries that cannot be read and leaves them out | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 first is the earliest start of each group, however old | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 first skips deleted entries | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.6 a timer forgotten for 40 days is reported, not added | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 a nap at the end of a past range: the night that starts after the range is seen | passing |
| S-01 | 4 | `tests/unit/time/zone-cache.test.ts` | S-01.9 %s is a zone, asked twice | passing |
| S-01 | 4 | `tests/unit/time/zone-cache.test.ts` | S-01.9 "%s" is no zone, asked twice | passing |
| S-01 | 4 | `tests/unit/time/zone-cache.test.ts` | S-01.9 offsets are still no named zone but a valid one, and other values are neither | passing |
| S-01 | 4 | `tests/unit/time/zone-cache.test.ts` | S-01.9 a name checked before builds no formatter, for a right and a wrong name | passing |
| S-01 | 4 | `tests/unit/time/zone-cache.test.ts` | S-01.9 the cache holds at most 200 names and still answers right | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.2 a sleep ending exactly at 00:00 counts on the day that is ending | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 of the 24 hours after the range only the naps and nights are returned, and none is counted | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 a night %s, after the range, adds to no day, nor does the evening before it | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 a timer over 24 h does not make a day first | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 first skips entries that cannot be read | passing |
| S-01, S-09 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 / S-09 outings are read from 2 days before the Monday of the first week, other kinds not | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 at exactly midnight the day that ended is over and the new one is today | passing |
| S-01 | 4 | `tests/unit/domain/stats-days.test.ts` | S-01.4 a first entry at exactly 00:00 makes its day first and the day before it before | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.5 makes no day full, is no stretch, adds no minute and puts no 0 in an average | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.5 a first sleep of no length makes its day neither first nor full | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.5 a sleep just started is no stretch | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.2 a %s from 00:00 gives the same longest stretches for a range of one day or two | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 first and the states of an entry at exactly now | passing |
| S-01, D-11 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 / D-11 the read window follows the home zone at both ends | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 reads the entries only through an index and a range, never the whole table | passing |
| S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-01.8 writes nothing, and returns the entries without the local fields | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 two charts of time with one column per day, in order, with its state | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 sleep per day is the night before, then the naps; a day without data is null and a real zero is 0 | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 longest stretch is one part; a day on which no sleep ended is a gap, not 0 | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 an empty log: every column is a gap, today too, and there is no average | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 thirty days give thirty columns and thirty rows | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 the average is over the full days, shown with their number | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 the fixture week: 11 h 20 min over 1 full day, and a longest stretch of 8 h 40 min over 3 | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 one full day is "1 full day" | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 the note names the days left out: today, the first day, the partly logged ones | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 no note about days when none is left out | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 no full day: no average, and the words say so | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 entries that cannot be read give a line with their number | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 a sleep timer running for more than 24 hours gives its line | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 a day with night and nap reads as total, night before and naps | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 every column of both charts has words; gaps, partly logged days and today say what they are | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 the table rows are the columns, with the values in words | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 under an hour is said in minutes | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 the night the clock goes back is 11 h, all in the bar of the 25-hour day | passing |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.10 the night the clock goes forward is 9 h, all in the bar of the 23-hour day | passing |
| S-01 | 4 | `tests/unit/ui/stats-bars.test.ts` | S-01.10 the two sleep charts of the wireframe: 0 5 10 15 h and 0 4 8 h | passing |
| S-01 | 4 | `tests/unit/ui/stats-bars.test.ts` | S-01.10 %s up to %d: from 0, even steps, 2 or 3 lines above 0, reaching the highest value | passing |
| S-01 | 4 | `tests/unit/ui/stats-bars.test.ts` | S-01.10 %s with nothing to show still has an axis above 0 | passing |
| S-01 | 4 | `tests/unit/ui/stats-bars.test.ts` | S-01.10 10 h night and 3 h nap on a 15 h axis of 150 px | passing |
| S-01 | 4 | `tests/unit/ui/stats-bars.test.ts` | S-01.10 a real zero is a short mark on the baseline | passing |
| S-01 | 4 | `tests/unit/ui/stats-bars.test.ts` | S-01.10 a part of 0 under another takes no room: the nap stands on the baseline | passing |
| S-01 | 4 | `tests/unit/ui/stats-bars.test.ts` | S-01.10 %d columns in %d px: equal, in order, apart and inside | passing |
| S-01 | 4 | `tests/unit/ui/stats-bars.test.ts` | S-01.10 a tap picks the nearest column, also left of the first and right of the last | passing |
| S-01, N-02 | 4 | `tests/unit/ui/stats-tokens.test.ts` | S-01.13 %s: on %s night is %s and nap %s, each at least 3:1 with the card; text 4.5:1 | passing |
| S-01, N-02 | 4 | `tests/integration/stats-chart-parts.spec.ts` | S-01.13 <light\|dark>: solid, hollow, zero and gap differ in shape, not only in colour (N-02) | passing |
| S-01, N-02 | 4 | `tests/integration/stats-chart-parts.spec.ts` | S-01.13 <light\|dark>: marks are at least 3:1 and text 4.5:1 with the card | passing |
| S-01, N-02 | 4 | `tests/integration/stats-chart-parts.spec.ts` | S-01.13 at <320\|375\|412> px: 7 and 30 days fit, text is at least 12 px | passing |
| S-01, N-02 | 4 | `tests/integration/stats-chart-parts.spec.ts` | S-01.13 7 days are labelled by weekday and the axis in hours | passing |
| S-01, N-02 | 4 | `tests/integration/stats-chart-parts.spec.ts` | S-01.13 30 days label the Mondays only | passing |
| S-01, N-02 | 4 | `tests/integration/stats-chart-parts.spec.ts` | S-01.13 the drawing is one image named by the title and the average | passing |
| S-01, N-02 | 4 | `tests/unit/ui/stats-legend.test.ts` | S-01.10 sleep per day names its series; longest stretch has none, and without a gap no legend | passing |
| S-01, N-02 | 4 | `tests/unit/ui/stats-legend.test.ts` | S-01.10 N-02 longest stretch with a gap names only the dashed box, for both of its reasons | passing |
| S-01, N-02 | 4 | `tests/unit/ui/stats-legend.test.ts` | S-01.10 a full day of night sleep only: night before alone | passing |
| S-01, N-02 | 4 | `tests/unit/ui/stats-legend.test.ts` | S-01.10 night, nap, a day left out and a gap: all four, in this order | passing |
| S-01, N-02 | 4 | `tests/unit/ui/stats-legend.test.ts` | S-01.10 nothing logged at all: only that | passing |


## #285 The night on Home starts at 4 PM (S-13, ADR 0030 amendment 2)

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.50 starts at 15:59 and at noon are out; 16:00, 17:30 and 18:00 are in | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.50 a night of three sleeps, the first at 16:30: asleep, wake-ups and longest include it; a 17:00 nap does not | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.50 a nap at 17:00 today stays in the day naps and never turns the card into "tonight" | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.51 "tonight" from 16:00: a night sleep started at 16:00 EST, now 16:00 and 16:10 | passing |
| S-13 | 1 | `tests/unit/domain/summary.test.ts` | S-13.51 after 16:00 with no night sleep since 16:00 it stays last night: one started at 15:59 does not count | passing |
| TZ-04, S-13 | 1 | `tests/unit/domain/summary.test.ts` | TZ-04 S-13.52 %s %s: "tonight" starts at wall-clock 16:00 on the change day (test.each: fall back 2026-11-01, spring forward 2026-03-08) | passing |
| D-11, S-13 | 1 | `tests/unit/domain/summary.test.ts` | D-11 S-13.53 home zone Asia/Kolkata (UTC+5:30): the window and "tonight" use 16:00 there (10:30Z) | passing |
| S-13 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | S-13.54 stored sleeps read as Home reads them (yesterday and today) keep the 16:00 and 17:30 starts | passing |
| S-13 | 1 | `tests/integration/home-totals.spec.ts` | S-13.55 last night includes a night sleep from 4:30 PM yesterday (#285) | passing |

## #288 piece 3b: Stats screen, Sleep tab, refresh and measurement (design stats-and-charts.md 3, 5, 6, 7)

Tests written before the code. Made-up week: `tests/integration/stats-support.ts`. All pass on webkit-iphone-13 and chromium-android (2026-12-30). The Pages build was over its 140 kB limit with this piece; the limit is now 200 kB (N-04, decision 437), see #288.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-01 | 4 | `tests/unit/ui/router-stats.test.ts` | S-01.11 %s is a Stats route and formats back to itself; the tab and the range are told apart; %s has an unknown tab or range, so it is the overview | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.11 <hash> shows Sleep with 7 days | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 Stats is the third item in the bar and opens the Overview with 7 days | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 no tab leads to a screen that is not built | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 7 days: average, bars, legend, what is left out, and the longest stretch | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 the chosen day starts at yesterday; ‹ and › step through the days and stop at both ends | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 a tap in the chart chooses the day, and Open day shows that day in the Timeline | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 the table says what the bars show, day by day | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 30 days: the range, the average, the bars, the days left out and 30 table rows | passing |
| S-01, D-11 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 D-11 the days are the home zone days, and the screen says so | passing |
| S-01, D-10 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 D-10 on the spring forward night today counts the whole night of 9 hours | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 an empty log: both charts say that nothing is logged and draw no average | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 a failed read shows words and Try again, not a blank or half drawn screen | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 Stats works offline | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.14 N-02 at <320\|375\|412> px (also with large text): no side scrolling and targets of at least 48 px | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.15 two incoming changes inside the pause redraw once, after it, and keep the chosen day, scroll, table and focus | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.15 a change that leaves the sleep figures as they are redraws nothing | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.15 a save from this screen (Undo) redraws once and keeps the chosen day | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.15 nothing is read or redrawn for Stats once it is left | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.15 while a sleep timer runs the figures move on | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.16 midnight moves the range of <7\|30> days | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.16 coming back to the app days later moves the range, over the new year | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.16 Back leaves Stats in one step, also after changing the range, and focus stays on the pressed button | passing |
| S-08 | 4 | `tests/unit/domain/stats-speed.test.ts` | S-08.1 take under 200 ms (best of 5) | passing (sleep, feeds, diapers, the 24-hour pattern, settling and the Health figures together, #291, #292, #293) |
| S-08 | 4 | `tests/unit/domain/stats-speed.test.ts` | S-08.1 the made-up 2 years have about one outing a day, under 17,000 entries in all | passing |
| S-08 | 4 | `tests/integration/stats-speed.spec.ts` | S-08.2 with 2 years of data each chart is drawn in time after the tap, on Sleep at 7 and 30 days (median of 3 under 1 s) | passing |
| P-09 | 1 | `tests/unit/inspection/source-scan.test.ts` | P-09 decision 430 the URL scan allows the SVG namespace in ui/charts/svg.ts and still catches everything else | passing |

## #288 Phase 4 piece 3: fix round after the review (S-01, N-02)

Made-up entries only.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.15 steady saves cannot hold the redraw back for more than 2 s | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.15 once Stats is left, coming back to the app reads nothing and subscribes to nothing | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.15 leaving Stats stops watching the width of all charts | passing |
| S-01 | 4 | `tests/integration/stats-refresh.spec.ts` | S-01.15 an entry a few minutes ahead joins the figures when the clock reaches it | passing |
| S-01 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 an entry that cannot be read is left out, and the screen says so | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.13 N-02 the chosen day is announced when the parent changes it, and not before | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.13 N-02 the longest stretch names its dashed box when it shows one, and has no legend otherwise | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.13 30 days: each run of days without a bar is one dashed box, in both charts | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 N-02 Try again keeps the focus when the read fails again, and moves it to the heading when it works | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 N-02 Try again by a tap, which leaves no focus in WebKit, still ends on the heading | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 N-02 a read the parent did not ask for never moves the focus | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 N-02 Try again by a tap keeps the focus on it when the read fails again | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 N-02 a parent who moves on before Try again answers keeps their place, whether the read fails or works | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.12 N-02 a read the parent did not ask for leaves nothing focused, before and after a press of Try again | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.14 the durations of the chosen day line do not break; the spoken text and the table keep plain spaces | passing |
| S-01, N-02 | 4 | `tests/integration/stats-screen.spec.ts` | S-01.14 N-02 at 320 px with <20px\|24px> text and the tables open: nothing sticks out | passing |
| S-01, N-02 | 4 | `tests/integration/stats-chart-parts.spec.ts` | S-01.13 7 days: one box from the first to the last day of each run, a single day as before | passing |
| S-01, N-02 | 4 | `tests/integration/stats-chart-parts.spec.ts` | S-01.13 30 days: one box from the first to the last day of each run, a single day as before | passing |

## #290 Phase 4 piece 4a: feed and diaper figures (S-02, S-03, F-05)

Design stats-and-charts.md sections 3, 4.3 and 4.4 (with decision 431), table S-02.1 to S-02.5, S-02.7 and S-03.1. The tests were written before the code (`src/domain/stats/feeds.ts` and `diapers.ts`). Figures only: the tabs (S-02.6, S-03.2) are not in this part. A row with `%s` or `%h` stands for each of its cases.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 wet and dirty per day, "both" in each | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 the state of each day | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 the averages use the counted days; a day with wet only has a real 0 for dirty | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 counted days with wet only give an average of 0 dirty, not none | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 an empty log: zeros and null averages | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 other kinds of entries are no diapers | passing |
| S-03, D-05 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 D-05 deleted diapers are ignored | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 a diaper that is ahead of the clock waits until its time | passing |
| S-03, D-10, D-11 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 one minute before midnight and midnight itself are on two days | passing |
| S-03, D-10, D-11 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 D-10 the last millisecond of the range is on its last day, the next one is outside | passing |
| S-03, D-10, D-11 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 TZ-04 the %s h day holds its first and last minute | passing |
| S-03, D-10, D-11 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 D-11 the days are those of the home zone | passing |
| S-03, S-13 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.1 S-13 every day of the week equals summarizeDay | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 the days and their states | passing |
| S-02, F-05 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 feeds per day with the split into breast, bottle and solids (F-05) | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 bottle volume per day, in oz | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 nursing time per day, left and right | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 the averages use the counted days, the 10th, 11th and 13th | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 the average time between feeds, with the number of pairs | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 the time between feeds of each day, hollow days too | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 the range average is over all pairs of counted days, not over the days averages | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 an empty log: zeros, null averages and no pair | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 other kinds of entries are no feeds | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 a pair across a day without feeds does not count | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 a day with one feed after a gap has no time between feeds, not 0 | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 a pair across midnight between counted days counts | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 a pair from a partly logged day does not count | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 the day before the range counts for the pair into its first day | passing |
| S-02, S-01 | 4 | `tests/unit/repo/stats-read.test.ts` | S-02.2 S-01.8 solids as the last feed of the day before the range make the pair into its first day | passing |
| S-02, D-11 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 D-11 the day before the range is a day of the home zone | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 a partly logged day before the range gives no pair | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 the first day, a partly logged day and today have a value but no pair in the range average | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 today takes the pair across midnight from a counted day | passing |
| S-02, D-05 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 D-05 a deleted feed is in no figure and its neighbours make the pair | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 an entry that starts after now is left out until its time comes | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.3 nursing 2:00 to 2:20 and a bottle at 2:25 are 2 feeds, 25 min apart | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.3 two feeds at the same time are 2 feeds with 0 between them | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.3 two feeds at the same moment and no other give a real 0, not null | passing |
| S-02, F-05 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.3 F-05 solids take part in the pairs | passing |
| S-02, F-05 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.3 F-05 a day of solids alone is a logged feed day | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.4 the day has the known amounts and says how many bottles lack one | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.4 that day is not in the volume average, and is in the feeds average | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.4 a counted day without a bottle is a real 0 | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.4 a day whose only bottle has no amount is at least 0 and gives no volume average | passing |
| S-02, F-13 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.5 the %s setting converts, then rounds the sum once | passing |
| S-02, F-13 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.5 the same entries in the other unit | passing |
| S-02, F-13 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.5 a day without bottles carries the unit of the setting | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 is cut at midnight; the feed counts on the day it started | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 the first day of a range gets its part of a feed that began before it | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a pause between two sides is not nursing time | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a feed of length 0 makes the day "at least" and leaves it out of the nursing average | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a stopped feed whose sides all have length 0, with a break between them, is "without a length" | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a feed with one side of length 0 and one with a length has a length | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a running nursing timer counts up to now | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a running timer across midnight is split | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a timer running exactly 24 h still counts; a longer one is left out | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a nursing timer over 24 h is in no figure and no day state, and is reported | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a nursing timer over 24 h makes no pair with the feeds around it | passing |
| S-02, D-05 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 D-05 a deleted or a stopped long feed and a long sleep timer are not reported | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a running nursing timer of length 0 is not "without a length": %s | passing |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 a stopped feed of length 0 today is "without a length" | passing |
| S-02, D-05 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 D-05 a deleted nursing feed adds no time | passing |
| S-02, D-10, D-11 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 TZ-04 spring forward: the time between feeds is the real time | passing |
| S-02, D-10, D-11 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.2 TZ-04 fall back: the time between feeds is the real time | passing |
| S-02, D-10, D-11 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 TZ-04 nursing across the %s is 20 real minutes | passing |
| S-02, D-10, D-11 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 D-11 the days are those of the home zone, not of the computer or of the entry | passing |
| S-02, D-10, D-11 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.7 D-11 nursing time is cut at the midnight of another home zone | passing |
| S-02, D-10, D-11 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 a feed at midnight belongs to the day that starts | passing |
| S-02, S-13 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.1 S-13 every day of the week equals summarizeDay (%s) | passing |

## #291 Phase 4 piece 5a: the figures of the 24-hour pattern (S-04, D-10, D-11)

Design stats-and-charts.md sections 3 and 4.5, table S-04.1 to S-04.3, ADR 0079, 0080 and 0084. The tests were written before the code (`src/domain/stats/pattern.ts`). Figures only: the words of each row (S-04.3), the drawing and the table (S-04.4) are not in this part. A row with `%s` stands for each of its cases.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a night across midnight is on two rows: up to 1440 and from 0 | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 one row is exactly the day, its states, bars, sleeps, feeds, now and clock change | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 overlapping sleeps, nap and night alike, are one piece | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 sleeps that touch are one piece; one minute apart they are two, in time order | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 sleeps that overlap across midnight are one piece on each row | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a sleep that ends exactly at midnight reaches 1440 and leaves nothing on the next row | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a sleep that starts exactly at midnight is from 0 and leaves nothing on the row before | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a sleep from before the range gives the first row its part; one wholly before gives nothing | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a range that ends before today is cut at its last midnight and has no now | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 the rows come in the order of the days given, and only today has a now | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 with no entries every row is empty | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a running timer ends at now | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a running timer across midnight is on two rows | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a timer running exactly 24 h is drawn | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a forgotten timer, over 24 h, is left out and hides nothing else | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a finished sleep that ends a few minutes ahead of the clock is cut at now | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 an entry that starts after now is left out until its time comes | passing |
| S-04, D-05 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 D-05 deleted sleeps are not drawn and join nothing | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a sleep of no length, finished or just started, gives no piece | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a sleep of another type, or one that ends before it starts, is not drawn | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 at exactly midnight today starts at 0 and the running sleep is all on the row before | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.1 a timer with seconds is placed within its minute and keeps its true times | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 a sleep over the change is cut there, the skipped hour stays empty and the table has one sleep | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 a sleep that ends exactly at the change ends at 2:00, with no second piece | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 a sleep that starts exactly at the change starts at 3:00 | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 feeds are placed by the clock, not by the time since midnight | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 a night from the evening before lines up on both rows | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 now after the change is placed by the clock | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 the change is named on today also before it has happened | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 a sleep over the change is cut there and both parts are placed by the clock | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 1:30 AM twice is at the same place twice, with both true times | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 a waking hidden by the other pass of the hour is still two sleeps for the table | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 a sleep that ends exactly at the change ends at 2:00 | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 a sleep that starts exactly at the change starts at 1:00 | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 a feed late in the 25-hour day is at its clock time | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 now in the first and in the second pass of the hour is at the same place | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 %s: every piece and feed lies within the row | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 forward: the skipped half hour is empty | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 back: the repeated half hour is drawn in the same place | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 forward at midnight: the evening runs to 1440 and the next row starts after the empty hour | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 back to midnight: the first hour is drawn twice on the day that starts | passing |
| S-04, D-10 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-10 back at the end of a day: the last hour is drawn twice and that day is named | passing |
| S-04, D-11 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-11 another home zone moves sleep, feeds, midnight and now | passing |
| S-04, D-11 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.2 D-11 an entry logged in another zone is placed by the home clock | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.3 feeds but no sleep: sleep state none, feeds kept | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.3 feeds when no sleep was ever logged: sleep state before, feeds kept | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.3 sleep but no feeds: feed state none, sleep kept | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.3 a week: each row has both states, and a partly logged day is drawn as it is | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.3 every feed is kept, in time order, also two at one time | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.3 a feed is on the day it starts, at midnight on the day that begins | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.3 a running nursing timer and a feed at now have their dots | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.3 a nursing timer running exactly 24 h has its dot, a forgotten one has none | passing |
| S-04, D-05 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.3 D-05 deleted feeds have no dot | passing |
| S-04 | 4 | `tests/unit/domain/stats-pattern.test.ts` | S-04.3 diapers, outings, medicine and temperature are neither sleep nor feeds | passing |
| S-04, D-10 | 4 | `tests/unit/time/clock-spans.test.ts` | S-04.2 D-10 an ordinary day is one part, from its own 00:00 | passing |
| S-04, D-10 | 4 | `tests/unit/time/clock-spans.test.ts` | S-04.2 D-10 forward: two parts, cut at the change, the second with its 00:00 an hour earlier | passing |
| S-04, D-10 | 4 | `tests/unit/time/clock-spans.test.ts` | S-04.2 D-10 back: two parts, the second with its 00:00 an hour later | passing |
| S-04, D-10 | 4 | `tests/unit/time/clock-spans.test.ts` | S-04.2 D-10 a change of 30 minutes | passing |
| S-04, D-10 | 4 | `tests/unit/time/clock-spans.test.ts` | S-04.2 D-10 a day that begins at the change is one part, and 00:00 of its clock is before its start | passing |
| S-04, D-10 | 4 | `tests/unit/time/clock-spans.test.ts` | S-04.2 D-10 a change in the last hour of a day | passing |

## #292 Phase 4 piece 6a: the settling figures (S-15, D-10, D-11)

Design stats-and-charts.md sections 3.3, 4.6 and 4.7, table S-15.1 and S-15.2, ADR 0081, decision 433. The tests were written before the code (`src/domain/stats/settling.ts`, and `isHome` in `src/domain/places.ts`). Figures only: the drawing, the away sign, legend and table (S-15.3) and the sleep by location figures (S-16) are not in this part; of S-16 only what counts as Home is.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 the rows are the days of the range, in order | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 the fixture week: the rating per night and the number of ratings behind it | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 the fixture week: the rating per nap day and the number of ratings behind it | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 the fixture week: the nights with sleep away from Home | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 the result is exactly the days and the two range averages | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a sleep without a rating is left out and is no 0 | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 with no entries every night and day is null with no rating, and so are the averages | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a range with sleeps but no rating has null, not 0 | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 nights and naps are never mixed, also at the same hours | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a nap that overlaps a night sleep keeps its rating with the naps | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 two rated night sleeps that overlap are two ratings | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a nap is on the day it starts, up to and from midnight | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 other kinds of entries and sleep of another type are in no figure | passing (#292) |
| S-15, S-16 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 S-16 one sleep away among sleeps at Home marks the night | passing (#292) |
| S-15, S-16 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 S-16 an away night without a rating is marked and has no rating | passing (#292) |
| S-15, S-16 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 S-16 an away nap marks no night | passing (#292) |
| S-15, S-16 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 S-16 Home is the place with the id of Home, whatever name the entry kept | passing (#292) |
| S-15, S-16 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 S-16 a typed place with another name is away | passing (#292) |
| S-15, S-16 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 S-16 a night at a typed place named like Home is not marked as away | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 tonight after midnight: a running night sleep counts at once | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a night sleep rated as it starts, of no length yet, counts at once | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a stopped sleep of no length keeps its rating | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a running nap counts in today’s rating | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 the state of the day plays no part: the first day, partly logged days and today count | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a forgotten timer, over 24 h, gives no rating and marks no night | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a forgotten nap timer gives no rating | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a timer running exactly 24 h still counts | passing (#292) |
| S-15, D-05 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 D-05 a deleted sleep gives no rating and marks no night | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.1 a sleep that starts after now is left out until its time comes | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 11:59 AM belongs to that morning’s night, noon to the next | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 3 PM, 4 PM, 11:59 PM, midnight and the next morning are one night | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 the first night of the range takes the night sleeps from noon of the day before | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 the last night of a past range ends at noon of its last day | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 up to midnight this evening’s rating is in no row and not in the range average | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 from midnight this evening’s rating is in the new day’s row and in the range average | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 naps of the day before and the day after the range are in no figure | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 the fixture week: the night average is over all 8 ratings, in 5 nights | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 the fixture week: the nap average is over all 6 ratings, on 4 days | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 a 30-day range takes its ratings from the first night to the last | passing (#292) |
| S-15, D-10 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 D-10 TZ-04 spring forward: each night still ends at noon by the clock | passing (#292) |
| S-15, D-10 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 D-10 TZ-04 spring forward on the day before the range: its noon starts the first night | passing (#292) |
| S-15, D-10 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 D-10 TZ-04 fall back: each night still ends at noon by the clock, both 1:30s in it | passing (#292) |
| S-15, D-10 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 D-10 TZ-04 fall back on the day before the range: its noon starts the first night | passing (#292) |
| S-15, D-10 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 D-10 TZ-04 naps on the days the clocks change stay on their day | passing (#292) |
| S-15 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 1 ms before noon belongs to that morning’s night, noon to the next | passing (#292) |
| S-15, D-10 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 D-10 TZ-04 a range starting on the spring forward day: its first night starts at noon the day before | passing (#292) |
| S-15, D-10 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 D-10 TZ-04 a range starting on the fall back day: its first night starts at noon the day before | passing (#292) |
| S-15, D-11 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 D-11 noon and midnight are those of the home zone, not of New York or the computer | passing (#292) |
| S-15, D-11 | 4 | `tests/unit/domain/stats-settling.test.ts` | S-15.2 D-11 a sleep logged in another zone goes by the home zone | passing (#292) |
| S-16 | 4 | `tests/unit/domain/places.test.ts` | S-16 placeId home is Home, whatever name the entry carries | passing (#292) |
| S-16 | 4 | `tests/unit/domain/places.test.ts` | S-16 a typed place with Home’s name in other case and spacing is Home | passing (#292) |
| S-16 | 4 | `tests/unit/domain/places.test.ts` | S-16 a typed place with another name is away | passing (#292) |
| S-16 | 4 | `tests/unit/domain/places.test.ts` | S-16 a saved place with another name is away | passing (#292) |
| S-16 | 4 | `tests/unit/domain/places.test.ts` | S-16 a saved place whose present name is Home’s is Home | passing (#292) |
| S-16 | 4 | `tests/unit/domain/places.test.ts` | S-16 a removed place goes by the name on the entry, not by the removed record’s | passing (#292) |
| S-16 | 4 | `tests/unit/domain/places.test.ts` | S-16 a placeId that is not in the list goes by the name on the entry | passing (#292) |
| S-16 | 4 | `tests/unit/domain/places.test.ts` | S-16 an entry with an old name of a renamed place goes by the present name | passing (#292) |
| S-16 | 4 | `tests/unit/domain/places.test.ts` | S-16 after Home is renamed a typed "Home" is away and the new name is Home | passing (#292) |
| S-16 | 4 | `tests/unit/domain/places.test.ts` | S-16 with no Home record in the list only placeId home is Home | passing (#292) |

## #293 Phase 4 piece 8a: the Health figures (S-11, S-12, D-10, D-11)

Design stats-and-charts.md sections 3, 4.9 and 4.10, table S-11.1, S-11.2 and S-12.1, ADR 0032, decision 219. The tests were written before the code (`src/domain/stats/care.ts`). Figures only. Not in this part: the drawing and words (so S-11.3 and S-12.2 have no test yet), the fever line setting (S-12.3, S-12.4, piece 9). The order of the medicine cards was decided after the first tests (decision 434): newest dose first, at the same moment by name, then key.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 the fixture week has one row per medicine, Tylenol and Motrin, each with its name | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 the time since the last dose is counted from the newest dose of each medicine | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 doses per day of each medicine, for the days of the range in order | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 the figures hold the names, the newest start and the counts and nothing else: no amount, total or average | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 the dose given changes no figure: amounts are never added up | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 two doses at the same moment are two doses | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 a dose entered later for an earlier time is counted on its day and does not become the newest | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 entries handed over in no order of time: the newest dose, its name and the counts are still right | passing (#293) |
| S-11, D-05 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 D-05 a deleted dose is not the newest and is not counted | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 a dose ahead of the clock is not the newest and is not counted until its time comes | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 a dose that starts exactly now is the newest | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 a dose ahead of the clock is counted as left out; one that starts exactly now is not | passing (#293) |
| S-11, D-05 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 D-05 a deleted dose ahead of the clock and a temperature ahead of it are not counted as left out | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 just after midnight the newest dose is still the one of the evening before | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 a dose just before the range does not list its medicine; one at its first midnight does | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 a dose before the range is in no day of a listed medicine | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 in a past range the time since is still from the newest dose, also one after the range | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.2 equal labels with different product ids stay apart | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.2 similar names are never merged | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.2 the two built-in names are one medicine each, apart from a product with the same name | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.2 a dose with another name and no product id is not lost, nor merged with a product of that name | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.2 a dose without a product id whose name is another product’s id stays apart from that product | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.2 a product whose name differs between doses is one medicine, named as on its newest dose | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.2 two doses of one product at one moment: the name is that of the one Home shows | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.2 a logged day without a dose is counted with 0; a day with nothing logged is not | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.2 days before the first dose of any medicine are "before"; after it, a medicine not yet given has 0 | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.2 with no medicine logged the list is empty | passing (#293) |
| S-11, D-10 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 D-10 a dose at midnight belongs to the day that begins | passing (#293) |
| S-11, D-10 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 D-10 TZ-04 spring forward: each dose is counted on its day of 23 hours or 24 | passing (#293) |
| S-11, D-10 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 D-10 TZ-04 fall back: both 1:30s and 11:30 PM are on the day of 25 hours | passing (#293) |
| S-11, D-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 D-11 days and midnight are those of the home zone, not of New York or the computer | passing (#293) |
| S-11, D-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 D-11 a dose logged in another zone goes by the home zone | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 three medicines, entered in another order, come newest dose first | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 an older dose entered last does not move its medicine up | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 newest doses at the same moment go by name, then key, whenever they were entered | passing (#293) |
| S-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-11.1 a medicine with no product id and no built-in name goes by its name, apart from a product of that name | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 100.3, 100.4 and 38.0 °C: at or above the line in °F, shown in the phone’s unit, US | passing (#293) |
| S-12, F-13 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 F-13 on a metric phone the values are in °C and the same readings are at or above the line | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 the comparison is in °F rounded to 2 decimals, whatever the unit stored or shown | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 a line set as 38.0 °C is the line at 100.4 °F, on both phones | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 a line set in °C is converted: 37.5 °C is 99.5 °F | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 the given line is used, not 100.4 | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 a value stored in the phone’s unit is not rounded, as on Home | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 each reading has its time, value and method, on its day | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 two readings at the same moment are both there | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 readings before the range or ahead of the clock are not in it | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 a past range holds no reading after its last day | passing (#293) |
| S-12, D-05 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 D-05 a deleted reading is left out, also from the state of its day | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 the states of the days go by the first reading, not by the first dose | passing (#293) |
| S-12 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 with no reading every day of the range is there, empty | passing (#293) |
| S-12, D-10 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 D-10 a reading at midnight belongs to the day that begins | passing (#293) |
| S-12, D-10 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 D-10 TZ-04 spring forward: readings stay on their day of 23 hours | passing (#293) |
| S-12, D-10 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 D-10 TZ-04 fall back: the two 1:30s are in true order on one day | passing (#293) |
| S-12, D-11 | 4 | `tests/unit/domain/stats-care.test.ts` | S-12.1 D-11 the day of a reading is that of the home zone, wherever it was logged | passing (#293) |
## #294 An unreadable medicine record that may be a later dose (S-18, F-20)

| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.1 an unreadable dose 1 h ago, newer than the readable one 5 h ago, is reported by its start | passing |
| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.2 it is reported when there is no readable dose to show | passing |
| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.3 a dose whose amount is not a number is as unreadable as one with no details | passing |
| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.4 nothing is reported with no records, with readable doses only, or when the unreadable one is older | passing |
| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.5 of several, the newest unreadable one is reported, also with an older one behind the dose shown | passing |
| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.6 the 24 h border: exactly 24 h old is out, one millisecond younger is in | passing |
| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.7 a record ahead of the clock does not count, one at this moment does | passing |
| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.8 a deleted unreadable record does not count | passing |
| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.9 a later dose that is deleted or ahead of the clock is not shown, so it does not hide the unreadable one | passing |
| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.10 an unreadable temperature is not reported | passing |
| S-18, F-20 | 1b | `tests/unit/repo/unreadable-dose.test.ts` | S-18 F-20 #294.11 asking changes no record, and a record that can be read again is no longer reported | passing |
| S-18, F-20 | 1b | `tests/unit/repo/latest-care.test.ts` | S-18 F-20 #294 latestCare for one product skips a record with no details and returns the readable dose | passing |
| S-18, F-20 | 1b | `tests/integration/unreadable-dose.spec.ts` | S-18 F-20 #294 an unreadable dose 1 h ago: Home keeps the 5 h dose on the tile and says a later one may be missing | passing |
| S-18, F-20 | 1b | `tests/integration/unreadable-dose.spec.ts` | S-18 F-20 #294 with no dose to show, the line stands alone where the care tiles are | passing |
| S-18, F-20 | 1b | `tests/integration/unreadable-dose.spec.ts` | S-18 F-20 #294 no line with {readable doses only, an unreadable dose older than the one shown, a deleted unreadable dose, an unreadable dose ahead of the clock, an unreadable dose 24 h old, an unreadable temperature} | passing |
| S-18, F-20 | 1b | `tests/integration/unreadable-dose.spec.ts` | S-18 F-20 #294 no line on a Home with no entries | passing |
| S-18, F-20 | 1b | `tests/integration/unreadable-dose.spec.ts` | S-18 F-20 #294 the line goes when the unreadable record is deleted | passing |
| S-18, F-20 | 1b | `tests/integration/unreadable-dose.spec.ts` | S-18 F-20 #294 the line goes when the record can be read, and the tile then shows that dose | passing |
| S-18, F-20 | 1b | `tests/integration/unreadable-dose.spec.ts` | S-18 F-20 #294 the line goes on its own at 24 elapsed hours, on the night the clocks spring forward | passing |
| S-18, F-20, N-07 | 1b | `tests/integration/upgrade-tab.spec.ts` | S-18 F-20 N-07 #294 Home with the unreadable-dose line, then a refused reopen: the line is gone with the tiles | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.12 a record with no details and `deleted` {undefined, null, false, 2, the text '0'} counts | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.13 a record damaged only in `deleted` ({undefined, null, false, 2, the text '0'}) counts | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.14 a record with `deleted` 1 does not count | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.15 {any medicine, the chosen medicine}: an unreadable record with the same start as the dose shown counts | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.16 {any medicine, the chosen medicine}: one 1 ms older than the dose shown does not count | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.17 for a chosen medicine it counts although another medicine has a newer readable dose | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.18 a chosen medicine with no dose: any unreadable record of the last 24 h counts | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.19 a chosen medicine last given over 24 h ago: the record counts only within 24 h | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.20 refused when a later record with {no details, a damaged amount} has appeared (history of {all medicines, one medicine}) | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.21 refused when the record has the same start as the source (history of {all medicines, one medicine}) | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.22 refused for one medicine although another has a newer readable dose | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.23 a backdated dose is refused for an unreadable record after its time and before now | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.31 a backdated dose is refused although a dose after its time is newer than the record | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.24 refused when the record is damaged only in `deleted` | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.25 `confirmDose` does not let a filled-in dose past the check | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.26 a source over 24 h old: refused for a record 1 ms under 24 h old, saved for one 24 h old | passing |
| S-18, F-20, F-21, TZ-04 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 TZ-04 #294.27 {spring forward, fall back}: the 24 h are elapsed hours, not the clock's | passing |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.28 saved when the unreadable record is {older than the source, deleted, ahead of the clock, a temperature} | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.29 a dose typed by hand is saved, with or without `confirmDose` | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/unit/repo/unreadable-dose-form.test.ts` | S-18 F-20 F-21 #294.30 an existing entry can still be edited, and the unreadable record stays as it was | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a later record with {no details, a damaged amount}: the line, no dose filled in, and a typed dose saves | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form with no readable dose: the line, and nothing filled in | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a record with the same start as the dose shown: the line, and no dose filled in | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, the chosen medicine: the record counts although another medicine has a newer dose | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a time set back before the unreadable record still holds the dose back | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a backdated time: the record counts against the dose shown, not against a later one | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, older and deleted unreadable records: the dose fills in, with no line, and saves | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form {as opened, after choosing the medicine}: a record that appears is not saved over, and the parent is told | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 Home, a record with the same start as the dose on the tile: the line | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a typed dose and time: a held press on {mg, Motrin, Sample infant 160 mg/5 mL} is not lost | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a held press on mg while the typed time brings the line | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a held press on mg while the typed time takes the line away | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a dose typed after a change of {medicine, time}, then a failed read: it is said, and Save waits | passing |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, late answers: first-second-first landing 3, 1, 2 keeps the line | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, late answers: second-first-second landing 3, 2, 1 keeps the dose, with no line | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a typed dose: a change of time brings the line, and the value stays | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a typed dose: the first choice of medicine brings the line, and the value stays | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, Add medicine brings the line | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, a typed dose: the line moves Save, and Save waits | passing (guards behaviour that must not change) |
| S-18, F-20, F-21 | 1b | `tests/integration/unreadable-dose-form.spec.ts` | S-18 F-20 F-21 #294 form, {Tylenol, Motrin} with a readable dose newer than the unreadable record: the line | passing (guards behaviour that must not change) |

## #270 Sync leftovers: update-app in a first sync, and a late reply after a server restore (D-04, D-12)

| D-12, D-04 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.94 #270 stopped by update-app: the question is stored and hidden, and shows once the app is updated and the first sync is finished | passing |
| D-12, D-04 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.94 #270 a first sync merely under way stays hidden after a restart, until it is finished | passing |
| D-04, D-07 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04.6 #270 $table: the late `same` is ignored | passing |
| D-04, D-07 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04.6 #270 a late `%s` with a record does not bring back the old values | passing |
| D-04, D-07 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04.6 #270 a late reply still lists a `lost` version that the row does not have | passing |
| D-04, D-07 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04.6 #270 a late record of a newer app neither holds the row nor lists the values the row has | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04.6 #270 a late reply still counts the edit number on | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04.7 #270 a later reply with a higher rev is still taken | passing |
| D-04 | 2 | `tests/unit/repo/sync-results.test.ts` | D-04.7 #270 the same reply applied twice changes nothing | passing |
| D-04, D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-04.8 #270 an offer answered `same` with a lower rev takes it | passing |
| D-04, D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-04.8 #270 then the fetch and the check: the phone agrees with the server, no mismatch is left | passing |
| D-04, D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-04.8 #270 a late offer reply does not lower a rev that has risen since the offer was sent | passing |
| D-04, D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-04.8 #270 a refused offer of a row with a rev still marks it unsent | passing |
| D-04, D-07 | 2 | `tests/unit/repo/sync-restore.test.ts` | D-04.8 #270 a late refused offer of a row whose rev has risen meanwhile still marks it unsent | passing |

D-04.8 guards the fix of D-04.6: after a server restore an offer can rightly be answered with a lower rev. Ignoring every lower rev leaves the phone with a mismatch that the daily check can't repair; the simulation's fixed seeds pass all the same, so only these tests show it.

A first sync stopped by `update-app` keeps its question hidden (accepted, design 4.5, decision 435). The simulation (`tests/unit/sync/simulation.test.ts`, SYNC D-04 D-05 D-07 nothing is lost, silently changed or brought back) counts that one hidden question as told, and only if it is stored and shows once the first sync is no longer under way (seeds 266040, 267356).

## #297 The newest replaced version settles a question (ADR 0086)

Written before the fix: D-12.95 to D-12.100 and the seeds 5051266, 5051798 and 8800030 failed on the code before it (D-12.95, .97, .98, .99 and .100 in part of their cases); the other cases guard what the fix must not change. The simulation's check of the questions now judges "answered" by the newest name, and accepts that a phone does not ask while the server holds an Undo, but only if that parent's last word is an answer and the other phone asks. Checked with temporary mistakes on top of a trial fix, each reported by the simulation as `question-hidden`: an Undo counted as an answer, a question with two names always hidden, every conflict question hidden, and the answer not written as a `pair:gone:` record. D-12.101 covers the "other phone asks" condition. Seed 8800030 (the phones join another server after the answer) is one of the app-fault seeds: the fix makes it pass, the rule change does not.

After the reviews: the check now forgets a parent's answers with a wipe (and takes the snapshot's at a whole-phone restore), looks at the newest name only, and counts as newest the newest name the phone has heard of or the server holds. D-12.102 failed with a `RangeError` before its fix; D-12.103 fails if the cut of a full list takes the name heard last; D-12.104 failed on the older check. With "any name answered" put back, seeds 5051266, 5051798 and 8800030 still fail.

| D-12, D-04 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.95 D-04 #297 the same JSON replaced again after an answer on %s: asked | passing |
| D-12, D-04 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.96 D-04 #297 a new phone told of both versions at once, only the older answered: it asks, and one tap settles both | passing |
| D-12, D-04 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.97 D-04 #297 %s, heard %s: %i questions shown | passing |
| D-12, D-04, N-09 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.98 D-04 N-09 #297 %s: an answer, then Undo, and the question is back on this phone and on the other | passing |
| D-12, D-04 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.99 D-12.84 D-04 #297 a full list is cut: the oldest question, with only %s version answered, %s | passing |
| D-12, D-04 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.100 D-04 #297 one phone's clock was %s when it logged, the other phone %s: both ask about the new conflict | passing |
| D-12, N-09 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.101 #297 the simulation's check, after an Undo, with no question on %s | passing |
| D-12, D-04 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.102 D-04 #297 a question that stands for 200,000 versions is read, and the answer about the newest settles it | passing |
| D-12, D-04 | 2 | `tests/unit/repo/sync-conflict.test.ts` | D-12.103 D-04 #297 a full list is cut, the newest version heard first: with only %s version answered, the question %s | passing |
| D-12, D-04 | 2 | `tests/unit/sync/conflict-sync.test.ts` | D-12.104 D-04 #297 a restore loses the newer version a phone knows of: it asks once more, and the simulation's check agrees | passing |
| D-12, D-04 | 2 | `tests/unit/sync/simulation.test.ts` | SYNC D-04 D-12 #297 seed %i: a later conflict with the same version is asked | passing |
| D-12, D-04 | 2 | `tests/unit/sync/simulation.test.ts` | SYNC D-04 D-12 #297 seed %i: after a whole-phone restore only the restored phone asks | passing |

## #306 Pull down at the top of a screen to sync (D-13, N-03)

Tests written before the code. The browser specs run on webkit-iphone-13 and chromium-android against the real home server (`npm run test:home`; N-03.14 on chromium only). Their touches are made by the page, so they do not show what iOS or Android send, whether a real drag bounces the page, or Android's own pull to reload: try a pull on both phones.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.1 past the mark, letting go says go exactly once | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.2 let go before the mark: nothing | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.3 the mark is 72 px of finger travel: 71 is not there, 72 is | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.4 moving back up past the mark takes it back; to the start, the line goes | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.5 a second finger ends it, also when it is lifted again | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.5 two fingers from the start are no pull | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.6 touchcancel ends it | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.7 a pull that starts further down the page never counts | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.8 more down than sideways: a sideways swipe is no pull | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.9 a finger that goes up, or does not move, is no pull | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.10 moves and ends without a start are nothing, and the next pull starts fresh | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.11 pull, let go, syncing | passing |
| D-13 | 2 | `tests/unit/build/home-build.test.ts` | D-13.12 nothing of pull to sync is in any file | passing (guard: holds before the change) |
| D-13 | 2 | `tests/unit/build/home-build.test.ts` | D-13.13 the home build has pull to sync: %s | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.14 {Home, Timeline, Stats}: pull, let go, syncing, synced; one request; the line goes after about 2 s | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.15 nothing happens: let go before the mark, moved back up, a second finger, touchcancel | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.16 not on a form, catch-up, Settings, import or the events to check | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.17 not while a dialog is open or a text field has the focus | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.18 only on a connected phone: not before connecting, not after disconnecting | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.19 a pull that starts further down the page never counts, even when it reaches the top | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.20 a pull while a pulled sync still runs starts no second one | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.21 leaving the screen or the app during a pulled sync breaks nothing | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.22 offline: the pull says since when, and how many wait, also after midnight | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.23 a phone cut off by the server is told so by the pull, and the next pull does nothing | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.24 the result is announced to a screen reader; the pulling words are not | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.25 the line is at the top and does not move the content | passing |
| N-03 | 2 | `tests/home-app/pull-to-sync.spec.ts` | N-03.12 passive listeners; no touch is prevented; taps log as before | passing |
| N-03 | 2 | `tests/home-app/pull-to-sync.spec.ts` | N-03.13 the browser's own pull to reload is off, and a pull reloads nothing | passing |
| N-03, D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | N-03.14 D-13.26 real touches in Chrome: the page scrolls as before, and a drag from the top syncs once | passing |
| D-13 | 2 | `tests/unit/build/home-build.test.ts` | D-13.13 the home trial build has pull to sync: %s | passing (guard) |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.27 the pull adds nothing to the page height | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.28 an empty Timeline: after a swipe up, the first pull down syncs | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.29 {Home, Timeline}: what is under the finger is redrawn during the pull: it goes on and syncs once | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.30 after a redraw under the finger, moving back up or a cancelled touch still ends the pull | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.31 no touch listener stays on an element after a pull, a tap or a cancelled one | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.32 the phone's storage refuses the write: the pull does not say synced | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.33 a change of screen takes the line off a form and ends a pull under way | passing (guard) |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.34 a dialog or a field that appears during the pull: letting go does nothing | passing (guard) |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.35 not on a page that is zoomed in and moved down | passing (guard) |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.36 a tap goes through the line | passing (guard) |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.37 logging during a slow pulled sync: back on Home it still says syncing | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.38 the app hidden in the middle of a pull: the pull is cancelled | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.39 not while a date or time field has the focus; a box that opens no keyboard or picker does not count | passing |
| D-13, D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-13.40 failed pulls do not delay the automatic retries | passing |
| D-13, D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-13.41 a failed pull just before the 2 minute sync leaves it where it was | passing |
| D-13, D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-13.42 a successful pull starts the delays again, as any success does | passing |
| D-13, D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-13.43 a pull during an automatic sync: never two at once, and the retries stay those of the automatic one | passing |
| D-13, D-02 | 2 | `tests/unit/sync/engine.test.ts` | D-13.44 an automatic trigger during a pull counts as ever | passing |
| D-13 | 2 | `tests/unit/sync/engine.test.ts` | D-13.45 a pull says whether the sync happened | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.46 a sync that happened has the header line's words | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.47 a sync that did not happen never reads as the one before it | passing |
| D-13 | 2 | `tests/unit/ui/pull-to-sync.test.ts` | D-13.48 a problem keeps its own words, and a phone that is not connected says nothing new | passing |
## #290 Phase 4 piece 4b: the Feeds and Diapers tabs (S-02, S-03, F-13)

Design stats-and-charts.md sections 3, 4.3, 4.4, 5 and 6, wireframes charts/3-feeds and 5-diapers. View models `feedsVm(figures, units, unreadable)` and `diapersVm(figures, unreadable)`, routes `#/stats/feeds` and `#/stats/diapers` (each also `/30`), and the tabs. Written before the code, except the last rows of the table (decisions of the PM on open points, written with the code). The browser specs ran on webkit-iphone-13 and, with a Pixel 7 copy of the specs, on Chromium. A row with `%s` or `<, ...>` stands for each of its cases. `tests/integration/stats-screen.spec.ts` "S-01.12 no tab leads to a screen that is not built" no longer counts Feeds and Diapers among the unbuilt tabs.

S-08.M1 passed: on the product owner's phone, 2026-12-31, Stats opens within about a second.

| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.8 four charts with their titles and units, one column per day in order with its state | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.8 feeds, bottle and nursing per day; a day without a feed is a gap, a day without a bottle or nursing a 0 | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.8 time between feeds per day: a day without a pair of feeds is a gap, not 0 | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.8 the chosen day says the split of the feeds, and marks days that are not in the average | passing |
| S-02, F-13 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.8 F-13 bottle and nursing in words, with left and right | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.8 the table rows are the columns, with the split of feeds and of nursing | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.8 averages over the full days; between feeds over all their pairs | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 a bottle without an amount: "at least" in words and table, not in the volume average, the day named | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 a feed without a length: "at least" in words and table, not in the nursing average, the day named | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 entries that cannot be read are said once on the tab, under the first chart | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 a nursing timer over 24 hours is left out and said once, in the singular and the plural | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 an empty log: every column a gap, no average, "No full day yet" | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 thirty days give thirty columns and rows, and the days before the first feed are gaps | passing |
| S-02, F-13 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.10 F-13 metric: ml in columns, words, table and average, with no decimals | passing |
| S-02, F-13 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.10 F-13 a day is rounded once, not bottle by bottle | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.10 nursing across midnight is split between the two days | passing |
| S-02, D-10 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.10 TZ-04 fall back: 00:30 and 01:30 standard time are 2 h apart, on seven distinct days | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.10 text from entries is in no title, column, note or table | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 two charts of counts with one column per day, in order, with its state | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 a full day with wet only is a real 0 for dirty, a day with nothing logged is a gap | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-20.2 each chart says its own count for the chosen day, and marks days that are not in the average | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 each table has the values of its bars, with gaps named | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 averages over the full days, and the days left out under each chart | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 an empty log: gaps, no average, "No full day yet" | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 thirty days give thirty columns and thirty rows | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 entries that cannot be read are said once on the tab | passing |
| S-03, D-10 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 TZ-04 spring forward: a diaper before and one after the skipped hour are on the 23-hour day | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 text from entries is in no title, column, note or table | passing |
| S-02 | 4 | `tests/unit/ui/router-stats.test.ts` | S-02.11 #/stats/feeds is the tab with 7 days and formats back to itself | passing |
| S-02 | 4 | `tests/unit/ui/router-stats.test.ts` | S-02.11 #/stats/feeds/30 is the tab with 30 days and formats back to itself | passing |
| S-02 | 4 | `tests/unit/ui/router-stats.test.ts` | S-02.11 %s is the overview | passing |
| S-03 | 4 | `tests/unit/ui/router-stats.test.ts` | S-03.4 #/stats/diapers is the tab with 7 days and formats back to itself | passing |
| S-03 | 4 | `tests/unit/ui/router-stats.test.ts` | S-03.4 #/stats/diapers/30 is the tab with 30 days and formats back to itself | passing |
| S-03 | 4 | `tests/unit/ui/router-stats.test.ts` | S-03.4 %s is the overview | passing |
| S-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 the tabs that exist are Overview, Sleep, Feeds and Diapers, in that order, with the open one pressed | passing |
| S-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 the Feeds tab: averages, bars, the chosen day with its split, and what is left out | passing |
| S-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 the Feeds tables say what the bars show, with the gap named | passing |
| S-02, F-13 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 F-13 the Feeds tab with metric units shows the bottle in ml | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 the Diapers tab: averages, bars, the chosen day, and the line about wet and dirty | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 the Diapers tables say what the bars show, with the gap named and the zero apart from it | passing |
| S-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 a chosen day on the feeds tab opens in the Timeline | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 a chosen day on the diapers tab opens in the Timeline | passing |
| S-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 changing tab keeps the range and the focus, and Back leaves Stats in one step | passing |
| S-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 an empty log on the feeds tab: every chart says so and draws no average | passing |
| S-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 the feeds tab works offline | passing |
| S-02, S-21 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 S-21 the feeds tab at 320 px<, with large text>: no side scrolling and targets of at least 48 px | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 an empty log on the diapers tab: every chart says so and draws no average | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 the diapers tab works offline | passing |
| S-03, S-21 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 S-21 the diapers tab at 320 px<, with large text>: no side scrolling and targets of at least 48 px | passing |
| S-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 an incoming change redraws the open Feeds tab and keeps the chosen day and the open table | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 an incoming change redraws the open Diapers tab and keeps the chosen day | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 minutes carried into a day with no feed of its own are a hollow bar, not in the average | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.8 a logged day without a pair says "no time between feeds to show", with no bar and no zero | passing |
| S-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 the first card of the feeds tab explains its marks, in Sleep's words | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 the first card of the diapers tab explains its marks, in Sleep's words | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 a dashed day of the time between feeds has its own key, which says what the box means | passing |
| S-02, S-21 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 a hollow bar that the first card does not have gets a key on its own card | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 a day with only nursing carried over midnight is named among those not in the average | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 two carried-over days are both named | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 every full day left out by "at least": no average, and not "No full day yet" | passing |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 only full days are named: not the first day, a partly logged day or today | passing |
| S-02, F-13 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.10 F-13 one bottle of %i ml reads %s oz | passing |
| S-02, S-21 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.9 a hollow bar on a later card that the first card does not have is explained there | passing |
| S-02, F-13 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 F-13 changing the units while the Feeds tab is open redraws the bottle in ml | passing |
| S-02, S-21, N-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 S-21 the feeds tab in dark mode: marks at least 3:1 and text 4.5:1 with its card | passing |
| S-03, S-21, N-02 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 S-21 the diapers tab in dark mode: marks at least 3:1 and text 4.5:1 with its card | passing |
| S-02, S-03, S-21 | 4 | `tests/integration/stats-chart-parts.spec.ts` | S-01.13 S-21 <light, dark>: a real zero on a hollow day is a thin outlined box, not a solid mark (S-02, S-03) | passing |
| S-19 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.8 averages over the full days; between feeds over all their pairs | passing |
| S-19 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 minutes carried into a day with no feed of its own are a hollow bar, not in the average | passing |
| S-19 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 a full day with wet only is a real 0 for dirty, a day with nothing logged is a gap | passing |
| S-19 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 averages over the full days, and the days left out under each chart | passing |
| S-19 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 the Feeds tab: averages, bars, the chosen day with its split, and what is left out | passing |
| S-19 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 the Diapers tab: averages, bars, the chosen day, and the line about wet and dirty | passing |
| S-20 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 a chosen day on the feeds tab opens in the Timeline | passing |
| S-20 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 a chosen day on the diapers tab opens in the Timeline | passing |
| S-20 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 the Feeds tables say what the bars show, with the gap named | passing |
| S-20 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 the Diapers tables say what the bars show, with the gap named and the zero apart from it | passing |
| S-21 | 4 | `tests/integration/stats-tabs.spec.ts` | S-02.6 the tabs that exist are Overview, Sleep, Feeds and Diapers, in that order, with the open one pressed | passing |
| S-21 | 4 | `tests/integration/stats-tabs.spec.ts` | <S-02.6, S-03.2> the first card of the <feeds, diapers> tab explains its marks, in Sleep's words | passing |
| S-22 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 entries that cannot be read are said once on the tab, under the first chart | passing |
| S-22 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.9 a nursing timer over 24 hours is left out and said once, in the singular and the plural | passing |
| S-22 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 entries that cannot be read are said once on the tab | passing |

## #312 Sleep per day shows whole nights, like Home (ADR 0087)

Design `docs/design/whole-nights-and-nap-warning.md` sections 1 to 3 and 6, pieces A1 (S-01.30 to S-01.42) and A2 (S-01.43 to S-01.45). The F-23 rows are the nap warning (pieces B1 to B4, sections 4, 5 and 7; #313). The tests were written before the code; older Sleep stats tests were changed for the new bar.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.30 night before, naps and total per day; a night in two pieces; bedtime on the last day is in no bar | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.30 S-19 the states and the average of that week | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.30 an empty log: every bar is empty and nothing is tonight | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.31 300 random sets of overlapping, touching and separate sleeps: the bars add up to all sleep merged | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.32 the same 300 sets agree with a slow count, minute by minute, by the two rules of 1.1 | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.31 S-01.32 the sets hold what they are meant to hold | passing |
| S-01, D-11 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.33 a night sleep from %s on the 12th is in the bar of the %s | passing |
| S-01, D-11 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.33 noon to noon is 24 h, all in one bar; so is 24 h from a minute before noon | passing |
| S-01, D-11 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.33 a nap from %s is in the bar of the day it starts, at full length | passing |
| S-01, D-11 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.33 nightBounds gives noon of the day before to noon, in the home zone | passing |
| S-01, D-11 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.33 / TZ-04 nightBounds finds noon by the clock over both clock changes | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.34 night and night: the night that runs past noon keeps the shared minutes | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.34 nap and nap: the earlier day keeps the shared minutes | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.34 a nap and the next night: the shared minutes are night, in the next bar | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.34 a nap over midnight into a night that starts after it | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.34 a night and a nap that starts inside it | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.34 the same night from two phones counts once | passing |
| S-01, D-10 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.35 / TZ-04 the night the clocks go %s: 8 PM to 6 AM is %s in one bar | passing |
| S-01, D-10 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.35 / TZ-04 the clocks go %s: noon by the clock still parts the two nights | passing |
| S-01, D-10 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.35 / TZ-04 noon to noon is 23 h when the clocks go forward | passing |
| S-01, D-10 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.35 / TZ-04 the night and the naps of a changed day add up in real time | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.36 D-10 D-11 the zone of the phone that logged does not move a sleep to another bar | passing |
| S-01, D-10, D-11 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.36 D-11 another home zone moves the noon | passing |
| S-01, S-22 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.37 before midnight a night running since 8 PM is in no bar of today, and today does not change | passing |
| S-01, S-22 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.37 S-19 after midnight it is in the new bar up to now, and yesterday is judged at once | passing |
| S-01, S-22 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.37 a night that started after midnight, and one still running after noon, stay in the bar of their start | passing |
| S-01, S-22 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.37 a nap running over midnight stays in the bar of the day it started | passing |
| S-01, S-22 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.37 S-22 a timer over 24 h is left out and reported; one of exactly 24 h counts | passing |
| S-01, S-22 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.37 tonight: %s | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.38 the %sth at 3 PM and at 9 PM: the bar is "Last night" plus "Naps" | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.38 once Home says "Tonight", the bar of today still says what Home said before the bedtime | passing |
| S-01 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.39 the %s in ranges of 1, 7 and 30 days, as first and as last day | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 a night logged from its evening to its morning and something in the evening of the day: counted | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 condition 1: without night minutes in the bar the day is partly logged | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 a whole night logged as a nap is not full: it is a nap of the day before | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 condition 2, the evening before: %s | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 condition 3, midnight to 6 AM: %s | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 condition 4, logging went on to the evening: %s | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 condition 5: a whole night logged as a nap the next evening: 20 h, partly logged and not in the average | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 condition 5: a nap that %s | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 condition 5: just after midnight, a nap still running since 11 PM | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 condition 5: a night sleep that runs past the midnight is fine | passing |
| S-01, S-19, D-10 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 / TZ-04 condition 5, the clocks go %s: a nap that %s | passing |
| S-01, S-19, D-10 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 / TZ-04 the clocks go %s: 4 PM by the clock | passing |
| S-01, S-19, S-04 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 S-04 in all three figures, the last nap of both days %s | passing |
| S-01, S-19, S-04 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 bedtime at 12:30 AM and a last nap ending 5:45 PM, everything logged: a full day | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 the current day is today, even when it is full | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 a day whose only sleep is the bedtime has no bar: a gap, not a 0 | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 days before the first bar are before | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 yesterday just after midnight does not wait for the night now going on | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.41 the sleep of no length in the evening adds no minutes | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 the first sleep is %s | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 a first night after noon makes its own day first when a nap gives that day a bar | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 and not when that nap is wholly inside the night, which is in the next bar | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 the first bar at, before and after the start of a range | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 the first sleep was the evening before the range: the first day of the range is the first bar | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 a first nap on the day before the range does not make the first day of the range first | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 a log that began long ago has no first day in the range | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 the first night ended this morning: today, and before it nothing | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 a first sleep of no length gives its own day no bar | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 when the only sleep so far has no length, its day is before and the later days are none | passing |
| S-01, S-19 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.42 first is the first bar that has minutes, also after a sleep of no length | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.40 the longest stretches and their average of the fixture week are as before | passing |
| S-01 | 4 | `tests/unit/domain/stats-sleep.test.ts` | S-01.40 the 24-hour pattern of the fixture week still cuts at midnight | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 the title, the line under the average, the key and the head of the table | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 a chosen day and its row | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 today ends with "so far" | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 a day without a night says so, in words and in the table | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 a night without naps says 0 min of naps, and today with nothing is not a 0 | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 night and naps are rounded down, as on Home, and add up to the total; the average keeps the exact times | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 while a night sleep from noon today on exists, a note says it counts for tomorrow: %s | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 no such note with %s | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 a day with sleep logged but none in its bar says "no sleep counted", everywhere in this chart only | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 today with nothing in its bar says "no sleep counted yet" | passing |
| S-01, S-20 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.43 a night of under a minute is a night: the words go by the exact time, not the rounded one | passing |
| S-01, S-20 | 4 | `tests/integration/stats-whole-nights.spec.ts` | S-01.44 S-20 the line under the average, the key, a chosen day and the table say the same | passing |
| S-01, S-20 | 4 | `tests/integration/stats-whole-nights.spec.ts` | S-01.44 S-01 after bedtime the bar of today stays and the note appears; after midnight the new bar is there | passing |
| S-01, N-02 | 4 | `tests/integration/stats-whole-nights.spec.ts` | S-01.45 N-02 at 320 px with <20px\|24px> text the new words fit | passing |
| S-01, N-02 | 4 | `tests/integration/stats-whole-nights.spec.ts` | S-01.45 N-02 a bar over 24 h fits its axis | passing |
| F-23 | 4 | `tests/unit/domain/nap-like.test.ts` | F-23.1 a night that starts at %s | passing |
| F-23 | 4 | `tests/unit/domain/nap-like.test.ts` | F-23.1 a nap never looks like a nap to change: %s | passing |
| F-23, D-11 | 4 | `tests/unit/domain/nap-like.test.ts` | F-23.1 D-11 8 PM in Paris is 2 PM Eastern and does not warn; read on the Eastern clock it would | passing |
| F-23, D-10 | 4 | `tests/unit/domain/nap-like.test.ts` | F-23.1 D-10 1 PM in Paris warns, although it is 7 AM Eastern | passing |
| F-23, D-10 | 4 | `tests/unit/domain/nap-like.test.ts` | F-23.1 D-10 a zone half an hour off: noon in Kolkata (+05:30) is 06:30 UTC | passing |
| F-23 | 4 | `tests/unit/domain/nap-like.test.ts` | F-23.1 TZ-04 clocks go forward, %s | passing |
| F-23 | 4 | `tests/unit/domain/nap-like.test.ts` | F-23.1 TZ-04 clocks go back, %s | passing |
| F-23, S-22 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 S-22 the start day, for an entry that counts for the next morning | passing |
| F-23 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 noon and 3:59 PM are named, 11:59 AM and 4 PM are not | passing |
| F-23 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 two entries on one day name it once, and the days come oldest first | passing |
| F-23 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 at the start of the range: the day before is named, its bar is the first day; two days before is not | passing |
| F-23 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 at the end of the range: the last day is named although its bar is the day after | passing |
| F-23 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 a range of one day names the day before, whose bar it is, and the day itself | passing |
| F-23, S-22 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 S-22 a running night that began this afternoon is named | passing |
| F-23, S-22 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 S-22 nothing is named for %s | passing |
| F-23, S-19 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 S-19 a full day with such a night stays in the average | passing |
| F-23, D-11 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 D-11 8 PM in Paris, 2 PM at home, is not named | passing |
| F-23, D-11 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 D-11 1 PM in Paris is 7 AM at home: named, and it does not count for the next morning | passing |
| F-23, D-11 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 D-11 one such entry is enough to leave the sentence about the next morning out | passing |
| F-23, D-11 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 D-11 1 PM in Tokyo is 11 PM the day before at home: the home day is named, and it counts for the next | passing |
| F-23, D-11 | 4 | `tests/unit/domain/stats-nap-like.test.ts` | F-23.8 D-11 at the edges the bar goes by the home clock: 7 AM on the day before the range is in no bar of it | passing |
| F-23, S-22 | 4 | `tests/unit/ui/stats-sleep-nap-like.test.ts` | F-23.8 S-22 one day: the words | passing |
| F-23 | 4 | `tests/unit/ui/stats-sleep-nap-like.test.ts` | F-23.8 two entries on one day are still the singular | passing |
| F-23 | 4 | `tests/unit/ui/stats-sleep-nap-like.test.ts` | F-23.8 two days: oldest first, in one line, with the plural sentences | passing |
| F-23, D-11 | 4 | `tests/unit/ui/stats-sleep-nap-like.test.ts` | F-23.8 D-11 an entry that is not in the next bar leaves the sentence about the next morning out: one day | passing |
| F-23, D-11 | 4 | `tests/unit/ui/stats-sleep-nap-like.test.ts` | F-23.8 D-11 and for several days, when any one of them is so | passing |
| F-23, S-22 | 4 | `tests/unit/ui/stats-sleep-nap-like.test.ts` | F-23.8 S-22 the line is under sleep per day only | passing |
| F-23 | 4 | `tests/unit/ui/stats-sleep-nap-like.test.ts` | F-23.8 nothing to name means no line: %s | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.2 past sleep: the box needs Night and a set start, and follows both | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.2 past sleep: noon and 3:59 PM warn, 11:59 AM and 4 PM do not | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.2 past sleep: the box stands below the chips and above the rating, and nothing above it moves | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.2 past sleep: one tap makes it a nap, and it is saved as a nap | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.2 past sleep: a night that is kept is saved as a night, with no extra tap | passing |
| F-23, D-10 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.2 D-10 past sleep: the box follows the zone the sleep will get, when the phone changes zone | passing |
| F-23, D-11 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.2 D-11 the box goes by the phone's clock: 8 PM in Paris (2 PM Eastern) has none, 1 PM in Paris has it | passing |
| F-23, N-03 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.2 N-03 past sleep: one held tap on a rating works while the typed start brings the box | passing |
| F-23, N-03 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.3 N-03 a night at 1 PM still takes 2 taps; then one tap stores a nap and Stop asks for no rating | passing |
| F-23, F-15 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.3 F-15 a night kept at 1 PM stops with one tap and is asked for its rating as every night | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.4 running: the box stands below the chips, and showing it writes nothing | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.4 running: a changed start shows and hides the box, and nothing above it moves | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.4 running: if the write fails, the stored type and the box come back | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.4 running: the box follows a type changed on another screen | passing |
| F-23, D-10, D-11 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.4 D-10 D-11 running: the box goes by the entry's own zone, not by the phone's or the home zone | passing (holds before the feature; pins where no box is) |
| F-23, D-10 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.4 D-10 running: a start at 1 PM in Paris (7 AM here) has the box | passing |
| F-23, N-03 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.4 N-03 running: one held tap on Stop works after a typed start brings the box | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.4 running: the box goes in the same moment as the Nap chip, not at the next tick | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.5 edit: an old entry shows the box, and Back on it asks nothing and writes nothing | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.5 edit: the button changes the form; Save stores a nap | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.5 edit: a second tap on the same spot, as Save moves up under it, saves nothing | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.5 edit: the changed form is a changed form, so Back asks | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.5 edit: the box follows the type and the start | passing |
| F-23, D-10, D-11 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.5 D-10 D-11 edit: the box goes by the entry's own zone | passing |
| F-23, N-03 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.5 N-03 edit: one held tap on Delete works while the typed start brings the box | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.5 edit: with the start on "Now", the box comes when the clock reaches noon | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.6 catch-up: the box is on its row only, below the chips, and stays when another row is opened | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.6 catch-up: Save needs no extra tap and keeps the night | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.6 catch-up: the button makes that row a nap | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.6 catch-up: of two nights, the button of one row leaves the other alone | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.6 catch-up: the box follows the start and the type of its row | passing |
| F-23, N-03 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.6 N-03 catch-up: one held tap on "+ Diaper" works while the typed start brings the box | passing |
| F-23, D-11 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.6 D-11 the box goes by the zone of the draft: 8 PM has none (2 PM Eastern), 1 PM has it | passing |
| F-23, F-15 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.7 F-15 past sleep: a rating given before the change is kept | passing |
| F-23, F-15 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.7 F-15 past sleep: with no rating the question folds to its one optional row | passing |
| F-23, F-15 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.7 F-15 running: a rating given before the change is kept | passing |
| F-23, F-15 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.7 F-15 edit: a rating given before the change is kept | passing |
| F-23, N-02 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.9 N-02 the box is a status with a border, the button is at least 48 px, and there is no other button | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.9 the box takes no focus, on opening and while a start is typed | passing |
| F-23, N-02 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.9 N-02 the words and the button can be read in <light\|dark> mode | passing |
| F-23, N-02 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.9 N-02 at 320 px with <20px\|24px> text the box fits | passing |
| F-23 | 4 | `tests/integration/nap-warning.spec.ts` | F-23.3 the box is not on Home, the Timeline or the Sleep chooser | passing (holds before the feature; pins where no box is) |
| F-23, S-22 | 4 | `tests/integration/nap-warning-stats.spec.ts` | F-23.8 S-22 the Sleep tab names the start day, and the line goes after the change | passing |
| F-23, S-22 | 4 | `tests/integration/nap-warning-stats.spec.ts` | F-23.8 S-22 an entry that came from the other phone is named while the tab is open | passing |
| F-23 | 4 | `tests/integration/nap-warning-stats.spec.ts` | F-23.8 two entries on one day name it once | passing |
| F-23 | 4 | `tests/integration/nap-warning-stats.spec.ts` | F-23.8 at the edges of the range: the day before it and, this evening, the last day are named | passing |
| F-23 | 4 | `tests/integration/nap-warning-stats.spec.ts` | F-23.8 the line follows the range: 7 days and 30 days | passing |
| F-15 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-15 a night sleep rated %i says Put-down, never "Rated" | passing |
| F-15 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-15 a running nap with a rating says "Put-down 2/5" too | passing |
| F-03, F-07 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-03 F-07 %s: the title says which side and that no length is logged | passing |
| F-07 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-07 only the right side has no length: it says so for that side | passing |
| F-07 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-07 only the left side has no length: it says so for that side | passing |
| F-07 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-07 a side with one empty piece and one of 4 minutes has a length | passing |
| F-07 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-07 a real feed of 3 seconds still says 1m | passing (holds before the feature) |
| F-04 | 1 | `tests/unit/ui/timeline-vm.test.ts` | F-04 a running feed that has only just started does not say "no length logged" | passing (holds before the feature) |
| D-12, F-07 | 2 | `tests/unit/ui/twice-texts.test.ts` | D-12 F-07 each card is titled as in the Timeline | passing |
| F-03, F-07 | 1 | `tests/unit/ui/feed-sides-vm.test.ts` | F-07 %s: no "0:00", with the side list shut or open | passing |
| F-07 | 1 | `tests/unit/domain/feed-sides.test.ts` | F-07 %s: every side starts and ends at the new time | passing |
| F-07 | 1 | `tests/unit/domain/feed-sides.test.ts` | F-07 a feed with a length keeps its end and its other sides | passing (holds before the feature) |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07 %s: the whole feed moves and still has no length; one Undo restores it | passing |
| D-12, F-03 | 2 | `tests/unit/domain/same-event.test.ts` | D-12 F-03 two without a length: starts 10 minutes apart are alike, 1 ms more is not | passing |
| D-12, F-03 | 2 | `tests/unit/domain/same-event.test.ts` | D-12 F-03 one without a length: the starts decide, not the overlap | passing |
| D-12, F-03 | 2 | `tests/unit/domain/same-event.test.ts` | D-12 F-03 one side in common is needed | passing |
| D-12 | 2 | `tests/unit/domain/same-event.test.ts` | D-12 two feeds with a length are still compared by overlap, not by their starts | passing (holds before the feature) |
| D-12, D-10 | 2 | `tests/unit/domain/same-event.test.ts` | D-12 D-10 across home midnight and two zones only the instants count | passing |
| D-12, F-03 | 2 | `tests/unit/domain/same-event.test.ts` | D-12 F-03 the same feed from two phones is asked about as "Logged twice?"; left then right is no question | passing |
| D-12, N-10 | 2 | `tests/unit/domain/same-event.test.ts` | D-12 N-10 5,000 feeds without a length at one time: still at most 20 comparisons for each | passing |
| S-13 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | S-13 breast time %s: %i ms shows "%s" | passing |
| S-13 | 1 | `tests/unit/ui/home-vm-totals.test.ts` | S-13 sleep and "ago" texts keep rounding down | passing (holds before the feature) |
| F-07, F-03 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 F-03 the edit form says that no length is logged, never 0:00 | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 <a later\|an earlier> start moves the whole feed: End follows, every side moves, still no length | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 changing only the day moves the whole feed, one side | passing |
| F-07, D-10 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 D-10 the day changed across the autumn clock change, in the entry's own zone: 9 PM stays 9 PM, both ends | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 Save with nothing changed writes nothing | passing (holds before the feature) |
| F-07, F-08 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 F-08 a comment alone gives the feed no length | passing (holds before the feature) |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 an entered end stores a length, and a later change of Start keeps that end | passing (holds before the feature) |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 the feed moved and then given an end: the length runs from the new start | passing |
| F-07, F-15 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 F-15 the Timeline row of a feed with no length logged says so | passing |
| F-07 | 1 | `tests/unit/domain/feed-sides.test.ts` | F-07 a moved copy of each stored side passes, also with a length entered after it | passing |
| F-07 | 1 | `tests/unit/domain/feed-sides.test.ts` | F-07 one side of no length more than is stored is refused | passing |
| F-07 | 1 | `tests/unit/domain/feed-sides.test.ts` | F-07 a side of no length away from where the feed moved to is refused | passing |
| F-07 | 1 | `tests/unit/domain/feed-sides.test.ts` | F-07 a feed with a length gets no moved side of no length | passing |
| F-07 | 1 | `tests/unit/domain/feed-sides.test.ts` | F-07 a new Start names the end too, so an End typed back to the stored time counts | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07 the same new time for both gives no length | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07 a later end is a length, on the last side only | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07 an end before the new start is refused and nothing is written | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 an End entered before the Start is kept while the rest of the feed moves | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 an End typed back to the old time after moving Start is a length | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 Start set to Now moves the whole feed and it still has no length | passing |
| S-13 | 1 | `tests/integration/breast-no-length.spec.ts` | S-13 Home shows 1 min of breast time for a feed under a minute (#320) | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 "Edit sides" names no end while no length is logged, and names the one that is entered | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a feed with a length: End set to the Start and then an earlier Start is saved as typed | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a feed with a length: Start put on the End and then before it is saved as typed | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a feed with a length: Start put on the End and back leaves nothing to save | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a feed with a length and a 0-second first side: the Start moves only that side | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a feed with a length and a 0-second first side: one Start move saves only that start | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a feed with a length: an End at the Start is refused under End | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a feed with a length: Start set to Now leaves the End | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 an End on Now stays on Now after the Start leaves Now, and is stored as now | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 Start and End both on Now save the feed at now with no length | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a time typed after Now, at this very moment, shows in End too | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a comment leaves what is typed in the End box of a feed with no length logged | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a switch added after an entered End stays where it was typed when the Start moves | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 once a switch with a time is removed from the middle, the Start moves only the first side | passing |
| F-07 | 1 | `tests/integration/breast-no-length.spec.ts` | F-07 a feed with no length logged still moves after a side is removed | passing |
| F-07 | 1 | `tests/unit/repo/breast-edit.test.ts` | F-07 is refused as an end before the start, and nothing is written | passing (guard) |

## #315 One chosen day for a Stats tab (S-19, S-20)

S-20 was partly met until #315: only the first card of a tab showed a chosen day. S-21 is partly met: Sleep, Feeds and Diapers exist; Overview, Health and Outings are not built yet.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-20 | 4 | `tests/unit/ui/stats-shown-day.test.ts` | S-20.1 the chosen day <day>, in the range, also its ends and today | passing |
| S-20 | 4 | `tests/unit/ui/stats-shown-day.test.ts` | S-20.1 a chosen day outside the range (<day>) gives the newest day before today | passing |
| S-20 | 4 | `tests/unit/ui/stats-shown-day.test.ts` | S-20.1 nothing chosen: the newest day before today | passing |
| S-20 | 4 | `tests/unit/ui/stats-shown-day.test.ts` | S-20.1 a range that ends before today: its last day, and a chosen day in it | passing |
| S-20 | 4 | `tests/unit/ui/stats-shown-day.test.ts` | S-20.1 a range of one day, today or earlier | passing |
| S-20, D-10 | 4 | `tests/unit/ui/stats-shown-day.test.ts` | S-20.1 D-10 over a month, a year and a daylight saving day the day before today is the calendar day before | passing |
| S-20 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-20.2 each chart says its own count for the chosen day, and marks days that are not in the average | passing |
| S-20 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-20.2 a full, a partly logged, an empty day and today on each card | passing |
| S-20 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-20.2 today with nothing logged says so on every card | passing |
| S-20 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-20.2 no bottle that day, and a bottle without an amount | passing |
| S-20 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-20.2 a feed without a length, and nursing carried over midnight | passing |
| S-02, F-13 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.12 F-13 a sum that lands just below a half tenth is rounded up | passing (holds before #315; fails without the 1e-9 guard) |
| S-19 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-19.1 the first card has the four paragraphs, with an empty log too; Longest stretch has none | passing |
| S-19 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-19.1 the first card has the three paragraphs, with or without entries; the later cards none | passing |
| S-19 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-19.1 the first card has the three paragraphs, with or without entries; the second card none | passing |
| S-19, N-02 | 4 | `tests/unit/ui/stats-outline.test.ts` | S-19.2 an outlined part of <1, 2> min is 6 px high | passing |
| S-19, N-02 | 4 | `tests/unit/ui/stats-outline.test.ts` | S-19.2 also on a day that is <today, first, none> | passing |
| S-19, N-02 | 4 | `tests/unit/ui/stats-outline.test.ts` | S-19.2 a part on top of it moves up with it | passing |
| S-19, N-02 | 4 | `tests/unit/ui/stats-outline.test.ts` | S-19.2 a small outlined part on top of a large one is 6 px high too | passing |
| S-19, N-02 | 4 | `tests/unit/ui/stats-outline.test.ts` | S-19.2 a zero that is in no average stays a box of 4 px | passing |
| S-19, N-02 | 4 | `tests/unit/ui/stats-outline.test.ts` | S-19.2 a solid part of 1 min keeps 1 px | passing |
| S-19, N-02 | 4 | `tests/unit/ui/stats-outline.test.ts` | S-19.2 an outlined part that is high enough already keeps its height | passing |
| S-01, S-19, TZ-04 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.46 TZ-04 the control: a nap that ends at midnight leaves the day it started full | passing |
| S-01, S-19, TZ-04 | 4 | `tests/unit/domain/stats-whole-nights.test.ts` | S-01.46 TZ-04 <exactly 24 hours, a made-up 30 hours>: the day it started is partly logged, the 23-hour day goes by its other rules | passing (pins what is built) |
| S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.3 <sleep, feeds, diapers>: a tap, ‹ and › on the first card mark the same day in every chart, with its figures | passing |
| S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.4 the chosen day stays over a change of tab, 7 to 30 days, and Open day with Back | passing |
| S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.4 after Open day the next opening of Stats has the day, by the bar too; after that it is forgotten | passing |
| S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.4 a chosen day is forgotten when Stats is left by the bar, and when the app starts again | passing |
| S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.5 30 to 7 days with an older day chosen shows the newest day before today; at 30 days it is there again | passing |
| S-20, D-10 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.6 D-10 nothing chosen: the shown day moves on by one | passing |
| S-20, D-10 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.6 D-10 a chosen day stays | passing |
| S-20, D-10 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.6 D-10 a chosen day that leaves the range gives way, and is there again at 30 days | passing |
| S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.7 a change from the other phone redraws the marks and lines, keeps the day and the focus, and says nothing | passing |
| S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.8 a tap on a later chart changes nothing, and there is one Open day on the tab | passing |
| S-20, N-02 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.9 N-02 feeds: one live region, filled once per choice with the first card's words | passing (holds before #315) |
| S-20, N-02 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.9 N-02 diapers: one live region, filled once per choice with the first card's words | passing |
| S-20, N-02 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.10 N-02 <light, dark>: the line is clear, 8 px wide or more and inside the plot on every kind of day; no style attribute | passing |
| S-20, S-08 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.11 S-08 30 days and 4 cards: a choice reads nothing from the database and is drawn in under 100 ms | passing |
| S-20, S-08 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.11 S-08 92 columns and 4 cards: marking a day is drawn in under 100 ms, with a line 8 px wide | passing |
| S-19 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-19.1 <sleep, feeds, diapers>: "What is a full day?" on the first card, closed at first, and it stays open over a redraw | passing |
| S-20, N-02 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.12 N-02 <sleep, feeds, diapers> at 320 px with large text: the lines and the open fold fit | passing |
| S-20, N-02 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.12 N-02 a later card's day line does not break inside a duration, on opening and after a choice | passing |
| N-04 | 1 | `tests/unit/sw/keep-if-same.test.ts` | N-04.23 stores a good reply with the right bytes, once, under the given URL | passing |
| N-04 | 1 | `tests/unit/sw/keep-if-same.test.ts` | N-04.23 the stored reply drops content-encoding and content-length and keeps the other headers, CSP included | passing |
| N-04 | 1 | `tests/unit/sw/keep-if-same.test.ts` | N-04.24 stores nothing for <other bytes, 206, 404, 503, redirected, opaque, cors, default type> | passing |
| N-04 | 1 | `tests/unit/sw/keep-if-same.test.ts` | N-04.24 a put that fails gives false and does not throw | passing |
| N-04 | 1 | `tests/unit/sw/keep-if-same.test.ts` | N-04.24 a hash that fails gives false, stores nothing and does not throw | passing |
| N-04 | 1 | `tests/unit/sw/keep-if-same.test.ts` | N-04.24 a body that breaks off gives false, stores nothing and does not throw | passing |
| N-04 | 1 | `tests/unit/sw/worker.test.ts` | N-04.23 a missing file is answered from the network and then stored under its own URL, without the query | passing |
| N-04 | 1 | `tests/unit/build/precache-manifest.test.ts` | N-04.25 hashes matches urls one to one | passing |
| N-04 | 1 | `tests/unit/build/precache-manifest.test.ts` | N-04.25 version for a fixed input is the same as before the hashes were listed | passing |
| N-04 | 1 | `tests/integration/cache-repair.spec.ts` | N-04.26 the script deleted from the cache: the app opens, the file is back, and then it opens offline | passing |
| N-04 | 1 | `tests/integration/cache-repair.spec.ts` | N-04.27 index.html deleted: another version’s page opens and is not stored; this version’s is put back; an api/ reply never is | passing |
| N-04 | 1 | `tests/integration/cache-repair.spec.ts` | N-04.28 a repair still running while a new version is applied: only the new version’s cache is left, with exactly its files | passing |
| N-04 | 1 | `tests/unit/ui/opening-log.test.ts` | N-04.29 a quick start touches no storage before ready, then leaves one row with four rising marks | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.29 one opening of the built app leaves one row with four rising marks and the worker’s times | passing |
| N-04 | 1 | `tests/unit/ui/opening-log.test.ts` | N-04.30 <stuck in each part, error screen, update, left, recovery, blocked> (14 tests) | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.30 a start that ends on the error screen is on record with why "error" | passing |
| N-04, D-01 | 1 | `tests/unit/ui/opening-log.test.ts` | N-04.31 <20 rows, broken JSON, rows of another shape, storage that throws, no error out of a callback> (38 tests) | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.31 localStorage that throws on <access, reading and writing>: the app still reaches ready, with no error screen | passing |
| N-04 | 1 | `tests/unit/ui/opening-log.test.ts` | N-04.32 <wait, read, server, silent, none> (8 tests) | passing |
| N-04 | 1 | `tests/unit/sw/worker.test.ts` | N-04.32 <before any page, shellAt and handedAt, the last file of a start, server count> (4 tests) | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.34 another page holds the data for 3 s: that opening is on record as slow, with "Saved data" as the long part | passing (stored row; the Settings part has its own row) |
| N-04 | 1 | `tests/unit/sw/worker.test.ts` | N-04.37 waitUntil settles for <a cache hit, the 503, a body that breaks off> | passing |
| P-09 | 1 | `tests/unit/ui/opening-log.test.ts` | P-09.S50 a stored row has only the listed keys, with numbers and the fixed words, whatever the worker sends | passing |
| P-09 | 1 | `tests/unit/ui/opening-log.test.ts` | P-09.S50 other keys in a stored row are not read back or written again | passing |
| P-09, D-09 | 1 | `tests/integration/opening-times.spec.ts` | P-09.S51 neither export holds the record of openings, and an import leaves it as it was | passing |
| P-09 | 1 | `tests/home-app/opening-times.spec.ts` | P-09.S51 after some openings, no request to the home server holds the record of them | passing |
| N-04 | 1 | `tests/unit/ui/opening-vm.test.ts` | N-04.33 <empty list, quick, slow> (3 tests) | passing |
| N-04 | 1 | `tests/unit/ui/opening-vm.test.ts` | N-04.33 the limits of 1, 2 and 100 s: <7 cases> | passing |
| N-04 | 1 | `tests/unit/ui/opening-vm.test.ts` | N-04.33 <new version, left, error screen, did not finish, 100 s or more> (8 tests) | passing |
| N-04 | 1 | `tests/unit/ui/opening-vm.test.ts` | N-04.33 <third line: server, wait and read at 0.5 s, silent, none, blocked, left, several, no second line> (19 tests) | passing |
| N-04 | 1 | `tests/unit/ui/opening-vm.test.ts` | N-04.33 <dates by the phone's clock: midnight, noon, new year, daylight saving nights, other zones, order> (10 tests) | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.35 closed at first, then the list with its words; Hide closes it | passing |
| N-04, N-02 | 1 | `tests/integration/opening-times.spec.ts` | N-04.35 at 320 px with 200 % text: no sideways scroll, buttons of 60 px; Clear empties, says so and moves the focus | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.35 no openings on record: the list says so | passing |
| N-04, D-01 | 1 | `tests/integration/opening-times.spec.ts` | N-04.35 D-01 a stored list with <5 broken or impossible lists> does not break Settings | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.35 the section stands after the other sections and above the Baby section | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.35 not shown before the other sections | passing |
| N-04 | 1 | `tests/home-app/opening-times.spec.ts` | N-04.35 in the home build the section stands right after "Home server" | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.34 another page holds the data for 3 s: Settings shows that opening as slow, with "Saved data" as the long part | passing |
| N-04 | 1 | `tests/unit/ui/opening-log.test.ts` | N-04.30 ready while the update’s reload is under way: why "update" stays, saved at once, the worker is not asked | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.30 an opening that ends in the update’s reload says so, with the new version’s page <at once, 1.5 s late> | passing |
| N-04 | 1 | `tests/unit/ui/opening-log.test.ts` | N-04.30 "Try again" after the error screen, seen as <pagehide, visibilitychange>: the row stays an error | passing |
| N-04 | 1 | `tests/integration/opening-times.spec.ts` | N-04.30 an opening held up by an older open copy is on record as blocked | passing |
| N-04 | 1 | `tests/unit/ui/opening-log.test.ts` | N-04.31 a start under way when the list is cleared is not written again | passing |
| N-04 | 1 | `tests/unit/ui/opening-log.test.ts` | N-04.32 a page asked for after boot() began is another window’s: "silent" | passing |
| N-04 | 1 | `tests/unit/ui/opening-log.test.ts` | N-04.32 a page asked for as boot() began is this start | passing |
| N-04 | 1 | `tests/unit/ui/opening-vm.test.ts` | N-04.33 "slow" and the parts go by the tenth that is shown: <999, 1,949, 1,999 ms> | passing |
| N-04 | 1 | `tests/unit/ui/opening-vm.test.ts` | N-04.33 a number never wraps away from its "s": a non-breaking space in every line | passing |
| N-04 | 1 | `tests/unit/ui/opening-vm.test.ts` | N-04.33 a new version after the first screen was drawn: the same words, with the parts from 1 s | passing |
| N-04 | 1 | `tests/unit/sw/worker.test.ts` | N-04.37 a download that stalls holds the worker for 10 s, no longer | passing |
| N-04 | 1 | `tests/integration/cache-repair.spec.ts` | N-04.37 a download that stalls in a repair does not hold back a waiting new version for more than 10 s | passing |
| N-04 | 1 | manual (iPhone) | N-04.36 after a slow opening, screenshot and compare with pwa-shell.md 14.1; coming back from the background adds no row | open |
| F-18, F-06, F-16, F-19 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.45 F-06 F-16 F-19 the form has the saved entry's time as a fixed time, its place with "until I clear it" off, and no comment | passing (#323) |
| F-18, F-06, F-16, F-19 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.45 F-19 a saved place is carried, not the default | passing (#323) |
| F-18, F-06, F-16, F-19 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.45 the recent foods leave out the meal's foods by name, ignoring case and spaces; the order stays | passing (#323) |
| F-18, F-06, F-16, F-19 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.45 at most 8 others, counted after the meal's foods are left out | passing (#323) |
| F-18, F-06, F-16, F-19 | 1 | `tests/unit/ui/solids-vm.test.ts` | F-18.45 with nothing done, the names are only cut to the maximum; no names give none | passing (#323) |
| F-18, F-06 | 1 | `tests/unit/repo/solids.test.ts` | F-18.46 F-06 foods of one time come newest saved first | passing (#323) |
| F-18, F-06 | 1 | `tests/unit/repo/solids.test.ts` | F-18.46 one food saved twice with one time keeps the spelling saved last | passing (#323) |
| F-18, F-06 | 1 | `tests/unit/repo/solids.test.ts` | F-18.46 a later start still comes before a later save | passing (guard) |
| F-18, N-01, N-02 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.47 N-01 N-02 a new entry has the button under Save: not filled, as wide, 60 px tall, 8 to 12 px apart | passing (#323) |
| F-18 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.47 the edit screen has Save and no "Save and add another food" | passing (guard) |
| F-18, N-02 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.47 N-02 at 320 px with large text, in dark mode: the words wrap, nothing scrolls sideways | passing (#323) |
| F-18, F-06 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.48 F-06 after "Now", both foods store one start, though the second is saved 5 minutes later | passing (#323) |
| F-18, F-06, F-16, F-19 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.48 F-06 F-16 F-19 time and a just-typed place are carried, "until I clear it" is off, the rest is empty | passing (#323) |
| F-18 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.48 the amount type is kept and its value is not; a third food follows the last one saved | passing (#323) |
| F-18 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.49 the next form is titled "Another food", its line stands above Time and has the focus, and the meal is not offered as a recent food | passing (#323) |
| F-18, N-03 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.50 N-03 Back on an untouched next form asks nothing and goes Home | passing (#323) |
| F-18, N-03 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.50 N-03 typed text on the next form asks; Discard drops only that food | passing (#323) |
| F-18, N-09 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.51 N-09 the toast has Undo and no Edit; Undo deletes the food, the line and title go, typed values and time stay | passing (#323) |
| F-18, N-09 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.51 N-09 Undo of the second food leaves the first in the line | passing (#323) |
| F-18 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.52 a refused save writes nothing and opens no next form; both buttons stay usable | passing (#323) |
| F-18 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.52 a failed write keeps the form as typed; the same button then saves once | passing (#323) |
| F-18 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.53 two quick taps during the write save one food, and a third tap picks nothing on the next form | passing (#323) |
| F-18 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.54 midnight: a food of 11:40 PM saved at 12:10 AM stays yesterday for the second food | passing (#323) |
| F-18, D-10 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.54 D-10 a zone change before the second Save: the same instant, with the zone of the phone at that save | passing (#323) |
| F-18 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.54 a reload opens a plain form: the food is stored, no line, the time is now | passing (#323) |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.14 two solids 1 minute apart are a pair, as before | passing (guard) |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.15 a breast feed and a solid at the same start count as 0, as before; so do two bottles | passing (guard) |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.13 feeds at 8, 11, 11 (two foods) and 2 PM are 4 feeds, 3 h apart | passing (#323) |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.13 the range average and the pairs count follow the same rule on a full day | passing (#323) |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.16 three foods at one time are one moment: 8, 11 (three foods) and 2 PM average 3 h | passing (#323) |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.17 a bottle and two foods at one time give one 0, whichever was stored first | passing (#323) |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.18 a meal alone on the first day has no time between feeds: null, not 0 | passing (#323) |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.18 a meal at midnight pairs once with the last feed of the logged day before (D-11) | passing (#323) |
| S-02 | 4 | `tests/unit/domain/stats-feeds.test.ts` | S-02.18 D-10 a meal is one time also when the two foods were logged in different zones | passing (#323) |
| S-02 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-02.19 8, 11 (two foods), 2 PM and 8 PM: the bar, the line, the table and the average all say 4 h | passing (#323) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.47 the same before the first sleep of the log | passing (#323) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.47 an empty log says "nothing logged" | passing (guard) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.48 D-11 midnight: 00:00 is the new day, the millisecond before is the old one | passing (#323) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.48 D-10 D-11 a diaper logged at 10 PM in Los Angeles counts on the next day of the home zone | passing (#323) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.48 the 23 hour day of 14 March 2027: 12:30 AM on the 15th is not on the 14th | passing (#323) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.49 D-05 a deleted entry is not something logged | passing (guard) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.49 an entry ahead of the clock is not something logged yet | passing (guard) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.50 today with something logged and no sleep ended says "no sleep ended", not "nothing logged" | passing (#323) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.52 a day with sleep in its bar and no entry of its own says "no sleep ended", not "nothing logged" | passing (#323) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.52 the same today: a bedtime of last evening is sleep the card shows | passing (#323) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.53 a sleep timer running over 24 h is left out, and the day it started on says "no sleep ended" | passing (#323) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.51 sleep per day keeps its own words on such a day, and the key is unchanged | passing (guard) |
| S-01 | 4 | `tests/unit/ui/stats-sleep-vm.test.ts` | S-01.47 a day with only %s and no sleep ended, after the first sleep | passing (#323) |
| F-18 | 1 | manual (iPhone) | F-18.55 two foods one-handed, with VoiceOver once | open |
| F-18 | 1 | `tests/integration/solids-another-food.spec.ts` | F-18.56 a form left while its write is still running hands nothing to a later Solids form | passing (#323) |

## #328 full days when the baby slept, #329 diapers per day in total (S-19, S-03)

Decisions 466 and 467; design stats-and-charts.md 3.2, 4.4 and 6.2. The tests were written before the code. A name with `${id}`, `${tab}` or `${scheme}` is one test per value.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 asleep from 5 PM to past midnight, logged before that: the day is full | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 %s with %s awake (asleep Jan %s to %s): %s | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 a %s counts as sleep | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 awake before and after a sleep is added up: 59 min and 1 h is enough, 1 h and 1 h is not | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 two naps add up: 2 h 30 and 2 h leave 1 h 30 awake; either alone is not enough | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 two naps of 2 h each leave exactly 2 h awake: not enough | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 overlapping sleeps count once: 6 to 9 and 7 to 10 are 4 h asleep, not 6 | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 one sleep logged on both phones counts once | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 D-05 a deleted sleep does not count | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 a sleep that is neither nap nor night does not count, as in the sleep figures | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 a running sleep counts up to now | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 a sleep timer still counts at 24 h; over 24 h it is left out | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 one entry at 3 AM and asleep from 6 AM to midnight: all three parts are complete | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 a day with none logged stays "nothing logged", however long the baby slept | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 today stays today until midnight; at 00:00 the day is full | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 the first day and the days before it stay as they are | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 TZ-04 %s | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 D-11 the parts are those of the home zone, not of the zone the entries were logged in | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.3 asleep from 5 PM to past midnight is still partly logged for sleep without sleep before 6 AM | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.4 S-03 wet and dirty per day | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.4 S-02 feeds per day, and the time between feeds with the pairs of that day and the next | passing |
| S-19 | 4 | `tests/unit/domain/stats-full-days-awake.test.ts` | S-19.4 S-03 the Diapers cards: the day is not marked "partly logged" and is in the average | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.5 each diaper once; one that is both also counts once, and once in wet and in dirty | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.5 the average of the total uses the counted days | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.5 an empty log: zeros and a null average | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.5 D-05 deleted diapers, other kinds and one ahead of the clock are not counted | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.5 D-10 D-11 midnight, and the days of the home zone | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.5 TZ-04 the %s h day holds its first and last minute | passing |
| S-03 | 4 | `tests/unit/domain/stats-diapers.test.ts` | S-03.5 S-13 the total of every day is the one Home shows | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.5 a chart of counts like the others, each diaper once | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.5 S-20.2 the line of the chosen day: "1 diaper", "3 diapers", with the mark of the day | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.5 the table is headed "Diapers" and has the values of the bars | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.5 the average, and the days left out | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.5 an empty log: gaps, no average, "No full day yet" | passing |
| S-03 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-03.3 entries that cannot be read are said once on the tab | passing |
| S-19 | 4 | `tests/unit/ui/stats-diapers-vm.test.ts` | S-19.1 the first card has the three paragraphs, with or without entries; the later cards none | passing |
| S-19 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-19.1 the first card has the three paragraphs, with or without entries; the later cards none | passing |
| S-19 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-19.5 a full day without a pair: no "No full day yet", no full day counted, and not called partly logged | passing |
| S-19 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-19.5 the day before is the first day, so the full day has a pair and counts | passing |
| S-19 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-19.5 of two full days only the one with a pair is counted, and the mean is over the pairs | passing |
| S-19 | 4 | `tests/unit/ui/stats-feeds-vm.test.ts` | S-19.5 with no full day at all the card keeps "No full day yet" | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.6 "Diapers per day" is the first card: average, bars, the chosen day and its table (#329) | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 the Diapers tab: averages, bars, the chosen day, and the line about wet and dirty | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 the Diapers tables say what the bars show, with the gap named and the zero apart from it | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | S-03.2 an incoming change redraws the open Diapers tab and keeps the chosen day | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | ${id} a chosen day on the ${tab} tab opens in the Timeline | passing |
| S-03 | 4 | `tests/integration/stats-tabs.spec.ts` | ${id} the first card of the ${tab} tab explains its marks, in Sleep's words | passing |
| S-19, S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.3 ${tab}: a tap, ‹ and › on the first card mark the same day in every chart, with its figures | passing |
| S-19, S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.6 D-10 nothing chosen: the shown day moves on by one | passing |
| S-19, S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.9 N-02 ${tab}: one live region, filled once per choice with the first card's words | passing |
| S-19, S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.10 N-02 ${scheme}: the line is clear, 8 px wide or more and inside the plot on every kind of day; no style attribute | passing |
| S-19, S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-19.1 ${tab}: "What is a full day?" on the first card, closed at first, and it stays open over a redraw | passing |
| S-19, S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.12 N-02 ${tab} at 320 px with large text: the lines and the open fold fit | passing |
| N-02, N-01, F-15 | 1 | `tests/integration/sleep.spec.ts` | N-02 N-01.3 F-15 sleep form at ${width} px, ${font} text: five rating buttons in one row, labels under 1 and 5 (#316) | passing |
| N-02, N-01, F-15 | 1 | `tests/integration/sleep.spec.ts` | N-02 N-01.3 F-15 Home's question at ${width} px, ${font} text: five rating buttons in one row, labels under 1 and 5 (#316) | passing |
| N-02, F-22 | 3 | `tests/integration/catch-up.spec.ts` | N-02 F-22.47 at 320 px${font} the five rating buttons of a row are inside it and at least 44 px (#316) | passing |
| N-02, S-21 | 4 | `tests/integration/stats-tabs.spec.ts` | N-02 S-21 at 320 px with 26 px text every tab button holds its word, also with two more tabs (#316) | passing |
| S-20 | 4 | `tests/integration/stats-chosen-day.spec.ts` | S-20.4 Stats tapped in the bar while Stats is open at #/stats forgets the chosen day, without a reload (#316) | passing |
| F-18 | 3 | `tests/integration/solids-another-food.spec.ts` | F-18.47 a second tap on "Save and add another food" does not take the focus from "Saved: ..." (#316) | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.49 a small touch at the top leaves a result that is still showing; it goes when its time is up (#316) | passing |
| D-13 | 2 | `tests/home-app/pull-to-sync.spec.ts` | D-13.50 a sync that ends while a form is open is announced when the parent returns in time (#316) | passing |

## #291 Phase 4 piece 5b: the Overview tab and the 24-hour pattern (S-04, S-19 to S-22)

Design stats-and-charts.md 4.5, 5 and 6.1. Written before the code. View model `ui/view/stats/overview-vm.ts`, drawing `ui/charts/pattern.ts`, tab `ui/screens/stats/overview.ts`. A row with `%s` or `${…}` stands for each of its cases.
S-08 on the phones (S-08.M1) and how the drawing looks in both modes are system tests.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-19 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-19 three rows: sleep, feeds, diapers in total with wet and dirty, each with its full days and what is left out | passing |
| S-19, S-01, S-02, S-03 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-19 S-01 S-02 S-03 the figures, counts and left-out lines are those of the other tabs | passing |
| S-19 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-19 one full day is "1 full day" | passing |
| S-03, S-19 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-03 S-19 the Diapers value counts each diaper once: one that is both is once in the total and in wet and dirty | passing |
| S-19 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-19 diapers with no full day: no figure and no wet and dirty line, only what is left out | passing |
| S-19 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-19 an empty log: every row says no full day yet | passing |
| S-22 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-22 entries that can't be read are said once for the card | passing |
| S-22 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-22 forgotten sleep and nursing timers are each said, and not drawn | passing |
| S-19 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-19 the words about a full day: the rules of sleep per day, feeds and diapers | passing |
| S-04 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.4 one row per day, newest first, with bars, feeds by the clock and now on today only | passing |
| S-04 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.4 7 days label a row with the weekday, 30 days with weekday and day of the month | passing |
| S-04 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.3 the words of each row: counts of sleeps and feeds, with the mark of the day | passing |
| S-04 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.3 feeds partly logged beside full sleep is said as such | passing |
| S-04 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.3 feeds without sleep: "no sleep logged" and the feeds are kept | passing |
| S-04 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.3 an empty log: every row has no sleep and no feeds, today too | passing |
| S-04 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.4 day with its mark, every sleep with start and end, every feed with its time | passing |
| S-04 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.4 a running sleep ends "now" | passing |
| S-04 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.4 a finished sleep whose logged end is still to come ends "now" | passing |
| S-04 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.4 midnight: a sleep up to it and a feed at it | passing |
| S-04, D-11 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.2 D-11 rows and times follow the home zone, not the zone of the phone that logged | passing |
| S-04, D-10 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.2 D-10 spring: the skipped hour is empty, it is still one sleep, and a line names the day | passing |
| S-04, D-10 | 4 | `tests/unit/ui/stats-overview-vm.test.ts` | S-04.2 D-10 fall: 1:30 twice is one place; the table and only it says EDT and EST | passing |
| S-04, D-10 | 4 | `tests/unit/time/ambiguous.test.ts` | S-04.4 D-10 both passes of 1:30 on the night the clocks go back are ambiguous | passing |
| S-04, D-10 | 4 | `tests/unit/time/ambiguous.test.ts` | S-04.4 D-10 the repeated hour is 1:00 up to 2:00, not the minutes around it | passing |
| S-04, D-10 | 4 | `tests/unit/time/ambiguous.test.ts` | S-04.4 D-10 no time is ambiguous on a spring night, an ordinary day or in a zone without a change | passing |
| S-21, S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-21 S-04.4 Stats opens the Overview, the first of four tabs, with 7 days and the newest day before today | passing |
| S-21 | 4 | `tests/integration/stats-overview.spec.ts` | S-21 ${hash} shows the Overview with 7 days | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 7 fixture days are drawn right: rows newest first, sleep, feeds, solids open, no sleep dashed, now | passing |
| S-04, N-02 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 N-02 the key names every mark, and solids differ by shape, not color | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 the table is equal to the drawing | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 30 days fit: 30 rows labelled with weekday and day | passing |
| S-19 | 4 | `tests/integration/stats-overview.spec.ts` | S-19 the averages card says the same as the other tabs | passing |
| S-19 | 4 | `tests/integration/stats-overview.spec.ts` | S-19 "What is a full day?" is on the averages card, closed at first | passing |
| S-20 | 4 | `tests/integration/stats-overview.spec.ts` | S-20 a day is chosen by ‹ ›, and by a tap on the nearest row, with its line said once | passing |
| S-20, N-02 | 4 | `tests/integration/stats-overview.spec.ts` | S-20 N-02 ${scheme}: the chosen row has a band, an upright line and a bold label | passing |
| S-21, N-02 | 4 | `tests/integration/stats-overview.spec.ts` | S-21 N-02 ${scheme}: sleep, feeds and the mark have 3:1 on the card | passing |
| S-20 | 4 | `tests/integration/stats-overview.spec.ts` | S-20 the chosen day holds between Overview and Sleep, and Open day with Back keeps it | passing |
| S-20, S-21 | 4 | `tests/integration/stats-overview.spec.ts` | S-20.4 S-21 Stats tapped in the bar on ${from} gives Overview, 7 days, the newest day before today | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 an empty log: every row says no sleep logged and the averages say no full day | passing |
| S-22 | 4 | `tests/integration/stats-overview.spec.ts` | S-22 an entry that can't be read is said on the Overview | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 a read that fails shows words and Try again, and nothing half drawn | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 a change from another page redraws the pattern and averages and keeps the day, saying nothing | passing |
| S-04, N-02 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 N-02 at 320 px with 26 px text nothing runs out, and the drawing keeps readable text | passing |
| S-04, N-02 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 N-02 no inline style on the Overview, which the home build's CSP would block | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 the Overview works offline | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 with no timer the Overview follows the clock: now moves, and a sleep that has ended says its end | passing |
| S-04, S-20 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 S-20 a redraw by the clock keeps focus, day, table, fold and scroll, and says nothing | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 the clock redraws the Overview at most once a minute | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 another tab with nothing running is not redrawn by the clock | passing |
| S-04, N-02 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 N-02 ${width} px, ${days} days: solids at a bottle's time, or 5 minutes from it, leave both marks seen | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 a sleep of one minute is still seen | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 today's dashed line stops at now | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 near midnight "now" stays whole, above today's row | passing |
| S-04 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 early in the day "no sleep logged" stands clear of the line of now and its word | passing |
| S-04, N-02 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 N-02 ${width} px, ${days} days: "no sleep logged" is not drawn over a feed of its day | passing |
| S-04, N-02 | 4 | `tests/integration/stats-overview.spec.ts` | S-04.4 N-02 ${width} px, and with 26px text: today's "no sleep logged" is whole and clear of now at every minute | passing |
| S-20 | 4 | `tests/integration/stats-overview.spec.ts` | S-20 a click that the minute redraw falls into still chooses its day | passing |
| S-20, N-02 | 4 | `tests/integration/stats-overview.spec.ts` | S-20 N-02 a tap anywhere on a row chooses its day: label, sleep, feed, words, line of now | passing |
| S-21 | 4 | `tests/unit/ui/router-stats.test.ts` | S-21 %s is a Stats route and formats back to itself | passing |
| S-21 | 4 | `tests/unit/ui/router-stats.test.ts` | S-21 %s is the Overview with 7 days | passing |
| S-08, S-04 | 4 | `tests/integration/stats-speed.spec.ts` | S-08.2 S-04.4 with 2 years of data the Overview is drawn in time after the tap, at 7 and 30 days | passing |

## #292 Phase 4 piece 6b: settling and sleep by location on the Sleep tab (S-15, S-16)

Design stats-and-charts.md 4.6, 4.7, 6.1 and "Piece 6" (S-15.3, S-16.1 to S-16.5; S-15.1 and S-15.2 are the piece 6a rows above), decisions 438 and 443. Fixture and hand calculation: `tests/fixtures/stats-places.ts`. Written before the code; all pass. `%s` stands for the cases of one table test.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 nights at Home: put-down, time to put down and whole night, with their nights and entries | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 nights away, both places together | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 nights per place, Home first, then the place with more sleeps | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 naps at Home and away, kept apart from nights | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 naps per place | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 places with as many sleeps are in the order of their names | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 to put down 0 minutes is a value, not a missing one | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.2 a renamed, a removed and a typed place with the same name are one row, under the saved name | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.2 a place that is not saved is named as on its newest sleep | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.2 a place typed with the name of Home is Home | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.2 a night at two places is in no night length, and is reported once | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.2 one place spelled two ways in one night is not two places | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.2 a partly logged night at two places is not reported: it was left out anyway | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.2 naps at two places that overlap are in no nap length; their put-downs count | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 overlapping entries, as from two phones, count their minutes once | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 a night is the sum of its pieces, without the time awake between them | passing |
| S-16, S-19 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 S-19 a partly logged night is left out of the length: %s | passing |
| S-16, S-19 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 S-19 sleep of one minute on each side of midnight makes the night logged | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 a night sleep of no length makes no night logged and puts no 0 in the average | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 tonight is left out until noon of its morning | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 this evening’s sleep belongs to tomorrow: it is in no figure of today | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 a night with a sleep still running is not finished | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 the night of the eve of the range is the first night; the next evening’s is not in it | passing |
| S-16, D-10 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 D-10 TZ-04 the night the clocks go forward is 9 h from 8 PM to 6 AM | passing |
| S-16, D-10 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 D-10 TZ-04 the night the clocks go back is 11 h from 8 PM to 6 AM | passing |
| S-16, D-11 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 D-11 midnight and 4 PM are those of the home zone | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 with no sleep every figure is empty and no place is listed | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 with sleep only at Home, Away is empty and Home is the one place | passing |
| S-16, D-05 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 D-05 deleted, forgotten and other entries are in no figure | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 two phones that logged the same nap make one nap of it | passing |
| S-08 | 4 | `tests/unit/domain/stats-places.test.ts` | S-08.1 sleep by location over 92 days of a large log takes under 200 ms (best of 5) | passing |
| S-15 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-15.1 nights: the card, the scale in words and the average with what is behind it | passing |
| S-15 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-15.1 naps have their own average | passing |
| S-15 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-15.1 one rating is said in the singular | passing |
| S-15 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-15.1 the words of each night, with the away nights named | passing |
| S-15 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-15.1 the words of each day of naps never say away | passing |
| S-15 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-15.1 a night without a rating is a gap, not a 0; the others have the mean as their bar | passing |
| S-15, N-02 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-15.3 N-02 an away night without a rating is a gap that still says away | passing |
| S-15, S-20 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-15.3 S-20 the table has each day with the words of its column, also where the night was away | passing |
| S-15 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-15.1 with sleep but no rating the card says none logged, and draws gaps | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.1 nights: Home and Away with put-down, time to put down and whole night, and what is behind each | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.1 nights by place, with a dash where there is nothing | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.1 naps: the third figure is the nap length, and the number behind each is in naps | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.2 a night left out for two places is said, for nights only | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.2 two such nights are said in the plural | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.1 with no sleep both rows are dashes, no place is listed and nothing is compared | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.1 with sleep only at Home, Away is dashes and nothing is compared | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.4 it names the difference, each side and its number of entries | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.4 lower, and the same | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.4 the difference is that of the two figures shown | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.4 no sentence with fewer than 3 on a side: %s | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.4 no words judge a place or a parent | passing |
| S-15, S-16, F-15 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-15.1 S-16.4 F-15 the word "rating" is nowhere on screen | passing |
| S-15, S-16 | 4 | `tests/integration/stats-settling.spec.ts` | S-15.3 S-16.5 the cards follow Longest stretch; Nights is pressed, with the scale, the average and the sentence | passing |
| S-16 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.5 S-16.1 nights: Home and Away, and by place, with the number behind each figure | passing |
| S-16, S-15 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.5 S-15.1 Naps switches the chart, both tables and the sentence, and Nights switches back | passing |
| S-16 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.5 the switch is a target of 48 px | passing |
| S-15, N-02 | 4 | `tests/integration/stats-settling.spec.ts` | S-15.3 N-02 the drawing: 0 to 5, a bar of each night at its value, a sign above each away night | passing |
| S-15, S-20 | 4 | `tests/integration/stats-settling.spec.ts` | S-15.3 S-20 the table is equal to the drawing, and names the away nights | passing |
| S-15 | 4 | `tests/integration/stats-settling.spec.ts` | S-15.3 an away night without a put-down has its sign above the gap | passing |
| S-20, S-15 | 4 | `tests/integration/stats-settling.spec.ts` | S-20 S-15.3 the chosen day of the tab is marked here, with its words, and a tap in this chart does nothing | passing |
| S-21, N-02 | 4 | `tests/integration/stats-settling.spec.ts` | S-21 N-02 spoken words: the drawing is one image named by the card and its average; one live region on the tab | passing |
| S-16 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.5 Naps stays over 30 days, and over a change of tab | passing |
| S-15, S-16 | 4 | `tests/integration/stats-settling.spec.ts` | S-15.1 S-16.1 30 days takes in the older nights | passing |
| S-16, S-08 | 4 | `tests/integration/stats-settling.spec.ts` | S-16 S-08 a change from the other phone redraws the cards and keeps Naps, without a word | passing |
| S-16 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.1 no sleep at all: dashes, no sentence and no By place card | passing |
| S-15 | 4 | `tests/integration/stats-settling.spec.ts` | S-15.1 sleep without a put-down: none logged, gaps, and the other figures stay | passing |
| S-16 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.1 only Home: Away is dashes, By place has Home alone, and no away sign or word | passing |
| S-16 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.3 no whole night: the night’s sleep is a dash, the put-downs are there | passing |
| S-22 | 4 | `tests/integration/stats-settling.spec.ts` | S-22 an entry that can’t be read is in no figure, and the tab says it once | passing |
| S-16, N-02, P-09 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.5 N-02 P-09 place names are shown as text | passing |
| S-16, N-02 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.5 N-02 at 320 px long place names wrap and everything stays in its card | passing |
| S-16, N-02 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.5 N-02 at 320 px with 26 px text long place names wrap and everything stays in its card | passing |
| S-21, N-02 | 4 | `tests/integration/stats-settling.spec.ts` | S-21 N-02 light: the words are at least 4.5:1 with their card and the away sign 3:1 | passing |
| S-21, N-02 | 4 | `tests/integration/stats-settling.spec.ts` | S-21 N-02 dark: the words are at least 4.5:1 with their card and the away sign 3:1 | passing |
| S-21, P-09 | 4 | `tests/integration/stats-settling.spec.ts` | S-21 P-09 the cards have no inline style and break no rule of the page’s content policy | passing |
| S-08, S-16 | 4 | `tests/integration/stats-settling.spec.ts` | S-08.2 S-16.5 with 2 years of data the Sleep tab with its places is drawn in under 1 s at 30 days | passing |

### Review fixes of piece 6b (#292)

A night figure says its entries only where they differ from its nights; a nap that only touches a pair at two places keeps its length; an open Sleep tab redraws at noon of the home zone. The tests of the other rules of `places.ts` were each seen to fail with that rule broken.

| Requirement | Phase | Test file | Test name | Status |
| --- | --- | --- | --- | --- |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 a nap that only touches a pair at two places has its own length, after the pair or before it | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 naps at two places that touch are two naps, each with its length | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 naps at one place that touch are one nap | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 a nap inside a longer nap adds nothing and does not cut it short | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.1 a nap from before the range keeps its day: one in the range that overlaps it is part of it | passing |
| S-16, D-05 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.2 D-05 a removed place with an equal name, though older, names no row | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.2 of two saved places with an equal name, the older names the row | passing |
| S-16, S-19 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 S-19 the evening is from 4 PM: a piece from 4 to 5 PM is one | passing |
| S-16, S-19 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 S-19 the morning is until 6 AM: a piece from 5:30 is in it, one from 6 is not | passing |
| S-16 | 4 | `tests/unit/domain/stats-places.test.ts` | S-16.3 a finished night with a later sleep of it still running is not finished | passing |
| S-16 | 4 | `tests/unit/ui/stats-settling-vm.test.ts` | S-16.4 it is the 3 entries on a side that count, also when they are of one night | passing |
| S-16, S-01, D-11 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.3 S-01.15 an open Sleep tab redraws at noon and keeps Nights, focus, chosen day, table and scroll | passing |
| S-16, S-01, D-11 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.3 S-01.15 with Naps pressed over noon, Nights has last night | passing |
| S-16, S-01, D-11 | 4 | `tests/integration/stats-settling.spec.ts` | S-16.3 S-01.15 a phone that wakes after noon has last night | passing |
