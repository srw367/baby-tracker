// #294, second part: an unreadable medicine record that may be a later dose, for a chosen medicine and in the check
// before a filled-in dose is saved. Synthetic data only.
import { describe, expect, test } from 'vitest';
import { HOUR, MIN, NOW } from '../../fixtures/builders';
import { eid, stored, type Rec } from '../../fixtures/export-builders';
import { openHarness, type Harness } from '../../fixtures/harness';
import { medicine, product, PRODUCT, PRODUCT_LABEL, temperature } from '../../fixtures/phase-1b';
import type { MedicineDetails } from '../../../src/domain/types';
import type { CareRecord, CareSaveGuard } from '../../../src/repo/care-history';

const DAY = 24 * HOUR;
const OTHER = eid(720);
const OTHER_LABEL = 'Sample other 100 mg/5 mL';
const put = (h: Harness, rec: Rec) => h.db.entries.put({ ...rec, dirty: 1, localSeq: 1 } as never);
/** A readable dose of the first medicine, saved on this phone, so it can be filled in. */
const dose = (n: number, start: number, over: Rec = {}) => medicine(n, {}, { start, doseHistoryConfirmed: 1, ...over });
const otherDose = (n: number, start: number) =>
  medicine(n, { medicineProductId: OTHER, medicineName: OTHER_LABEL, dose: { value: 2.5, unit: 'ml' } }, { start, doseHistoryConfirmed: 1 });
const damaged = (n: number, start: number, over: Rec = {}) => medicine(n, {}, { start, details: null, ...over });
const badAmount = (n: number, start: number) => medicine(n, { dose: { value: 'made-up', unit: 'ml' } }, { start });

async function withRecords(records: Rec[], now = NOW) {
  const h = await openHarness({ now });
  await h.db.sharedSettings.put(stored(product()) as never);
  await h.db.sharedSettings.put(stored(product(OTHER, OTHER_LABEL)) as never);
  for (const rec of records) await put(h, rec);
  return h;
}
const ask = (h: Harness, productId?: string) =>
  h.entries.latestUnreadableDose(NOW, { after: NOW - DAY, ...(productId && { productId }) });

describe('#294 which unreadable records may be a later dose', () => {
  for (const [name, deleted] of [['undefined', undefined], ['null', null], ['false', false], ['2', 2], ["the text '0'", '0']] as const) {
    test(`S-18 F-20 F-21 #294.12 a record with no details and \`deleted\` ${name} counts`, async () => {
      const h = await withRecords([dose(711, NOW - 5 * HOUR), damaged(713, NOW - HOUR, { deleted })]);
      expect(await ask(h)).toBe(NOW - HOUR);
    });

    test(`S-18 F-20 F-21 #294.13 a record damaged only in \`deleted\` (${name}) counts`, async () => {
      const h = await withRecords([dose(711, NOW - 5 * HOUR), dose(713, NOW - HOUR, { deleted })]);
      expect((await h.entries.latestCare('medicine', NOW))?.id).toBe(eid(711));
      expect(await ask(h)).toBe(NOW - HOUR);
    });
  }

  test('S-18 F-20 F-21 #294.14 a record with `deleted` 1 does not count', async () => {
    const h = await withRecords([dose(711, NOW - 5 * HOUR), damaged(713, NOW - HOUR, { deleted: 1 })]);
    expect(await ask(h)).toBeUndefined();
    expect(await ask(h, PRODUCT)).toBeUndefined();
  });

  for (const [which, productId] of [['any medicine', undefined], ['the chosen medicine', PRODUCT]] as const) {
    test(`S-18 F-20 F-21 #294.15 ${which}: an unreadable record with the same start as the dose shown counts`, async () => {
      const h = await withRecords([dose(711, NOW - HOUR), damaged(713, NOW - HOUR)]);
      expect(await ask(h, productId)).toBe(NOW - HOUR);
    });

    test(`S-18 F-20 F-21 #294.16 ${which}: one 1 ms older than the dose shown does not count`, async () => {
      const h = await withRecords([dose(711, NOW - HOUR), damaged(713, NOW - HOUR - 1)]);
      expect(await ask(h, productId)).toBeUndefined();
    });
  }

  test('S-18 F-20 F-21 #294.17 for a chosen medicine it counts although another medicine has a newer readable dose', async () => {
    const h = await withRecords([dose(711, NOW - 5 * HOUR), damaged(713, NOW - 3 * HOUR), otherDose(714, NOW - HOUR)]);
    expect(await ask(h, PRODUCT)).toBe(NOW - 3 * HOUR);
    expect(await ask(h, OTHER)).toBeUndefined();
    expect(await ask(h)).toBeUndefined();
  });

  test('S-18 F-20 F-21 #294.18 a chosen medicine with no dose: any unreadable record of the last 24 h counts', async () => {
    const h = await withRecords([damaged(713, NOW - 3 * HOUR), otherDose(714, NOW - HOUR)]);
    expect(await ask(h, PRODUCT)).toBe(NOW - 3 * HOUR);
  });

  test('S-18 F-20 F-21 #294.19 a chosen medicine last given over 24 h ago: the record counts only within 24 h', async () => {
    const old = dose(711, NOW - 30 * HOUR);
    expect(await ask(await withRecords([old, damaged(713, NOW - HOUR)]), PRODUCT)).toBe(NOW - HOUR);
    expect(await ask(await withRecords([old, damaged(713, NOW - DAY)]), PRODUCT)).toBeUndefined();
    expect(await ask(await withRecords([old, damaged(713, NOW + 1)]), PRODUCT)).toBeUndefined();
  });
});

const NEXT: MedicineDetails = { medicineName: PRODUCT_LABEL, medicineProductId: PRODUCT, dose: { value: 1.375, unit: 'ml' }, temperatureEntryId: null };
const sourceOf = async (h: Harness, n: number) => (await h.entries.getCare('medicine', eid(n))) as CareRecord<'medicine'>;
/** What the form passes for a filled-in dose: with `productId` once the parent chose the medicine or changed the time. */
async function filled(h: Harness, n: number, productId?: string): Promise<CareSaveGuard> {
  return { history: { source: await sourceOf(h, n), ...(productId && { productId }) } };
}
const save = (h: Harness, guard?: CareSaveGuard, over: { start?: number; details?: MedicineDetails } = {}) =>
  h.entries.create({ kind: 'medicine', details: NEXT, ...over }, guard);
const refusalOf = (run: Promise<unknown>) => run.then(() => 'saved', (e: Error & { reason?: string }) => ({ name: e.name, message: e.message, reason: e.reason }));

/** The refusal the form gets today when a newer readable dose has appeared. */
async function newerDoseRefusal() {
  const h = await withRecords([dose(711, NOW - 5 * HOUR)]);
  const guard = await filled(h, 711);
  await put(h, dose(715, NOW - HOUR, { details: { ...NEXT, dose: { value: 6.125, unit: 'mg' } } }));
  return refusalOf(save(h, guard));
}

/** The filled-in save is refused as for a newer dose, and no row is added or changed. */
async function expectRefused(h: Harness, guard: CareSaveGuard, over: { start?: number } = {}) {
  const before = await h.db.entries.toArray();
  const expected = await newerDoseRefusal();
  expect(expected).toMatchObject({ name: 'ConflictError' });
  expect(await refusalOf(save(h, guard, over))).toStrictEqual(expected);
  expect(await h.db.entries.toArray()).toStrictEqual(before);
}
async function expectSaved(h: Harness, guard?: CareSaveGuard, over: { start?: number; details?: MedicineDetails } = {}) {
  const count = await h.db.entries.count();
  const { entry } = await save(h, guard, over);
  expect(await h.db.entries.count()).toBe(count + 1);
  expect((await h.db.entries.get(entry.id))?.details).toStrictEqual(over.details ?? NEXT);
}

describe('#294 the check before a filled-in dose is saved', () => {
  for (const [name, bad] of [['no details', damaged], ['a damaged amount', badAmount]] as const) {
    for (const [which, productId] of [['all medicines', undefined], ['one medicine', PRODUCT]] as const) {
      test(`S-18 F-20 F-21 #294.20 refused when a later record with ${name} has appeared (history of ${which})`, async () => {
        const h = await withRecords([dose(711, NOW - 5 * HOUR)]);
        const guard = await filled(h, 711, productId);
        await put(h, bad(713, NOW - HOUR));
        await expectRefused(h, guard);
      });
    }
  }

  for (const [which, productId] of [['all medicines', undefined], ['one medicine', PRODUCT]] as const) {
    test(`S-18 F-20 F-21 #294.21 refused when the record has the same start as the source (history of ${which})`, async () => {
      const h = await withRecords([dose(711, NOW - HOUR)]);
      const guard = await filled(h, 711, productId);
      await put(h, damaged(713, NOW - HOUR));
      await expectRefused(h, guard);
    });
  }

  test('S-18 F-20 F-21 #294.22 refused for one medicine although another has a newer readable dose', async () => {
    const h = await withRecords([dose(711, NOW - 5 * HOUR), otherDose(714, NOW - HOUR)]);
    const guard = await filled(h, 711, PRODUCT);
    await put(h, damaged(713, NOW - 3 * HOUR));
    await expectRefused(h, guard);
  });

  test('S-18 F-20 F-21 #294.23 a backdated dose is refused for an unreadable record after its time and before now', async () => {
    const h = await withRecords([dose(711, NOW - 8 * HOUR)]);
    const guard = await filled(h, 711, PRODUCT);
    await put(h, damaged(713, NOW - HOUR));
    await expectRefused(h, guard, { start: NOW - 3 * HOUR });
  });

  test('S-18 F-20 F-21 #294.31 a backdated dose is refused although a dose after its time is newer than the record', async () => {
    const h = await withRecords([dose(711, NOW - 8 * HOUR), dose(715, NOW - HOUR)]);
    const guard = await filled(h, 711, PRODUCT);
    await put(h, damaged(713, NOW - 5 * HOUR));
    await expectRefused(h, guard, { start: NOW - 3 * HOUR });
  });

  test('S-18 F-20 F-21 #294.24 refused when the record is damaged only in `deleted`', async () => {
    const h = await withRecords([dose(711, NOW - 5 * HOUR)]);
    const guard = await filled(h, 711);
    await put(h, dose(713, NOW - HOUR, { deleted: '0' }));
    await expectRefused(h, guard);
  });

  test('S-18 F-20 F-21 #294.25 `confirmDose` does not let a filled-in dose past the check', async () => {
    const h = await withRecords([dose(711, NOW - 5 * HOUR)]);
    const guard = await filled(h, 711);
    await put(h, damaged(713, NOW - HOUR));
    await expectRefused(h, { ...guard, confirmDose: true });
  });

  test('S-18 F-20 F-21 #294.26 a source over 24 h old: refused for a record 1 ms under 24 h old, saved for one 24 h old', async () => {
    const inside = await withRecords([dose(711, NOW - 30 * HOUR)]);
    const guard = await filled(inside, 711);
    await put(inside, damaged(713, NOW - DAY + 1));
    await expectRefused(inside, guard);

    const outside = await withRecords([dose(711, NOW - 30 * HOUR), damaged(713, NOW - DAY)]);
    await expectSaved(outside, await filled(outside, 711));
  });

  for (const [night, now] of [['spring forward', Date.UTC(2027, 2, 14, 8, 30)], ['fall back', Date.UTC(2027, 10, 7, 8, 30)]] as const) {
    test(`S-18 F-20 F-21 TZ-04 #294.27 ${night}: the 24 h are elapsed hours, not the clock's`, async () => {
      const inside = await withRecords([dose(711, now - 30 * HOUR), damaged(713, now - DAY + MIN)], now);
      expect(await refusalOf(save(inside, await filled(inside, 711)))).toMatchObject({ name: 'ConflictError' });
      expect(await inside.db.entries.count()).toBe(2);
      const outside = await withRecords([dose(711, now - 30 * HOUR), damaged(713, now - DAY - MIN)], now);
      await expectSaved(outside, await filled(outside, 711));
    });
  }

  const HARMLESS: [string, Rec][] = [
    ['older than the source', damaged(713, NOW - 5 * HOUR - 1)],
    ['deleted', damaged(713, NOW - HOUR, { deleted: 1 })],
    ['ahead of the clock', damaged(713, NOW + HOUR)],
    ['a temperature', temperature(712, {}, { start: NOW - HOUR, details: null })],
  ];
  for (const [name, record] of HARMLESS) {
    test(`S-18 F-20 F-21 #294.28 saved when the unreadable record is ${name}`, async () => {
      const h = await withRecords([dose(711, NOW - 5 * HOUR)]);
      const guard = await filled(h, 711);
      await put(h, record);
      await expectSaved(h, guard);
    });
  }

  test('S-18 F-20 F-21 #294.29 a dose typed by hand is saved, with or without `confirmDose`', async () => {
    for (const guard of [undefined, {}, { confirmDose: true }]) {
      const h = await withRecords([dose(711, NOW - 5 * HOUR), damaged(713, NOW - HOUR)]);
      await expectSaved(h, guard, { details: { ...NEXT, dose: { value: 7.125, unit: 'mg' } } });
    }
  });

  test('S-18 F-20 F-21 #294.30 an existing entry can still be edited, and the unreadable record stays as it was', async () => {
    const h = await withRecords([dose(711, NOW - 5 * HOUR), damaged(713, NOW - HOUR)]);
    const bad = await h.db.entries.get(eid(713));
    await h.entries.update(eid(711), { comment: 'Made-up note' }, { ifLocalSeq: 1, care: { confirmDose: true } });
    const details = { ...NEXT, dose: { value: 7.125, unit: 'mg' as const } };
    await h.entries.update(eid(711), { details }, { ifLocalSeq: (await h.db.entries.get(eid(711)))!.localSeq, care: { confirmDose: true } });
    expect(await h.db.entries.get(eid(711))).toMatchObject({ comment: 'Made-up note', details, doseHistoryConfirmed: 1 });
    expect(await h.db.entries.get(eid(713))).toStrictEqual(bad);
  });
});
