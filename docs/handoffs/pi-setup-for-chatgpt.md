# Handoff: preparing the Raspberry Pi for Phase 2 (for a ChatGPT session)

Paste this whole file into ChatGPT as the first message. It describes the project,
what is already built, and the Pi work the product owner (PO) wants to do now.

## Rules for this session (read first)

- **No baby data.** Never paste real entries, exports (JSON/CSV), screenshots of the
  app with real data, or the SQLite file into ChatGPT.
- **No secrets.** Never paste Tailscale auth keys, device tokens, passwords or SSH
  keys. Use placeholders like `<TAILSCALE_AUTHKEY>`.
- **Host details are optional.** The Pi already runs other home services. Share
  ports or service names only if needed, and never commit them to this public repo.
- **Nothing in this session changes the app repo.** The repo is public and follows a
  V-model process (design → tests → code → independent review). Code for the sync
  server is designed and reviewed in the Claude Code project, not here. Bring back
  notes, not code: see "What to bring back" at the end.

## The project in one paragraph

A private baby tracker for two parents. Phase 1 (done, pending device checks) is an
iPhone web app (PWA, TypeScript) hosted on GitHub Pages; all data stays on the phone
in IndexedDB. Phase 2 adds a home server on the Raspberry Pi so both phones sync:
Python + FastAPI + SQLite, reachable only over our Tailscale network via
`tailscale serve` (HTTPS), with a nightly backup to a USB drive. The app's hosting
also moves from GitHub Pages to the Pi. No data ever goes to any cloud, AI or
analytics service.

## Phase 2 requirements that touch the Pi

| ID | Requirement |
| --- | --- |
| D-08 | Server stores data in SQLite on the Raspberry Pi |
| P-03 | Server is not exposed to the public internet (no port forwarding) |
| P-04 | Only our two devices can reach the server (Tailscale network only) |
| P-05 | Each phone authenticates with a per-device token set up once |
| P-06 | Nightly automatic backup of the SQLite file to a USB drive, keeping 30 days |
| P-07 | Documented restore procedure, tested once before relying on it |
| N-05 | Server runs comfortably on the Pi 4 (target < 100 MB RAM) |
| N-06 | Server restarts automatically after power loss (systemd service) |
| N-08 | Single repo, plain dependencies, setup documented in a README |
| P-01 | App files served from the Pi (moves hosting off GitHub Pages) |

Constraints:
- The baby app gets **its own port**, its own system user, and **its own SQLite file**.
  Baby data never goes into another service's database or dashboard.
- HTTPS comes from `tailscale serve`, not from a certificate we manage.
- Plain dependencies: FastAPI, uvicorn, the standard `sqlite3` module. No ORM needed.

## What to do in this session (Pi preparation only)

1. **Inventory (keep private):** Pi model and RAM, OS version (`cat /etc/os-release`),
   Python version (`python3 --version`), free disk, whether it boots from SD or USB SSD,
   ports already in use (`sudo ss -tlnp`). Pick a free port for the baby app.
2. **System user and folders:** a dedicated user (e.g. `babytracker`) with no login
   shell; folders for the app (`/opt/babytracker`), data (`/var/lib/babytracker`,
   mode 700) and logs.
3. **Python environment:** a venv under `/opt/babytracker/venv` with `fastapi` and
   `uvicorn` installed; a throwaway "hello" FastAPI app that answers `GET /health`
   with `{"ok": true}` on `127.0.0.1:<port>` only.
4. **systemd service:** `babytracker.service` running uvicorn as the dedicated user,
   `Restart=always`, starting after network-online; check it survives a reboot (N-06)
   and stays well under 100 MB RAM (`systemctl status` / `ps`) (N-05).
5. **Tailscale:** expose it with `tailscale serve` on HTTPS (tailnet only; do NOT use
   Funnel), check `https://<pi-name>.<tailnet>.ts.net/health` works from the iPhone on
   Tailscale and fails off Tailscale (P-03, P-04). Note the exact `tailscale serve`
   command and whether it persists across reboots.
6. **USB backup drive:** mount it by UUID in `/etc/fstab` with `nofail`; a backup
   script that uses `sqlite3 <db> ".backup '<usb>/babytracker-YYYY-MM-DD.sqlite'"`
   (safe while the server runs), keeps 30 days, and logs success/failure; a systemd
   timer (or cron) nightly. Test it against a dummy SQLite file with fake rows (P-06).
7. **Restore drill:** write the restore steps (stop service, copy a backup back, start,
   check `/health`), and run them once with the dummy file (P-07).

Out of scope for this session: the sync API, the database schema, auth tokens and
app hosting. Those depend on the Phase 2 design (conflict rule by server revision,
soft deletes, UTC + zone times) and are built through the project's review process.

## Data shape the server will store (for context only)

Each entry: `id` (UUIDv4 made on the phone), `kind` (diaper, feed, sleep, solids;
medicine and temperature coming), `schemaVersion`, `createdBy` (device id),
`createdAt`, `updatedAt` (phone clocks, display only), `rev` (server revision number,
null until synced; the server assigns it on every write and it alone decides
conflicts), `deleted` (soft-delete flag, never hard-deleted), `start`/`end` (UTC ms)
with `startZone`/`endZone` (IANA zones), `running`, `location`, `comment`, `details`
(per kind). Full shape: `docs/design/data-model-and-storage.md` section 2.2 in the
public repo.

## What to bring back to the Claude Code project

A short note (no secrets, no host details that must stay private) with:
- OS, Python version, RAM, boot device; whether the hello service + systemd +
  `tailscale serve` worked, and RAM used.
- The chosen paths, user name, and whether `tailscale serve` persists after reboot.
- The backup script and timer as written, the restore steps, and the result of the
  restore drill.
- Anything that surprised you or didn't work.
The PM keeps the port and host details in its private notes, not in the repo.
