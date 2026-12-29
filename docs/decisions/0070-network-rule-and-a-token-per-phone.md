# 0070. A network rule for two accounts, and a token per phone

- Date: 2026-12-29
- Status: proposed
- Requirements: P-02 to P-05, P-09, F-09
- Design: `docs/design/sync-and-server.md` §6, §10

## Context

The private network keeps strangers out. But other devices may be on it, and other programs run on the same Pi and
can reach the server's local port directly.

## Options

1. **The network alone.** No setup, but every program on the Pi can read and write entries. Doesn't meet P-05.
2. **The identity headers that `tailscale serve` adds.** Shows the parent without setup. A local program can forge them.
3. **A user name and password.** Something to remember, leak and type at night.
4. **A token per phone,** given once for a short code.
   - in a cookie: hidden from the page's code, but shared with other ports on the same host name, and browsers let it expire;
   - in the app's storage, sent as a header: readable by the page's own code, not shared, no expiry.

## Decision

Option 4 with the token in the app's storage, plus network rules that open this port to the two parents' accounts only. Rules can only allow, so
the network's default of allowing everything has to be replaced, not added to. The port is one that Funnel (public access) can't use.

The server stores a hash. The code works once and for 15 minutes. A wrong code names no phone, so it counts against all open codes; after 5 they are void.

## Consequences

- The PO has to list everything else the household uses on the network, or it stops working.
- One lost phone can be cut off without touching the other.
- The token is in a full backup of the phone, but never in the app's export files.
- Connecting a phone needs the PO at the Pi for a minute. The same is needed after the app's storage is lost.
- The token says which phone sent a record, not who logged it. That stays `createdBy`.
