// #128: on a running timer a tap on Stop (or another button that saves) is never lost, and every refusal is said by the
// button that was tapped. #129: a typed place never blocks Stop. Synthetic data only.
import { expect, test, type Page } from '@playwright/test';
import {
  CHIP_15, HOUR, ID_FEED, ID_SLEEP, MIN, SAVE_FAILED, T,
  allEntries, btn, commentBox, entryOf, failNextEntryWrites, fixClock, getAll, goTo, group, main, open, openComment, seedBreast, seedSleep, segsOf, setNow, setTime,
  settleBox, sleepDetails, toast,
} from './support';
import { expectBy, expectDirectlyAbove, line, press, tapLow } from './by-button';
import { otherTab } from './other-tab-support';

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
const startedBox = (page: Page) => group(page, 'Started').locator('input[inputmode="numeric"]');

/** Taps the box and types over what it holds, with the keyboard; the box keeps the focus. */
async function typeOver(page: Page, box: import('@playwright/test').Locator, text: string) {
  await box.tap();
  await page.keyboard.press('Control+a');
  if (text === '') await page.keyboard.press('Backspace');
  else await page.keyboard.type(text);
  await expect(box).toBeFocused();
}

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
  // Switch sits under the Started line and above Ended: only the Started line can move it on blur. (The time to put down is
  // below Stop, so its blur cannot move a button: no press test for it.)
  for (const how of ['mouse', 'touch'] as const) {
    test(`F-04 breast feed: a ${how} press at the bottom of Switch, as a Started message goes, switches once`, async ({ page, context, baseURL }) => {
      await running(page, context, baseURL, TIMERS[1]);
      await btn(page, 'Change').click();
      await setTime(page, 'Started', FUTURE_AT);
      await expect(group(page, 'Started').getByRole('alert')).toHaveText(FUTURE);
      await typeOver(page, startedBox(page), '8:30');
      await press(page, 'Switch to Right', 'bottom', how);
      await expect.poll(async () => segsOf(await entryOf(page, ID_FEED)).length).toBe(2);
      expect(await entryOf(page, ID_FEED)).toMatchObject({ running: 1, start: T - 90 * MIN, details: { segments: [{ side: 'left' }, { side: 'right' }] } });
    });
    test(`F-04 breast feed: a ${how} press at the top of Switch, as a Started message appears, switches once`, async ({ page, context, baseURL }) => {
      await running(page, context, baseURL, TIMERS[1]);
      await btn(page, 'Change').click();
      await typeOver(page, startedBox(page), 'abc');
      await press(page, 'Switch to Right', 'top', how);
      await expect.poll(async () => segsOf(await entryOf(page, ID_FEED)).length).toBe(2);
      await expect(group(page, 'Started').getByRole('alert')).toHaveText(UNREADABLE);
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

// Stop never stores something other than what the parent typed: an unreadable or unstored Started time, or an invalid
// time to put down, refuses it until corrected or cleared (the rule an unreadable Ended time already has).
const SETTLE_BAD = 'Enter whole minutes, 0 to 240.';
const stopped = async (page: Page, id: string) => {
  await expect.poll(async () => (await entryOf(page, id)).running).toBe(0);
  return entryOf(page, id);
};

test.describe('Stop refused over the Started time or the time to put down', () => {
  test.use({ viewport: { width: 390, height: 664 } });

  for (const t of TIMERS) {
    const change = async (page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined) => {
      await running(page, context, baseURL, t);
      await btn(page, 'Change').click();
    };
    /** Stop is refused by the button and the entry is as it was. */
    const refused = async (page: Page, text: string, start = T - 2 * HOUR, localSeq = 1) => {
      await tapLow(page, t.stop);
      await expectBy(page, t.stop, text);
      await expect(group(page, 'Started').getByRole('alert')).toHaveText(text);
      expect(await entryOf(page, t.id)).toMatchObject({ running: 1, end: null, start, localSeq });
    };

    test(`F-04 F-02 ${t.name}: an unreadable Started time refuses Stop, again and again; corrected, Stop saves it`, async ({ page, context, baseURL }) => {
      await change(page, context, baseURL);
      await typeOver(page, startedBox(page), 'abc');
      await refused(page, UNREADABLE);
      await expect(startedBox(page)).toBeFocused();
      await refused(page, UNREADABLE);
      await typeOver(page, startedBox(page), '7:00');
      await btn(page, t.stop).tap();
      expect(await stopped(page, t.id)).toMatchObject({ start: T - 3 * HOUR, end: T });
    });

    test(`F-04 F-02 ${t.name}: an emptied Started box refuses Stop; closing Change, Stop keeps the stored start`, async ({ page, context, baseURL }) => {
      await change(page, context, baseURL);
      await typeOver(page, startedBox(page), '9:00');
      await typeOver(page, startedBox(page), '');
      await refused(page, UNREADABLE);
      await refused(page, UNREADABLE);
      await btn(page, 'Change').click();
      await btn(page, t.stop).tap();
      expect(await stopped(page, t.id)).toMatchObject({ start: T - 2 * HOUR, end: T });
    });

    test(`F-04 F-02 ${t.name}: closing Change drops an unreadable Started time: Stop keeps the stored start`, async ({ page, context, baseURL }) => {
      await change(page, context, baseURL);
      await typeOver(page, startedBox(page), 'abc');
      await refused(page, UNREADABLE);
      await btn(page, 'Change').click();
      await btn(page, t.stop).tap();
      expect(await stopped(page, t.id)).toMatchObject({ start: T - 2 * HOUR, end: T });
    });

    test(`F-04 F-02 ${t.name}: a future Started time refuses Stop; corrected, Stop saves`, async ({ page, context, baseURL }) => {
      await change(page, context, baseURL);
      await setTime(page, 'Started', FUTURE_AT);
      // The day is stored, then "11:30" as 11:30 AM (tapping PM leaves the box first); the PM choice is then refused.
      await refused(page, FUTURE, T - 10.5 * HOUR, 3);
      await group(page, 'Started').getByRole('button', { name: CHIP_15 }).click();
      await btn(page, t.stop).tap();
      expect(await stopped(page, t.id)).toMatchObject({ start: T - 15 * MIN, end: T });
    });

    test(`F-04 F-02 ${t.name}: a Started time that failed to store refuses Stop until the same time is typed again and stored`, async ({ page, context, baseURL }) => {
      await change(page, context, baseURL);
      await failNextEntryWrites(page);
      await typeOver(page, startedBox(page), '7:00');
      await page.keyboard.press('Enter');
      await expect(line(page)).toHaveText(SAVE_FAILED);
      await refused(page, SAVE_FAILED);
      await refused(page, SAVE_FAILED);
      await typeOver(page, startedBox(page), '7:00');
      await page.keyboard.press('Enter');
      await expect.poll(async () => (await entryOf(page, t.id)).start).toBe(T - 3 * HOUR);
      await expect(line(page)).toBeHidden();
      await btn(page, t.stop).tap();
      expect(await stopped(page, t.id)).toMatchObject({ start: T - 3 * HOUR, end: T });
    });

    test(`F-04 F-02 ${t.name}: Stop tapped while a Started write that fails is still running is refused`, async ({ page, context, baseURL }) => {
      await change(page, context, baseURL);
      await failNextEntryWrites(page);
      await typeOver(page, startedBox(page), '7:00');
      await refused(page, SAVE_FAILED);
      await btn(page, 'Change').click(); // dropped: the stored start stands
      await btn(page, t.stop).tap();
      expect(await stopped(page, t.id)).toMatchObject({ start: T - 2 * HOUR, end: T });
    });

    test(`F-04 ${t.name}: Stop tapped straight from a typed Started time waits for it and saves both`, async ({ page, context, baseURL }) => {
      await change(page, context, baseURL);
      await typeOver(page, startedBox(page), '7:00');
      await btn(page, t.stop).tap();
      expect(await stopped(page, t.id)).toMatchObject({ start: T - 3 * HOUR, end: T, localSeq: 3 });
    });

    test(`F-04 F-07 ${t.name}: an Undo of the start that failed to store refuses Stop`, async ({ page, context, baseURL }) => {
      await change(page, context, baseURL);
      await group(page, 'Started').getByRole('button', { name: CHIP_15 }).click();
      await expect.poll(async () => (await entryOf(page, t.id)).start).toBe(T - 15 * MIN);
      await failNextEntryWrites(page);
      await btn(page, 'Undo').click();
      await expect(line(page)).toHaveText(SAVE_FAILED);
      await refused(page, SAVE_FAILED, T - 15 * MIN, 2);
      await btn(page, 'Undo').click();
      await expect.poll(async () => (await entryOf(page, t.id)).start).toBe(T - 2 * HOUR);
      await btn(page, t.stop).tap();
      expect(await stopped(page, t.id)).toMatchObject({ start: T - 2 * HOUR, end: T });
    });

    test(`F-04 ${t.name}: an emptied Ended box refuses Stop; after Now, Stop ends now`, async ({ page, context, baseURL }) => {
      await running(page, context, baseURL, t);
      await typeOver(page, endedBox(page), '9:00');
      await typeOver(page, endedBox(page), '');
      for (let i = 0; i < 2; i++) {
        await tapLow(page, t.stop);
        await expectBy(page, t.stop, UNREADABLE);
        await untouched(page, t.id);
      }
      await group(page, 'Ended').getByRole('button', { name: /^Now/ }).click();
      await btn(page, t.stop).tap();
      expect(await stopped(page, t.id)).toMatchObject({ end: T });
    });
  }

  const settle = async (page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined, text: string) => {
    await running(page, context, baseURL, TIMERS[0]);
    await typeOver(page, settleBox(page), text);
  };

  test('F-04 F-17 sleep: an invalid time to put down refuses Stop, again and again; corrected, Stop saves it', async ({ page, context, baseURL }) => {
    await settle(page, context, baseURL, '999');
    for (let i = 0; i < 2; i++) {
      await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
      await tapLow(page, 'Stop and save');
      await expectBy(page, 'Stop and save', SETTLE_BAD);
      await expect(settleBox(page)).toBeFocused();
      await untouched(page, ID_SLEEP);
    }
    await typeOver(page, settleBox(page), '12');
    await btn(page, 'Stop and save').tap();
    const e = await stopped(page, ID_SLEEP);
    expect(e.end).toBe(T);
    expect(sleepDetails(e).settleMinutes).toBe(12);
  });

  test('F-04 F-17 sleep: a cleared time to put down no longer refuses Stop', async ({ page, context, baseURL }) => {
    await settle(page, context, baseURL, '999');
    await tapLow(page, 'Stop and save');
    await expectBy(page, 'Stop and save', SETTLE_BAD);
    await typeOver(page, settleBox(page), '');
    await btn(page, 'Stop and save').tap();
    expect(sleepDetails(await stopped(page, ID_SLEEP)).settleMinutes).toBeNull();
  });

  test('F-04 F-17 sleep: Stop tapped straight from a typed time to put down saves it', async ({ page, context, baseURL }) => {
    await settle(page, context, baseURL, '12');
    await btn(page, 'Stop and save').tap();
    expect(sleepDetails(await stopped(page, ID_SLEEP)).settleMinutes).toBe(12);
  });
});

// #132: Stop checks the end against the stored start, takes the end at the tap, and locks the Ended box while it works.
/** Holds every write to `entries` until the page's release() is called (as in save-in-flight.spec.ts). */
const holdEntries = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const r = indexedDB.open('baby-tracker');
        r.onsuccess = () => {
          const w = window as unknown as { release: () => void };
          const st = r.result.transaction('entries', 'readwrite').objectStore('entries');
          let held = true;
          w.release = () => (held = false);
          const spin = () => {
            st.get('none').onsuccess = () => {
              resolve();
              if (held) spin();
              else r.result.close();
            };
          };
          spin();
        };
      }),
  );
const release = (page: Page) => page.evaluate(() => (window as unknown as { release: () => void }).release());

for (const t of TIMERS) {
  test(`F-04 ${t.name}: Started moved before the Ended time, then Stop at once, stops the first time`, async ({ page, context, baseURL }) => {
    await running(page, context, baseURL, t);
    await setTime(page, 'Ended', '2027-01-15T19:30');
    await btn(page, 'Change').click();
    await typeOver(page, startedBox(page), '7:00');
    await btn(page, t.stop).tap(); // at once: nothing waits for the new start to be written
    await expect.poll(async () => (await entryOf(page, t.id)).running).toBe(0);
    expect(await entryOf(page, t.id)).toMatchObject({ start: T - 3 * HOUR, end: T - 150 * MIN });
  });

  test(`F-04 ${t.name}: while Stop waits for a slow write the Ended box is locked, and the end is the time of the tap`, async ({ page, context, baseURL }) => {
    await running(page, context, baseURL, t);
    await holdEntries(page);
    await btn(page, t.stop).tap();
    await expect(endedBox(page)).toBeDisabled();
    for (const name of ['Yesterday', 'AM', CHIP_15]) await expect(group(page, 'Ended').getByRole('button', { name, exact: true })).toBeDisabled();
    await setNow(context, T + 5 * MIN);
    await release(page);
    await expect.poll(async () => (await entryOf(page, t.id)).running).toBe(0);
    expect(await entryOf(page, t.id)).toMatchObject({ end: T });
  });

  test(`F-04 ${t.name}: after a refused Stop the Ended box can be typed in again`, async ({ page, context, baseURL }) => {
    await running(page, context, baseURL, t);
    await setTime(page, 'Ended', '2027-01-15T19:00');
    await tapLow(page, t.stop);
    await expect(group(page, 'Ended').getByRole('alert')).toHaveText(BEFORE_START);
    await expect(endedBox(page)).toBeEnabled();
    await expect(group(page, 'Ended').getByRole('button', { name: CHIP_15, exact: true })).toBeEnabled();
  });
}

// #137: a Switch is stamped at its tap, as Stop is. The typed comment is saved first and is slow
// (otherTab([]) holds it), so the Switch waits in the queue behind it.
test.describe('Switch during a slow write', () => {
  const START = T - HOUR;
  const feed = async (page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined) => {
    await running(page, context, baseURL, TIMERS[1], START);
  };
  /** A comment write that does not finish until release(): the tap on the next button queues it. */
  const slowWrite = async (page: Page) => {
    await openComment(page);
    const slow = await otherTab(page, []);
    await commentBox(page).fill('slow');
    return slow;
  };
  /** The sides in order: each ends no earlier than it starts, and the next starts where it ended (none left after a stop). */
  const sides = async (page: Page) => {
    const e = await entryOf(page, ID_FEED);
    const segs = segsOf(e);
    for (const [i, s] of segs.entries()) {
      if (s.end !== null) expect(s.end).toBeGreaterThanOrEqual(s.start);
      if (i > 0) expect(s.start).toBe(segs[i - 1]!.end);
    }
    return segs.map((s) => [s.side, s.start, s.end]);
  };

  test('F-04 breast feed: Switch then Stop at once stops the first time, with the side times of the two taps', async ({ page, context, baseURL }) => {
    await feed(page, context, baseURL);
    const slow = await slowWrite(page);
    await btn(page, 'Switch to Right').click();
    await setNow(context, T + MIN);
    await btn(page, 'Stop').click();
    await setNow(context, T + 2 * MIN);
    await slow.release();
    await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
    expect(await sides(page)).toEqual([['left', START, T], ['right', T, T + MIN]]);
    expect(await entryOf(page, ID_FEED)).toMatchObject({ end: T + MIN });
  });

  test('F-04 breast feed: a second quick tap on Switch switches once, and the next one is stamped at its own tap', async ({ page, context, baseURL }) => {
    await feed(page, context, baseURL);
    const slow = await slowWrite(page);
    await btn(page, 'Switch to Right').click();
    await setNow(context, T + MIN);
    await btn(page, 'Switch to Right').click({ force: true }); // disabled while the first is being written
    await slow.release();
    await expect(btn(page, 'Switch to Left')).toBeEnabled();
    expect(await sides(page)).toEqual([['left', START, T], ['right', T, null]]);
    await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
    await btn(page, 'Switch to Left').click();
    await expect.poll(async () => segsOf(await entryOf(page, ID_FEED)).length).toBe(3);
    expect(await sides(page)).toEqual([['left', START, T], ['right', T, T + MIN], ['left', T + MIN, null]]);
  });

  test('F-04 breast feed: Switch then Started moved past that tap is refused; an earlier Started keeps the switch time', async ({ page, context, baseURL }) => {
    await feed(page, context, baseURL);
    await btn(page, 'Change').click();
    const slow = await slowWrite(page);
    await btn(page, 'Switch to Right').click();
    await setNow(context, T + 2 * MIN);
    await setTime(page, 'Started', '2027-01-15T22:01');
    await slow.release();
    await expect(group(page, 'Started').getByRole('alert')).toHaveText('The start must be before the first side switch.');
    expect(await sides(page)).toEqual([['left', START, T], ['right', T, null]]);
    await setTime(page, 'Started', '2027-01-15T20:45');
    await expect.poll(async () => (await entryOf(page, ID_FEED)).start).toBe(T - 75 * MIN);
    expect(await sides(page)).toEqual([['left', T - 75 * MIN, T], ['right', T, null]]);
  });

  test('F-04 breast feed: Switch then an Ended time before that tap is refused at Stop; Now then stops', async ({ page, context, baseURL }) => {
    await feed(page, context, baseURL);
    const slow = await slowWrite(page);
    await btn(page, 'Switch to Right').click();
    await setNow(context, T + MIN);
    await setTime(page, 'Ended', '2027-01-15T21:30');
    await btn(page, 'Stop').click();
    await slow.release();
    await expect(group(page, 'Ended').getByRole('alert')).toHaveText(BEFORE_START);
    expect(await sides(page)).toEqual([['left', START, T], ['right', T, null]]);
    await group(page, 'Ended').getByRole('button', { name: 'Now' }).click();
    await btn(page, 'Stop').click();
    await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
    expect(await sides(page)).toEqual([['left', START, T], ['right', T, T + MIN]]);
  });

  /** Another tab's switches, `at` each instant, land between the tap on "Switch to Right" and its write. */
  const otherSwitched = async (page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined, ...at: number[]) => {
    await feed(page, context, baseURL);
    const other = await context.newPage();
    await open(other, baseURL);
    await openComment(page);
    const zone = 'America/New_York';
    const starts = [START, ...at];
    const segments = starts.map((start, i) => {
      const end = starts[i + 1] ?? null;
      return { side: i % 2 ? 'right' : 'left', start, startZone: zone, end, endZone: end === null ? null : zone };
    });
    const slow = await otherTab(other, [{ from: ID_FEED, details: { segments } }]);
    await commentBox(page).fill('slow');
    await btn(page, 'Switch to Right').click();
    await slow.release();
  };

  test('F-04 breast feed: another tab already switched to that side: nothing more is stored and the side is shown', async ({ page, context, baseURL }) => {
    const later = T + 2 * MIN;
    await otherSwitched(page, context, baseURL, later);
    await expect(btn(page, 'Switch to Left')).toBeEnabled();
    await expect(main(page).locator('.timer-side')).toHaveText('Right');
    await expect.poll(async () => (await entryOf(page, ID_FEED)).comment).toBe('slow');
    expect(await sides(page)).toEqual([['left', START, later], ['right', later, null]]);
    await expect(main(page).getByRole('alert')).toHaveCount(0);
    await expect(toast(page).filter({ hasText: 'Switched' })).toHaveCount(0);
  });

  test('F-04 breast feed: another tab switched there and back after this tap: the Switch stores, with no side ending before it starts', async ({ page, context, baseURL }) => {
    const [there, back] = [T + MIN, T + 2 * MIN];
    await otherSwitched(page, context, baseURL, there, back);
    await expect.poll(async () => segsOf(await entryOf(page, ID_FEED)).length).toBe(4);
    expect(await sides(page)).toEqual([['left', START, there], ['right', there, back], ['left', back, back], ['right', back, null]]);
    await expect(main(page).getByRole('alert')).toHaveCount(0);
  });
});
