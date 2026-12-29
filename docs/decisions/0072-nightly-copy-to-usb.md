# 0072. A checked copy every night, the newest 30 kept, on an unencrypted drive

- Date: 2026-12-29
- Status: proposed
- Requirements: P-06, P-07, D-08, N-06, BKP-01, BKP-02
- Design: `docs/design/sync-and-server.md` §8

## Context

A backup that fails unnoticed is worse than none, because everyone relies on it. The drive can be missing, full or
damaged, and the server is running while the copy is made.

## Options

How to copy:

1. Copy the file: can catch a half-written state, and misses changes still in the `-wal` file.
2. Stop the server first: safe, but the app can't sync, and a failed restart stays unnoticed until morning.
3. **SQLite's online backup,** then open the copy and check it.

What to keep: files younger than 30 days, or **the newest 30**. After weeks without the drive, a rule by age deletes all old
copies at once.

The drive: encrypted, or **plain**. Encryption protects against theft from the home. Its key would be on the SD card, whose
failure is the main reason for the backup, so it would have to be kept elsewhere too.

## Decision

Online backup with a check, the newest 30, and a plain drive if the PO agrees. The job writes only to a real mount point with a marker file
that names this database, so TEST copies can't push out real ones. The drive is mounted so that only the service's user can read it, because FAT and exFAT have no file owners. Old copies
are removed only after a good new one. The phones show it when the last good copy is more than 2 days old.

## Consequences

- Whoever takes the drive can read the entries. The tokens on it can't be used.
- A parent learns of a failed backup from the app, without looking at the Pi.
- With one copy a night, "newest 30" is the 30 days of P-06.
