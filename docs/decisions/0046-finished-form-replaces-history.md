# 0046. A finished form replaces its history entry

- Date: 2026-12-22
- Status: accepted
- Requirements: F-07, N-03, N-01

## Context

After Save or Delete on a form, Back reopened the finished form (#99). The first fix walked the history with `history.go(-k)` using an index map.

## Options

1. `history.go(-k)` with an index map and a `finishing` flag: Back then skips the forms. Rejected: `go` is async, so a navigation started before it lands gets mixed up with it (the finished form stays, or a nav tap is lost). The verifier failed it and CI went red.
2. Replace the form's entry with the return route, synchronously (`history.replaceState` then our own route handling). Chosen by the PO on 2026-12-22.

## Decision

`ctx.nav.finish(route)` replaces the current entry with the route and mounts it at once; no `history.go` or `back`, no hashchange, so the dirty-form guard does not fire on a finished form. The guard still fires on Back or a nav tap from a dirty unfinished form. It is used for Save, Delete, Running Stop and save, Catch-up save and its "unknown" buttons, the form's own Back button, Discard in the guard, and the Feed/Sleep chooser buttons (Bottle, Past feed, Past sleep) so Back does not land on the chooser.

## Consequences

Simple and race free. Accepted cost: Timeline > edit > Save > Back shows the Timeline again, and a second Back reaches Home.
