# 0090. Opening times stay on the phone, and the worker repairs its cache by file hash

- Date: 2026-12-31
- Status: accepted (decision 465)
- Requirements: N-04, D-01, P-01, P-09
- Adds to: ADR 0013 (service worker), ADR 0017 (opening the app)

## Context

On an iPhone the app sometimes takes about 5 s to open (#325). It was not reproduced on the desk, so the cause is not
known. The PO agreed to two things on 2026-12-31: a list of the last 20 openings in Settings, kept on that phone only,
and a worker that puts a missing file back in its cache.

Limits: the record must work when the database is the slow part, must not slow the opening, and must hold nothing about
the baby or the parents. The repair must never put a file of another version into this version's cache; the server may
already have a newer one.

## Options

Where the record lives:

1. IndexedDB, in our database or a second one: waits with the very thing it should measure, and a write as the page
   closes can be lost.
2. Cache Storage: asynchronous too, and mixes notes with the app's files.
3. `localStorage`: separate from the database and written at once. It can hold up the page for a moment, so it must
   not be used early in a quick start.

How the worker knows that a fetched file is its own version's:

- A. By name: only files under `assets/`, whose names contain a hash. Simple, but it relies on the naming, and never
  repairs `index.html`, the one file whose absence slows every opening the most.
- B. By asking the server for its version first: one more request, and the server can change between the two.
- C. By content: the build already works out the SHA-256 of each file. Put it in the worker and compare.
- D. Fetch the whole list again when one file is missing: more data, and a newer server gives a mix of versions.

Coming back from the background:

- i. Record it: the page can only start counting after iOS has woken it, so the wait that was felt is not in it.
- ii. Leave it out and say in Settings that a missing line means this.

## Decision

3, C and ii.

- The record has the time of the start, the end of four parts, how it ended, and what the worker says: when it was asked for the page, when it
  handed over the last file of this start, and how many files came from the server.
  A quick start is saved after the first screen is usable; a slow one is first saved at 1 s, so that a start that never
  finishes is on record too. A failure of the storage is silent.
- The worker answers the page first. Beside that, it stores the reply only if it is a plain 200 from our own server,
  not redirected, and its hash is the one built in for that file. The stored copy drops `content-encoding` and `content-length`.
- There is no limit on the page's wait for the network: without the cached file there is nothing else to show. The
  worker is held for the repair for 10 s at most, so that a stalled download does not keep a new version waiting.

Details: `docs/design/pwa-shell.md` §14.

## Consequences

- One rule covers every file, the shell included, and a newer `index.html` can't get in. The update path is unchanged.
- The worker grows by one hash per file (64 characters).
- If the server no longer has this version, nothing is repaired; the waiting update brings a complete cache.
- The time before the page begins can't be measured on iOS. A short time next to a long felt wait points there, and the
  app can do little about it.
- The repair may turn out not to be the cause: the cache is filled all or nothing, so a missing file should be rare.
- The record can be removed once the cause is found; the repair stays.
