# 0074. A phone's later change never gives way to its own earlier one

- Date: 2026-12-30
- Status: proposed
- Requirements: D-04, D-07, F-04, N-09
- Design: `docs/design/sync-and-server.md` §3.3, §4.1
- Amends: 0067

## Context

The simulation (#245) found two faults. A parent changes an entry and taps Undo while the change is on its way: the change comes back, without a word (high). A parent
starts and stops a timer in the same way: it runs again, and the Stop is only listed (medium).

In both, the phone took a new phone number, so its own stored versions counted as another phone's. No restore was involved. The app sent a request, was left, and sent what
was unsent a second time. The second request arrived first, so the server refused the first with `new-number`, and the phone obeyed.

**How often:** two requests at once are ordinary, since a parent logs something and locks the phone. That the second one overtakes is rare, but needs only a slow network, and
can't be ruled out over months. We have no measurement. A lost reply alone, or a late request that the phone no longer waits for, never gives a new number.

## Options

1. **The phone obeys `new-number` only if it answers its newest request.** Otherwise it just sends again. A refused request changed nothing, and the newest request's list holds every id
   the phone knows. So only a phone that really forgot something is refused there.
2. **The server counts all versions of the same phone as its own,** whatever the number. An old backup on a reinstalled phone would then replace a newer edit without a word.
3. **Never two requests at once.** The app couldn't send what is unsent when it is left, so the other parent would see it only at the next opening.
4. **The server accepts late requests.** It would no longer notice a restored phone.

## Decision

Option 1, and two changes in `decide()` for what remains:

- **Rows 8 and 9** ("the phone changed nothing") don't apply if a newer version comes from this phone, whatever the number. The change is then decided by rows 10 and 11, which always tell a parent.
- **Row 6** also applies if the newest version is this number's own and live. Without it, a Stop with a lost reply beat its own Undo when the other parent had
  edited in between. That edit isn't lost: it was noted as replaced when the Stop was stored.

## Consequences

- A parent sees no extra notice in ordinary use. After a real new number (phone restored, connected again, server restored, or 500 tries without an answer), an Undo of a change whose reply was lost
  wins and gives one "Both phones changed this entry".
- **What remains:** if a real new number falls between the start and the Stop of a timer whose start was stored without a reply, the server's running version stays and the Stop is listed (row 7): the
  server can't tell this from an old backup. If it falls between a Stop stored without a reply and its Undo, the timer stays stopped and the running version is listed (row 10).
- A phone that really was restored may need one more request before it takes its new number.
