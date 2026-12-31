// #129 (F-16, F-19): a place typed in "+ New" without "Use" is never dropped and never created by Save: Save is refused
// by the button. Synthetic data only.
import { expect, test, type Page } from '@playwright/test';
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import {
  CHIP_15, CHIP_30, HOUR, ID_BOTTLE, ID_DIAPER, ID_FEED, ID_SLEEP, MIN, T,
  allEntries, btn, commentBox, entryOf, failNextEntryWrites, fixClock, getAll, goTo, group, main, open, openComment, seedBottle, seedBreast, seedDiaper, seedSleep,
  seedSolids, setTime, putRaw, writeUnseen, SAVE_FAILED, NY, STORE_DB,
  burstOver } from './support';
import { otherTab, type Change } from './other-tab-support';
import { stored } from '../fixtures/export-builders';
import { temperature } from '../fixtures/phase-1b';
import { expectBy, line, tapLow } from './by-button';

test.use({ timezoneId: 'America/New_York' });

const PENDING = 'Tap Use to add this place, or clear the name.';
const ID_SOLIDS = '99999999-9999-4999-8999-999999999999';

const box = (page: Page, name: string) => main(page).getByRole('textbox', { name, exact: true });
const places = async (page: Page) => (await getAll<{ name: string }>(page, 'places')).map((p) => p.name).filter((n) => n !== 'Home');
const snapshot = async (page: Page) => JSON.stringify([await allEntries(page), await getAll(page, 'sharedSettings')]);

async function start(page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined) {
  await fixClock(context);
  await open(page, baseURL);
}

const rate = async (page: Page) => {
  await box(page, 'Food').fill('Banana');
  await group(page, 'How much did baby like it?').getByRole('button', { name: '3' }).click();
  await group(page, 'How much did baby eat?').getByRole('button', { name: '3' }).click();
  await burstOver(page); // the next tap is usually Save
};

/** Every form with the location picker: made valid, so only the typed place can refuse it. */
const FORMS: Array<{ name: string; hash: string; button: string; fill?(page: Page): Promise<unknown>; seed?(page: Page): Promise<unknown> }> = [
  { name: 'diaper', hash: '#/log/diaper', button: 'Wet' },
  { name: 'breast feed', hash: '#/log/feed', button: 'Left' },
  { name: 'sleep', hash: '#/log/sleep', button: 'Nap' },
  { name: 'bottle', hash: '#/log/feed/bottle', button: 'Save', fill: async (p) => { await box(p, 'Amount (oz)').fill('3'); await btn(p, 'Formula').click(); } },
  { name: 'past feed', hash: '#/log/feed/past', button: 'Save', fill: (p) => setTime(p, 'Time', '2027-01-15T21:00') },
  { name: 'past sleep', hash: '#/log/sleep/past', button: 'Save', fill: async (p) => { await setTime(p, 'Start', '2027-01-15T20:00'); await btn(p, 'Nap').click(); } },
  { name: 'solids', hash: '#/log/solids', button: 'Save', fill: rate },
  { name: 'medicine', hash: '#/log/medicine', button: 'Save dose given', fill: async (p) => { await btn(p, 'Tylenol').click(); await box(p, 'Dose').fill('1.5'); await btn(p, 'mL').click(); } },
  { name: 'temperature', hash: '#/log/temperature', button: 'Save reading taken', fill: (p) => box(p, 'Reading').fill('98.6') },
  { name: 'edit diaper', hash: `#/log/diaper/${ID_DIAPER}`, button: 'Save', seed: (p) => seedDiaper(p, { start: T - HOUR }) },
  { name: 'edit bottle', hash: `#/log/feed/${ID_BOTTLE}`, button: 'Save', seed: (p) => seedBottle(p, { start: T - HOUR }) },
  { name: 'edit solids', hash: `#/log/solids/${ID_SOLIDS}`, button: 'Save', seed: (p) => seedSolids(p, { start: T - HOUR }), fill: (p) => group(p, 'How much did baby like it?').getByRole('button', { name: '3' }).click() },
  { name: 'edit temperature', hash: `#/log/temperature/${stored(temperature(712)).id as string}`, button: 'Save reading taken', seed: (p) => putRaw(p, 'entries', stored(temperature(712, {}, { start: T - 5 * HOUR }))) },
];

async function typePlace(page: Page, name: string) {
  await openComment(page);
  await btn(page, '+ New').click();
  await box(page, 'New place').fill(name);
}

for (const [width, height] of [[390, 664], [375, 667], [320, 568]] as const) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } });
    for (const f of FORMS) {
      test(`F-16 F-19 ${f.name}: Save with a typed place and no Use is refused by the button, then Use saves`, async ({ page, context, baseURL }) => {
        await start(page, context, baseURL);
        await f.seed?.(page);
        await goTo(page, f.hash);
        await f.fill?.(page);
        await typePlace(page, 'Park');
        const before = await snapshot(page);
        await tapLow(page, f.button);
        await expectBy(page, f.button, PENDING);
        expect(await snapshot(page)).toBe(before);
        expect(await places(page)).toEqual([]);
        await expect(box(page, 'New place')).toHaveValue('Park');
        await btn(page, 'Use').click();
        await expect(line(page)).toBeHidden();
        await btn(page, f.button).click();
        await expect.poll(() => places(page)).toEqual(['Park']);
        expect((await allEntries(page)).some((e) => e.location.name === 'Park')).toBe(true);
      });
    }
  });
}

test.describe('the typed place', () => {
  for (const blank of ['', '   ']) {
    test(`F-16 a name of ${blank.length} spaces counts as empty: Save stores Home`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/diaper');
      await typePlace(page, blank);
      await btn(page, 'Wet').click();
      await expect.poll(async () => (await allEntries(page)).map((e) => e.location.name)).toEqual(['Home']);
      expect(await places(page)).toEqual([]);
    });
  }

  test('F-16 clearing the name clears the refusal, and Save then works', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await goTo(page, '#/log/diaper');
    await typePlace(page, 'Park');
    await btn(page, 'Wet').click();
    await expect(line(page)).toHaveText(PENDING);
    await box(page, 'New place').fill('');
    await expect(line(page)).toBeHidden();
    await btn(page, 'Wet').click();
    await expect.poll(async () => (await allEntries(page)).length).toBe(1);
  });

  test('F-16 the refusal is said even while an older field message is still on screen', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await goTo(page, '#/log/sleep/past');
    await btn(page, 'Save').click();
    await expect(line(page)).toHaveText('Set when the sleep started.');
    await typePlace(page, 'Park');
    await btn(page, 'Save').click();
    await expect(line(page)).toHaveText(PENDING);
  });

  for (const [name, hash] of [['edit', `#/log/diaper/${ID_DIAPER}`], ['past sleep', '#/log/sleep/past']] as const) {
    test(`N-01 ${name}: after a failed write, an unreadable time replaces the old Couldn't save line`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await seedDiaper(page, { start: T - HOUR });
      await goTo(page, hash);
      if (name === 'edit') await btn(page, 'Dirty').click();
      else {
        await setTime(page, 'Start', '2027-01-15T20:00');
        await btn(page, 'Nap').click();
      }
      await failNextEntryWrites(page);
      // A new entry is added, not put.
      await page.evaluate(() => {
        const add = IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add = function (this: IDBObjectStore, ...a: Parameters<IDBObjectStore['add']>) {
          if (this.name !== 'entries') return add.apply(this, a);
          IDBObjectStore.prototype.add = add;
          throw new DOMException('injected write failure', 'DataError');
        };
      });
      await btn(page, 'Save').click();
      await expect(line(page)).toHaveText(SAVE_FAILED);
      await group(page, name === 'edit' ? 'Time' : 'Start').locator('input[inputmode="numeric"]').fill('abc');
      await tapLow(page, 'Save');
      await expectBy(page, 'Save', 'Type a time like 7:45');
    });
  }
});

// "Stop it and start new" reads the form at its own tap, not at the tap that found the other timer. The seeds are raw
// writes, so the chooser does not know of the running timer.
const CHOOSERS = [
  { name: 'breast feed', hash: '#/log/feed', button: 'Left', old: ID_FEED, seed: (p: Page) => seedBreast(p, { start: T - HOUR }) },
  { name: 'sleep', hash: '#/log/sleep', button: 'Nap', old: ID_SLEEP, seed: (p: Page) => seedSleep(p, { start: T - HOUR }) },
] as const;

test.describe('Stop it and start new', () => {
  test.use({ viewport: { width: 390, height: 664 } });
  for (const c of CHOOSERS) {
    const conflict = async (page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined) => {
      await start(page, context, baseURL);
      await goTo(page, c.hash);
      await expect(btn(page, c.button)).toBeVisible();
      await writeUnseen(page, () => c.seed(page));
      await btn(page, c.button).click();
      // It takes a press once it has been on screen long enough to read (#137); the taps below may be raw ones.
      await expect(btn(page, 'Stop it and start new')).toBeEnabled();
    };
    const added = async (page: Page) => (await allEntries(page)).find((e) => e.id !== c.old)!;

    test(`F-04 F-16 ${c.name}: refused for a typed place, then Use starts the new timer at that place`, async ({ page, context, baseURL }) => {
      await conflict(page, context, baseURL);
      await typePlace(page, 'Park');
      await btn(page, 'Stop it and start new').click();
      await expect(line(page)).toHaveText(PENDING);
      expect(await allEntries(page)).toHaveLength(1);
      expect(await entryOf(page, c.old)).toMatchObject({ running: 1 });
      await btn(page, 'Use').click();
      await btn(page, 'Stop it and start new').click();
      await expect.poll(async () => (await allEntries(page)).length).toBe(2);
      expect(await added(page)).toMatchObject({ running: 1, location: { name: 'Park' } });
      expect(await entryOf(page, c.old)).toMatchObject({ running: 0, end: T });
      expect(await places(page)).toEqual(['Park']);
    });

    test(`F-04 F-06 F-08 ${c.name}: the time and comment as changed after the conflict are used`, async ({ page, context, baseURL }) => {
      await conflict(page, context, baseURL);
      await group(page, 'Time').getByRole('button', { name: CHIP_15 }).click();
      await openComment(page);
      await commentBox(page).fill('after the conflict');
      await btn(page, 'Stop it and start new').click();
      await expect.poll(async () => (await allEntries(page)).length).toBe(2);
      expect(await added(page)).toMatchObject({ running: 1, start: T - 15 * MIN, comment: 'after the conflict' });
    });

    test(`F-04 ${c.name}: the old one is stopped but the new start fails: a second tap starts the new one`, async ({ page, context, baseURL }) => {
      await conflict(page, context, baseURL);
      // A new entry is added, not put: the stop goes through and only the new start fails.
      await page.evaluate(() => {
        const add = IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add = function (this: IDBObjectStore, ...a: Parameters<IDBObjectStore['add']>) {
          if (this.name !== 'entries') return add.apply(this, a);
          IDBObjectStore.prototype.add = add;
          throw new DOMException('injected write failure', 'DataError');
        };
      });
      await btn(page, 'Stop it and start new').click();
      await expect(line(page)).toHaveText(SAVE_FAILED);
      expect(await entryOf(page, c.old)).toMatchObject({ running: 0, end: T });
      await btn(page, 'Stop it and start new').click();
      await expect.poll(async () => (await allEntries(page)).length).toBe(2);
      expect(await added(page)).toMatchObject({ running: 1 });
      expect(await entryOf(page, c.old)).toMatchObject({ running: 0, end: T, localSeq: 2 });
    });

    test(`F-04 F-06 ${c.name}: a time made refusable after the conflict stops nothing and starts nothing`, async ({ page, context, baseURL }) => {
      await conflict(page, context, baseURL);
      await setTime(page, 'Time', '2027-01-15T23:30');
      await tapLow(page, 'Stop it and start new');
      await expect(line(page)).toHaveText('That time is in the future.');
      expect(await allEntries(page)).toHaveLength(1);
      expect(await entryOf(page, c.old)).toMatchObject({ running: 1, localSeq: 1 });
      await group(page, 'Time').getByRole('button', { name: CHIP_30 }).click();
      await btn(page, 'Stop it and start new').click();
      await expect.poll(async () => (await allEntries(page)).length).toBe(2);
      expect(await added(page)).toMatchObject({ start: T - 30 * MIN });
    });
  }
});

// #137: another tab stopped the timer this screen showed and started a new one. The new one is shown, and nothing is
// stopped until the parent taps again.
test.describe('Stop it and start new, after another tab replaced the timer', () => {
  test.use({ viewport: { width: 390, height: 664 } });
  const NEW_ID = '99999999-9999-4999-8999-999999999999';
  const NEW_START = T - 10 * MIN;
  for (const c of CHOOSERS) {
    const kind = c.name === 'sleep' ? 'sleep' : 'feed';
    const replaced = (): Change[] => [
      {
        from: c.old,
        set: { running: 0, end: T - 20 * MIN, endZone: NY },
        details: kind === 'feed' ? { segments: [{ side: 'left', start: T - HOUR, startZone: NY, end: T - 20 * MIN, endZone: NY }] } : {},
      },
      {
        from: c.old,
        set: { id: NEW_ID, start: NEW_START },
        details: kind === 'feed' ? { segments: [{ side: 'left', start: NEW_START, startZone: NY, end: null, endZone: null }] } : {},
      },
    ];
    /** Page A shows the conflict with the old timer, and holds a time and a comment. */
    const conflict = async (page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined) => {
      await start(page, context, baseURL);
      await goTo(page, c.hash);
      await expect(btn(page, c.button)).toBeVisible();
      await writeUnseen(page, () => c.seed(page));
      await btn(page, c.button).click();
      await expect(page.getByText(`A ${kind} is already running since 9:00 PM.`)).toBeVisible();
      await group(page, 'Time').getByRole('button', { name: CHIP_15 }).click();
      await openComment(page);
      await commentBox(page).fill('kept');
    };
    const shown = async (page: Page) => {
      await expect(page.getByText(`A different ${kind} is already running since 9:50 PM.`)).toBeVisible();
      expect(await allEntries(page)).toHaveLength(2);
      expect(await entryOf(page, NEW_ID)).toMatchObject({ running: 1, start: NEW_START, localSeq: 1 });
      await expect(line(page)).toBeHidden();
      await expect(commentBox(page)).toHaveValue('kept');
    };
    const onlyNewRuns = async (page: Page) => {
      await expect.poll(async () => (await allEntries(page)).length).toBe(3);
      const run = (await allEntries(page)).filter((e) => e.running === 1);
      expect(run).toHaveLength(1);
      expect(run[0]).toMatchObject({ start: T - 15 * MIN, comment: 'kept' });
      expect(await entryOf(page, NEW_ID)).toMatchObject({ running: 0, end: T });
      expect(await entryOf(page, c.old)).toMatchObject({ end: T - 20 * MIN });
    };

    test(`F-04 ${c.name}: the other tab's slow write lands after the tap: the new timer is shown, not stopped; a second tap replaces it`, async ({ page, context, baseURL }) => {
      await conflict(page, context, baseURL);
      const other = await context.newPage();
      await open(other, baseURL);
      const slow = await otherTab(other, replaced());
      await btn(page, 'Stop it and start new').click();
      await slow.release();
      await shown(page);
      await btn(page, 'Stop it and start new').click();
      await onlyNewRuns(page);
    });

    test(`F-04 ${c.name}: Open it opens the timer that was shown last`, async ({ page, context, baseURL }) => {
      await conflict(page, context, baseURL);
      const other = await context.newPage();
      await open(other, baseURL);
      await (await otherTab(other, replaced())).release();
      await btn(page, 'Stop it and start new').click();
      await shown(page);
      await btn(page, 'Open it').click();
      // The form holds a comment, so leaving asks first.
      await expect(btn(page, 'Discard')).toBeVisible();
      // Discard can come up where Open it was, and at once there it is a double tap, ignored (ADR 0050, #190). The page's
      // clock is moved past the burst; no time is waited.
      await page.clock.runFor(BURST_WAIT_MS);
      await btn(page, 'Discard').click();
      await expect(page).toHaveURL(new RegExp(`#/log/${kind}/${NEW_ID}$`));
    });

    test(`F-04 ${c.name}: the new timer appears between the stop and the start: it is shown, not stopped`, async ({ page, context, baseURL }) => {
      await conflict(page, context, baseURL);
      // As the stop is written, a transaction is queued behind it and ahead of the start: the other tab's new timer.
      await page.evaluate(
        async ([db, old, id, begin, breast]) => {
          const dbh = await new Promise<IDBDatabase>((resolve) => {
            const r = indexedDB.open(db);
            r.onsuccess = () => resolve(r.result);
          });
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: Parameters<IDBObjectStore['put']>) {
            const stopped = a[0] as Record<string, unknown>;
            if (this.name !== 'entries' || stopped.id !== old) return put.apply(this, a);
            IDBObjectStore.prototype.put = put;
            const next: Record<string, unknown> = { ...stopped, id, start: begin, end: null, endZone: null, running: 1, localSeq: 1 };
            if (breast) next.details = { method: 'breast', segments: [{ side: 'left', start: begin, startZone: 'America/New_York', end: null, endZone: null }] };
            dbh.transaction('entries', 'readwrite').objectStore('entries').add(next);
            return put.apply(this, a);
          };
        },
        [STORE_DB, c.old, NEW_ID, NEW_START, kind === 'feed'] as const,
      );
      await btn(page, 'Stop it and start new').click();
      await expect(page.getByText(`A different ${kind} is already running since 9:50 PM.`)).toBeVisible();
      expect(await allEntries(page)).toHaveLength(2);
      expect(await entryOf(page, NEW_ID)).toMatchObject({ running: 1, localSeq: 1 });
      await btn(page, 'Stop it and start new').click();
      await expect.poll(async () => (await allEntries(page)).length).toBe(3);
      expect((await allEntries(page)).filter((e) => e.running === 1)).toHaveLength(1);
    });
  }
});
