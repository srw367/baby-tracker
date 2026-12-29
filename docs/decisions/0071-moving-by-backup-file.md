# 0071. Entries move to the new address in a backup file

- Date: 2026-12-29
- Status: proposed
- Requirements: D-07, D-09, F-09, P-01, UN-5
- Design: `docs/design/sync-and-server.md` §9

## Context

Browser storage belongs to an address. The app on the Pi can't read the entries of the app on GitHub Pages, and on the iPhone
removing the old icon deletes them.

## Options

1. **The old app sends its entries straight to the Pi.** No file, but the public site would need permission to reach the
   home server, and the server would have to accept calls from another site.
2. **Export and import a JSON backup.** Already built, and used on both phones. Importing a second, fresh export compares every
   record, which is the proof that nothing is missing.
3. **Start empty and read the old entries by hand.** Loses the history.

For the author id (`deviceId`) in the new app:

- A. A new one: old entries say "Other phone", and D-12 takes one phone for two.
- B. **Take over the old one from the file,** after a parent confirms that it was made on this phone.

For the old app: switch it off at once, or leave it, marked, for a time.

## Decision

Option 2 and B. The old app stays usable for at least 30 days, marked as the old copy by the build that marks the TEST
copy. A last export from it is imported before its icon is removed.

## Consequences

- There is a way back at every step until the old icon is removed. Once the new app is in use, it means emptying the old app and importing the new app's
  export there. Importing over the old entries would skip every entry edited since, because an import keeps the phone's own copy.
- An entry logged in the old app by habit is found by the last export, but the other parent sees it late. An edit made there isn't taken over; the import only counts it.
- The two backup files are on the phones for some weeks and must be deleted afterwards.
- The new address must be final. Changing the Pi's name or the port later means the same move again.
