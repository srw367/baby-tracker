# 0073. Records are upgraded on the phones, and an older app can always send

- Date: 2026-12-29
- Status: proposed
- Requirements: N-07, N-08, D-07, D-08
- Design: `docs/design/sync-and-server.md` §7

## Context

A phone can be weeks behind the server. ADR 0010 assumed that both phones run the same version and that the server runs the same
migrations. The migrations exist as tested TypeScript steps, also used by the import.

## Options

Records in an older data version:

1. **Migrate them on the server too.** Every step must be written twice, in Python as well, and give the same result.
2. **Leave them as written.** The phone upgrades a record when it arrives, as an import does.

An app older than the records:

- A. Refuse it completely until it is updated: simple, but its entries wait longer than needed.
- B. **Take what it sends, and stop giving it records at the first one it can't read.** It is told to update.

Getting a release onto the Pi:

- C. The Pi fetches and builds it: needs Node on the Pi, and code from the internet runs there unseen.
- D. **The PC builds a commit with green CI and copies one folder over SSH.** Going back means pointing to the old folder.

## Decision

2, B and D. The server refuses only a record that would replace one in a newer data version.

## Consequences

- No phone is locked out. Logging never depends on versions, and the update comes from the server the phone is already talking to.
- The server holds records in several versions side by side.
- Rules 1 and 2 of data-model §7.4.5 (only add) stay essential.
- A release that raised the data version is never rolled back (ADR 0014). The server's own tables have their own number.
