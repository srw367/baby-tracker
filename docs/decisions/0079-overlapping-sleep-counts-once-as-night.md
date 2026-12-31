# 0079. Overlapping sleep counts once, and as night

- Date: 2026-12-30
- Status: accepted
- Requirements: S-13, S-01, D-10

## Context

The night card merges overlapping night sleeps (ADR 0030, amendment 1). Naps and the day totals
still add every entry in full (#274), so one sleep logged on both phones counts twice. A nap can
also overlap a night sleep. Its minutes must go to one kind, or nap plus night exceeds the total.

## Options

1. Night wins. Agrees with the night card, which counts all minutes of night sleeps.
2. Nap wins. The day's night time would then differ from the night card.
3. The entry that started first wins. Depends on small differences between two phones.
4. Split the shared minutes in half. No minute is lost, but nobody can check it by hand.

## Decision

Option 1. All sleeps of a day are merged; the night part is the merged night sleeps, and nap is the
rest. Sleeps that touch are merged too, as on the night card. The number of naps counts merged naps,
without those that lie wholly inside night sleep.

## Consequences

- Nap plus night always equals the total, and no day exceeds its own length.
- Home may show fewer naps and less sleep than before for days with overlaps.
- A nap logged by mistake as night hides the nap below it until it is corrected. The Timeline
  already flags overlapping sleeps.
- No entry is changed.
