// #156c, what only a screen can show: the weight and height form, its edit screen, the Home button and the Timeline row
// (design outings-and-growth.md 3, 6, 7.1, 9.1, 9.4). Checks and texts of the boxes are in tests/unit/ui/growth-vm.test.ts.
// Synthetic data only.
//
// Accessible names the implementer must match: Home button "Growth"; textboxes whose names hold "(lb)", "(oz)", "(in)",
// "(kg)", "(cm)", each with inputmode="decimal"; the buttons "Save" and "Delete".
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { eid, fDiaper, stored, type Rec } from '../fixtures/export-builders';
import { fGrowth } from '../fixtures/growth-outing';
import { expectBy, line } from './by-button';
import { abortNextWrites, hold, installAndSimulateUpdate, pauseClock } from './second-tab-support';
import {
  HOUR, MIN, T, btn, commentBox, entryOf, fixClock, getAll, goTo, group, main, ofKind, open, openComment, patchRaw,
  putRaw, setNow, setTime, toast, undoBtn, type Stored,
} from './support';

test.use({ timezoneId: 'America/New_York' });

const box = (page: Page, unit: 'lb' | 'oz' | 'in' | 'kg' | 'cm') => main(page).getByRole('textbox', { name: new RegExp(`\\(${unit}\\)`) });
const save = (page: Page) => btn(page, 'Save');
const rows = (page: Page) => ofKind(page, 'growth');
const lastLines = (page: Page) => main(page).getByText(/^Last (weight|height)/);
const question = (page: Page) => page.getByText('Discard this entry?', { exact: true });
const PENDING = 'Tap Use to add this place, or clear the name.';
const EMPTY = 'Enter a weight, a height, or both.';

const ID = eid(1);
const growth = (details: Rec = {}, over: Rec = {}, n = 1) => stored(fGrowth(n, details, over));
const at = (ms: number, over: Rec = {}): Rec => ({ start: ms, createdAt: ms, updatedAt: ms, ...over });

async function start(page: Page, context: BrowserContext, baseURL: string | undefined, hash = '', t = T) {
  await fixClock(context, t);
  await open(page, baseURL, hash);
}
async function newForm(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await start(page, context, baseURL);
  await btn(page, 'Growth').click();
  await expect(box(page, 'lb')).toBeVisible();
}
// Save can come up where Growth was, and pressed at once it is a double tap, ignored (ADR 0050, #190). The page's clock is
// moved past the burst; no time is waited.
async function pastBurst(page: Page) {
  await expect(save(page)).toBeVisible();
  await page.clock.runFor(BURST_WAIT_MS);
}
/** Stores the records first, then opens the edit screen of the first. */
async function editForm(page: Page, context: BrowserContext, baseURL: string | undefined, ...recs: Rec[]) {
  await start(page, context, baseURL);
  for (const r of recs) await putRaw(page, 'entries', r);
  await goTo(page, `#/log/growth/${recs[0]!.id as string}`);
  await expect(main(page).getByRole('textbox', { name: /\((lb|kg|in|cm)\)/ }).first()).toBeVisible();
}
const metric = (page: Page) => putRaw(page, 'deviceMeta', { key: 'units', value: 'metric' });
async function fillUs(page: Page, lb: string, oz: string, inches: string) {
  await box(page, 'lb').fill(lb);
  await box(page, 'oz').fill(oz);
  await box(page, 'in').fill(inches);
}
/**
 * Counts the write transactions on entries, from before the app starts: Dexie keeps the method it finds when it opens.
 * Call it before the page is loaded.
 */
const countWrites = (context: BrowserContext) =>
  context.addInitScript(() => {
    const w = window as unknown as { __writes: number };
    w.__writes = 0;
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<IDBDatabase['transaction']>) {
      if (args[1] === 'readwrite' && [args[0]].flat().includes('entries')) w.__writes += 1;
      return transaction.apply(this, args);
    };
  });
/**
 * Two taps on Save while the first write can't finish (the store is held), so the second always meets the form, however
 * fast or slow the machine is. Returns how many writes of entries the app asked for.
 */
async function doubleTapSave(page: Page): Promise<() => Promise<number>> {
  const held = await hold(page, ['entries'], 'readwrite');
  await page.evaluate(() => void ((window as unknown as { __writes: number }).__writes = 0)); // the hold's own, and the seed's
  const b = (await save(page).boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await held.release();
  return () => page.evaluate(() => (window as unknown as { __writes: number }).__writes);
}
/** Saves, and returns the stored entry once the app is back. */
async function saved(page: Page, count = 1): Promise<Stored> {
  await save(page).click();
  await expect.poll(async () => (await rows(page)).length).toBe(count);
  await expect(page).not.toHaveURL(/#\/log\//);
  return (await rows(page))[count - 1]!;
}
/** Saves the edit and returns the entry once it has been written. */
async function savedEdit(page: Page, id = ID): Promise<Stored> {
  await save(page).click();
  await expect.poll(async () => (await entryOf(page, id)).localSeq).toBe(2);
  return entryOf(page, id);
}

test.describe('F-10.6 a new entry', () => {
  test('F-10.6 N-03.10 Growth, type, Save: two taps store one entry with now, Home and the phone zone', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await btn(page, 'Growth').click(); // tap 1
    await fillUs(page, '12', '8', '23.5');
    await save(page).click(); // tap 2
    await expect.poll(() => rows(page)).toHaveLength(1);
    const [e] = await rows(page);
    expect(e).toMatchObject({
      start: T, startZone: 'America/New_York', end: null, endZone: null, running: 0, comment: '', deleted: 0,
      location: { placeId: 'home', name: 'Home' },
    });
    expect(e!.details).toStrictEqual({ weight: { value: 12.5, unit: 'lb' }, height: { value: 23.5, unit: 'in' } });
    await expect(undoBtn(page)).toBeVisible();
    await expect(page).toHaveURL(/#\/$/);
  });

  test('F-10 N-09 Undo on the toast takes the new entry away and keeps the record', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await box(page, 'lb').fill('12');
    const e = await saved(page);
    await undoBtn(page).click();
    await expect.poll(() => rows(page)).toEqual([]);
    expect((await entryOf(page, e.id)).deleted).toBe(1);
  });

  test('F-10 F-11 the saved entry is a Timeline row, and the row opens its edit screen', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await fillUs(page, '12', '8', '23.5');
    const e = await saved(page);
    await goTo(page, '#/timeline');
    await main(page).getByRole('button', { name: /Growth \u00b7 12 lb 8 oz \u00b7 23\.5 in/ }).click();
    await expect(page).toHaveURL(new RegExp(`#/log/growth/${e.id}$`));
    await expect(box(page, 'lb')).toHaveValue('12');
    await expect(box(page, 'oz')).toHaveValue('8');
    await expect(box(page, 'in')).toHaveValue('23.5');
  });

  test('F-10 the boxes open the decimal keypad and start empty, with nothing said about earlier readings on a new phone', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    for (const unit of ['lb', 'oz', 'in'] as const) {
      await expect(box(page, unit)).toHaveValue('');
      await expect(box(page, unit)).toHaveAttribute('inputmode', 'decimal');
    }
    await expect(box(page, 'kg')).toHaveCount(0);
    await expect(box(page, 'cm')).toHaveCount(0);
    await expect(lastLines(page)).toHaveCount(0);
  });

  test('F-13 with the metric setting the form has kg and cm boxes and stores what was typed', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await metric(page);
    await btn(page, 'Growth').click();
    await box(page, 'kg').fill('5.67');
    await box(page, 'cm').fill('60');
    for (const unit of ['lb', 'oz', 'in'] as const) await expect(box(page, unit)).toHaveCount(0);
    expect((await saved(page)).details).toStrictEqual({ weight: { value: 5.67, unit: 'kg' }, height: { value: 60, unit: 'cm' } });
  });

  test('F-10 offline: an entry is logged with no network', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await context.setOffline(true);
    await btn(page, 'Growth').click();
    await box(page, 'in').fill('23.5');
    expect((await saved(page)).details).toStrictEqual({ weight: null, height: { value: 23.5, unit: 'in' } });
  });

  test('F-06 a form left open over home midnight saves the time of the Save, on the new day', async ({ page, context, baseURL }) => {
    const before = Date.parse('2027-01-16T04:59:00Z'); // 11:59 PM EST on Jan 15
    await start(page, context, baseURL, '', before);
    await btn(page, 'Growth').click();
    await box(page, 'lb').fill('12');
    await setNow(context, before + 2 * MIN); // 12:01 AM on Jan 16
    expect((await saved(page)).start).toBe(before + 2 * MIN);
    await goTo(page, '#/timeline/2027-01-16');
    await expect(main(page).getByRole('button', { name: /Growth \u00b7 12 lb 0 oz/ })).toBeVisible();
  });

  test('F-06 an earlier time is stored, a future one is refused by Save', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await box(page, 'lb').fill('12');
    await setTime(page, 'Time', '2027-01-15T23:30'); // 90 minutes after the fixed 10:00 PM
    await save(page).click();
    await expectBy(page, 'Save', 'That time is in the future.');
    expect(await rows(page)).toEqual([]);
    await setTime(page, 'Time', '2027-01-15T18:00');
    expect((await saved(page)).start).toBe(T - 4 * HOUR);
  });

  test('F-08 F-16 a comment and a new place are saved with the entry', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await box(page, 'lb').fill('12');
    await (await openComment(page)).fill('synthetic comment');
    await btn(page, '+ New').click();
    await main(page).getByRole('textbox', { name: 'New place' }).fill('Test clinic');
    await btn(page, 'Use').click();
    const e = await saved(page);
    expect(e.comment).toBe('synthetic comment');
    expect(e.location.name).toBe('Test clinic');
  });

  test('F-16 a new place typed without Use stops Save and is said by the button', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await box(page, 'lb').fill('12');
    await btn(page, '+ New').click();
    await main(page).getByRole('textbox', { name: 'New place' }).fill('Test clinic');
    await save(page).click();
    await expectBy(page, 'Save', PENDING);
    expect(await rows(page)).toEqual([]);
    await btn(page, 'Use').click();
    expect((await saved(page)).location.name).toBe('Test clinic');
  });

  test('F-19 the temporary default place is the place of a new entry', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await putRaw(page, 'sharedSettings', {
      key: 'tempLocation', value: { placeId: null, name: 'Test cabin' }, schemaVersion: 4, updatedAt: T - HOUR, rev: null, dirty: 1, localSeq: 1,
    });
    await btn(page, 'Growth').click();
    await box(page, 'lb').fill('12');
    expect((await saved(page)).location).toEqual({ placeId: null, name: 'Test cabin' });
  });
});

test.describe('F-10.6 the phone in another zone', () => {
  test.use({ timezoneId: 'America/Chicago' });
  test('F-19 "Use for all new entries until I clear it" saves the entry there and makes it the default', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await box(page, 'lb').fill('12');
    await btn(page, '+ New').click();
    await main(page).getByRole('textbox', { name: 'New place' }).fill('Test clinic');
    await btn(page, 'Use').click();
    await main(page).getByRole('checkbox', { name: /until I clear it/i }).check();
    const e = await saved(page);
    expect(e.location.name).toBe('Test clinic');
    await expect
      .poll(async () => (await getAll<{ key: string; value: unknown }>(page, 'sharedSettings')).find((s) => s.key === 'tempLocation')?.value)
      .toEqual(e.location);
  });

  test('F-10 the form was left and the write then fails: a message says the entry was not saved', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await box(page, 'lb').fill('12');
    const held = await hold(page, ['entries'], 'readwrite');
    await abortNextWrites(page, 'entries');
    await pauseClock(page); // so that the 5 s notice of a slow write can't come first
    await save(page).click();
    await expect(save(page)).toBeDisabled();
    await btn(page, '‹ Back').click();
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(page).toHaveURL(/#\/$/);
    await held.release();
    await expect(toast(page)).toContainText('Weight and height entry was not saved.');
    expect(await rows(page)).toEqual([]);
  });

  test('F-10.6 D-10 the entry keeps the zone of the phone that logged it', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await box(page, 'lb').fill('12');
    const e = await saved(page);
    expect(e).toMatchObject({ start: T, startZone: 'America/Chicago', endZone: null });
  });
});

test.describe('F-10.7 the last readings', () => {
  // Weight: Jan 5, 10:00 AM EST (10 days 12 h before the fixed Jan 15, 10:00 PM). Height: Jan 10, 8:30 AM (5 days 13.5 h).
  const weightAt = Date.parse('2027-01-05T15:00:00Z');
  const heightAt = Date.parse('2027-01-10T13:30:00Z');
  const WEIGHT = 'Last weight \u00b7 Jan 5, 10:00 AM \u00b7 10 days ago \u00b7 12 lb 8 oz';
  const HEIGHT = 'Last height \u00b7 Jan 10, 8:30 AM \u00b7 5 days ago \u00b7 23.5 in';

  async function seed(page: Page) {
    const only = (weight: number | null, height: number | null): Rec => ({
      weight: weight === null ? null : { value: weight, unit: 'lb' },
      height: height === null ? null : { value: height, unit: 'in' },
    });
    await putRaw(page, 'entries', growth(only(12.5, null), at(weightAt), 1));
    await putRaw(page, 'entries', growth(only(null, 23.5), at(heightAt), 2));
    // Older by event time though created later, deleted, and in the future: none of them is the last.
    await putRaw(page, 'entries', growth(only(11, 22), { ...at(weightAt - 86_400_000), createdAt: T - MIN }, 3));
    await putRaw(page, 'entries', growth(only(14, 25), { ...at(T - HOUR), deleted: 1 }, 4));
    await putRaw(page, 'entries', growth(only(15, 26), at(T + HOUR), 5));
  }

  test('F-10.7 weight and height come from different entries; a deleted or future one is skipped; the boxes stay empty', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await seed(page);
    await btn(page, 'Growth').click();
    await expect(lastLines(page)).toHaveText([WEIGHT, HEIGHT]);
    for (const unit of ['lb', 'oz', 'in'] as const) await expect(box(page, unit)).toHaveValue('');
    await pastBurst(page);
    await save(page).click();
    await expectBy(page, 'Save', EMPTY); // nothing is taken over from the last reading
    expect(await rows(page)).toHaveLength(4);
  });

  test('F-13.20 F-10.7 the lines and the Timeline row follow the setting; the stored values do not change', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await seed(page);
    await metric(page);
    const before = await getAll(page, 'entries');
    await btn(page, 'Growth').click();
    await expect(lastLines(page)).toHaveText([
      'Last weight \u00b7 Jan 5, 10:00 AM \u00b7 10 days ago \u00b7 5.67 kg',
      'Last height \u00b7 Jan 10, 8:30 AM \u00b7 5 days ago \u00b7 59.7 cm',
    ]);
    await goTo(page, '#/timeline/2027-01-05');
    await expect(main(page).getByRole('button', { name: /Growth \u00b7 5\.67 kg/ })).toBeVisible();
    expect(await getAll(page, 'entries')).toEqual(before);
  });

  test('F-10.7 the lines are read again while the form is open: a reading saved meanwhile shows, and the boxes keep what was typed', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await box(page, 'lb').fill('13');
    await expect(lastLines(page)).toHaveCount(0);
    await putRaw(page, 'entries', growth({ weight: { value: 12.5, unit: 'lb' }, height: { value: 23.5, unit: 'in' } }, at(weightAt), 1));
    await expect(lastLines(page)).toHaveText([WEIGHT, 'Last height \u00b7 Jan 5, 10:00 AM \u00b7 10 days ago \u00b7 23.5 in']);
    await expect(box(page, 'lb')).toHaveValue('13');
  });

  const WEIGHT_ONLY = { weight: { value: 12.5, unit: 'lb' }, height: null };
  const HEIGHT_ONLY = { weight: null, height: { value: 23.5, unit: 'in' } };
  const saveTop = async (page: Page) => (await save(page).boundingBox())!.y;
  for (const [width, height] of [[320, 568], [390, 664]] as const) {
    test(`F-10.7 first readings saved while the form is open move neither Save nor the boxes (${width}x${height})`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height });
      await newForm(page, context, baseURL);
      const before = [await saveTop(page), (await box(page, 'lb').boundingBox())!.y];
      await putRaw(page, 'entries', growth(WEIGHT_ONLY, at(weightAt), 1));
      await putRaw(page, 'entries', growth(HEIGHT_ONLY, at(heightAt), 2));
      await expect(lastLines(page)).toHaveText([WEIGHT, HEIGHT]);
      expect([await saveTop(page), (await box(page, 'lb').boundingBox())!.y]).toEqual(before);
    });
  }

  test('F-10.7 with a weight line shown, a first height reading saved meanwhile does not move Save', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await putRaw(page, 'entries', growth(WEIGHT_ONLY, at(weightAt), 1));
    await btn(page, 'Growth').click();
    await expect(lastLines(page)).toHaveText([WEIGHT]);
    const before = await saveTop(page);
    await putRaw(page, 'entries', growth(HEIGHT_ONLY, at(heightAt), 2));
    await expect(lastLines(page)).toHaveText([WEIGHT, HEIGHT]);
    expect(await saveTop(page)).toBe(before);
  });

  test('F-10.7 a shown reading deleted meanwhile is no longer said, and Save does not move', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await putRaw(page, 'entries', growth(WEIGHT_ONLY, at(weightAt), 1));
    await btn(page, 'Growth').click();
    await expect(lastLines(page)).toHaveText([WEIGHT]);
    const before = await saveTop(page);
    await patchRaw(page, eid(1), { deleted: 1 });
    await expect(lastLines(page)).toHaveCount(0);
    expect(await saveTop(page)).toBe(before);
  });

  test.describe('on a phone in another zone than home', () => {
    test.use({ timezoneId: 'America/Chicago' });
    test('F-10.7 D-11 the last reading is dated and timed in the home zone, which the line names', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await seed(page);
      await btn(page, 'Growth').click();
      await expect(lastLines(page)).toHaveText([
        'Last weight \u00b7 Jan 5, 10:00 AM ET \u00b7 10 days ago \u00b7 12 lb 8 oz',
        'Last height \u00b7 Jan 10, 8:30 AM ET \u00b7 5 days ago \u00b7 23.5 in',
      ]);
    });
  });

  test('F-10.7 an edit shows no last readings', async ({ page, context, baseURL }) => {
    await editForm(page, context, baseURL, growth({}, at(T - HOUR), 1), growth({}, at(weightAt), 2));
    await expect(box(page, 'lb')).toHaveValue('12');
    await expect(lastLines(page)).toHaveCount(0);
  });

  test('F-10 the form says nothing about what a weight or height means', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await seed(page);
    await btn(page, 'Growth').click();
    await expect(lastLines(page)).toHaveCount(2);
    await fillUs(page, '30', '0', '12');
    await expect(main(page)).not.toContainText(/normal|healthy|percentile|average|expected|overweight|underweight|gain|lost|concern|doctor/i);
  });
});

test.describe('F-10.3 F-10.4 refusals are said by Save', () => {
  for (const [width, height] of [[390, 664], [375, 667]] as const) {
    test(`F-10.3 F-10.4 every refusal is shown directly above Save and nothing is stored (${width}x${height})`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height });
      await newForm(page, context, baseURL);
      await pastBurst(page);
      for (const [lb, oz, inches, text] of [
        ['', '', '', EMPTY],
        ['12', '16', '', 'Ounces must be less than 16.'],
        ['12.5', '8', '', 'With ounces, enter whole pounds.'],
        ['', '8', '', 'Enter the pounds.'],
        ['12,5', '', '', 'Use a point for decimals, not a comma.'],
        ['', '', '23.', 'Add a digit after the point, or remove the point.'],
        ['125', '', '', 'Check the weight. It must be between 2 and 60 lb.'],
        ['12', '8', '59.7', 'Check the height. It must be between 10 and 48 in. Is the unit right?'],
      ] as const) {
        await fillUs(page, lb, oz, inches);
        await save(page).click();
        await expectBy(page, 'Save', text);
      }
      expect(await rows(page)).toEqual([]);
      await expect(box(page, 'lb')).toHaveValue('12'); // what was typed stays
      await box(page, 'in').fill('23.5');
      expect((await saved(page)).details).toStrictEqual({ weight: { value: 12.5, unit: 'lb' }, height: { value: 23.5, unit: 'in' } });
    });
  }
});

test.describe('F-10 typed input is not lost', () => {
  for (const [unit, typed, setting] of [['lb', '12', 'us'], ['oz', '8', 'us'], ['in', '23.5', 'us'], ['kg', '5.67', 'metric'], ['cm', '60', 'metric']] as const) {
    test(`F-10 F-07 Back asks after typing in the ${unit} box; Keep editing keeps it; Discard stores nothing`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      if (setting === 'metric') await metric(page);
      await btn(page, 'Growth').click();
      await box(page, unit).fill(typed);
      await btn(page, '‹ Back').click();
      await expect(question(page)).toBeVisible();
      await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
      await expect(box(page, unit)).toHaveValue(typed);
      await btn(page, '‹ Back').click();
      await page.getByRole('button', { name: 'Discard', exact: true }).click();
      await expect(page).toHaveURL(/#\/$/);
      expect(await rows(page)).toEqual([]);
    });
  }

  test('F-10 an app update that takes over while something is typed does not reload the form', async ({ page, context, baseURL }) => {
    await installAndSimulateUpdate(page, baseURL ?? '/');
    const reload = page.locator('.banner').filter({ hasText: 'New version ready' }).getByRole('button', { name: /reload/i });
    await expect(reload).toBeVisible();
    // SKIP_WAITING is kept back until something is typed, so the real controllerchange arrives over the typed form.
    await page.evaluate(() => {
      const w = window as unknown as { __old: number; __send?: () => void };
      w.__old = 1;
      const post = ServiceWorker.prototype.postMessage;
      ServiceWorker.prototype.postMessage = function (this: ServiceWorker, ...args: unknown[]) {
        w.__send = () => (post as (...a: unknown[]) => void).apply(this, args);
      } as typeof post;
      navigator.serviceWorker.addEventListener('controllerchange', () => sessionStorage.setItem('test:changed', '1'));
    });
    await reload.click();
    await page.waitForFunction(() => !!(window as unknown as { __send?: unknown }).__send);
    await btn(page, 'Growth').click();
    await box(page, 'lb').fill('12');
    await page.evaluate(() => (window as unknown as { __send: () => void }).__send());
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('test:changed'))).toBe('1');
    // Only the old document, with its typed box, can ask this.
    await btn(page, '‹ Back').click();
    await expect(question(page)).toBeVisible();
    await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
    await expect(box(page, 'lb')).toHaveValue('12');
    expect(await page.evaluate(() => (window as unknown as { __old?: number }).__old)).toBe(1);
  });

  test('F-10 an untouched new form, and a box typed and emptied again, ask nothing on Back', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await box(page, 'lb').fill('12');
    await box(page, 'lb').fill('');
    await btn(page, '‹ Back').click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(question(page)).toHaveCount(0);
  });

  test('F-10.8 an untouched edit asks nothing; a changed box does', async ({ page, context, baseURL }) => {
    await editForm(page, context, baseURL, growth());
    await btn(page, '‹ Back').click();
    await expect(page).toHaveURL(/#\/$/);
    await goTo(page, `#/log/growth/${ID}`);
    await box(page, 'oz').fill('9');
    await btn(page, '‹ Back').click();
    await expect(question(page)).toBeVisible();
  });

  test('F-13 a number typed in lb stays in lb when the setting changes meanwhile; the next form is metric', async ({ page, context, baseURL }) => {
    await newForm(page, context, baseURL);
    await fillUs(page, '12', '8', '23.5');
    const other = await context.newPage();
    await open(other, baseURL, '#/settings');
    const radio = main(other).getByRole('radio', { name: /metric/i });
    await radio.click();
    await expect(radio).toBeChecked();
    await expect.poll(async () => (await getAll<{ key: string; value: string }>(other, 'deviceMeta')).find((m) => m.key === 'units')?.value).toBe('metric');
    await other.close();
    await expect(box(page, 'lb')).toHaveValue('12');
    await expect(box(page, 'kg')).toHaveCount(0);
    expect((await saved(page)).details).toStrictEqual({ weight: { value: 12.5, unit: 'lb' }, height: { value: 23.5, unit: 'in' } });
    await goTo(page, '#/');
    await btn(page, 'Growth').click();
    await expect(box(page, 'kg')).toHaveValue('');
    await expect(box(page, 'lb')).toHaveCount(0);
  });

  test('F-10 N-03 a quick double tap on Save stores one entry', async ({ page, context, baseURL }) => {
    await countWrites(context);
    await newForm(page, context, baseURL);
    await box(page, 'lb').fill('12');
    const writes = await doubleTapSave(page);
    await expect(toast(page)).toBeVisible();
    expect(await writes(), 'one write for two taps').toBe(1);
    await expect.poll(() => rows(page)).toHaveLength(1);
    expect(await getAll(page, 'entries'), 'nothing else was logged by the second tap').toHaveLength(1);
  });
});

test.describe('F-10.8 the edit screen', () => {
  // Outside the limits and with more decimals than any box shows.
  const ODD = { weight: { value: 70.0001, unit: 'lb' }, height: { value: 59.456789, unit: 'in' } };

  test('F-10.5 F-10.8 editing the comment only of an entry outside the limits saves, numbers and time identical', async ({ page, context, baseURL }) => {
    await editForm(page, context, baseURL, growth(ODD, at(T - 2 * HOUR)));
    await (await openComment(page)).fill('checked');
    const e = await savedEdit(page);
    expect(e.details).toStrictEqual(ODD);
    expect(e).toMatchObject({ comment: 'checked', start: T - 2 * HOUR, startZone: 'America/New_York' });
  });

  test('F-10.8 changing one value keeps the other exactly, and Undo puts the old entry back', async ({ page, context, baseURL }) => {
    await editForm(page, context, baseURL, growth(ODD));
    await box(page, 'in').fill('24');
    expect((await savedEdit(page)).details).toStrictEqual({ weight: ODD.weight, height: { value: 24, unit: 'in' } });
    await undoBtn(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).details).toEqual(ODD);
  });

  test('F-10.8 F-13 an lb entry edited with the setting on metric shows the lb and oz boxes', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await metric(page);
    await putRaw(page, 'entries', growth());
    await goTo(page, `#/log/growth/${ID}`);
    await expect(box(page, 'lb')).toHaveValue('12');
    await expect(box(page, 'oz')).toHaveValue('8');
    await expect(box(page, 'in')).toHaveValue('23.5');
    await expect(box(page, 'kg')).toHaveCount(0);
    await box(page, 'oz').fill('12');
    expect((await savedEdit(page)).details).toStrictEqual({ weight: { value: 12.75, unit: 'lb' }, height: { value: 23.5, unit: 'in' } });
  });

  test('F-10.8 one value can be cleared; clearing both is refused by Save and changes nothing', async ({ page, context, baseURL }) => {
    await editForm(page, context, baseURL, growth());
    await fillUs(page, '', '', '');
    await save(page).click();
    await expectBy(page, 'Save', EMPTY);
    expect((await entryOf(page, ID)).localSeq).toBe(1);
    await box(page, 'in').fill('23.5');
    expect((await savedEdit(page)).details).toStrictEqual({ weight: null, height: { value: 23.5, unit: 'in' } });
  });

  test('F-06 F-07 D-10 a changed time is stored, and the entry keeps its own zone', async ({ page, context, baseURL }) => {
    await editForm(page, context, baseURL, growth({}, { startZone: 'America/Chicago' }));
    await setTime(page, 'Time', '2027-01-15T18:00'); // Chicago wall time: 00:00Z on the 16th
    const e = await savedEdit(page);
    expect(e).toMatchObject({ start: T - 3 * HOUR, startZone: 'America/Chicago', end: null, endZone: null });
  });

  test('F-07 F-16 F-08 the place and comment of an entry can be changed', async ({ page, context, baseURL }) => {
    await editForm(page, context, baseURL, growth({}, { comment: 'first' }));
    await expect(commentBox(page)).toHaveValue('first');
    await commentBox(page).fill('second');
    await btn(page, '+ New').click();
    await main(page).getByRole('textbox', { name: 'New place' }).fill('Test clinic');
    await save(page).click();
    await expectBy(page, 'Save', PENDING);
    await btn(page, 'Use').click();
    const e = await savedEdit(page);
    expect(e.comment).toBe('second');
    expect(e.location.name).toBe('Test clinic');
  });

  test('F-10.9 an edit from a stale screen saves nothing and says so by Save', async ({ page, context, baseURL }) => {
    await editForm(page, context, baseURL, growth());
    await patchRaw(page, ID, { localSeq: 2, comment: 'changed in another tab' });
    await box(page, 'oz').fill('9');
    await save(page).click();
    await expectBy(page, 'Save', 'The entry changed. Reopen it to review the current values.');
    expect(await entryOf(page, ID)).toMatchObject({ localSeq: 2, comment: 'changed in another tab' });
    expect((await entryOf(page, ID)).details).toMatchObject({ weight: { value: 12.5, unit: 'lb' } });
    await expect(box(page, 'oz')).toHaveValue('9');
  });

  test('F-10.9 Delete on a stale screen deletes nothing and says so', async ({ page, context, baseURL }) => {
    await editForm(page, context, baseURL, growth());
    await patchRaw(page, ID, { localSeq: 2, comment: 'changed in another tab' });
    await btn(page, 'Delete').click();
    await expect(main(page).getByText('The entry changed. Reopen it to review the current values.', { exact: true })).toBeVisible();
    expect(await entryOf(page, ID)).toMatchObject({ localSeq: 2, deleted: 0, comment: 'changed in another tab' });
    await expect(page).toHaveURL(new RegExp(`#/log/growth/${ID}$`));
  });

  test('F-10 F-07 a quick double tap on Save changes the entry once', async ({ page, context, baseURL }) => {
    await countWrites(context);
    await editForm(page, context, baseURL, growth());
    await box(page, 'oz').fill('9');
    const writes = await doubleTapSave(page);
    await expect(toast(page)).toBeVisible();
    expect(await writes(), 'one write for two taps').toBe(1);
    await expect.poll(async () => (await entryOf(page, ID)).localSeq).toBe(2);
    expect(await getAll(page, 'entries')).toHaveLength(1);
    expect(await line(page).count()).toBe(0);
  });

  test('F-07 N-09 Delete keeps the record as deleted, and Undo brings it back', async ({ page, context, baseURL }) => {
    await editForm(page, context, baseURL, growth());
    await btn(page, 'Delete').click();
    await expect.poll(async () => (await entryOf(page, ID)).deleted).toBe(1);
    await undoBtn(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).deleted).toBe(0);
  });

  for (const [what, record, text] of [
    ['a deleted entry', growth({}, { deleted: 1 }), 'This entry was deleted.'],
    ['another kind', stored(fDiaper(1)), "This entry can't be edited on this screen."],
    ['an entry with neither value', growth({ weight: null, height: null }), "Couldn't load this entry. Try again."],
  ] as const) {
    test(`F-07 opening the edit screen of ${what} says so and changes nothing`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await putRaw(page, 'entries', record);
      await goTo(page, `#/log/growth/${ID}`);
      await expect(main(page).getByText(text, { exact: true })).toBeVisible();
      await expect(save(page)).toHaveCount(0);
      expect((await entryOf(page, ID)).localSeq).toBe(1);
    });
  }
});

test.describe('N-01.35 the Home button', () => {
  for (const [width, height] of [[320, 568], [375, 667], [390, 664]] as const) {
    test(`N-01.35 Growth is at least 72 px tall, one line, half of the bottom row and reachable above the nav (${width}x${height})`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height });
      await start(page, context, baseURL);
      const quick = main(page).getByRole('region', { name: 'Quick log' });
      const button = quick.getByRole('button', { name: 'Growth', exact: true });
      await button.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const b = (await button.boundingBox())!;
      const nav = (await page.locator('.nav').boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(72 - 0.5);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y + b.height).toBeLessThanOrEqual(nav.y + 0.5);
      expect(await button.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top))).size;
      }), 'lines of text').toBe(1);
      // Growth shares the bottom row with Outing (#157, design 6): half the width, below the other buttons.
      const diaper = (await quick.getByRole('button', { name: 'Diaper', exact: true }).boundingBox())!;
      const temp = (await quick.getByRole('button', { name: 'Temp', exact: true }).boundingBox())!;
      expect(Math.abs(b.width - diaper.width)).toBeLessThan(2); // Diaper is a half too (PO, 2026-12-29)
      expect(b.width).toBeLessThan((await quick.boundingBox())!.width * 0.55);
      expect(b.y).toBeGreaterThanOrEqual(temp.y + temp.height);
    });
  }
});

test.describe('F-10 labels and the order of the form', () => {
  test('F-10 Time, Weight, Height (length), last readings, Save, then Optional', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await putRaw(page, 'entries', growth({}, at(T - 86_400_000 * 3)));
    await btn(page, 'Growth').click();
    await expect(main(page).getByText(/Height \(length\)/).first()).toBeVisible();
    const order = [group(page, 'Time'), box(page, 'lb'), box(page, 'in'), lastLines(page).first(), save(page), main(page).locator('.optional-group')];
    const tops: number[] = [];
    for (const l of order) tops.push((await l.boundingBox())!.y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });
});
