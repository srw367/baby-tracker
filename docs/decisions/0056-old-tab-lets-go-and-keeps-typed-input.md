# 0056. When another tab upgrades, the old tab finishes, lets go, and keeps typed input on screen

- Date: 2026-12-23
- Status: accepted
- Requirements: N-07, F-04, F-09, F-10, F-16, F-21, D-05, D-07, D-09
- Issue: #153. Design: `docs/design/data-model-and-storage.md` §7.4.8. Builds on ADRs
  0047 and 0049.

## Context

A tab can't upgrade the database while another tab holds a connection to it. Today the
old tab waits for its writes, closes and reloads. That loses typed text. It can also lose
a Stop, which reads the timer before it writes: the wait counts only writes.

It happens where two tabs or windows share storage: on Android the installed app and a
Chrome tab, on a computer two tabs. The old tab is usually the forgotten one. The tab that
upgrades is the one in use.

The code that runs is the old tab's build. So the fix must be live one deploy before
version 4 and must also suit later upgrades.

## Options

What the old tab does with the connection:

1. **Hold it until the parent has saved or discarded.** The typed entry can still be
   saved. But a half-typed comment in a forgotten tab keeps the app from opening, with
   `db-blocked` after 4 s, until the parent finds that tab.
2. **Close at once.** The upgrade never waits. But a tap being carried out is refused, so
   a Stop is lost, even if visibly.
3. **Finish what is in progress, then close.** The upgrade waits a moment. Typed input
   can no longer be saved here, only read and written down.

What the old tab shows after closing:

- **A. Always the notice, never an automatic reload.** The simplest rule, and no failure
  message is ever wiped. But a tap is needed in every forgotten tab, also when nothing
  was at stake.
- **B. Reload when nothing is typed, else the notice.** Needs to know what is typed. The
  form guard knows, once a few gaps are closed.

B leaves one choice, for a screen with nothing typed that shows a refusal (a refused
Save or Stop): reload it, keep it and ask before Reload, or keep it and reload at once on
the tap. The last is proposed: the message isn't wiped, and nobody is asked to discard
what they never typed. Keeping every running timer's screen too was rejected: with no
message and nothing typed there is nothing to lose.

How it knows that a tap is still being carried out:

- **R1. Each screen reports its own action.** Small per screen, but a list to keep
  complete, and one missed screen loses taps silently.
- **R2. Count every open transaction, reads too,** in one Dexie layer. Covers screens not
  written yet. It doesn't cover an action that waits for something other than the
  database.

How the close is made to stay closed. `db.close()` alone doesn't: Dexie 4.4.7 keeps the
connection of an open that was in flight, and a browser `close` event delivered later
turns auto-open back on.

- **C1. Wait until no open is in progress** (a hold around `open()`).
- **C2. After the close, refuse every open in our factory** and close whatever arrives.

Each covers a case the other doesn't.

## Decision

3 with B and R2, and both C1 and C2.

- The app in use matters more than a half-typed comment in a forgotten tab. The text
  stays readable, and the entry can be made in the newer app.
- With R2 a Stop is stored rather than refused.
- One path waits for something else before it writes: the import, for the storage
  estimate. Its screen is kept while it runs, so its failure stays visible.
- The notice and its Reload button are those of ADR 0049, with one sentence added for
  every cause: "What you see here may be out of date." Reload asks before it drops typed
  text, now in Settings and on a running timer's screen too.
- Once nothing can be saved, a screen opened next shows only "Reload to see your
  entries.", the medicine and temperature forms drop their last-dose and last-reading
  lines, and Home drops its care tiles.
- An app update's reload, asked for before something was typed, is dropped.
- The whole stop-or-reload rule is one pure module, so unit tests run the real one.

If the reload ever proves to wipe a message that matters, A is the fallback: it needs only
one condition removed.

## Consequences

- Typed text can't be saved in the old tab once another tab has upgraded. The parent
  copies it by hand.
- A read, or a reopen, that never ends now delays the close and an update's reload, as a
  write already does.
- Every screen that takes input must register with the form guard in the release that
  adds it (§7.4.5 rule 9).
- A place typed without Use, a time that can't be read, digits not yet taken by a time
  box and a typed medicine name now count as typed, so Back asks about them too.
- A form or a running timer's screen that shows a refusal isn't reloaded on its own.
  With nothing typed it takes one tap, without a question.
- The new browser tests also run in Chromium, so CI installs a second browser.
- A tab frozen by the browser still blocks the upgrade until it is opened or closed.
- The release is app version 0.2.0. An export shows whether a phone has it.
