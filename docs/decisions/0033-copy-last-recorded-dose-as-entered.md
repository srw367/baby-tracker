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

## Amendment, 2026-12-28 (#208)

After a change of medicine or time, Save is hidden for at most 1 s while the last dose is read (#189). A slower read then filled in the dose and moved Save under a finger, so a tap could save a dose nobody had seen. Added: when that read puts a dose, or a statement about a last dose, on the form 400 ms or more after it began, Save takes no press for 800 ms (ADR 0050). On a keyboard, holding Space on Save until it repeats no longer saves, on this form, when editing and for a temperature; pressing it again does (accepted). Nothing else changes.

A larger redesign was tried four times and rejected, because each version hid or delayed something the form otherwise shows. What remains as before: a first opening of the form waits for the read, and a tick or another tab may still move Save, with the dose already in view.
