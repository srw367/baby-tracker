# 0051. Weight and height are one entry; pounds are stored as a decimal

- Date: 2026-12-23
- Status: accepted
- Requirements: F-10, F-13, F-07, S-07, D-09, N-03
- Issue: #156. Design: `docs/design/outings-and-growth.md` §2, §3

## Context

F-10 asks for weight (lb) and height (in). At a doctor's visit both are measured at
once; at home it is often only the weight. US scales show pounds and ounces, some show
decimal pounds. The percentile curves of Phase 4 (S-07) work in kg and cm, and need the
baby's birth date and sex. A released storage version can't be changed later
(ADR 0049).

## Options

**A. Kinds**

1. One kind, `growth`, with a weight, a height or both. One visit is one form, one
   save and one Undo. A form with one empty box is normal.
2. Two kinds, `weight` and `height`. Each is simpler, but a visit is two entries with
   the time, place and comment typed twice. It also adds two Home buttons.

**B. Pounds and ounces**

1. One number with a unit, `{ value: 12.5, unit: 'lb' }`, as for temperature
   (ADR 0034). One shape for lb and kg, a plain number in the CSV. Ounces are worked
   out for display.
2. Pounds and ounces as two fields. Shows exactly what was typed, but it is a second
   shape, and decimal pounds from a scale don't fit it.
3. Always grams. Easy to compare, but loses the entered value (against ADR 0034).

**C. Impossible values**

1. Refuse on the form only, as for temperature (ADR 0048).
2. Refuse in record validation too. An old or imported value could then block a restore.

## Decision

A1, B1 and C1. The form has a pounds and an ounces box. A tenth of an ounce always comes
back as it was typed. Decimal pounds are accepted when the ounces box is empty. The
limits are 2 to 60 lb, 1 to 27 kg, 10 to 48 in and 25 to 122 cm, on new or changed
entries (PO, 2026-12-23; F-10).

One exception to C1: record validation refuses a value that is finite but overflows
when converted or shown (1.7e308 lb), as temperature already does. No real value is
near that.

The boxes start empty and show the last values as text only (decision 315).

Version 4 also reserves one shared setting, `baby: { birthDate, sex }`, asked for in
Phase 4 (PO, 2026-12-23). It saves a second storage update.

## Consequences

- S-07 reads one list and skips a missing weight or height.
- A weight typed as 12.53 lb is shown as 12 lb 8.5 oz. The stored number stays exact.
- The limits catch a slipped decimal point and most unit mistakes, not swapped digits.
- Head size isn't in F-10 and isn't stored.
- The limits aren't part of storage and can change later.
- The `baby` setting can arrive by import before Phase 4, so Phase 3 shows that it is
  there in the import preview and can clear it.
