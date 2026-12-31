# 0088. Where the chosen day of Stats lives

- Date: 2026-12-31
- Status: accepted
- Requirements: S-20, S-08

## Context

One chosen day holds for a whole Stats tab (decision 448). Today the first card keeps it for itself, and it is lost when
the tab or range changes or when the parent comes back from Open day, because each of these mounts the screen again.

## Options

1. In the open tab only. Simplest, but the parent chooses the same day again on each tab and after each look at the Timeline.
2. In the open tab, handed on in memory to the next mount after a change of tab or range and after Open day. The pressed button
   is already handed on this way.
3. In memory until the app is closed. An installed app can stay open for days, so Stats would open on an old day.
4. In the URL. Survives a reload, but needs new routes, and a stored link would open on an old day.

## Decision

Option 2. Comparing one day across tabs is what the chosen day is for, and a fresh opening of Stats starts at the newest day
before today, as now.

## Consequences

- No new route, no storage and no read.
- A reload forgets the day.
- After Open day the day is kept until Stats is next opened, also if the parent goes there by the bar and not by Back.
- Tabs built later get this for free: they receive the day and mark it.
