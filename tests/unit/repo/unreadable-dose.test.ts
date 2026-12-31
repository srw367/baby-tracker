// #294: latestCare skips a record it can't read, so Home could show an older dose with nothing to say a later one may be
// missing. The repository answers whether such a record exists. Synthetic data only.
import { describe, expect, test } from 'vitest';
import { HOUR, MIN, NOW } from '../../fixtures/builders';
import { eid, type Rec } from '../../fixtures/export-builders';
import { openHarness, type Harness } from '../../fixtures/harness';
import { medicine, temperature } from '../../fixtures/phase-1b';

const DAY = 24 * HOUR;
const put = (h: Harness, rec: Rec) => h.db.entries.put({ ...rec, dirty: 1, localSeq: 1 } as never);
/** A dose that can be read, `start` as given. */
const dose = (n: number, start: number, over: Rec = {}) => medicine(n, {}, { start, ...over });
/** A dose that can't be read, damaged as other tests damage a record (`details: null`). */
const damaged = (n: number, start: number, over: Rec = {}) => medicine(n, {}, { start, details: null, ...over });
const ask = (h: Harness) => h.entries.latestUnreadableDose(NOW, { after: NOW - DAY });

async function withRecords(...records: Rec[]) {
  const h = await openHarness({ now: NOW });
  for (const rec of records) await put(h, rec);
  return h;
}

describe('#294 an unreadable medicine record that may be a later dose', () => {
  test('S-18 F-20 #294.1 an unreadable dose 1 h ago, newer than the readable one 5 h ago, is reported by its start', async () => {
    const h = await withRecords(dose(711, NOW - 5 * HOUR), damaged(713, NOW - HOUR));
    expect(await ask(h)).toBe(NOW - HOUR);
    expect((await h.entries.latestCare('medicine', NOW, { after: NOW - DAY }))?.id).toBe(eid(711));
  });

  test('S-18 F-20 #294.2 it is reported when there is no readable dose to show', async () => {
    const h = await withRecords(damaged(713, NOW - HOUR));
    expect(await ask(h)).toBe(NOW - HOUR);
  });

  test('S-18 F-20 #294.3 a dose whose amount is not a number is as unreadable as one with no details', async () => {
    const h = await withRecords(dose(711, NOW - 5 * HOUR), medicine(713, { dose: { value: 'made-up', unit: 'ml' } }, { start: NOW - HOUR }));
    expect(await ask(h)).toBe(NOW - HOUR);
  });

  test('S-18 F-20 #294.4 nothing is reported with no records, with readable doses only, or when the unreadable one is older', async () => {
    expect(await ask(await withRecords())).toBeUndefined();
    expect(await ask(await withRecords(dose(711, NOW - HOUR)))).toBeUndefined();
    expect(await ask(await withRecords(damaged(713, NOW - 5 * HOUR), dose(711, NOW - HOUR)))).toBeUndefined();
  });

  test('S-18 F-20 #294.5 of several, the newest unreadable one is reported, also with an older one behind the dose shown', async () => {
    const h = await withRecords(damaged(713, NOW - 6 * HOUR), dose(711, NOW - 5 * HOUR), damaged(714, NOW - 3 * HOUR), damaged(715, NOW - 2 * HOUR));
    expect(await ask(h)).toBe(NOW - 2 * HOUR);
  });

  test('S-18 F-20 #294.6 the 24 h border: exactly 24 h old is out, one millisecond younger is in', async () => {
    expect(await ask(await withRecords(damaged(713, NOW - DAY)))).toBeUndefined();
    expect(await ask(await withRecords(damaged(713, NOW - DAY + 1)))).toBe(NOW - DAY + 1);
  });

  test('S-18 F-20 #294.7 a record ahead of the clock does not count, one at this moment does', async () => {
    expect(await ask(await withRecords(damaged(713, NOW + 1)))).toBeUndefined();
    expect(await ask(await withRecords(damaged(713, NOW)))).toBe(NOW);
    expect(await ask(await withRecords(damaged(713, NOW - HOUR), damaged(714, NOW + HOUR)))).toBe(NOW - HOUR);
  });

  test('S-18 F-20 #294.8 a deleted unreadable record does not count', async () => {
    const h = await withRecords(dose(711, NOW - 5 * HOUR), damaged(713, NOW - HOUR, { deleted: 1 }));
    expect(await ask(h)).toBeUndefined();
  });

  test('S-18 F-20 #294.9 a later dose that is deleted or ahead of the clock is not shown, so it does not hide the unreadable one', async () => {
    const h = await withRecords(damaged(713, NOW - HOUR), dose(711, NOW - MIN, { deleted: 1 }), dose(716, NOW + HOUR));
    expect(await ask(h)).toBe(NOW - HOUR);
  });

  test('S-18 F-20 #294.10 an unreadable temperature is not reported', async () => {
    const h = await withRecords(temperature(712, {}, { start: NOW - HOUR, details: null }));
    expect(await ask(h)).toBeUndefined();
  });

  test('S-18 F-20 #294.11 asking changes no record, and a record that can be read again is no longer reported', async () => {
    const h = await withRecords(dose(711, NOW - 5 * HOUR), damaged(713, NOW - HOUR));
    const before = await h.db.entries.toArray();
    await ask(h);
    expect(await h.db.entries.toArray()).toStrictEqual(before);
    await put(h, dose(713, NOW - HOUR));
    expect(await ask(h)).toBeUndefined();
  });
});
