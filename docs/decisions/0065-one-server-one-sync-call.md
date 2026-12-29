# 0065. One small server with one sync call

- Date: 2026-12-29
- Status: proposed
- Requirements: D-02, D-04, D-08, P-01, N-05, N-08
- Design: `docs/design/sync-and-server.md` §1 to §3

## Context

Two phones that are often offline must end up with the same entries. The PO reviews the Python,
so there should be little of it. The phones already mark unsent changes (ADR 0009).

## Options

1. **An existing sync database** (CouchDB with PouchDB): sync is ready made, but a large second
   service, a larger app than the size limit allows, and its own conflict rule instead of D-04.
2. **Separate push and pull calls:** easy to name, but two round trips each time, and a state in
   between that needs its own rules.
3. **One call that sends and fetches:** one server transaction and one phone transaction per round.
   The reply shape is a little larger.
4. **An open connection (WebSocket):** the other phone sees changes at once, but iOS closes it with the
   screen, and reconnecting needs option 3 anyway.

For the path: `/` as ADR 0003 planned, or `/baby-tracker/` as today.

## Decision

Option 3, with FastAPI, uvicorn and pydantic only. The app files come from the same process and keep the path
`/baby-tracker/`. FastAPI's docs pages are off, because they load scripts from a CDN.

There are two builds of each commit. The Pages build has no sync code and keeps `connect-src 'none'`, so nobody can type a setup code into a
page that GitHub serves. The home build has both.

A systemd socket unit holds the port. If the program held it, another program on the Pi could take it while the server is stopped and
serve its own scripts at the app's address.

## Consequences

- A phone sees the other's changes when it syncs: on opening and every 2 minutes, not instantly.
- An interruption leaves either the old or the new state, on both sides.
- ADR 0003 and 0013 say that the path becomes `/`; it doesn't.
