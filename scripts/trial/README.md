# Test build for the parents' trial of a storage upgrade

Decision 318, issue #193. Checks N-07.25, .26, .45, .73 and N-07.M4
(`docs/design/data-model-and-storage.md` 7.4.6). The parents' steps are in `PARENTS.md`.

## Commands

```
node scripts/trial/build.mjs                 # builds .trial/site/{old,new,newer}; needs origin/main fetched
node scripts/trial/check.mjs                 # rehearsal in WebKit and Chromium (several minutes)
node scripts/trial/serve.mjs                 # http://127.0.0.1:4188/baby-tracker-test/ (--port to change)
node scripts/trial/serve.mjs --switch new    # while it runs: old, new or newer
```

- `old` is `origin/main` (storage version 3; `--old <ref>` to change), `new` is the working
  tree (version 4), `newer` is `new` with a made-up version 5, only for N-07.73 (c).
- A switch is what a deploy looks like to the phone: the app finds a new service worker
  after it opens, shows "New version ready", and Reload (or the next cold start) applies it.
  The app looks at most once in 30 minutes while it stays open; closing it fully looks again.
- To go back to `old` on a phone: switch, open the app, let it update (it says the data is
  from a newer version), then **Test tools**, **Fill with ...**, which replaces the data.
  The **Redo with ...** button in `new` repeats the upgrade without any switch.

## What differs from the real app

Only in a staged copy under `.trial/` (`patches.mjs`); `src/` and the real build are untouched.

| Difference | Why |
| --- | --- |
| Database `baby-tracker-TEST`, caches `baby-tracker-test-shell-*`, path `/baby-tracker-test/` | Never the real app's data or caches, even on one host |
| Backup format name and file name (`TEST-baby-tracker-...`) | The real app refuses a TEST backup, so made-up data can't be imported into it, and the TEST app refuses a real one |
| Name "TEST Baby", orange "TEST" icon and bar | Nobody logs real entries in it |
| **Test tools**: fill (300, 5,000, 15,700 records), redo, timing, record count, notice on request | N-07.25, .26, .45 |
| `new` and `newer` add one index (`entries.updatedAt`) | N-07.25: the time to build an index is measured too |

The unit test `tests/unit/trial` fails if the production bundle holds any of the test parts.

## Hosting for the phones

Needs the PO's OK. The phones need HTTPS (service worker), on a **different host name** from
the real app's (another path on the same host is not enough).

1. Build on the PC, then copy the folder `.trial/site` to the host (it holds `serve.mjs`; the
   host needs only Node 18 or later, no `npm install`).
2. There: `node serve.mjs`. It listens on 127.0.0.1 only.
3. Put an HTTPS front end on that host in front of that port, keeping the path, and reachable
   only by the two phones. It must not add caching. Don't record its name or port in this repo.
4. Give the parents `https://<test host>/baby-tracker-test/` and `PARENTS.md`.
5. When both say "ready": `node serve.mjs --switch new`. Later, for N-07.73 (c) with the
   Chrome tab still open: `node serve.mjs --switch newer`.
6. Afterwards stop the server, remove the front end and the folder, and have them delete
   TEST Baby from the phones.

N-07.73 (b) (Stop tapped in the Chrome tab as the installed app upgrades): switch back to
`old`, have the Android parent refill as above with the tab open, switch to `new`, then tap
Stop in the tab and open the installed app at once.
