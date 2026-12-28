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

A copied dose is never saved unless it was on the screen long enough to read. On a new medicine form:

- What the form says about the last dose always stands in its place above **Save**, and is updated there at once, whatever its height. The app does not scroll for it.
- **Every question is answered there.** The first opening, another medicine, another time and an added product each ask for the last dose. The answer is always stated, however much the parent has typed or picked meanwhile, and their values are not touched. Only an answer to an earlier question is dropped. A tick's own read never stands in for the parent's question: ticks do not read in the question's first second, and after that what they find is shown beside "Loading".
- **Still loading never looks like nothing recorded.** A question unanswered after 1 s says "Loading the last dose…". One that failed says "Could not load the previous entry." until another is asked. A typed dose can be saved in both cases.
- When a change that comes by itself (a time tick, another tab, a late answer) moves **Save**, or states something new about a dose above it, **Save** takes no press for 800 ms (ADR 0050's wait). So do the controls below those lines that such a move can bring under a finger and that change something: **Clear linked reading**, the temperature picker and the Optional group. At the bottom of the page a shorter line moves what is above it instead: then the time field, the medicines and the dose units wait the same way. What takes no press is dimmed. A tick that only changes an age and moves nothing costs no wait.
- Nothing is filled in when the answer takes over 1 s, or when the parent has typed or picked a dose. The dose is only stated. "Not filled in" and "Tap the medicine to fill it in" are said only after 1 s and while the form holds no dose and no unit. A dose copied before a change of time stays, and the save-time check still judges it.
- **A copied dose on the form is never without its date.** While a new time is read, its line stays and "Loading the last dose…" is added to it. If the answer states another dose and the copy stays, the line also says "Dose filled in from" with the copy's date. The first opening shows the form after 1 s, also when the read fails or never ends.
- A read of 400 ms to 1 s fills in as before, and **Save** takes no press for 800 ms.
- **Under 400 ms**, the usual case, the dose and **Save** come up together and **Save** works at once: only the double-tap guard of ADR 0050 applies. This is about the read the parent asked for. A change that comes by itself costs the wait however quickly it was read.

The save-time check, the temperature form and editing are unchanged.

Considered and rejected:

- **Holding Save in place by scrolling the page.** The medicines moved, and a tap chose the wrong one.
- **Making a changed line invisible in its place and saying it at the end of the form.** Another tab's dose from a minute ago was then below the fold while a typed dose was saved, which is less safe than doing nothing; and an age going from "1 h 9 min" to "1 h 10 min" could blank the line.
- **Saying nothing while a slow read is out, and dropping it once the parent typed.** The form then looked like one with no history, and a dose given an hour before was never stated.

Accepted (PM): a typed dose may be saved while the form still says it is loading, and a failure that comes by itself is not scrolled to; it stands above **Save** when Save can be pressed.

The price: controls can move by themselves, and then wait 800 ms. A phone that always needs over 1 s never prefills, and there the offer to tap the medicine fails too: the parent types the dose, and can save it while the form still says it is loading.
