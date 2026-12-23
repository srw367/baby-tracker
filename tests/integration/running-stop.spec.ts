// #128: on a running timer a tap on Stop (or another button that saves) is never lost, and every refusal is said by the
// button that was tapped. #129: a typed place never blocks Stop. Synthetic data only.
import { expect, test, type Page } from '@playwright/test';
import {
  HOUR, ID_FEED, ID_SLEEP, MIN, SAVE_FAILED, T,
  allEntries, btn, entryOf, failNextEntryWrites, fixClock, getAll, goTo, group, main, open, openComment, seedBreast, seedSleep, setTime,
  settleBox, sleepDetails, toast,
} from './support';
import { expectBy, expectDirectlyAbove, line, press, tapLow } from './by-button';

test.use({ timezoneId: 'America/New_York' });

const FUTURE = 'That time is in the future.';
const FUTURE_AT = '2027-01-15T23:30'; // the fixed clock is 10:00 PM on 15 Jan in New York
const UNREADABLE = 'Type a time like 7:45';
const BEFORE_START = 'The end is before the start.';

const TIMERS = [
  { name: 'sleep', id: ID_SLEEP, hash: `#/log/sleep/${ID_SLEEP}`, stop: 'Stop and save', seed: (p: Page, start = T - 2 * HOUR) => seedSleep(p, { start, type: 'nap' }) },
  { name: 'breast feed', id: ID_FEED, hash: `#/log/feed/${ID_FEED}`, stop: 'Stop', seed: (p: Page, start = T - 2 * HOUR) => seedBreast(p, { start }) },
] as const;

const PRESSES = (['mouse', 'touch'] as const).flatMap((how) => (['top', 'centre', 'bottom'] as const).map((where) => [where, how] as const));

async function start(page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined) {
  await fixClock(context);
  await open(page, baseURL);
}

async function running(page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined, t: (typeof TIMERS)[number], since?: number) {
  await start(page, context, baseURL);
  await t.seed(page, since);
  await goTo(page, t.hash);
  await expect(btn(page, t.stop)).toBeVisible();
}

/** The timer is still running and nothing was written to it. */
const untouched = async (page: Page, id: string) => expect(await entryOf(page, id)).toMatchObject({ running: 1, end: null, localSeq: 1 });

const endedBox = (page: Page) => group(page, 'Ended').locator('input[inputmode="numeric"]');

test.describe('type, then tap Stop at once', () => {
  test.use({ viewport: { width: 390, height: 664 } });
  for (const t of TIMERS) {
    for (const [where, how] of PRESSES) {
      test(`F-04 ${t.name}: a corrected Ended time, then a ${how} press at the ${where} of Stop, stops once`, async ({ page, context, baseURL }) => {
        await running(page, context, baseURL, t);
        await setTime(page, 'Ended', '2027-01-15T19:00');
        await tapLow(page, t.stop);
        await expect(group(page, 'Ended').getByRole('alert')).toHaveText(BEFORE_START);
        await endedBox(page).fill('9:00');
        await expect(endedBox(page)).toBeFocused();
        await press(page, t.stop, where, how);
        await expect.poll(async () => (await entryOf(page, t.id)).running).toBe(0);
        expect(await entryOf(page, t.id)).toMatchObject({ end: T - HOUR, localSeq: 2 });
      });
    }
  }
  for (const [where, how] of PRESSES) {
    test(`F-04 F-17 sleep: a corrected time to put down, then a ${how} press at the ${where} of Stop, saves it and stops`, async ({ page, context, baseURL }) => {
      await running(page, context, baseURL, TIMERS[0]);
      await settleBox(page).fill('999');
      await settleBox(page).fill('12');
      await expect(settleBox(page)).toBeFocused();
      await press(page, 'Stop and save', where, how);
      await expect.poll(async () => (await entryOf(page, ID_SLEEP)).running).toBe(0);
      const e = await entryOf(page, ID_SLEEP);
      expect(e.end).toBe(T);
      expect(sleepDetails(e).settleMinutes).toBe(12);
    });
  }
  for (const how of ['mouse', 'touch'] as const) {
    test(`F-04 breast feed: a ${how} press on Switch straight from a corrected Ended time switches once`, async ({ page, context, baseURL }) => {
      await running(page, context, baseURL, TIMERS[1]);
      await setTime(page, 'Ended', '2027-01-15T19:00');
      await tapLow(page, 'Stop');
      await expect(group(page, 'Ended').getByRole('alert')).toHaveText(BEFORE_START);
      await endedBox(page).fill('9:00');
      await press(page, 'Switch to Right', 'bottom', how);
      await expect.poll(async () => (await entryOf(page, ID_FEED)).localSeq).toBe(2);
      expect(await entryOf(page, ID_FEED)).toMatchObject({ running: 1, details: { segments: [{ side: 'left' }, { side: 'right' }] } });
    });
  }
});

for (const [width, height] of [[390, 664], [375, 667], [320, 568]] as const) {
  test.describe(`running ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const t of TIMERS) {
      test(`F-04 N-01 ${t.name}: a failed Stop says Couldn't save by Stop, and the timer runs on`, async ({ page, context, baseURL }) => {
        await running(page, context, baseURL, t);
        await openComment(page);
        await failNextEntryWrites(page);
        await tapLow(page, t.stop);
        await expectBy(page, t.stop, SAVE_FAILED);
        await untouched(page, t.id);
      });

      test(`F-04 N-01 ${t.name}: an unreadable, early or future Ended time is said by Stop, and nothing changes`, async ({ page, context, baseURL }) => {
        await running(page, context, baseURL, t);
        await endedBox(page).fill('abc');
        await tapLow(page, t.stop);
        await expectBy(page, t.stop, UNREADABLE);
        await expect(endedBox(page)).toBeFocused();
        await setTime(page, 'Ended', '2027-01-15T19:00');
        await tapLow(page, t.stop);
        await expectBy(page, t.stop, BEFORE_START);
        await setTime(page, 'Ended', FUTURE_AT);
        await tapLow(page, t.stop);
        await expectBy(page, t.stop, FUTURE);
        await untouched(page, t.id);
      });

      test(`F-04 N-01 ${t.name} over 24 h: Stop says why, not the standing warning`, async ({ page, context, baseURL }) => {
        await running(page, context, baseURL, t, T - 25 * HOUR);
        await tapLow(page, t.stop);
        await expectBy(page, t.stop, "That's over 24 hours. Check the start and end.");
        await untouched(page, t.id);
      });

      test(`F-07 N-01 ${t.name}: a failed Delete is said by Delete`, async ({ page, context, baseURL }) => {
        await running(page, context, baseURL, t);
        await btn(page, 'Delete').click();
        await failNextEntryWrites(page);
        await btn(page, 'Delete').click();
        await expectBy(page, 'Delete', SAVE_FAILED);
        await untouched(page, t.id);
      });
    }

    test("F-02 N-01 sleep: a failed type tap says Couldn't save by the types", async ({ page, context, baseURL }) => {
      await running(page, context, baseURL, TIMERS[0]);
      await failNextEntryWrites(page);
      await tapLow(page, 'Night');
      await expectBy(page, 'Night', SAVE_FAILED);
      await untouched(page, ID_SLEEP);
    });

    test("F-01 N-01 breast feed: a failed Switch says Couldn't save by Switch", async ({ page, context, baseURL }) => {
      await running(page, context, baseURL, TIMERS[1]);
      await failNextEntryWrites(page);
      await tapLow(page, 'Switch to Right');
      await expectBy(page, 'Switch to Right', SAVE_FAILED);
      await untouched(page, ID_FEED);
    });

    for (const [name, t, hash] of [
      ['Home', TIMERS[0], '#/'],
      ['Home', TIMERS[1], '#/'],
      ['Sleep screen', TIMERS[0], '#/log/sleep'],
      ['Feed screen', TIMERS[1], '#/log/feed'],
    ] as const) {
      test(`F-04 N-01 ${name} ${t.name} card: a failed Stop is said by the card's Stop, and the timer runs on`, async ({ page, context, baseURL }) => {
        await start(page, context, baseURL);
        await t.seed(page);
        await open(page, baseURL, hash);
        const card = page.locator('.timer-card');
        const stop = card.getByRole('button', { name: 'Stop', exact: true });
        await failNextEntryWrites(page);
        await stop.tap();
        await expectDirectlyAbove(page, card.getByRole('alert'), stop, "Couldn't stop. Try again.");
        await untouched(page, t.id);
      });
    }

    test("F-01 N-01 breast feed card: a failed Switch is said by the card's buttons", async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await seedBreast(page, { start: T - 2 * HOUR });
      await open(page, baseURL);
      const card = page.locator('.timer-card');
      const sw = card.getByRole('button', { name: 'Switch to Right' });
      await failNextEntryWrites(page);
      await sw.tap();
      await expectDirectlyAbove(page, card.getByRole('alert'), sw, "Couldn't switch sides. Try again.");
      await untouched(page, ID_FEED);
    });
  });
}

for (const t of TIMERS) {
  test(`F-04 F-16 ${t.name}: a place typed without Use never blocks Stop, is not created, and the message says so`, async ({ page, context, baseURL }) => {
    await running(page, context, baseURL, t);
    await openComment(page);
    await btn(page, '+ New').click();
    await main(page).getByRole('textbox', { name: 'New place' }).fill('Park');
    await btn(page, t.stop).tap();
    await expect(toast(page)).toContainText('New place not added (Use was not tapped).');
    expect(await entryOf(page, t.id)).toMatchObject({ running: 0, end: T, location: { placeId: 'home', name: 'Home' } });
    expect((await getAll<{ name: string }>(page, 'places')).filter((p) => p.name === 'Park')).toEqual([]);
    expect(await allEntries(page)).toHaveLength(1);
  });
}
