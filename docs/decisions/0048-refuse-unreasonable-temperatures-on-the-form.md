# 0048. Refuse unreasonable temperatures on the form only

- Date: 2026-12-23
- Status: accepted
- Requirements: F-10, F-13, F-20, D-09, P-10

## Context

A mistyped number or the wrong unit (986, 37 on a °F form, 98.6 on a °C form) was stored as given. The PO decided to accept only reasonable temperatures (#121, #123).

## Options

1. Refuse on the temperature form. Catches the mistake while the parent is there; stored and imported data are untouched.
2. Refuse in record validation too. Old or imported readings would become unreadable or block a restore.
3. Ask to confirm. Allows any value, but a tired parent can confirm a mistake.

## Decision

Option 1: 86.0 to 113.0 °F or 30.0 to 45.0 °C, limits included, for a new or changed reading (readings are always typed since decision 315). The message never interprets the reading. Medicine doses have no limit.

## Consequences

- A real reading outside the range cannot be logged; the range is wide to make that unlikely.
- Records outside the range still load, show, export, import and take other edits.
