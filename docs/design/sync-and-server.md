# Design: home server, sync and the move to a new address (Phase 2)

Status: proposed, 2026-12-29; rules of §3.3, §4.1 and §5.3 changed 2026-12-30 after the simulation (#245), not yet in the code. Pieces 3 and 4 of §13 are built (#232, #238), and piece 7 on a PC (#256). The findings of the security review and of the sync rules review are included. Needs the PO's answers (§12).

ADRs, all proposed: [0065](../decisions/0065-one-server-one-sync-call.md) (server and API),
[0066](../decisions/0066-the-server-only-adds-versions.md) (storage),
[0067](../decisions/0067-when-both-phones-changed-an-entry.md) (conflicts),
[0068](../decisions/0068-joining-two-histories.md) (first sync),
[0069](../decisions/0069-noticing-a-server-that-lost-changes.md) (restored server),
[0070](../decisions/0070-network-rule-and-a-token-per-phone.md) (access),
[0071](../decisions/0071-moving-by-backup-file.md) (the move),
[0072](../decisions/0072-nightly-copy-to-usb.md) (backup),
[0073](../decisions/0073-records-upgrade-on-the-phones.md) (versions and updates),
[0074](../decisions/0074-a-later-change-of-the-same-phone-wins.md) (two requests at once),
[0075](../decisions/0075-a-rev-proves-only-what-the-server-has.md) (what a `rev` proves),
[0077](../decisions/0077-both-phones-ask-about-a-conflict.md) (both phones ask about a conflict: #266).

The repo is public: this text names no host, address, port or other service. The PM keeps those privately.

**What this design promises**

1. Logging never waits for the server (D-01). A change stays marked as unsent until the server says it is stored.
2. The server never changes or removes a stored version. Every edit it ever accepted can be found again.
3. When two edits collide, one wins by a fixed rule, and both phones show the other one until a parent has answered (§4.5).
4. A deleted entry never comes back by itself (D-05).

## 1. Architecture [D-08, P-01 to P-04, N-05, N-06]

```
 iPhone app ─┐                                 Raspberry Pi
             ├─ private network ─ HTTPS ─> tailscale serve ─> 127.0.0.1 ─> baby server (FastAPI, own user)
 Android app ┘                                                               ├ app files, read only
  IndexedDB on each phone                                                    └ baby.sqlite (own folder)
                                              nightly job ─> checked copy ─> USB drive
```

- One Python process, three direct dependencies (FastAPI, uvicorn, pydantic), pinned with hashes. `sqlite3` is built in.
- It listens on 127.0.0.1 only. `tailscale serve` adds HTTPS.
- **A systemd socket unit holds the port, not the program.** If the port were free while the server is stopped, any program on the Pi could take it, and
  its scripts would run at the app's address and read entries and token. The socket stays open when the service stops, crashes or restarts (no start or
  trigger limit). With a damaged database or during a restore the server runs without the database and answers 503.
- FastAPI's `/docs`, `/redoc` and `/openapi.json` are switched off: the docs pages load scripts from a CDN (P-01).
- FastAPI can measure requests and export that (OpenTelemetry). All of it is switched off, also against settings in the environment, and no
  exporter is installed, so nothing is sent (P-01).
- Only the command line makes a database (`phones add`). The server opens it, checking it first, at the first request that needs it, and keeps it open.
- **Same path as today,** `/baby-tracker/`; `/` redirects there. **Two builds of one commit:** the Pages build keeps `connect-src 'none'` and has no Connect
  and no sync code, so a setup code can't be typed into a page that GitHub serves. Only the home build has them. Pages is the default.
- **The app has an address (name and port) of its own, for good.** Phones tie their storage to it. A path on another
  service's address would share storage with that service. An address that ever served a TEST copy is never used for
  the real app (decision 374), and renaming the Pi later means moving again.

| Module | Content |
| --- | --- |
| `server/baby_server/store.py` | SQLite. `Store`: open, table steps, read and add versions. `DatabaseFile`: look at another file. Only file with SQL |
| `server/baby_server/applog.py` | `AppLog`: the log of the server and its commands (§10) |
| `server/baby_server/decide.py` | §4 as one pure class, `Rules`, and the record checks, `RecordCheck`. No I/O |
| `server/baby_server/api.py` | `HomeServer`: two calls, health, limits, app files, headers |
| `server/baby_server/cli.py` | `phones add/list/revoke`, `check`, `serve`, and the calls into the next three |
| `server/baby_server/backup.py`, `restore.py`, `deploy.py` | §8 (`backup`; `restore`, `restore-test`) and §7 (`deploy`) |
| `src/sync/protocol.ts`, `http.ts`, `engine.ts` | Shapes and reply checks (pure); the only `fetch` in the page; when and what to send |
| `src/repo/sync.ts` | Read what to send; apply one reply in one transaction. No other sync code touches Dexie. Outside it, Undo and import only ask whether the phone is connected (`sync-flag.ts`) |

## 2. API [D-02, D-04, P-05, P-09]

| Call | Token | Does |
| --- | --- | --- |
| `GET /baby-tracker/…` | no | App files. Public code, no data |
| `GET /baby-tracker/api/health` | no | `{ "ok": true }` and nothing else; 503 while there is no usable database |
| `POST /baby-tracker/api/pair` | setup code | Connects a phone once (§6) |
| `POST /baby-tracker/api/sync` | yes | Sends changes and fetches changes, in one server transaction |

```ts
interface PairRequest { protocol: 1; code: string; deviceId: Uuid }
interface PairReply { token: string; deviceId: Uuid; server: Uuid }   // §6; 403 `bad-code`, 409 `device-in-use`

interface SyncRequest {
  protocol: 1; schemaVersion: number; appVersion: string;
  server: Uuid;              // the database this phone belongs to, from PairReply
  phoneNo: Uuid;             // §3.3
  requestIds: Uuid[];        // 1 to 500: the last answered request, all since, and as the last one this request (§3.3)
  since: number;             // fetched up to this rev; 0 = from the start
  seen: number;              // the highest rev this phone was given; 0 = none, or after `lost-changes` (§5.3)
  pull: boolean;             // false while offers are unfinished: no `records`, `since` stays (§5.3)
  push: { table: 'entries' | 'places' | 'sharedSettings';
          base: number | null;   // the row's rev: what the change was made on; null = none known
          seq: number;           // the row's localSeq, 1 or more
          offer?: true;          // not a change: "do you still have this?" (§5.3). Its base is never null
          record: object }[];    // the export shape, without rev, dirty and localSeq
}
interface SyncReply {
  server: Uuid; now: UtcMs; appVersion: string; backupAt: UtcMs | null;
  results: { table; id;               // one per item of `push`, in the same order
             outcome: 'stored' | 'same' | 'merged' | 'kept' | 'refused';
             rev: number | null;      // of the newest version now; null if refused
             code?: 'bad-record' | 'too-big' | 'full' | 'newer-stored';   // refused only
             seq: number;             // the highest seq stored for this id under this phoneNo, or 0
             record?: object;         // the newest version now, if it doesn't equal what was sent
             lost?: object }[];       // merged, kept: the sent record, if its values weren't taken
  beaten: { table; id; rev: number; record: object }[];   // versions that an edit or offer of either phone replaced (§4.1)
  records: { table; rev: number; record: object }[];   // newer than `since`, by rev, newest version of each only
  since: number;                      // the rev of the last one in `records`; as sent if there is none. Higher while `beaten` is cut (§4.1)
  more: boolean; stop?: 'update-app' | 'lost-changes';
  totals: Record<Table, { count: number; sum: number }>;   // §3.4
}
```

The token is sent as `Authorization: Bearer <token>`. Fields that the server doesn't know are ignored, in requests, items and records.

For a setting, `id` is its key. The same table and id twice in `push`, an offer without a `base`, or a list over its limit is a 400. The server decides the items one after the other, then builds
`beaten`, `records` and `totals`, so these include what this request stored. `records` ends before the first one with a higher `schemaVersion` than the request's; then `stop` is `update-app` and `more` is false.

**Limits on a reply,** checked by the phone: a body of at most 17,600,000 bytes, counted while it is read (500 records and 200 results with `record` and `lost`, each of 16,000 bytes,
and 1,600,000 for `beaten` and the framing), at most 500 `records`, at most 16,000 bytes for each record. A `rev`, `since` or `seq` above 4,102,444,800,000 (the start of 2100) makes
the reply invalid: a `rev` is the server's clock, and an edit number counts edits from 1. A reply over a limit is applied in no part.
A `backupAt` outside 2020 to 2100 is not a limit: the reply is applied and the time counts as unknown (`null`), so a wrong clock or status file never stops a sync.

**Limits:** 200 records and 1,000,000 bytes per body of `sync`, 1,000 bytes per body of `pair` (both counted while it is read), lists and objects at most 100 deep, 500 records per reply, 16,000 bytes per record (the UTF-8 bytes of its compact
JSON). New ids stop at the app's own caps (60,000 entries, 1,000 places, 1,000 settings and 5,000 `pair:` records). When the database reaches
200,000,000 bytes, ten times what two years need, nothing more is stored, so a phone in a loop can't fill the disk. Both: code `full`. Only what would
add something is refused: a new version, or at an id cap a new id. A full database still answers everything else (`same`, `kept`, `beaten`,
`records`), and a refused record stays unsent on the phone, so nothing is taken and lost silently.

**Against a flood.** A `sync` body is read only after the token is checked. A body has 30 s to arrive (the phone stops waiting then
too), else it is `bad-request`. Every error reply closes the connection, and the server lets go of the body at once. uvicorn answers
503 from 32 connections or requests at the same moment (two phones loading the app need about 20); that reply is uvicorn's own,
without a code, headers or a log line. A connection that never finishes its headers still counts among the 32.

**What the server checks.** Per record: a plain object; table and kind known; id a lower-case UUIDv4 (or `home`, or a known form
of settings key); `schemaVersion` from 1 to the server's; whole-number times inside 2020–2100; flags 0 or 1; texts are
strings of sane length; `home` isn't deleted.
A setting with a `deleted` field is `bad-record`.
An item whose `base` (unless null) or `seq` is not a whole number from 0 to 2^53 - 1 is `bad-record` by itself; the others are stored.
Times run from 2020-01-01 to 2100-01-01 00:00 UTC, both included. A comment has at most 1,000
characters; a name, also an id or a time zone name in a record, at most 80. A setting's value isn't checked: it is its detail. Every field of the frame must be there, also
`end`, `endZone` and the location's `placeId` when they are null.
**It does not check the details of each kind.** The phone that made the record has
checked it, the phone that receives it checks it again, and a second copy of the rules in Python would sooner or later refuse
a real entry (ADR 0066). A record that fails is `refused` by itself and stays unsent on the phone; the others are stored.

| Reply | When | The phone says | And does |
| --- | --- | --- | --- |
| no answer, 30 s, 5xx | Offline, private network off, Pi down | `Not synced since 2:10 PM · 3 waiting` | Tries again (§3.1) |
| 401 `not-connected` | Token missing, wrong or revoked | `This phone is not connected to the home server.` | Stops until connected again |
| 409 `server-older` | The phone's data version or `protocol` is newer | `The home server needs an update. Your entries are kept here.` | Tries again later |
| 409 `app-older` | The server no longer supports this `protocol` (§7) | `Update the app to sync. Your entries are kept here.` | Looks for the update |
| 200 `stop: update-app` | Records newer than the app can read | `Update the app to see the other phone's entries.` | Its changes were taken; looks for the update |
| 409 `other-server` | Another database answers | `This is not the server this phone was connected to.` | Sends nothing, stops |
| 409 `new-number` | The last accepted request isn't among `requestIds` | nothing | §3.3 |
| 200 `stop: lost-changes` | The server went back in time. All lists are empty and nothing of `push` was looked at | nothing | §5.3 |
| 413, 400 | Too big, malformed, or a body that took over 30 s | `Sync problem (code)` | 413: halves the batch; says so when it can't get smaller |
| 404, 405 | No such call or file (`not-found`); GET for POST or the other way round (`bad-request`) | | |
| 503 `unavailable`, 500 `server-error` | No usable database (app files are still served); a fault in the server | As no answer | Tries again |
| `refused` | One record | `1 entry can't be sent (code)`, in Settings | Keeps it; tries again at the next start |

The checks run in this order: token, size, shape (all but the content of `record`), `server`, `protocol` and `schemaVersion`, `phoneNo` and `requestIds`, `seen`.
A body of the wrong shape that has another whole number as `protocol` is answered `server-older` or `app-older`, not `bad-request`: a new
protocol may have a new shape. `pair` does the same.
(Before all of these: is there a database.) A `seen` above both the server's clock plus 24 hours and the rev counter is malformed (`bad-request`):
it would push the counter past what a phone may send back. The counter counts too, or a clock that once ran ahead would lock both phones out.
Nothing is added to the counter: a phone never sends more than a rev it was given, and a margin there would let a repeated `seen` move the
counter on without end. **With a 4xx reply to a sync nothing is stored:** the
transaction is rolled back. That is why `lost-changes` is a 200: the server does save the request's id and its raised counter then (§3.3, §5.3). Codes are fixed words. An error
never repeats what was sent; FastAPI's own validation reply, which does, is replaced. `appVersion` must match a version pattern. All of `/api/` is `no-store`.

## 3. How a phone syncs

### 3.1 When [D-02, D-06]

- when the app is usable after opening, and when it comes back to the front or online;
- 1 s after a saved change, and every 2 minutes while on screen;
- after a failure: 5 s, 15 s, 60 s, then every 2 minutes.

**Pull to sync [D-13, #306].** Pulling down at the top of Home, Timeline or Stats calls `pull` at once and shows the result; the
triggers above stay as they are. Home build and a connected phone only; not on forms, catch-up, Settings, or while a dialog is open
or a field with a keyboard or picker has the focus (`isTextEntry`, shared with the nav). One finger that starts with the page at
its very top and moves more down than sideways; letting go after 72 px of finger travel starts one sync, and a pull while that one
runs starts no second. A screen change or the app being hidden cancels a pull under way; a screen that redraws under the finger
does not (the moves and the end are also heard on the touched element, until the finger lifts). A line over the top of the page
says `Pull down to sync`, `Let go to sync`, `Syncing…`, then the header line's words for about 2 s; only the result is announced,
also when the parent comes back from a form while it is due. A touch that syncs nothing leaves it (#316).
The line follows the running sync back from a form. Neither the line nor the announced result adds to the page's height. The
listeners are passive, and `overscroll-behavior-y` on the root keeps Android's pull to reload out. No new request and no server
change.

- **Retries.** `pull` is `syncNow` whose failed try leaves the failure count and the timer as they were, so the automatic sync is
  never later for a pull. A success resets them as any success does. There is still one run at a time: a pull during a run makes it
  go round once more, and a trigger that joins a pulled run counts as ever.
- **Never a false success.** `pull` answers whether the sync happened. If it did not and nothing names a problem (the phone's
  storage refused the write, so nothing was sent), the line shows the offline words: `Not synced since …`.

**The iPhone has no background sync.** So when the app is left with something unsent, it sends that at once with `fetch(…, { keepalive:
true })` (up to 60 kB), which may finish after the screen locks. If the reply is lost, the next sync repeats it safely (§3.3).
Otherwise the change waits until the app is next opened. The other parent sees it only then; the app can't do better.

Home header: `Synced 2 min ago`, with `· 3 waiting` if anything is unsent. Settings also shows the last backup, and the clock line:
`This phone's clock is 12 min fast.` when it differs from the server's by more than 5 minutes.

### 3.2 One round

```
phone                                                          server (one BEGIN IMMEDIATE transaction)
one Dexie transaction: a new request id;
  read ≤ 200 unsent rows, note each localSeq
      settings, places, then entries; a `pair:` record
      always in one request with the unsent entry it names
      (`pair:gone`: or whose id starts like its own, §4.5)
      nothing unsent: the next offers, if any (§5.3)
POST sync ───────────────────────────────────────────────────> the checks of §2
                                                               each record: decide() (§4.1) -> add a version, or not
                                                               `beaten`; page of versions newer than `since`
one Dexie transaction <──────────────────────────────────────  COMMIT to disk, then reply
  beaten, results, records, new `since` and `seen`
repeat while `more`, or something is unsent or to be offered
```

401 and 409 `other-server` are stored (`stopped`), so the phone also sends nothing after a restart, until it is connected again.

**Applying a reply** (`src/repo/sync.ts`), all or nothing, in this order. A reply is thrown away if `phoneNo` has changed since, or if its request is no longer in the list
of §3.3: a later one has been answered, perhaps by a restored server, and applying the old one could undo a deletion.

1. Each `beaten` version and each `lost` goes on the list (§4.3), judged against the entry **as it is after the whole reply** (steps 2 and 3). With §4.5, a `beaten` one is judged when the list is read.
2. Each result. "Unchanged" means that the row's `localSeq` is still the `seq` that was sent.

   | Result | Row unchanged | Row changed meanwhile |
   | --- | --- | --- |
   | `stored`, `same` | `rev` set, `dirty = 0`. With a `record` (the entry was deleted): replaced by it, `localSeq + 1` | Only if the row is unsent and the result's `rev` is higher than its own (`null` = 0): `rev` set, still unsent |
   | `merged`, `kept` | Replaced by `record`, `rev` set, `dirty = 0`, `localSeq + 1`; `lost` goes on the list. `merged` without a `record` (only for a sent deletion: the newest version equals it): as `stored` | Nothing: the next round settles it |
   | `refused` | Nothing; a refused **offer** marks the row unsent (`dirty = 1`), or the next fetch would replace what the server lacks | The same |

   Then, if `localSeq` is lower than the result's `seq`, or equal to it on a row changed meanwhile: `localSeq = seq + 1`.
   A reply may lower a `rev`, as after a restore or on another server, with one exception (#270). **A late result is not written into the row:** the row is clean, its `rev` is higher than the
   result's, and it is not the `base` that was sent. The row has then had a newer state since this request left: two requests carry the same row (two tabs), the server answers the second, is restored
   from a backup, then answers the first, and that reply arrives first. The late one would bring the old `rev` back, with `merged` or `kept` the old values too.
   **The exception is `base`:** after two restores the server can hold this very record under a lower `rev` and answer `same`. With the sent `rev` still in the row, that answer is right and is taken;
   else the phone would differ from the server for good, which §3.4 can't repair.
   Of a late result, the `record` is neither applied nor held for an update. `lost` still goes on the list, judged against the row as it is, so no version goes without a word. The edit number is
   still counted on.
   A `record` with a higher `schemaVersion` than the app's isn't applied: `lost` goes on the list, the row stays as it is and is settled after the update.
   The phone then stops as for `update-app` and doesn't send that row again before the next start.
3. Each fetched record, if `pull` was true, up to the first with a higher `schemaVersion` than the app's (`since` = the one before). First match wins:

   | This phone's row | Action |
   | --- | --- |
   | None | Added, `dirty = 0` |
   | Damaged | Replaced. If it was deleted, it stays deleted and that is unsent. If it held an unsent change, that can't be read: listed as repaired (§4.3) |
   | Untouched default (§5.1) | Replaced, `dirty = 0`, `localSeq + 1` |
   | Unsent change | Skipped. The change is sent next, and its result brings the final state |
   | Same or higher `rev` | Skipped |
   | Equal (§4.1) | Only `rev` set |
   | Anything else | Replaced, `localSeq + 1` |
4. `since` = the reply's, if `pull` was true and `since` still has the value that was sent. `seen` = the highest `rev` in the results and records, if higher.

- Every fetched record goes through the import's steps: rebuild from the fixed field list, `migrateRecord`, validate in import mode.
  One that fails is **stored as it came**, so nothing is lost: the Timeline shows it as "Can't be read" and a later app may read it. Its own
  `rev`, `dirty` and `localSeq` are dropped first: only the reply's `rev` counts. The next data upgrade must leave such a row in place.
- **`localSeq + 1` when the content changes** makes today's checks work across phones: an open edit form says "The entry
  changed", and Undo refuses. Today only medicine and temperature forms check it. **Every edit form must** (bottle, diaper, solids, sleep and the rest), also in
  `updateSleepDetails` and in the second write of a sleep save. So the pull does *not* empty the Undo slot. That was the plan (ADR 0028), but the first sync, a
  second after logging, would then have taken Undo away (N-09).
- `doseHistoryConfirmed` stays only if product, name and dose are unchanged. It is never set by a sync: a dose from the other
  phone is shown as the last dose but not filled in until confirmed here (ADR 0033, §11).
- Running screens refresh place, comment and details from the live row when nothing typed is waiting (ADR 0026, rule 11).
- A damaged row is never sent or offered. If it has a `rev`, it is fetched again (§3.4). Settings counts the others.
- **The one exception is its deletion.** An unsent, deleted entry or place that the app can't read and that has a `rev` is
  sent as an offer with `base = 1`, below every `rev`. Rows 1 to 3c of §5.3 then do what is needed with no change on the
  server: the server only deletes its own newest version and takes no values (if it has no version at all, it stores the
  tombstone with `was = 1`, which any real copy replaces and keeps deleted). Its `lost` isn't listed. A row so damaged that
  the server's checks of §2 refuse it shows as `can't be sent`.

### 3.3 Repeats and interruptions [D-04, D-07, SYNC-02, SYNC-05, SYNC-07]

- The server replies only after the commit is on disk (WAL, `synchronous=FULL`).
- A request is stored whole or not at all, and a reply is applied whole or not at all.
- **A repeat can't duplicate or undo anything.** Ids come from the phone, so nothing doubles. `seq` tells the server that it already has this
  edit, or a later one from the same phone (§4.1, row 4).
- **Phone number and request ids** show the server that a phone was restored to an older day, or that a request arrives late:
  - `phoneNo` is a random UUID that the phone makes each time it is connected. Every request, repeats included, gets a random id, added to the end of the list `requestIds`. Both are in
    `deviceMeta` (§3.5). The id is saved **before** the request leaves, and the request carries the whole list.
  - On a 200 that isn't thrown away (§3.2), `lost-changes` included, the phone drops the ids that stand before the answered request's, in the transaction that applies the reply. If that id is no longer in
    the list, it drops nothing. An error or a missing reply leaves the list as it is.
  - The server keeps, per `phoneNo`, the id of the last request it accepted (`numbers`, §7). An unknown `phoneNo` is accepted. A known one is accepted only if that id is in the list. Accepting saves
    the new request's id in the same transaction, also with `lost-changes`. Otherwise the reply is 409 `new-number` and the saved id stays.
  - So a phone restored to an older day is noticed however often it has tried offline: it can't know the ids of the requests it no longer remembers. A late request is refused
    and changes nothing, because its list lacks the ids that came after it.
  - On `new-number` the phone looks whether the refused request's id is still the last one in its list.
    **If not, a later request overtook it:** the phone keeps its number and list and just sends again. This is ordinary: a parent logs something and leaves the app while a sync is under way, so two requests are under way at once. Two tabs do the same.
    **If it is,** the phone makes a new `phoneNo`, empties the list and sends its unsent rows again at once. Rows, `rev`, `localSeq`, `since`, `seen` and `offerFrom` stay.
  - **The bound:** with 500 ids in the list (about 20 kB, some 16 hours on screen without an answer) the phone does the same by itself before its next request. That is as safe as `new-number`; at worst a
    parent sees a notice too many. It never shortens the list in any other way.
  - **A new number means:** in `decide()` the phone's earlier versions count as another phone's. An edit made on an old state is then a conflict that a parent sees, not
    an ordinary edit that overwrites silently. Token, name and `deviceId` stay the same, and `beaten` goes to every phone, so no notice is lost. Rows 8 and 9 go by the phone's name.
  - **So a new number is rare:** a phone or a server was restored, the phone was connected again, or the bound above was reached. What remains then: a timer whose start was stored without a reply, and that
    was stopped after the new number, runs on, and the Stop is listed (row 7). The server can't tell it from an old backup (ADR 0074).
  - **Connecting again** to the same database makes a new number and empties the list as well. `since`, `seen` and `offerFrom` stay: with `seen = 0` the phone wouldn't notice a restored server, and
    an entry it had deleted could come back.

### 3.4 Checking that nothing is missing [D-07, UN-2]

With nothing unsent and all pages fetched, the phone compares its own `count` and `sum` (of `rev mod 2^31`) per table with `totals`:
after the first sync, after §5.3, and once a day. Untouched defaults (§5.1) don't count. A difference, or a damaged row with a `rev`, starts one full round
(`since = 0` and offers, §5.3; `seen` stays). If it remains: `This phone has 1,203 entries, the server 1,204.` No data is changed by the check itself.

"Once a day" is 24 hours since the last check. A new row that the server refused, or whose newer version the app can't read, has no `rev` and doesn't
hold the check up. The check after the full round only reports (`fullRound`), so a lasting difference can't start one round after another.

### 3.5 Local state

`deviceMeta`, never exported, no storage version needed: `sync` `{ token, server, phoneNo, requestIds, since, seen, offerFrom, lastSyncAt, backupAt, checkedAt }`
and, only where they apply, `stopped` (§3.2), `fullRound` and `mismatch` (§3.4) and `first` (the settings the first sync has changed, §5.1) and `paging` (§4.5);
`syncNotices` `{ list, answered }` (§4.3) and `olderToCheck` (same-event.md §3). They replace the reserved names in data-model §2.5.

## 4. Conflicts [D-04, D-05, D-12, F-04, SYNC-03, SYNC-04, SYNC-06]

### 4.1 The rule: `decide(item, versions)`

In the code: `Rules(item, versions, ...).decide()`. `versions` are all stored versions of this table and id, oldest first. Phone clocks are never used for order. Settings have no `deleted` and only entries have `running`: a missing one counts as 0.

| Word | Meaning |
| --- | --- |
| `now` | The newest version |
| `mine` | The versions stored under this request's `phoneNo`, offers included |
| `baseV` | The version with `rev` = `base`, if the server has it |
| `newer` | The versions with `rev` > `base`. **All of them if `base` is null or there is no `baseV`:** a `rev` that the server lost, or that another server gave, proves nothing about what the phone knew |
| own newer | A version in `newer` that came from the same phone *name*, under any `phoneNo` |
| equal | The same JSON apart from `rev` and `schemaVersion`. Compared as text with sorted keys, because in Python `True == 1` |
| same values | Equal, also apart from `updatedAt` and `deleted`. Needed because a delete changes `updatedAt` |

Three ways to answer. Each added version gets the item's `phoneNo`, `seq` and `base`:

- **store(beat):** adds the record. If `now` is deleted, the added version is deleted too, but its values are taken (same-event.md §7, point 4). Outcome `stored`.
- **delete(lost):** adds `now` with `deleted: 1` and nothing else changed. Outcome `merged`. The version is marked `dropped = 1` if there is a `lost`.
- **keep(lost):** if the record is deleted and `now` isn't, this is **delete(lost)**: a deletion always wins. Otherwise nothing is added, outcome `kept`.

First match wins:

| # | Case | Answer |
| --- | --- | --- |
| 1 | No versions | store. For an offer with `was = base` |
| 2 | The record equals `now` | Nothing added, outcome `same` |
| 3 | It is an offer | The offer rule, §5.3 |
| 4 | A repeat: a version that is in both `mine` and `newer` has a `seq` ≥ the item's `seq` | keep(the record). keep(nothing) if any version equals the record, or if `mine` has one with exactly this `seq` and `dropped = 0` **and** some version has the same values |
| 5 | `now` has a higher `schemaVersion` than the record | Outcome `refused`, code `newer-stored`: update the app first |
| 6 | An ordinary edit: `newer` is empty, or all of `newer` is in `mine`, or `now` is in `mine` and live | store |
| 7 | Two histories meet: `base` was sent as null and `mine` is empty | Record deleted: delete(the record), or delete(nothing) if any version has the same values. Otherwise: keep(the record), or keep(nothing) if any version equals it |
| 8 | There is no own newer version, `baseV` exists and is live, the record is deleted and has the same values as `baseV` | delete(nothing): a deletion brings no values |
| 9 | There is no own newer version, `baseV` exists, the record has the same values and the same `deleted` as `baseV` | keep(nothing) |
| 10 | The record is running and `now` isn't | keep(the record) |
| 11 | Anything else: both changed it | store with `beat` = the `rev` of `now`. **The later arrival wins,** whole |

**`beaten`** tells both phones, and makes sure that a lost reply doesn't lose the notice. After all items are decided, the reply lists, for each version with `rev` > the request's `since` and
a `beat`, **whichever phone sent it,** the version it beat. So it is repeated until that phone's `since` has passed it. A phone can't have passed it before it was told: the new version's `rev` is
higher than any given out before. A version that was beaten by one with the same values isn't listed, because nothing was replaced (both parents chose "Use the other version").

**A reply holds at most 1,500,000 bytes of `beaten`,** the oldest first (#240). What doesn't fit holds `since` back: no record above the rev just before the first untold version's replacement is
sent, and if all up to it are, `since` is set to it and `more` is true. With `pull: false` the phone doesn't move `since`, so the rest is told once it fetches again. The app needs no change.

- Row 11 is D-04 as written. "Last" means last to reach the server, as the PO decided (Q9). A phone that was offline for a week can so
  replace yesterday's edit. That is why the beaten version is shown.
- **Nothing is replaced silently:** a stored version replaces only one that the phone provably knew (row 6), or notes it as `beat` (row 11 and offers, §5.3).
- Row 6, "`now` is in `mine` and live": this phone's own earlier change is on top, and what that one replaced is already noted. A later change of the same phone goes on top of it, also
  an Undo of Stop after the other parent's edit. A deleted `now` is left out, because its values may be the other phone's.
- Row 10 stops an old copy from restarting a stopped timer. An Undo of Stop still works: it falls under row 6.
- "No own newer version" in rows 8 and 9: after a lost reply, an Undo looks like "nothing changed" against its old `base`, but it is a real edit. It goes by the phone's name, so that it also
  holds after a new number. Row 7 must not: a reinstalled phone with an old backup has the same name.
- A `base` without a `baseV` occurs only after a restore or on another server, so in ordinary use the rule costs no notice.
- **Places and settings** follow the same table, each setting key by itself; what lost isn't shown for them. A removed place stays removed.

### 4.2 Running timers [F-04, F-09, TZ-02]

- A running timer is an ordinary entry. Within seconds it is on both phones with whose it is. Either can switch sides, edit, stop or delete it.
- Both stop it: the later arrival wins, and both phones ask about the other (§4.5).
- Each phone started one while apart: both run and both show on Home. Nothing is stopped by itself. "Logged twice?" asks once both are stopped. While
  any runs, a new one of that kind can't be started, as today. A backup made then holds both, and an import takes both
  (ADR 0076).

**Wrong clocks break today's code.** If the other phone's clock is ahead, an entry can start in this phone's future. Then Stop is refused (end
before start) and so is any edit (`updatedAt` before `createdAt`, or "in the future"). Three changes, needed before sync:

1. `updatedAt` = the later of now and `createdAt`.
2. Stop and Switch never end a side before it started: they use the start.
3. The "not in the future" check looks only at times that a parent changes in this write. A time taken from the start (point 2) passes.

### 4.3 What a parent is told [D-12, F-21]

One local list, `syncNotices`, at most 50 (medicine and `lost` versions aside, below), shown under "Events to check" with D-12's questions, medicine first. Home shows its button
until each is answered.

| Notice | When | Text | Buttons |
| --- | --- | --- | --- |
| Deleted | A sync deletes a **medicine** entry that was live here | `Deleted: Tylenol · 2.5 mL · 3:02 AM` (this phone may have deleted it itself) | OK, Bring back |
| Changed on both | A `beaten` version (on both phones, §4.5) or a `lost` one (on the phone that sent it), any kind, whose values differ from the entry's | `The phones had different versions of this entry.` with both versions | Keep as it is, Use the other version |
| Repaired | §3.2: a damaged row with an unsent change was replaced | `A damaged entry was replaced by the home server's copy.` | OK |
| Setting | §5.1: the first sync changed a setting. Kept as data in the import's shapes | The import's texts (piece 6) | OK |

"Use the other version" is a normal edit; it isn't offered for a running copy of a stopped timer. On a deleted entry the button is "Bring back", D-12's copy. A `beaten` version comes
several times: its `rev` makes it one notice, and the phone remembers the ones already answered. A `lost` record equal to one already listed for that entry isn't listed again. A `lost` version with the entry's own values isn't listed, also when the
entry's version is from a newer app; one that can't be compared is listed. An unanswered medicine notice is never dropped, and neither is one for a `lost` version (the server never stored a `kept` one, so the list may be its only trace).
When the list is full, an answered one goes first, whatever its kind (§4.5), then the oldest that is neither; if there is none, a new one of those two makes the list longer and any other (a `beaten` version)
is left out. It is still on that server, but maybe not after a restore from before the conflict or on a newly joined one. The list is cut only when `apply()`'s `complete` is true (a fetch finished, no
`stop`, no offers left), because an answer can come on a later page than its question; a `pull: false` reply or `update-app` also has no `more`.

### 4.4 Undo of a delete [N-09, D-05, SYNC-04]

Once a phone is connected, Undo of a delete always makes a copy with a new id and its `pair:back` (same-event.md §5.2), also when the deletion looks
unsent. The phone can't know whether a lost request reached the server. If it had, the entry would vanish again a moment after Undo.

**As built (piece 6).**

- A notice's answer names the version it was shown: if the entry or the notice has changed since, nothing is written. The buttons wait before they take a tap (ADR 0050).
- Every answer has the Undo of a "Logged twice?" answer. It lists the notice again and takes back what the answer wrote, in one transaction. "Keep as it is" and "OK" wrote no entry, so their notice always comes back. "Use the other version" and "Bring back" are taken back only while the entry (and the copy) is as the answer left it (a sync that only stores it doesn't count); else the entry is left, the notice comes back, so does the version "Use the other version" wrote over, and the parent is told that the entry changed. It never starts a second timer of a kind.
- Bring back is not offered while a copy of the entry is live.
- "No backup since" is judged at the time of the last reply, not at the time of looking.
- "Was this backup made on this phone?" Yes is stored in the import's own transaction, or at once if there is nothing to import.
- A phone stopped by `other-server` offers Disconnect as well as Connect. A disconnected phone keeps `since` and `seen`.
- A refusal code the app does not know is kept as `bad-record`. A `backupAt` that is not a number or `null` still makes the reply invalid.
- The "Home server" part of Settings stands after "Data". It says `The server has no backup yet.` once a reply has said there is none.
- `device-in-use` says `The server already knows this phone's ID under the other name. If that is the other parent's phone, stop.` A phone that was never connected (a wrong "Yes" to the "same phone" question) is offered a new ID. Unsent entries are still sent. Those logged here since the "Yes" get the new ID, as an ordinary change, so that the other phone's record of the same event is asked about (D-12); imported ones keep their author. The "Yes" notes, on this phone only, which entries did not start here (`deviceMeta` `takenId`), by id so that a clock set back changes nothing.
- The number waiting comes after the first screen. Above 500 unsent rows it is the index's count, which includes damaged ones.

### 4.5 Both phones ask, the first answer settles it [D-04, D-07, D-12, F-21, N-09]

Decided in ADR 0077 (#266). It holds wherever `beat` is noted: row 11 of §4.1 and rule 3a of §5.3. The rules, the tables, the protocol and the data version stay as they are.

```
phone A (its change came later)            server                       phone B (its change was replaced)
push a1, base v0 ───────────────> row 11: a1 stored, beat = b1
<── results, beaten: b1 ──────────                 ──── beaten: b1, record a1 ────> next sync
"different versions": a1 / b1                                           "different versions": a1 / b1
parent taps an answer
  Keep as it is:          pair:gone:Q = true
  Use the other version:  the same, and the entry edited to b1's values, base a1
push ───────────────────────────> stored (rows 1 and 6: no beat)  ──── records: Q, entry ──> the question is hidden
```

**The answer is one shared setting,** `pair:gone:Q` = `true`, or `null` after an Undo (same-event.md §5.1). Q names the question: the entry's id with its last 12 digits replaced by the `rev` of the
beaten version in hexadecimal, filled up with zeros. For entry `3f0c1a52-7b1e-4c7a-9d35-0a1b2c3d4e5f` and `rev` 1,798,000,000,000, Q is `3f0c1a52-7b1e-4c7a-9d35-01a2a126bc00`.

- Q has the form of a UUIDv4 up to the year 2100 (a `rev` has at most 11 such digits), so the server's key pattern, the app's check and every version 4 backup accept it today. Both phones work out the same Q, and a `rev` is used only once.
- No entry has the id Q (chance about 1 in 10^14), so the D-12 questions don't see it. One function makes it: `conflictKey(entryId, rev)`.
- **The answer travels with its entry** (§3.2). Q names no entry, so for `pair:gone` `addUnsent` also takes, into the same request, the unsent entries whose id starts with Q's first 24 characters.
  Else a phone wiped or kept offline in between would leave the other with the question hidden and values nobody chose.

**On the phone:**

| When | What |
| --- | --- |
| A reply is applied | Each `beaten` version goes on the list, **also if the entry here still has its values** or its answer is already here. Today's check for equal values would lose the question: the phone's `since` can pass the conflict on one page while the entry's newest version comes on a later one |
| The list is read (Home, "Events to check") | A `beaten` question is hidden while **its answer is `true`** (of several, the one for the highest `rev`), or its entry isn't on this phone yet, or the entry has the other version's values (`deleted` aside; not if the version is also `lost`). While the phone is syncing (not `state.stopped`) it is also hidden while this phone's first sync isn't finished (`state.first`), or the server has more to send than it has fetched (`state.paging`: set by a `pull` reply with `more`, cleared by one without `more` or with a `stop`, so an app too old for a record still shows it) |
| The first sync stops with `update-app` | `state.first` stays, so the question stays hidden until the app is updated (accepted, #270). A phone on an old version can't fetch answers given after the newer record, so a question shown early could be one that is settled already, and "Use the other version" would then put old values back. Hidden, it is stored, nothing is lost, and it shows once the app is updated and the first sync is finished. The simulation counts such a question as told only if it shows once `state.first` is gone |
| The phone has stopped syncing (disconnected, token revoked, another server) | `state.first` and `state.paging` hide nothing, or the question would never show. It may have been settled elsewhere; an answer is kept and sent once the phone is connected again (edge cases) |
| Keep as it is | One transaction: Q = `true`, unsent; the notice leaves this phone's list. The entry isn't touched |
| Use the other version | The same, and the edit of §4.3: the other version's values, on the row's `rev` |
| Bring back (the entry is deleted) | The same, and D-12's copy with its `pair:back` |
| Undo | As in §4.4, and Q = `null`. The question is back on this phone, and on the other at its next sync (not if that parent has answered it there too) |
| A tap on a question that was settled meanwhile | Nothing is written: `These entries changed. Look again.` |

- **Hidden, not removed:** else an Undo here couldn't bring the question back there. Answered ones, of any kind, are the first to go when the list is full; those hidden for another reason aren't.
- On the phone that answered, `answered` still blocks relisting. Else a repeated `beaten` would list the question again, and `takeBack()` does nothing for a notice already listed: Undo would take back nothing.
- A notice that stands for several `beaten` versions (the same JSON) writes one record for each. It is hidden once the one for the **highest `rev`** is `true`: an answer about an older version doesn't settle a later conflict (ADR 0086).
- 5,000 `pair:` records reached: the answer counts on this phone only, as today, and the other phone keeps asking.
- `lost` versions, "Deleted", "Repaired" and "Setting" stay on one phone: the other one has nothing to compare, or did it itself.

**Edge cases**

| Case | Outcome |
| --- | --- |
| A phone that had stopped syncing answers a question settled elsewhere, then is connected again | "Keep as it is": no entry changes; the server keeps the answer it has (row 7). "Use the other version": if the server's entry is still the version this phone has, the old values count, as for "Keep" and "Use the other version" below. If it has been edited since, the two edits collide: the later arrival (this one) counts and both phones are asked about the one it replaced. An entry deleted there stays deleted (D-05), and a timer stopped there stays stopped (row 10) |
| Both "Keep as it is" while apart | Q is `true` on both. The second record equals the first but for its time; the server keeps the first (row 7), silently, as for every setting |
| Both "Use the other version" | Both edits have the same values. The second notes a `beat`, which isn't told. No question |
| One "Keep", one "Use the other version", in either order | The other version counts, no new question. "Keep" is no edit. Both parents saw both versions, and only one asked for a change |
| Both answer apart, then one takes its own answer back by Undo | The later of `true` and `null` counts if its phone had fetched the other's record, or replaces its own. If neither had fetched the other's, the first stays (row 7). So it ends settled on both, or open only on the phone that pressed Undo (the other has it in `answered`) |
| A third edit by a parent who had seen the winning version, before any answer | An ordinary edit (row 6). It is no answer: the question stays on both phones, now with the new values. An answer to the old picture is refused |
| A third edit made without knowing the winning version | Row 11 again: a second conflict with its own Q. So two questions on both phones |
| "Use the other version" while the other phone has edited the entry unseen | Two edits collided, so the later arrival counts and both are asked about the one it replaced. The first question stays settled |
| Several conflicts on one entry | One question for each replaced version, each with its own answer, shown one after the other |
| The entry is deleted, before or after the conflict | It stays deleted. Buttons: Keep as it is, Bring back. If both bring it back while apart there are two copies, and "Logged twice?" asks about them |
| Places and settings | Not shown, as today. The app skips them in `beaten` |
| A new or wiped phone | `since = 0`: it is told of every conflict there ever was, and gets every answer. Only open ones show, and none before the first sync is finished, nor between two pages of a fetch (a phone restored to older storage has no `state.first`): a settled one could be tapped, and "Use the other version" would put old values back as an ordinary edit. An answer that was never sent is asked again. A newly connected phone so sees older replaced values (same household, accepted) |
| Browser storage restored to an older day, or an old JSON backup imported | It is told again from its older `since`. Answers in the backup are ordinary `pair:` records; the server's come with the sync |
| Browser storage restored to a day when this phone held the question as answered, the parent having pressed Undo since | It holds the question in `answered`, so it doesn't list it again. If the server holds no answer, the other phone asks, and its answer settles it (accepted) |
| A new phone number, or connected again | No effect: neither `beaten` nor Q depends on phone or number |
| Two versions of the same phone under two numbers | Both phones ask, as for any `beat`: the server can't tell it from a phone restored to an older day |
| The server is restored | What is on the lists stays there. The phones offer their answers like every row, so an answer the server lost comes back. The new questions of rule 3a show on both phones. Restored to before a conflict, with the replaced phone offering first: the conflict gets a new `rev`, so a new Q, and both are asked once more |
| Joining another server | Listed questions keep their Q, on both phones. A restored copy that holds the conflict has the old `rev`s, so it isn't asked about twice |
| One phone has the older app | It lists the question, since `beaten` has its usual form. Its own answer counts only there, so the newer phone still asks. An answer from the newer phone doesn't hide it there until the update. The entry is right in every case |
| New app, older server | As today: only the phone whose change won is told. The answers are stored |
| `beaten` is cut (1,500,000 bytes) | As in §4.1, for each phone by its own `since`. An answer can't overtake its question in a way that matters: hiding is worked out when the list is read |

**No value is lost.** (1) Both versions are stored on the server and never removed (a restore aside). (2) A phone's `since` passes a conflict only in the transaction that lists it. (3) An open question is hidden only by an answer, which a parent gave on a
screen with both versions, or while the entry has those values anyway, or until the entry and, on a phone that is still syncing, the first sync and the rest of a fetch are here. (4) A later edit is no answer. What the limit of 50 pushes out on one phone: §4.3.

**No back and forth.** A sync never makes an edit or an answer; only a tap does. A new question needs an edit whose author didn't know the newest version. "Keep" makes no version. "Use the other version" makes one that knows what it
replaces, so once the phones have synced it raises none. So, a restore aside, there are at most as many questions as edits made unseen, and each ends with one tap.

**What changes in the code**

| Where | Change |
| --- | --- |
| **Server** `Store.beaten` (`store.py`) | No `phone` parameter and no condition on it; a version replaced by the same values (`same_values`) is left out, before its size is counted |
| **Server** `HomeServer._exchange` (`api.py`) | One argument fewer |
| `src/domain/validate.ts` | `conflictKey()` beside `PAIR_PREFIX`. The check of keys stays |
| `src/repo/pair-records.ts` (new), `src/repo/entries.ts` | `writePairs` moves out of `entries.ts`, so that both use it |
| `src/repo/sync.ts` | `apply()` lists every `beaten` version; `notices()` hides; `answer()` and `takeBack()` write Q; `addUnsent()` sends Q with its entry; the list is cut when `complete`, answered ones first |
| Screens, texts, `protocol.ts`, `engine.ts` | None |

The query no longer has an index of its own: with `since = 0` it reads the whole table, as `changes` does already. Measured on a PC at 170 MB: a first fetch takes 100 ms instead of 5 ms, an ordinary sync 0.2 ms, so no index is needed. The model needs no change, because the rules don't. About 0.3 kB gzip (estimate).

**Tests** (Y = pytest, V = Vitest, R = Vitest with two app databases and the real server, P = Playwright, M = on the phones)

| ID | Level | Case |
| --- | --- | --- |
| D-12.70 | Y | Both phones are told of a conflict until each one's `since` has passed it; a lost reply repeats it. Replaces "only the phone that replaced it is told" |
| D-12.71 | Y | A version replaced by the same values isn't told, for row 11 and rule 3a; one that differs only in `updatedAt` or `deleted` neither |
| D-12.72 | Y | After a new number, a conflict between two versions of one phone is told to both |
| D-12.73 | Y | The cap: the phone that sent nothing also gets all 130, in several replies; versions left out take no room |
| D-12.74, N-07 | Y | `pair:gone:Q` is accepted. A database at step 1 opens without a new step, and its older conflicts are told to both |
| D-12.75 | V | `conflictKey`: valid for the smallest and the largest `rev`, also for the server's pattern; other for another `rev` or entry; `findQuestions` gives the same with and without such records |
| D-12.76, D-07 | V | Each answer writes Q, unsent, in one transaction with what else it writes; "Keep" leaves the entry byte-equal; a write that fails changes nothing |
| D-12.77, D-04 | R | Each answer on each phone: gone on the other after one sync, same entry on both, nothing waiting, no new question |
| D-12.78, D-04 | R | All four pairs of answers given apart, synced in both orders: one entry, no question |
| D-12.79, D-04 | R | A third edit on either phone, knowing and not knowing the winner; "Use the other version" against an unseen edit: exactly the questions of the table |
| D-12.80, D-05 | R | The entry deleted before and after the conflict; Bring back on one phone, and on both |
| D-12.81 | R | Two conflicts on one entry: two questions, each settled by itself |
| D-12.82 | V | Settled by a sync while it is on the screen: the tap writes nothing |
| D-12.83, D-07 | R | Phone wiped, restored to an older day, given a new number, backup with answers imported: only open questions show; a new phone shows none before its first sync is finished |
| D-12.84 | V | 60 settled questions and one older open one, over several pages: the open one is there. A full list drops answered ones first, not those hidden for equal values or a missing entry, and is cut only when `complete`; medicine and `lost` stay. The phone whose change was replaced gets the conflict on page 1 and the entry on page 2: it asks. Values made equal by hand: hidden |
| D-12.85, BKP-02 | R | Server restored to before the conflict, between conflict and answer, and with a new id: no version unlisted, no settled one asked again once both have synced. Except: restored to before the conflict and the replaced phone offers first, both are asked once more |
| D-12.86, N-07 | V | A list and `answered` written by the app before this change still work |
| D-12.87, N-10 | V | 5,000 `pair:` records: the answer counts on this phone and nothing fails |
| D-12.88, F-21 | V | A medicine conflict shows on both Homes as medicine and is gone on both after one answer |
| D-12.89 | V | A conflict on a place or a setting lists nothing |
| D-12.90, F-04 | R | Both stop one timer: both ask; one answer settles it. A running copy of a stopped timer still isn't offered |
| N-09.40 | R | Undo of each answer, before and after the other phone synced: the question is back on both, the entry as before the answer. Both answered apart, one Undo, both orders: settled on both, or open only on the phone that pressed Undo |
| D-12.92, D-07 | V | 200 or more unsent rows: each answer, and its Undo, leaves in one request with its entry edit |
| D-12.91 | P | Two browsers and the server: both show the question on Home; one answers, the other's button goes away; HTML in a comment stays text (P-09) |
| D-12.M4 | M | The same on the two phones, once offline |

The simulation gets one more check after the quiet end: every stored version with a `beat` and other values than its successor is open on both phones or on neither, unless a list was full, or both had answered and one pressed Undo (then it may be open on that one alone), or a phone's storage was restored to a day it held the question as answered, its parent having pressed Undo since (then that one doesn't ask); answers are among its random steps.

**Tasks:** (1) server: `beaten` with D-12.70 to .74; the PO reads this Python. It is safe alone: with today's app both phones ask, and each answers for itself. (2) App: `conflictKey`, `writePairs`, `sync.ts` with
D-12.75 to .90, .92 and N-09.40. (3) Simulation, D-12.91, traceability, and SYNC-19 for vv-plan.md. (4) On the TEST copy: D-12.M4. Tasks 1 and 2 don't depend on each other. Both need the security review (sync).

## 5. Special situations

### 5.1 First sync of two histories [D-09, D-12, SYNC-02]

Every record on both phones is unsent with `rev = null`. The first phone fills the server, the second adds its own and receives the rest.

| Same id on both, because a backup was once imported | Result |
| --- | --- |
| Same content | Nothing to do |
| One deleted | Deleted on both; a medicine entry is named |
| Different | **Nobody knows which is newer**, and clocks may not decide. The server's stays, the other one is listed under "Changed on both" |

- An untouched default (Home, home time zone with `localSeq = 1` and `rev = null`) isn't sent and doesn't count as waiting. **A fetched record replaces it,** although it is marked
  unsent. Otherwise a home time zone chosen on one phone would never reach the other (D-11).
- Settings that change on the second phone are listed when the first sync ends, with the import's texts. That is every setting a sync writes with
  another value until then, also a setting of this phone that the server didn't take. Joining another server is a first sync too.
- Two places with one name: both stay stored, lists show one (`pickMatch`). By-place statistics must group by name.
- **One medicine added on both phones has two ids, so its dose is no longer filled in on either** (ADR 0032). Safe, but noticeable (§11).
- D-12 may ask about many pairs. So D-12 must be live first, and the rehearsal counts them (§12, question 2).

### 5.2 Import and restored phones [D-09, #192]

| Situation | What happens |
| --- | --- |
| Import on a connected phone | A record the phone has **keeps its `rev`**, if the row is readable; a new one gets `null`. Today both get `null`, so the server couldn't tell what the phone knew |
| The import meets a damaged row | With `rev = null`, or on a phone that isn't connected (there is no other copy), it takes the file's copy, as today. On a connected phone, with any other `rev`, **the import skips it** and starts a full round (§3.4): the server's copy may be newer than the file's |
| Old backup imported on a reinstalled phone | Copies the server has seen are recognised (row 7). Unseen, different ones are listed (row 7). An old backup never replaces a newer edit |
| Browser storage lost | The app opens empty and says `Not connected to the home server`. Connect again: everything comes back except what was unsent |
| Token replaced or revoked, storage still there | Connect again: `since` and `seen` stay (§3.3). Unsent rows are sent as usual |
| The whole phone restored to an older day | It doesn't know the last accepted request, so it gets a new number (§3.3) and then catches up. An edit made before that is decided as a conflict and listed; an edit made afterwards is an ordinary one |
| `localSeq` isn't a whole number | Every write uses one `nextSeq()`: such a value restarts at 1 instead of growing as text (#192, #46) |

### 5.3 The server is restored from an older backup [D-04, P-07, BKP-02]

The phones then know changes that the server has lost. Two rules find and repair that without a parent:

- **A rev number is never used twice.** `rev` = the larger of the last rev + 1 and the *server's* time in ms. So revs always rise, and after a
  restore every new one is above all that were lost. The service starts only after the Pi has set its clock. On `lost-changes` the server also
  raises its counter (the last rev, in `meta`) to the phone's `seen`, if that is higher. Phone clocks play no part (D-04).
- A `seen` that is not a whole number from 0 to the end of 2099 in ms is an error, and nothing is written: as the counter it could stop every later add. §2 refuses one far in the future too.
- **Every rev ever given out must exist,** since versions are never removed. If `seen` isn't 0 and isn't the `rev` of any version, the server has lost changes. This also
  catches a power cut in which the SD card dropped a "stored" write.

**The phone, after `lost-changes`:**

1. `since = 0`, `seen = 0`, `offerFrom` = start. All further requests carry `pull: false`. `seen` rises again with the results (§3.2), so a second restore is noticed too.
2. It sends what is unsent, always before offers, also when something new is logged in between.
3. Then it offers every clean, readable row, in a fixed order. `offerFrom` moves with each reply.
4. Nothing unsent and nothing left to offer: `offerFrom` is cleared, and this request is the first with `pull: true`. Fetching earlier would replace the very rows that the server lacks.

**The server, for an offer** (row 3 of §4.1; rows 1 and 2 come first). The *age* of a version is its `was`, or else its `rev`.

| # | Case | Answer |
| --- | --- | --- |
| 3a | The age of `now` < `base` | store with `was = base` and `beat` = the `rev` of `now`: the phone's copy is probably newer, and what it replaces is listed |
| 3b | No version equals the record | keep(the record): a copy the server doesn't know and doesn't take is always listed, never dropped silently |
| 3c | Otherwise | keep(nothing) |

**A higher `rev` doesn't prove that the phone knew the server's version:** after two restores, or when a server's clock had run ahead, the two may come from different histories. Hence the `beat` in 3a (ADR 0075).
The cost: after a restore, one "Changed on both" for each entry that is in the backup and was changed after it, on both phones until one parent answers (§4.5). With nightly copies that is a few. New entries give none.

By keep, an offered deletion always wins. `was` settles the case where a phone with an older copy offers first. Until both phones have synced, the server may lack entries. What neither phone
ever fetched and the backup lacks is gone, which can only be history on a phone that was lost too.

**`restore` keeps the `server` id only if it can read the file it replaces and that file has the same id as the backup** (piece 7). It then also keeps the larger of the two rev counters, so no rev given out since the
backup is used again, and a phone's `seen` is never above the counter, also if the server's clock once ran ahead. **In every other case the server gets a new random `server` id**, and the phones connect again (below).
So an id never comes back with a lower counter. Otherwise a rev could be given out twice, and a phone that knew the first one would notice nothing: the two phones could differ for good.

A database with another `server` id (a TEST database, or a new empty one) gets 409 `other-server` instead. Joining a new one is a
parent's choice in Settings when connecting: the phone sees another `server` in `PairReply`, asks, and then starts as after `lost-changes`, with a new number.
Offers go first, so each row the new server has gets its `rev` before anything is fetched.

**Joining another server moves the phone's revs apart.** In the transaction that saves the new `server`, every row with a `rev` above 1,500,000,000,000 gets that much taken off; `dirty` and `localSeq` stay. Every
server's revs are above that number (it is a moment in 2017, and a rev is at least the server's time), and a moved one is below it, until 2065. So:

- An unsent change sends the moved number as its `base`. The new server never has a version for it, so it proves nothing (§4.1), also if the new server happens to have given out the same rev as the old one.
- An offer adds the number again. There the old `rev` only says which copy is older, and whatever is replaced is listed.
- The row's first result or fetched record gives it a `rev` of the new server. A moved one is lower than any of those, so the rules of §3.2 work as they are. A row that is moved already isn't moved again.

It is still a whole number above 0, so neither the storage version nor the protocol changes.

**Is it a restored copy or an unrelated server that shares ids through an imported backup?** Neither side can tell, and the rules don't need to know. The old `rev`s prove nothing there: an unsent
edit is decided by rows 10 and 11 instead of row 6, and an offer notes what it replaces. So after a restore the phone's newer copy wins as before, and in both cases
a parent sees every version that was replaced or not taken. For places and settings that isn't shown, as everywhere.

## 6. Who may use it [P-02 to P-05, P-09, F-09]

| Layer | Gives | Doesn't give |
| --- | --- | --- |
| Private network | Encrypted; no open port at home; an unknown device can't connect | Every device on the network could reach the server, and so can every program on the Pi |
| Network rules (below) | Only the two parents' accounts reach this port | Protection from other programs on the Pi |
| **Token per phone** | Both of the above, and one phone can be cut off alone | Protection from someone using an unlocked phone |

- **What the PO must set in the network's settings** (before piece 8). A new network lets every device reach every other. Its rules can only allow, never forbid, so one more rule for this
  port changes nothing: **the default "everything may reach everything" has to be replaced** by a list of what is allowed. In the end: the app's port is reachable only from the two
  parents' accounts; everything else the household uses today is listed too, or it stops working; nobody may switch on Funnel (public access). Check: another device or account can't open the app.
- The app's port is none of 443, 8443 and 10000, the only ones Funnel can publish. The deploy script checks as well that Funnel is off.
- **Connecting:** the PO runs `phones add iphone` on the Pi. It prints a 10-character code, valid once and for 15 minutes. The parent types it in Settings. A wrong code
  names no phone, so it counts against **all** open codes; after 5 they are void. Letters may be typed in either case, and a code has none of `0 O 1 I L`. The phone receives a random 256-bit token, kept in `deviceMeta`; the server stores only its SHA-256.
- Neutral names only (`iphone`, `android`). A new code for a name replaces its old token when used. If the name already has a `deviceId`, the reply returns that one and the phone
  takes it over, so a reinstalled phone keeps its author. Otherwise the phone's own is stored; one held by another active name is refused (`device-in-use`: the code stays valid, and it counts as a try).
  An id taken from a revoked name belongs to the new name from then on.
- **Who logged it** is `createdBy` and the parent name, as today. The server accepts entries whose `createdBy` isn't the sender (copies, imports).
- No password anywhere, and nothing secret in the repo. The identity headers of `tailscale serve` aren't used: a program on the Pi could forge them.
- Server headers: the CSP plus `frame-ancestors 'none'`, `nosniff`, no CORS. In the home build `connect-src` becomes `'self'` (amends ADR 0018). The worker's `decide()` already
  leaves `/api/` alone.

## 7. Server storage and updates [D-08, N-05 to N-08]

```sql
CREATE TABLE versions (            -- rows are only ever added
  rev INTEGER PRIMARY KEY, tbl TEXT NOT NULL, id TEXT NOT NULL,
  body TEXT NOT NULL,              -- the record as JSON
  phone_no TEXT NOT NULL, seq INTEGER NOT NULL, base INTEGER,    -- as sent
  was INTEGER,                     -- stored offers only: = base (5.3)
  beat INTEGER,                    -- row 11 and offer rule 3a: the rev it replaced
  dropped INTEGER NOT NULL,        -- 1: a deletion was taken from the record, its values were not
  phone INTEGER NOT NULL, at INTEGER NOT NULL);     -- which phone (phones.id), server time
CREATE INDEX versions_key ON versions (tbl, id, rev);
CREATE INDEX versions_beat ON versions (phone, rev) WHERE beat IS NOT NULL;
CREATE TABLE numbers (phone_no TEXT PRIMARY KEY, phone INTEGER NOT NULL, last_request TEXT NOT NULL);   -- 3.3
CREATE TABLE phones (id INTEGER PRIMARY KEY, name TEXT UNIQUE, device_id TEXT, token_hash TEXT, code_hash TEXT,
                     code_until INTEGER, tries INTEGER, last_app TEXT, last_seen INTEGER, revoked INTEGER);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);    -- server id, rev counter
```

The current record is the row with the highest `rev` for its key. Triggers refuse UPDATE, DELETE and a replacing INSERT on `versions`. Two years are about 20 MB. A phone name has one
row in `phones`; connecting again replaces its token. A `phone_no` that belongs to another phone gets `new-number`.
`last_app` and `last_seen` are written with each accepted request.

**The server's own tables** have a number in `PRAGMA user_version`. A start runs missing steps in one transaction, after a copy of the file. A database newer than the program
is refused.
A start refuses a file that fails `PRAGMA integrity_check` (the error names no data) and a database at number 0 that already has a table.
The copy, `<name>.before-step-N`, is written under a temporary name, flushed and then renamed.
**Records are not migrated on the server:** they keep the version they were written in, and phones run the existing `migrateRecord` on arrival. So there is
no second set of migrations.

**A release is one folder** (`server/`, `app/`, `version.txt`), built on the PC from a commit with green CI and copied over SSH. `current` points to it; going back means pointing to the
previous folder. Each release has its own virtual environment (`venv/`), so going back also brings its libraries back. GitHub gets no access to the Pi, and the Pi needs no Node. The folder belongs to root and the service can't write to it. Host, ports and the drive's folder come from
`server/host.env`, which git ignores; `server/install.sh` fills the port and the folder into the systemd units.

`deploy` refuses what is no release, a damaged database, an unfinished restore and, for the real service, Tailscale Funnel being on. It copies the database to `before-update/` (newest 3), changes
the link in one step, restarts and waits for `health` (503 is right while there is no database). If that fails it points back and restarts again. If the old release does not answer either, it prints
the `restore` line for the copy made before the update, to be run with the new release's code, which knows both table layouts. `deploy` runs as root, so everything it does in the database's folder
it does as that folder's owner: a link planted there by the service's user leads nowhere else.

| Phone | Server | Effect |
| --- | --- | --- |
| Old app, new server | Data version 5 against 6 | Its changes are taken. It gets others until the first version 6 record, then `update-app`. The update is on the same server |
| New app, old server | Only after a rollback | `server-older`. Entries wait on the phone |
| Offline for weeks | Any | Logs as always, then as the first row |

- Order: the new data version reaches server and app in the same release. A release that raised it is never rolled back (ADR 0014).
- The server supports the current `protocol` and the one before it, and drops the older one only when `last_app` shows both phones past it.

## 8. Backup [P-06, P-07, N-06, BKP-01, BKP-02]

Every night a systemd timer (`Persistent=true`: a missed night is made up at the next start) runs `backup`:

1. Is it the right drive? The folder must be a **mount point** and hold a marker file with **this database's `server` id**. Otherwise the copy could land on the SD card unnoticed, or TEST
   copies could push out real ones. TEST also has its own system user and its own folders.
2. Copy with SQLite's online backup to a temporary name. The server keeps running. Copying the file itself would miss the `-wal` file.
3. Open the copy read only: `integrity_check`, the tables, indexes and triggers exactly those of the program, a valid `meta`, a size of at most twice the server's cap, the number of versions and the highest `rev` not lower than in the last good copy. The last good copy is the one noted in the status file
   `baby.sqlite.backup.json`; if that can't be read, the newest readable copy on the drive. **Only `restore` sets this starting point lower.**
4. Flush, rename to `baby-YYYY-MM-DD.sqlite` (the UTC date), flush the folder, note the time and the counts in the status file (`backupAt`; `null` until the first copy on the drive).
   A copy of the same day that holds more than the new one is kept as `...sqlite.replaced`.
5. Only then remove copies beyond the **newest 30**. By count, not by date: after two months without a drive, a date rule would delete all old copies.

`--new-drive` writes the marker on a drive that has neither a marker nor copies.

A `backupAt` later than the run's own time comes from a clock that was ahead: a good backup writes over it, and a failed one removes it, so it counts as unknown. If a `restore` ran while the copy was made, the starting point it set stays, and
`backup` says to run again.

**Who can read the copies:** only the service's user. FAT and exFAT drives have no file owners, so the drive is mounted with that user as owner and `umask=077`. Copies on the SD card have mode 0600.

**No drive, or a failed step:** nothing on the drive is removed, and a copy goes to the SD card (`card-copies/`, newest 3 of this `server` id). That copy only has to pass `integrity_check`, so a database that is not quite right still gets one. No card copy is removed while the database holds
less than the last good copy, or is one that `restore` would refuse. When `backupAt` is more than 2 days old, both phones show
`No backup since Dec 27` on Home; when the server names no backup (none reached the drive, or its note of the last one can't be true), a connected phone that has had an answer shows `The server has no backup yet.` there and in Settings. Nobody needs to read a log.

**Restore,** in the README, at most 15 minutes, led by `restore`:

0. The chosen copy is copied beside the database and checked first. If it is no good, nothing has changed.
1. `restore` writes `baby.sqlite.restoring`. While that note is there, the server closes the database and answers 503, and `backup`, `deploy` and `phones` refuse. The server looks again inside each
   transaction, and `restore` waits for the write lock, so nothing is saved after it has read the old file. The socket keeps the port (§1). The note is removed at the very end: after a power cut the same
   command runs again. What it noted about the old file (id, counter, tokens) counts, not the copy that may already be in place. Every failure meanwhile says that the server stays closed, with the line to run.
2. *Move* the database and its `-wal` and `-shm` files into `set-aside/`, never delete them. Put the checked copy in. If the old file can be read and has the
   backup's `server` id, the rev counter becomes the larger of the two. Otherwise the server gets a new `server` id (§5.3), `restore` says so, and both phones must be connected again. The marker on the drive (step 1 of the backup) gets the new id.
3. **No token comes back.** A phone keeps its token only if the replaced database holds the same one for it, not revoked. So a phone revoked, replaced or connected since the backup is revoked in the copy
   before it is put in place. If the old file can't be read, all are (both connect again anyway). `restore` therefore asks nothing. A phone that is lost and was never revoked stays connected, as before the
   restore: `phones revoke` (README).
4. The server notices the other file and opens it. Open both phones and wait for `Synced`. They bring back what is newer than the backup (§5.3). A phone connected after the backup was made must be
   connected again.

`restore` also sets the starting point of step 3 to the restored database. Without the drive it can't write the marker: it notes the former ids, and the next backup accepts a marker with one of them.

**Testing it.** `restore-test` copies the newest USB copy to a temporary folder, reads every record through the server's own code without opening a port, and deletes the copy, also after an error.
It runs weekly. BKP-02 is done by hand twice: on
TEST data before the real move, and once in the acceptance week.

## 9. Moving the real entries [D-07, D-09, P-01, UN-5]

The new address starts with empty storage. **Entries travel in the JSON backup** that the app already makes and checks.

**Before:** SYNC, TZ and BKP cases passed with TEST copies on both phones; D-12 is live; the steps below rehearsed from one TEST address to another; a backup and a restore on the real server
worked. Old and new app are built from the same commit. No timer is running. One phone at a time; the second only when the first is done.

| # | Step on the phone | Check | Way back |
| --- | --- | --- | --- |
| 1 | Old app: Export backup (JSON), save it on the phone | Import it in the old app: `Everything in this file is already on this phone.` | Nothing has changed |
| 2 | Open the new address, add it to the home screen, open it **from its icon** | Empty app | Remove the new icon |
| 3 | New app: import the file. Answer `Was this backup made on this phone?` with Yes | Counts equal the old app's | Remove the new icon, start again |
| 4 | Set units; they aren't in a backup | | |
| 5 | Old app: export **again**. New app: import that file | `Everything in this file is already on this phone.` This compares every record in full, so it is the proof that nothing is missing | The old app still has everything |
| 6 | New app: type the setup code, wait for `Synced` | `0 waiting`, and §3.4 agrees | Turn sync off. Before the second phone joins, the server database can be set aside and started afresh |
| 7 | Log one entry | It is there after closing and opening | |
| 8 | Second phone: steps 1 to 7 | Then import each phone's file once more: nothing new. Same counts on both. Yesterday looks the same | The full way back, below |
| 9 | Answer "Logged twice?" and "Changed on both" | | Undo |

- **"Yes" in step 3** takes over the old `deviceId`, so old entries still say "This phone" and D-12 doesn't see one phone as two. It is offered only before connecting and while
  the phone has no entries of its own.
- **The full way back** (from step 7 on), per phone: export from the new app *and* from the old one, and keep both files. Empty the old app (remove its icon; on Android also clear its site data), add it again, import the
  new app's file. Importing over the old entries isn't enough: an import adds entries and deletions, but keeps the phone's copy of an entry that was **edited** since.
- **From step 5 on, use only the new icon.** The old app keeps working, and an entry logged there by habit isn't lost, but the other parent doesn't see it. An edit made there does not
  come over later, for the same reason.
- **Old app:** after step 8, GitHub Pages gets a last release of the same version, marked `Old copy · use the new app`, by the build that marks the TEST copy (ADR 0062). It costs the
  real app nothing. The mark names no address. After that `main` no longer deploys to Pages.
- **At least 30 days later,** per phone: export from the old app, import in the new one (this collects stray entries; the summary counts entries that differ, to be looked at by hand), then remove the old icon. **On the iPhone that deletes the old entries for
  good.** Then delete the backup files, and last of all switch Pages off.

Phones then use files only for backups, which also ends the iPhone–Android handoff of #76.

## 10. Privacy and threats [P-01 to P-05, P-09]

| Threat | Answer | What remains |
| --- | --- | --- |
| Lost or stolen phone | Remove it from the private network, `phones revoke`. The screen lock protects the entries on it | An unlocked phone shows everything (P-08 comes later) |
| Another service on the Pi | Own system user, folder mode 700, 127.0.0.1 only, port held by the socket unit, token needed, backups readable by that user only, systemd limits on files and memory | A program with root rights can read the file |
| The server sends data out | systemd blocks every connection except to the Pi itself | |
| Logs | On stderr only, kept by systemd's journal. One line per request: time, level, call (a fixed word, never the path), phone name, counts, code, duration (a fault adds the error's type, file and line). Besides: server start, database opened or closed for a restore, a phone connected, the steps and failures of the commands, a database that is refused or full. No ids, texts, bodies, tokens, codes or error messages; the logs of uvicorn and asyncio are off; no traceback | When the phones were used and the commands were run |
| USB drive taken | Entries are readable, tokens aren't usable | §12, question 4 |
| The network provider | Sees which devices talk and when, never the content | Accepted with the choice of Tailscale |
| **The server's name becomes public:** certificates are listed in open logs | Give the machine and the network neutral names **before** HTTPS is switched on | The neutral name |
| Harmful data from the server | The import's rebuild and checks; limits on a reply (§2); text nodes only; a home time zone the phone doesn't know is not used | |
| Someone who controls the server | Nothing on the phones stops it | It can delete or overwrite every entry on both phones. The backups (§8, and the phones' own exports) are the way back |
| Deleted entries and old versions | Stay on the server and in backups for good, as deleted ones do on the phones | Accepted: it is what makes a loss repairable |

The statements about `tailscale serve`, its headers and certificate logs are from general knowledge; its documentation couldn't be opened. Piece 8 checks them on the Pi.

## 11. Effects elsewhere

**Changes to requirements.** D-04, P-05, P-06 and F-21 were approved by the PO on 2026-12-30 (decision 407) and are in requirements.md; the others are proposals:

| ID | Proposal |
| --- | --- |
| D-04 | Add: a deleted entry stays deleted; an older copy doesn't restart a stopped timer; at the first sync, where no order exists, the first one received stays and the difference is shown |
| P-01 | Remove the Phase 1 deviation once both phones have moved |
| P-05 | From Should to Must: other programs run on the same Pi |
| P-06 | "keeping the newest 30 daily copies" |
| F-21 | "pre-filled with the last dose of that medicine **confirmed on this phone**" |
| – | Architecture table: remove "auto API docs at /docs" (P-01) |

**Texts that become untrue when this is built** (not edited here):

| Text | What |
| --- | --- |
| data-model §1, §2.5, §6.2, §6.4, §7.1 | No network calls; reserved key names; `restore` and Undo of a delete; `applyRemote` without `localSeq`; import always sets `rev = null` |
| export-import §5.7, §6, §9, §10 | `rev = null` for every imported record; a server import endpoint; no network |
| pwa-shell §2, §5.5, §7.1, §9; P-09.S1, .S8, .S9 | `fetch` only in the worker; shared origin; path `/` in Phase 2 |
| solids §9; ADR 0008, 0010, 0024 | Typed columns, checks per kind and migrations on the server; both phones always on one version |
| ADR 0003, 0013 | `base` becomes `/` |
| ADR 0018; ADR 0001 | `connect-src 'none'`; hosting on Pages |
| ADR 0027, 0028; timeline.md §9; catch-up.md | `rev` on import; a pull must call `forgetUndo` |
| ADR 0026 rule 11 | Done by §3.2 |
| same-event §7 | Point 1: Undo makes a copy for every delete once connected. Points 2 to 7 are met |
| ADR 0062, decision 374 | The TEST build also gives the old copy its mark |
| handoffs/pi-setup-for-chatgpt.md | Backup script and restore steps: §8 replaces them |
| build-plan.md, README, CLAUDE.md | Pages deploys, once moved |

## 12. Questions for the PO

1. **App size limit from 130 to 140 kB?** Sync needs about 5.5 kB and D-12 about 3.8 (estimates); 4 are left. Recommended: yes, if the app still opens within 2 seconds.
2. **Have you both logged the same days on both phones?** Then D-12 asks about each pair. Recommended: count them in the rehearsal; above about 30, add one answer for all pairs except medicine.
3. **The D-04 additions of §11?** Recommended: yes.
4. **Leave the USB drive unencrypted?** Recommended: yes, kept at home. Encryption adds a key that must survive the very accident the backup is for.
5. **A dose the other parent logged is shown, but not filled in; a medicine that both phones added stays empty too. Keep it so?** Recommended: yes at first; look again after two weeks.

## 13. Build order

V = Vitest, Y = pytest, P = Playwright with a real local server, M = on the phones and the Pi. All data is made up until piece 10. Pieces 1 to 7 need only a PC.

| # | Piece | Requirements | Tests | PO reviews |
| --- | --- | --- | --- | --- |
| 1 | App, can go to Pages now: the clock fixes of §4.2, `nextSeq()`, import keeps `rev` of readable rows (#192), every edit form checks `localSeq` (§3.2), running screens follow the live row | F-04, F-07, D-04, D-09, N-09 | V, P | |
| 2 | App, can go to Pages now: D-12 (same-event.md) with the notice list of §4.3 | D-12, F-21 | V, P | Look |
| 3 | Server core: `store.py`, `decide.py` | D-04, D-05, D-08, SYNC-03, -04, -06 | Y: every row of §4.1 and §5.3; ≥ 90% branches; on random histories `decide()` gives the same outcome, added version and `lost` as the model | **Python** |
| 4 | Server API: sync, pair, limits, app files, headers, logs | D-02, P-01, P-05, P-09, N-05 | Y: codes, order of the checks, 401, wrong codes void all open ones; the size limit stops a body while it streams in; `full`; no traceback and nothing sent in a log or error; odd `appVersion` refused; `no-store` | **Python** |
| 5 | App: `src/sync/`, `src/repo/sync.ts`, no screens, home build only (its CSP and bundle check come with piece 6, so until then it can't send) | D-02, D-04, D-05, D-07 | V: every row of §3.2; a record stored as it came never sets `rev`, `dirty` or `localSeq` and survives the next data upgrade. P, and the simulation below | |
| 6 | App: connect, header line, Settings, "same phone" question, the home build's CSP and bundle check | D-06, F-09, P-01, P-05, N-01, N-04 | V, P: SYNC-01, D-12.60 to .63; the Pages build has `connect-src 'none'`, no `fetch` and no Connect | Look |
| 7 | Operations: the start command, systemd units, deploy, backup (and `backupAt`), restore (the running server letting go of the database), README; `*.sqlite*` and the host file in `.gitignore` | P-05 to P-07, P-09, N-06, N-08 | Y with a fake drive: missing, full, not mounted, wrong `server` id, damaged copy; file modes; `restore-test` opens no port and leaves no copy; `restore` brings back no token | **Python and scripts** |
| 8 | On the Pi with TEST data, own user, port, folder and database | P-01 to P-05, N-05, N-06, SYNC-01 to -07, TZ-01, -03, -05, BKP-01, -02 | M, and: port still held when the service is stopped, killed or can't start; no way out for the service; release folder not writable; other users can't read the backups; Funnel off; other devices refused; machine name not yet in certificate logs (look **before** HTTPS is on) | Does it, after the network's settings (§6) |
| 9 | Rehearsal of §9 with TEST copies | D-07, D-09 | M | Both parents |
| 10 | The real move; mark the old copy | Phase 2 exit, P-01 | M | Both parents |

Pieces 3 to 7 change nothing for the parents: the app makes no request until a phone is connected.

**What only the Pi can show (piece 8),** beyond its row above. Piece 7 ran on a PC; the units passed `systemd-analyze verify`, nothing more.

- `install.sh`, first and second time; the libraries install on the Pi's processor; the sandbox lines of the units (system call filter, `ProtectProc`, read-only folders) don't stop Python.
- The socket handed over by systemd; the port still held while the service is stopped, killed, can't start or is being updated; `deploy` with `systemctl`, also back to the old release.
- `IPAddressDeny` really blocks (the kernel must support it): no way out for the server and both jobs.
- The real drive (exFAT): mounted as `baby-server` only; with and without it `backup` sees rightly whether it is mounted, also inside the unit; pull the plug during a copy; unplug it without unmounting.
- After a power cut the clock is set before the server starts (`systemd-time-wait-sync`).
- The shape of `tailscale serve status --json` that the Funnel check reads (`AllowFunnel`) is from general knowledge.
- Whether `MemoryMax` is really enforced (the Pi may need its memory accounting switched on). Localhost stays open to the server, the local DNS with it: try `PrivateNetwork=yes`, which the handed-over socket may allow.
- The Funnel check does not look at `Foreground` entries of `tailscale serve status`.
- A restore timed (BKP-02, at most 15 minutes) while the server runs; memory against `MemoryMax=300M`, also near the 200 MB size cap; the points 5 and 6 of #240.

**The model** is the reviewer's small Python program for the rules of §3.2 to §5.3. It is in `server/tests/model/`; its README has the commands. Any change to these rules is tried there first.
Before #245, 1.36 million random histories ran without a fault, although the simulation then found four: the model had one server, a clock that was always right, and no check that a phone's later change wins over its own earlier one. It
has these now. Each rule can be switched off, and the model must then report a fault.

**The simulation (piece 5)** is the main evidence for "never lose anything". It covers what the model doesn't: row 5 and data upgrades, limits and refused records, places, clocks, `more`, the bound of 500 ids, joining
another database, and the real app code. Two app databases and the real server, thousands of random runs: logs, edits, deletes, undos, timers and imports; lost, repeated and late requests, lost replies, app
closed midway, clocks hours off, the server killed or restored from an older copy, a phone restored. After a quiet end it checks:

1. Both phones and the server hold the same records.
2. Every edit a parent saved is the current version, a stored version, or on a phone that was wiped before it could send.
3. Nothing deleted is live, except copies made by Bring back or Undo.
4. Every `lost` and `beaten` version is in a notice, and every medicine entry deleted by a sync was named. With §4.5: `beaten` ones on both phones, or answered.
5. No later change of a phone gave way to its own earlier one, except after a real new number, and then it is listed (§3.3).

**New cases for vv-plan.md** (final ids from the test-engineer): SYNC-08 lost reply, then an edit on the other phone; SYNC-09 first sync with a shared id that differs; SYNC-10 one timer, started and stopped on different phones, one clock 10 min
fast; SYNC-11 server restored from yesterday, phones reconnect in both orders; SYNC-12 old app against a new server; SYNC-13 old backup imported on a reinstalled phone; SYNC-14 the check of §3.4 finds a removed row; SYNC-15 a phone restored to
an older day, edited twice and tried offline several times before it syncs; SYNC-17 server restored twice in a row; SYNC-18 server restored, then a phone connected again; SYNC-16 a home time zone chosen on one phone reaches the other; SYNC-19 both change one entry offline, both are asked, one answers and the question is gone on both; BKP-03 a week without the drive; BKP-04 a revoked phone stays out after a restore.
