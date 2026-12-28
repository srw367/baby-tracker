# 0033. Copy a historical dose as a value-and-unit pair

- Date: 2026-12-14
- Status: accepted
- Requirements: F-06, F-07, F-10, F-21, D-05, D-10, N-03, P-10 (project rule in #71)

## Context

F-21 asks for last-dose prefill while excluding dose suggestions. A forgotten dose can be entered in the past, and edit/import/delete can change which historical entry is eligible. The PO confirmed that a repeat log should take one tap to open a prefilled form and another to save.

## Options

1. Copy the last eligible live entry at or before the draft event time. Supports backdating and requires a history lookup on selection and time changes.
2. Always copy the latest entry as of now. A backdated form could copy a dose given after the event being logged.
3. Use a per-medicine default or a dose formula. Has no proven link to a previously administered dose and conflicts with the project rule. Leaving fields blank for every repeat would also miss F-21.
4. Require the parent to pick a medicine on every open before copying its history. Makes the choice explicit, but adds a tap to the repeat path when logging the same medicine.

## Decision

Open a new form with the product and exact pair from the most recent valid medicine entry only when its stable product identity and local history confirmation pass ADR 0032 and the design's history checks. A generic or unconfirmed winning entry leaves the dose blank. When the parent chooses a product, clear the prior pair and look up the latest live entry for that UUID at or before the draft time. Label the source and require explicit save. An existing entry opens with its own recorded pair. Separate the local confirmation marker from exported data. A restored dose can become a source after the parent explicitly reviews and saves it for a matching, unambiguous product. Never calculate a dose or a next-dose time, or convert between mL and mg.

## Consequences

- Backdating changes which records can prefill. Explicitly typed values survive a draft-time change.
- The entry repository reruns the same ordered lookup and compares the winner and values in the write transaction. A new winner or changed source requires a refreshed form and another save. Draft generations prevent late lookups from overwriting manual edits.
- Amounts from another medicine or a deleted entry never populate the draft.

## Amendment, 2026-12-22 (#116, PM decision)

A refused save clears the copied values and never refills them. This replaces "require a refreshed form and another save" above: refilling re-enabled Save, so a double tap could store a dose the parent had not reviewed. Only the parent's own action (choosing the medicine again, changing the time, reopening) copies a dose again. A copied temperature reading and method are cleared the same way. A time tick or another tab never changes a value on the form.

## Amendment, 2026-12-22 (#123)

Choosing a product no longer always clears the pair. Tapping the medicine already chosen keeps a dose or unit the parent typed or picked, and the saved pair on the edit form; an empty or copied amount is still filled. A first choice on a form with no medicine keeps what was typed. Choosing a different medicine clears the pair as before, then copies that medicine's last eligible dose on a new form.

## Amendment, 2026-12-23 (PO decision 315, #149)

A temperature reading and method are no longer copied. A new temperature form starts with an empty reading and no method, so the 2026-12-22 amendment's clearing of them no longer applies: a temperature save has nothing copied to refuse when the history changes. The medicine rules above are unchanged.

## Amendment, 2026-12-28 (#208, PM delegated)

A copied dose is never saved unless it was on the screen long enough to read. On a new medicine form, at its first opening and after a change of medicine or time, the history read has 1 s:

- **After 1 s** nothing is filled in, and nothing on or above **Save** changes. The last dose is only stated at the very end of the form, where it moves nothing; tapping the medicine reads and fills as before. A failure that late is said there too. At the first opening the form is drawn after 1 s without the dose, so a read that never ends does not keep the parent out. A dose already on the form from before a time change stays, and the save-time check still judges it.
- **From 400 ms to 1 s** the dose is filled in and **Save** comes with it, so a tap already on its way could land. **Save** takes no press until it could be read (ADR 0050's wait, 800 ms).
- **Under 400 ms**, the usual case, nothing changes.

Considered: filling in at any time and making **Save** wait (rejected: the lines above **Save** would need reserved space, or would move it under the finger). The price of the choice: a phone that always needs over 1 s never prefills, and the parent types the dose.

## Amendment, 2026-12-28 (#208 review, PM delegated)

**"Long enough to read", exactly.** It holds for a read of 400 ms or more. Under 400 ms the dose and **Save** come up together and **Save** works at once: only the double-tap guard of ADR 0050 applies. No code change.

**A change that comes by itself** (a tick, another tab, a late read) moves no control on the medicine form and never scrolls it. A line is rewritten in place only if it keeps its height. Otherwise it is made invisible, keeping its space, so that nothing out of date is read, and its new text goes in the note at the end of the form. The parent's next own action that repaints the form puts it in its place. The note never gets shorter, so the page under the controls does not either. Screen readers are told once that the note is there. The note says "Not filled in" and "Tap the medicine to fill it in" only while the form shows no dose and no picked unit; otherwise it only states the last dose. The save-time check is unchanged.

Considered: scrolling the page to hold **Save** (rejected: it moved the medicines and the dose field). The price: a newer dose from another tab can be said below the fold until the parent's next action; **Save** still refuses a stale copy.
