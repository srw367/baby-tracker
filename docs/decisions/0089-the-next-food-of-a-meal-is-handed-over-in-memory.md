# 0089. The next food of a meal is handed over in memory

- Date: 2026-12-31
- Status: proposed
- Requirements: F-18, F-06, F-16, F-19

## Context

"Save and add another food" (#323) saves one solids entry and opens an empty form with the same time
and place. The new form has to learn which entry came before it. No stored data may change.

## Options

1. In memory: a module variable in `log-solids.ts`, read and cleared as the next form mounts over the
   old one. Little code, no new route. Closing or reloading the app forgets the meal.
2. In the route (`#/log/solids/after/<ids>`). The meal survives a reload, but the address can bring an
   old meal's time back hours later as the time of a new entry. Needs a new route and its checks.
3. Reset the same form in place. No remount, but every control needs its own reset path, and a missed
   one copies a liking or a reaction into the next food.

## Decision

Option 1. The food already saved is never at risk. A plain form with "Now" is a safer thing to find
after reopening than an old time. A fresh form cannot keep a value by accident.

## Consequences

- After a closed app, the parent sets the time again for the remaining foods.
- An app left in the background keeps the form and its time, which the time line shows.
- Same approach as the chosen day of Stats (ADR 0088).
