# Design: home server, sync and the move to a new address (Phase 2)

Status: proposed, 2026-12-29. Nothing is built. Needs a security review and the PO's answers (§12).

ADRs, all proposed: [0065](../decisions/0065-one-server-one-sync-call.md) (server and API),
[0066](../decisions/0066-the-server-only-adds-versions.md) (storage),
[0067](../decisions/0067-when-both-phones-changed-an-entry.md) (conflicts),
[0068](../decisions/0068-joining-two-histories.md) (first sync),
[0069](../decisions/0069-noticing-a-server-that-lost-changes.md) (restored server),
[0070](../decisions/0070-network-rule-and-a-token-per-phone.md) (access),
[0071](../decisions/0071-moving-by-backup-file.md) (the move),
[0072](../decisions/0072-nightly-copy-to-usb.md) (backup),
[0073](../decisions/0073-records-upgrade-on-the-phones.md) (versions and updates).

The repo is public: this text names no host, address, port or other service. The PM keeps those privately.

**What this design promises**

1. Logging never waits for the server (D-01). A change stays marked as unsent until the server says it is stored.
2. The server never changes or removes a stored version. Every edit it ever accepted can be found again.
3. When two edits collide, one wins by a fixed rule, and the phone that notices shows the other one.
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
- It listens on 127.0.0.1 only. `tailscale serve` adds HTTPS. Funnel (public access) stays off, and the deploy script checks it.
- FastAPI's `/docs`, `/redoc` and `/openapi.json` are switched off: the docs pages load scripts from a CDN (P-01).
- **Same path as today,** `/baby-tracker/`, so GitHub Pages, the PC and the Pi use the same built files. `/` redirects there.
- **The app has an address (name and port) of its own, for good.** Phones tie their storage to it. A path on another
  service's address would share storage with that service. An address that ever served a TEST copy is never used for
  the real app (decision 374), and renaming the Pi later means moving again.

| Module | Content |
| --- | --- |
| `server/baby_server/store.py` | SQLite: open, table steps, read and add versions. Only file with SQL |
| `server/baby_server/decide.py` | §4 as one pure function. No I/O |
| `server/baby_server/api.py` | Two calls, health, limits, app files, headers |
| `server/baby_server/cli.py` | `phones add/list/revoke`, `check`, `backup`, `restore-test` |
| `src/sync/protocol.ts`, `http.ts`, `engine.ts` | Shapes and reply checks (pure); the only `fetch` in the page; when and what to send |
| `src/repo/sync.ts` | Read what to send; apply one reply in one transaction. No other sync code touches Dexie |

## 2. API [D-02, D-04, P-05, P-09]

| Call | Token | Does |
| --- | --- | --- |
| `GET /baby-tracker/…` | no | App files. Public code, no data |
| `GET /baby-tracker/api/health` | no | `{ "ok": true }` and nothing else |
| `POST /baby-tracker/api/pair` | setup code | Connects a phone once (§6) |
| `POST /baby-tracker/api/sync` | yes | Sends changes and fetches changes, in one server transaction |

```ts
interface SyncRequest {
  protocol: 1; schemaVersion: number; appVersion: string;
  server: Uuid | null;       // the database this phone belongs to; null the first time
  since: number;             // fetched up to this rev; 0 = from the start
  seen: number;              // the highest rev this phone was ever given (§5.3)
  push: { table: 'entries' | 'places' | 'sharedSettings';
          base: number | null;   // the rev this phone's change was made on; null = none known
          seq: number;           // this row's localSeq: the order of this phone's own edits
          offer?: true;          // not a change: "do you still have this?" (§5.3)
          record: object }[];    // the export shape, without rev, dirty and localSeq
}
interface SyncReply {
  server: Uuid; now: UtcMs; appVersion: string; backupAt: UtcMs | null;
  results: { table; id; outcome: 'stored' | 'same' | 'merged' | 'kept' | 'refused';
             rev: number | null; code?: string;
             seq: number;             // the highest seq this phone ever sent for this id
             record?: object;         // merged, kept: what the server has now
             lost?: object }[];       // the version that did not win
  records: { table; rev: number; record: object }[];   // newer than `since`, newest version of each only
  since: number; more: boolean; stop?: 'update-app';
  totals: Record<Table, { count: number; sum: number }>;   // §3.4
}
```

**Limits:** 200 records and 1 MB per request, 500 records per reply, 16 kB per record. New ids stop at the app's own
caps (60,000 entries, 1,000 places, 1,000 settings and 5,000 `pair:` records): code `full`.

**What the server checks.** Per record: a plain object; table and kind known; id a lower-case UUIDv4 (or `home`, or a known form
of settings key); `schemaVersion` from 1 to the server's; whole-number times inside 2020–2100; flags 0 or 1; texts are
strings of sane length; `home` isn't deleted. **It does not check the details of each kind.** The phone that made the record has
checked it, the phone that receives it checks it again, and a second copy of the rules in Python would sooner or later refuse
a real entry (ADR 0066). A record that fails is `refused` by itself and stays unsent on the phone; the others are stored.

| Reply | When | The phone says | And does |
| --- | --- | --- | --- |
| no answer, 30 s, 5xx | Offline, private network off, Pi down | `Not synced since 2:10 PM · 3 waiting` | Tries again (§3.1) |
| 401 `not-connected` | Token missing, wrong or revoked | `This phone is not connected to the home server.` | Stops until connected again |
| 409 `server-older` | The phone's data version is newer | `The home server needs an update. Your entries are kept here.` | Tries again later |
| 200 `stop: update-app` | Records newer than the app can read | `Update the app to see the other phone's entries.` | Its changes were taken; looks for the update |
| 409 `other-server` | Another database answers | `This is not the server this phone was connected to.` | Sends nothing, stops |
| 409 `lost-changes` | The server went back in time | nothing | §5.3 |
| 413, 400 | Too big, malformed | `Sync problem (code)` | 413: halves the batch |
| `refused` | One record | `1 entry can't be sent (code)`, in Settings | Keeps it; tries again at the next start |

Codes are fixed words. An error never repeats what was sent; FastAPI's own validation reply, which does, is replaced.

## 3. How a phone syncs

### 3.1 When [D-02, D-06]

- when the app is usable after opening, and when it comes back to the front or online;
- 1 s after a saved change, and every 2 minutes while on screen;
- after a failure: 5 s, 15 s, 60 s, then every 2 minutes.

**The iPhone has no background sync.** So when the app is left with something unsent, it sends that at once with `fetch(…, { keepalive:
true })` (up to 60 kB), which may finish after the screen locks. If the reply is lost, the next sync repeats it safely (§3.3).
Otherwise the change waits until the app is next opened. The other parent sees it only then; the app can't do better.

Home header: `Synced 2 min ago`, with `· 3 waiting` if anything is unsent. Settings also shows the last backup, and the clock line:
`This phone's clock is 12 min fast.` when it differs from the server's by more than 5 minutes.

### 3.2 One round

```
phone                                                          server (one BEGIN IMMEDIATE transaction)
read ≤ 200 unsent rows, note each localSeq
      settings, places, then entries; a `pair:` record
      always in one request with the unsent entry it names
POST sync ───────────────────────────────────────────────────> token, limits, server id, `seen`
                                                               each record: decide() (§4) -> add a version, or not
                                                               page of versions newer than `since`
one Dexie transaction <──────────────────────────────────────  COMMIT to disk, then reply
  results, records, new `since` and `seen`
repeat while `more`, or something is still unsent
```

**Applying a reply** (`src/repo/sync.ts`), all or nothing:

| Result | Row unchanged since it was sent | Changed meanwhile |
| --- | --- | --- |
| `stored`, `same` | `rev` set, `dirty = 0`, nothing else | `rev` set, still unsent |
| `merged`, `kept` | Replaced by `record`, `dirty = 0`, `localSeq + 1`; `lost` goes on the list (§4.3) | Nothing: the next round settles it |
| `refused` | Nothing | Nothing |

| Fetched record | This phone's row |
| --- | --- |
| No row | Added |
| Unsent change here | Skipped. The change is sent next, and its result brings the final state |
| Same or higher `rev` | Skipped |
| Same content | Only `rev` set |
| Other content | Replaced, `localSeq + 1` |
| Damaged row here | Replaced, but stays deleted if it was deleted |

- Every fetched record goes through the import's steps: rebuild from the fixed field list, `migrateRecord`, validate in import mode.
  One that fails is **stored as it came**, so nothing is lost: the Timeline shows it as "Can't be read" and a later app may read it.
- **`localSeq + 1` when the content changes** makes today's checks work across phones: an open edit form says "The entry
  changed", and Undo refuses. So the pull does *not* empty the Undo slot. That was the plan (ADR 0028), but the first sync, a
  second after logging, would then have taken Undo away (N-09).
- `doseHistoryConfirmed` stays only if product, name and dose are unchanged. It is never set by a sync: a dose from the other
  phone is shown as the last dose but not filled in until confirmed here (ADR 0033, §11).
- Running screens refresh place, comment and details from the live row when nothing typed is waiting (ADR 0026, rule 11).
- `since` moves only if it still has the value that was sent, so two tabs can't disturb each other.
- After a result, `localSeq` is raised above the `seq` in the reply if it was lower. That happens only on a phone that was restored to an older day.
- An unsent row that can't be read is sent only if it is deleted. Settings counts the others.

### 3.3 Repeats and interruptions [D-04, D-07, SYNC-02, SYNC-05, SYNC-07]

- The server replies only after the commit is on disk (WAL, `synchronous=FULL`).
- A request is stored whole or not at all, and a reply is applied whole or not at all.
- **A repeat can't duplicate or undo anything.** Ids come from the phone, so nothing doubles. `seq` tells the server that it has already
  had this edit, or a later one from the same phone. It then adds nothing and replies with what it has now. Without this, a repeat after a
  lost reply could overwrite an edit the other parent made in between, and a request held up on the way could overwrite this phone's own newer edit.

### 3.4 Checking that nothing is missing [D-07, UN-2]

With nothing unsent and all pages fetched, the phone compares its own `count` and `sum` (of `rev mod 2^31`) per table with `totals`:
after the first sync, after §5.3, and once a day. A difference starts one full round (`since = 0` and offers, §5.3). If it remains:
`This phone has 1,203 entries, the server 1,204.` No data is changed by the check.

### 3.5 Local state

`deviceMeta`, never exported, no storage version needed: `sync` `{ token, server, since, seen, offerFrom, lastSyncAt, backupAt, checkedAt }`,
`syncNotices` (§4.3) and `olderToCheck` (same-event.md §3). They replace the reserved names in data-model §2.5.

## 4. Conflicts [D-04, D-05, D-12, F-04, SYNC-03, SYNC-04, SYNC-06]

### 4.1 The rule: `decide(item, versions)`

`now` is the newest stored version. "Same" ignores `rev` and `schemaVersion`. Phone clocks are never compared. First match wins:

| # | Case | Result |
| --- | --- | --- |
| 1 | Nothing stored for this id | Stored |
| 2 | Same as `now` | `same` |
| 3 | An offer | §5.3 |
| 4 | This phone already sent a higher `seq` for this id, or the same `seq` with the same content | A repeat or a late request: `kept`. `lost` = the record, unless that content is already stored as a version |
| 5 | `now` has a higher data version than the record | `refused`, `newer-stored`: update the app first |
| 6 | `seq` is higher than all this phone sent for this id, and every version newer than `base` came from this phone, or there is none | An ordinary edit: stored |
| 7 | `base` is null and this phone never sent this id | Two histories meet: `kept`, `lost` = the record, unless it equals an older version (§5.1). If the record is deleted: `now` + `deleted: 1` |
| 8 | The record changes nothing but `deleted` against its `base` | `now` + `deleted: 1`: a deletion brings no values |
| 9 | The record changes nothing at all against its `base` | `kept`, nothing `lost` |
| 10 | It says "running" and `now` is stopped | `kept`, `lost` = the record |
| 11 | Anything else: both changed it | **The later arrival wins**, whole: stored, `lost` = `now` |

Rows 8 and 9 need the `base` version; without one on the server, they don't apply. "This phone" is its row in `phones` (§7).

**Always, before storing:** if `now` is deleted, the new version is deleted too. Its values are still taken, so a correction on a deleted
entry isn't lost (same-event.md §7, point 4).

- Row 11 is D-04 as written. "Last" means last to reach the server, as the PO decided (Q9). A phone that was offline for a week can so
  replace yesterday's edit. That is why `lost` exists.
- Row 10 stops an old copy from restarting a stopped timer. An Undo of Stop still works, because it falls under row 6.
- **Places and settings** follow the same table, each setting key by itself. `lost` isn't shown for them. A removed place stays removed.

### 4.2 Running timers [F-04, F-09, TZ-02]

- A running timer is an ordinary entry. Within seconds it is on both phones with whose it is. Either can switch sides, edit, stop or delete it.
- Both stop it: the later arrival wins, the other is shown.
- Each phone started one while apart: both run and both show on Home. Nothing is stopped by itself. "Logged twice?" asks once both are stopped. While
  any runs, a new one of that kind can't be started, as today.

**Wrong clocks break today's code.** If the other phone's clock is ahead, an entry can start in this phone's future. Then Stop is refused (end
before start) and so is any edit (`updatedAt` before `createdAt`, or "in the future"). Three changes, needed before sync:

1. `updatedAt` = the later of now and `createdAt`.
2. Stop and Switch never end a side before it started: they use the start.
3. The "not in the future" check looks only at times that a parent changes in this write. A time taken from the start (point 2) passes.

### 4.3 What a parent is told [D-12, F-21]

One local list, `syncNotices`, at most 50, shown under "Events to check" with D-12's questions, medicine first. Home shows its button
until each is answered.

| Notice | When | Text | Buttons |
| --- | --- | --- | --- |
| Deleted | A sync deletes a **medicine** entry that was live here | `Deleted on the other phone: Tylenol · 2.5 mL · 3:02 AM` | OK, Bring back |
| Changed on both | `lost` is not empty, any kind | `Both phones changed this entry.` with both versions | Keep as it is, Use the other version |

"Use the other version" is a normal edit; it isn't offered for a running copy of a stopped timer. "Bring back" is D-12's copy. When the list is full, the oldest
notice that isn't medicine goes; the version is still on the server.

### 4.4 Undo of a delete [N-09, D-05, SYNC-04]

Once a phone is connected, Undo of a delete always makes a copy with a new id and its `pair:back` (same-event.md §5.2), also when the deletion looks
unsent. The phone can't know whether a lost request reached the server. If it had, the entry would vanish again a moment after Undo.

## 5. Special situations

### 5.1 First sync of two histories [D-09, D-12, SYNC-02]

Every record on both phones is unsent with `rev = null`. The first phone fills the server, the second adds its own and receives the rest.

| Same id on both, because a backup was once imported | Result |
| --- | --- |
| Same content | Nothing to do |
| One deleted | Deleted on both; a medicine entry is named |
| Different | **Nobody knows which is newer**, and clocks may not decide. The server's stays, the other one is listed under "Changed on both" |

- An untouched default (Home, home time zone with `localSeq = 1` and `rev = null`) isn't sent and doesn't count as waiting.
- Settings that change on the second phone are listed when the first sync ends, with the import's texts.
- Two places with one name: both stay stored, lists show one (`pickMatch`). By-place statistics must group by name.
- **One medicine added on both phones has two ids, so its dose is no longer filled in on either** (ADR 0032). Safe, but noticeable (§11).
- D-12 may ask about many pairs. So D-12 must be live first, and the rehearsal counts them (§12, question 2).

### 5.2 Import and restored phones [D-09, #192]

| Situation | What happens |
| --- | --- |
| Import on a connected phone | A record the phone has **keeps its `rev`**; a new one gets `null`. Today both get `null`, so the server couldn't tell what the phone knew |
| Old backup imported on a reinstalled phone | Copies the server has seen are recognised (row 7). Unseen, different ones are listed (row 7). An old backup never replaces a newer edit |
| Browser storage lost | The app opens empty and says `Not connected to the home server`. Connect again: everything comes back except what was unsent |
| The whole phone restored to an older day | It has an old `since` and catches up. Unsent changes from that day are recognised as repeats (row 4). A new edit made before it has caught up may be listed instead of stored; nothing is dropped unseen |
| `localSeq` isn't a whole number | Every write uses one `nextSeq()`: such a value restarts at 1 instead of growing as text (#192, #46) |

### 5.3 The server is restored from an older backup [D-04, P-07, BKP-02]

The phones then know changes that the server has lost. Two rules find and repair that without a parent:

- **A rev number is never used twice.** `rev` = the larger of the last rev + 1 and the *server's* time in ms. So revs always rise, and after a
  restore every new one is above all that were lost. The service starts only after the Pi has set its clock. On `lost-changes` the server also
  moves its counter above the phone's `seen`. Phone clocks play no part (D-04).
- **Every rev ever given out must exist,** since versions are never removed. If `seen` isn't in the table, the server has lost changes. This also
  catches a power cut in which the SD card dropped a "stored" write.

```
409 lost-changes ─> phone: since = 0, seen = 0, offerFrom = start
                 ─> sends unsent changes as usual, then every clean row as an offer (position kept in offerFrom)
server, offer:   nothing stored, or age(now) < base  ─> stored, with was = base      age = was, or else rev
                 otherwise                           ─> `kept`: the server's is as new or newer
```

`was` settles the case where a phone with an older copy offers first. Until both phones have synced, the server may lack entries. What neither phone ever
fetched and the backup lacks is gone, which can only be history on a phone that was lost too.

A database with another `server` id (a TEST database, or a new empty one) is refused by the phone instead. Joining a new one is a parent's choice in Settings.

## 6. Who may use it [P-02 to P-05, P-09, F-09]

| Layer | Gives | Doesn't give |
| --- | --- | --- |
| Private network | Encrypted; no open port at home; an unknown device can't connect | Every device on the network could reach the server, and so can every program on the Pi |
| Network rule for this one port | Only the two parents' accounts | Protection from other programs on the Pi |
| **Token per phone** | Both of the above, and one phone can be cut off alone | Protection from someone using an unlocked phone |

- **Connecting:** the PO runs `phones add iphone` on the Pi. It prints a 10-character code, valid once, for 15 minutes, and void after 5 wrong tries. The
  parent types it in Settings. The phone receives a random 256-bit token, kept in `deviceMeta`; the server stores only its SHA-256.
- Neutral names only (`iphone`, `android`). A new code for a name replaces its old token when used and returns the same `deviceId`, so a reinstalled phone
  keeps its author. A `deviceId` held by another active name is refused.
- **Who logged it** is `createdBy` and the parent name, as today. The server accepts entries whose `createdBy` isn't the sender (copies, imports).
- No password anywhere, and nothing secret in the repo. The identity headers of `tailscale serve` aren't used: a program on the Pi could forge them.
- Server headers: the CSP plus `frame-ancestors 'none'`, `nosniff`, no CORS. In the app `connect-src` becomes `'self'` (amends ADR 0018). The worker's `decide()` already
  leaves `/api/` alone.

## 7. Server storage and updates [D-08, N-05 to N-08]

```sql
CREATE TABLE versions (            -- rows are only ever added
  rev INTEGER PRIMARY KEY, tbl TEXT NOT NULL, id TEXT NOT NULL,
  body TEXT NOT NULL,              -- the record as JSON
  was INTEGER,                     -- offers only: the rev it had before (5.3)
  phone INTEGER NOT NULL, seq INTEGER NOT NULL,     -- who sent it, and that phone's localSeq
  at INTEGER NOT NULL);            -- server time
CREATE INDEX versions_key ON versions (tbl, id, rev);
CREATE TABLE phones (id INTEGER PRIMARY KEY, name TEXT, device_id TEXT, token_hash TEXT, code_hash TEXT,
                     code_until INTEGER, tries INTEGER, last_app TEXT, last_seen INTEGER, revoked INTEGER);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);    -- server id, rev counter
```

The current record is the row with the highest `rev` for its key. A trigger refuses UPDATE and DELETE on `versions`. Two years are about 20 MB. Each pairing is a new row in `phones`.

**The server's own tables** have a number in `PRAGMA user_version`. A start runs missing steps in one transaction, after a copy of the file. A database newer than the program
is refused. **Records are not migrated on the server:** they keep the version they were written in, and phones run the existing `migrateRecord` on arrival. So there is
no second set of migrations.

**A release is one folder** with the app files and the server, built on the PC from a commit with green CI and copied over SSH. `current` points to it; going back means pointing to the
previous folder. GitHub gets no access to the Pi, and the Pi needs no Node.

| Phone | Server | Effect |
| --- | --- | --- |
| Old app, new server | Data version 5 against 6 | Its changes are taken. It gets others until the first version 6 record, then `update-app`. The update is on the same server |
| New app, old server | Only after a rollback | `server-older`. Entries wait on the phone |
| Offline for weeks | Any | Logs as always, then as the first row |

- Order: the new data version reaches server and app in the same release. A release that raised it is never rolled back (ADR 0014).
- The server supports the current `protocol` and the one before it, and drops the older one only when `last_app` shows both phones past it.

## 8. Backup [P-06, P-07, N-06, BKP-01, BKP-02]

Every night a systemd timer (`Persistent=true`: a missed night is made up at the next start) runs `backup`:

1. Is the drive there? The folder must be a **mount point** and hold a marker file. Otherwise the copy would land on the SD card unnoticed.
2. Copy with SQLite's online backup to a temporary name. The server keeps running. Copying the file itself would miss the `-wal` file.
3. Open the copy read only: `integrity_check`, record counts and highest `rev` not lower than in the last good copy.
4. Flush, rename to `baby-YYYY-MM-DD.sqlite`, note the time in a status file next to the database (`backupAt`).
5. Only then remove copies beyond the **newest 30**. By count, not by date: after two months without a drive, a date rule would delete all old copies.

**No drive, or a failed step:** nothing on the drive is removed, and a copy goes to the SD card (newest 3). When `backupAt` is more than 2 days old, both phones show
`No backup since Dec 27` on Home. Nobody needs to read a log.

**Restore,** in the README, at most 15 minutes: stop the service; *move* the database and its `-wal` and `-shm` files aside, never delete them; copy the backup in; `check`; start; open both
phones and wait for `Synced`. The phones bring back what is newer than the backup (§5.3). A phone connected after the backup was made must be connected again.

**Testing it.** `restore-test` starts a second server on the newest USB copy, in a temporary folder and on another port, and reads every record. It runs weekly. BKP-02 is done by hand twice: on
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
| 8 | Second phone: steps 1 to 7 | Then import each phone's file once more: nothing new. Same counts on both. Yesterday looks the same | New app: export; old app: import |
| 9 | Answer "Logged twice?" and "Changed on both" | | Undo |

- **"Yes" in step 3** takes over the old `deviceId`, so old entries still say "This phone" and D-12 doesn't see one phone as two. It is offered only before connecting and while
  the phone has no entries of its own.
- **From step 5 on, use only the new icon.** The old app keeps working, and an entry logged there by habit isn't lost, but the other parent doesn't see it.
- **Old app:** after step 8, GitHub Pages gets a last release of the same version, marked `Old copy · use the new app`, by the build that marks the TEST copy (ADR 0062). It costs the
  real app nothing. The mark names no address. After that `main` no longer deploys to Pages.
- **At least 30 days later,** per phone: export from the old app, import in the new one (this collects stray entries), then remove the old icon. **On the iPhone that deletes the old entries for
  good.** Then delete the backup files, and last of all switch Pages off.

Phones then use files only for backups, which also ends the iPhone–Android handoff of #76.

## 10. Privacy and threats [P-01 to P-05, P-09]

| Threat | Answer | What remains |
| --- | --- | --- |
| Lost or stolen phone | Remove it from the private network, `phones revoke`. The screen lock protects the entries on it | An unlocked phone shows everything (P-08 comes later) |
| Another service on the Pi | Own system user, folder mode 700, 127.0.0.1 only, token needed, systemd limits on files and memory | A program with root rights can read the file |
| Logs | One line per request: time, phone name, counts, code, duration. No ids, texts, bodies or tokens; uvicorn's own log is off; errors log type and line only | When the phones were used |
| USB drive taken | Entries are readable, tokens aren't usable | §12, question 4 |
| The network provider | Sees which devices talk and when, never the content | Accepted with the choice of Tailscale |
| **The server's name becomes public:** certificates are listed in open logs | Give the machine and the network neutral names **before** HTTPS is switched on | The neutral name |
| Harmful data from the server | The import's rebuild and checks; text nodes only | |
| Deleted entries and old versions | Stay on the server and in backups for good, as deleted ones do on the phones | Accepted: it is what makes a loss repairable |

The statements about `tailscale serve`, its headers and certificate logs are from general knowledge; its documentation couldn't be opened. Piece 8 checks them on the Pi.

## 11. Effects elsewhere

**Proposed changes to requirements** (for the PO, not made):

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
| 1 | App, can go to Pages now: the clock fixes of §4.2, `nextSeq()`, import keeps `rev` (#192), running screens follow the live row | F-04, D-04, D-09, N-09 | V, P | |
| 2 | App, can go to Pages now: D-12 (same-event.md) with the notice list of §4.3 | D-12, F-21 | V, P | Look |
| 3 | Server core: `store.py`, `decide.py` | D-04, D-05, D-08, SYNC-03, -04, -06 | Y: every row of §4.1 and §5.3; ≥ 90% branches | **Python** |
| 4 | Server API: sync, pair, limits, app files, headers, logs | D-02, P-01, P-05, P-09, N-05 | Y: codes, limits, 401, nothing sent appears in a log or error | **Python** |
| 5 | App: `src/sync/`, `src/repo/sync.ts`, no screens, off until connected | D-02, D-04, D-05, D-07 | V, P, and the simulation below | |
| 6 | App: connect, header line, Settings, "same phone" question, CSP | D-06, F-09, P-05, N-01, N-04 | V, P: SYNC-01, D-12.60 to .63 | Look |
| 7 | Operations: systemd units, deploy, backup, `restore-test`, README | P-06, P-07, N-06, N-08 | Y with a fake drive: missing, full, not mounted, damaged copy | **Python and scripts** |
| 8 | On the Pi with TEST data, own port and database | P-02 to P-04, N-05, N-06, SYNC-01 to -07, TZ-01, -03, -05, BKP-01, -02 | M | Does it |
| 9 | Rehearsal of §9 with TEST copies | D-07, D-09 | M | Both parents |
| 10 | The real move; mark the old copy | Phase 2 exit, P-01 | M | Both parents |

Pieces 3 to 7 change nothing for the parents: the app makes no request until a phone is connected.

**The simulation (piece 5)** is the main evidence for "never lose anything". Two app databases and the real server, thousands of random runs: logs, edits, deletes, undos, timers and imports; lost, repeated and late requests, lost replies, app
closed midway, clocks hours off, the server killed or restored from an older copy, a phone restored. After a quiet end it checks:

1. Both phones and the server hold the same records.
2. Every edit a parent saved is the current version, a stored version, or on a phone that was wiped before it could send.
3. Nothing deleted is live, except copies made by Bring back or Undo.
4. Every `lost` version is in a notice, and every medicine entry deleted by a sync was named.

**New cases for vv-plan.md** (final ids from the test-engineer): SYNC-08 lost reply, then an edit on the other phone; SYNC-09 first sync with a shared id that differs; SYNC-10 one timer, started and stopped on different phones, one clock 10 min
fast; SYNC-11 server restored from yesterday, phones reconnect in both orders; SYNC-12 old app against a new server; SYNC-13 old backup imported on a reinstalled phone; SYNC-14 the check of §3.4 finds a removed row; BKP-03 a week without the drive.
