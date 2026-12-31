// #294: looking for one product's last dose must not throw on a record that can't be read. Synthetic data only.
import { expect, test } from 'vitest';
import { HOUR, NOW } from '../../fixtures/builders';
import { eid } from '../../fixtures/export-builders';
import { openHarness } from '../../fixtures/harness';
import { medicine, PRODUCT } from '../../fixtures/phase-1b';

test('S-18 F-20 #294 latestCare for one product skips a record with no details and returns the readable dose', async () => {
  const h = await openHarness({ now: NOW });
  for (const rec of [medicine(711, {}, { start: NOW - 5 * HOUR }), medicine(713, {}, { start: NOW - HOUR, details: null })]) {
    await h.db.entries.put({ ...rec, dirty: 1, localSeq: 1 } as never);
  }
  expect((await h.entries.latestCare('medicine', NOW, { productId: PRODUCT }))?.id).toBe(eid(711));
});
