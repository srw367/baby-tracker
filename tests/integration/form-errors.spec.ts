// #126: a refused Save on a log or edit form says why by the button, not only under a field. Synthetic data only.
import { expect, test, type Page } from '@playwright/test';
import {
  HOUR, ID_BOTTLE, ID_DIAPER, ID_STOPPED_FEED, ID_STOPPED_SLEEP, MIN, T,
  SAVE_FAILED, allEntries, btn, fixClock, goTo, group, main, open, openComment, putRaw, seedBottle, seedBreast, seedDiaper, seedSleep, seedSolids, setTime,
} from './support';
import { stored } from '../fixtures/export-builders';
import { medicine, product, temperature, PRODUCT_LABEL } from '../fixtures/phase-1b';

test.use({ timezoneId: 'America/New_York' });

const ID_SOLIDS = '99999999-9999-4999-8999-999999999999';
const FUTURE = 'That time is in the future.';
const FUTURE_AT = '2027-01-15T23:30'; // the fixed clock is 10:00 PM on 15 Jan in New York
const UNREADABLE = 'Type a time like 7:45';

/** The form's one line by the buttons. */
const line = (page: Page) => main(page).locator('p.field-error.error-anchor');

/** Puts `button` just above the nav (the lowest place a parent can tap it) and taps that spot, with no auto-scroll. */
async function tapLow(page: Page, name: string) {
  const button = btn(page, name);
  // The nav hides while a field has focus; measure with it back, or the button is not placed low.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(page.locator('.nav')).toBeVisible();
  await button.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - document.querySelector('.nav')!.getBoundingClientRect().top));
  const box = (await button.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** `text` is on screen, above the nav (when shown), directly above the buttons, with no scrolling by the test. */
async function expectBy(page: Page, text: string) {
  await expect(line(page)).toHaveText(text);
  await expect.poll(async () => {
    const a = await line(page).boundingBox();
    const b = await line(page).locator('xpath=following-sibling::*[1]').boundingBox();
    const nav = (await page.locator('.nav').isVisible()) ? await page.locator('.nav').boundingBox() : null;
    const bottom = nav?.y ?? page.viewportSize()!.height;
    if (!a || !b) return 'missing';
    const gap = b.y - (a.y + a.height);
    return a.y >= 0 && a.y + a.height <= bottom && gap > -1 && gap < 24 ? 'by the button' : `line ${a.y}+${a.height}, button ${b.y}, bottom ${bottom}`;
  }).toBe('by the button');
  // Said once: the field's own alert is the announcement, the repeat by the button is not a second one.
  await expect(main(page).getByRole('alert').filter({ hasText: text })).toHaveCount(1);
}

/** Taps `name` and expects the refusal by the button, with the field's own message kept. */
async function refused(page: Page, name: string, text: string) {
  await tapLow(page, name);
  await expectBy(page, text);
  await expect(main(page).locator('p.field-error:not(.error-anchor)', { hasText: text }).first()).toBeVisible();
}

async function openOptional(page: Page) {
  await openComment(page);
  await btn(page, '+ New').click();
}

async function start(page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined) {
  await fixClock(context);
  await open(page, baseURL);
}

/** A fresh document on `hash`: a refused form is dirty and would ask before leaving. */
async function fresh(page: Page, baseURL: string | undefined, hash: string) {
  await open(page, baseURL, hash);
}

for (const [width, height] of [[390, 664], [375, 667], [320, 568]] as const) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test('F-06 N-01 diaper: a future or unreadable time is said by the type buttons', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/diaper');
      await openOptional(page);
      await setTime(page, 'Time', FUTURE_AT);
      await refused(page, 'Wet', FUTURE);
      await group(page, 'Time').locator('input[inputmode="numeric"]').fill('abc');
      await refused(page, 'Wet', UNREADABLE);
      await setTime(page, 'Time', '2027-01-15T21:00');
      await expect(line(page)).toBeHidden(); // fixed: the message goes away
      await btn(page, 'Wet').click();
      await expect(page.getByRole('status')).toContainText('Wet diaper logged');
    });

    test('F-01 N-01 bottle: missing amount, missing milk and a future time are said by Save, and go once fixed', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/feed/bottle');
      await openOptional(page);
      const amount = main(page).getByRole('textbox', { name: 'Amount (oz)' });
      await amount.fill('');
      await refused(page, 'Save', 'Enter the amount.'); // the first of two
      await amount.fill('3');
      await refused(page, 'Save', 'Choose breast milk or formula.');
      await btn(page, 'Formula').click();
      await expect(line(page)).toBeHidden();
      await setTime(page, 'Time', FUTURE_AT);
      await refused(page, 'Save', FUTURE);
      expect(await allEntries(page)).toEqual([]);
      await setTime(page, 'Time', '2027-01-15T21:00');
      await btn(page, 'Save').click();
      await expect(page.getByRole('status')).toContainText('Bottle logged');
    });

    test('F-01 N-01 breast feed: a refused start is said above Left and Right', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/feed');
      await openOptional(page);
      await setTime(page, 'Time', FUTURE_AT);
      await tapLow(page, 'Left');
      await expectBy(page, FUTURE);
      await setTime(page, 'Time', '2027-01-13T09:00');
      await tapLow(page, 'Right');
      await expectBy(page, 'Use Past feed for older feeds.');
    });

    test('F-02 N-01 sleep: a refused start is said above Nap and Night', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/sleep');
      await openOptional(page);
      await setTime(page, 'Time', FUTURE_AT);
      await tapLow(page, 'Nap');
      await expectBy(page, FUTURE);
      await setTime(page, 'Time', '2027-01-13T09:00');
      await tapLow(page, 'Night');
      await expectBy(page, 'Use Past sleep for older sleeps.');
    });

    test('F-01 N-01 past feed: bad minutes and a future start are said by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/feed/past');
      await openOptional(page);
      const minutes = main(page).getByRole('textbox', { name: 'Minutes' });
      await refused(page, 'Save', 'Set when the feed started.');
      await setTime(page, 'Time', '2027-01-15T21:00');
      await minutes.fill('0');
      await refused(page, 'Save', 'Minutes are 1 to 120 for each side.');
      await minutes.fill('10');
      await setTime(page, 'Time', FUTURE_AT);
      await refused(page, 'Save', FUTURE);
    });

    test('F-02 N-01 past sleep: every field error is said by Save, the first one first', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/sleep/past');
      await openOptional(page);
      await refused(page, 'Save', 'Set when the sleep started.'); // and no type: the first is shown
      await group(page, 'Start').locator('input[inputmode="numeric"]').fill('abc');
      await refused(page, 'Save', UNREADABLE); // the box is far above Save
      await expect(group(page, 'Start').locator('input[inputmode="numeric"]')).toBeFocused();
      await setTime(page, 'Start', '2027-01-15T20:00');
      await refused(page, 'Save', 'Choose nap or night.');
      await btn(page, 'Nap').click();
      await expect(line(page)).toBeHidden();
      await setTime(page, 'End', '2027-01-15T19:00');
      await refused(page, 'Save', 'The end is before the start.');
      await setTime(page, 'End', FUTURE_AT);
      await refused(page, 'Save', FUTURE);
      await setTime(page, 'End', '2027-01-15T21:00');
      await main(page).getByRole('textbox', { name: 'Time to put down' }).fill('999');
      await refused(page, 'Save', 'Enter whole minutes, 0 to 240.');
      await main(page).getByRole('textbox', { name: 'Time to put down' }).fill('10');
      await expect(line(page)).toBeHidden();
      expect(await allEntries(page)).toEqual([]);
    });

    test('F-18 N-01 solids: missing food, liking and amount are said by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/solids');
      await openOptional(page);
      await refused(page, 'Save', 'Enter the food.');
      await main(page).getByRole('textbox', { name: 'Food' }).fill('Banana');
      await expect(line(page)).toHaveText('Choose how much baby liked it.'); // on to the next one, without moving the page
      await refused(page, 'Save', 'Choose how much baby liked it.');
      await group(page, 'How much did baby like it?').getByRole('button', { name: '3' }).click();
      await btn(page, 'oz').click();
      await main(page).getByRole('textbox', { name: 'Amount (oz)' }).fill('99');
      await refused(page, 'Save', 'Between 0.1 and 16 oz.');
      await main(page).getByRole('textbox', { name: 'Amount (oz)' }).fill('1');
      await expect(line(page)).toBeHidden();
      await setTime(page, 'Time', FUTURE_AT);
      await refused(page, 'Save', FUTURE);
    });

    test('F-07 N-01 edit forms: diaper, bottle and solids say the reason by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await seedDiaper(page, { start: T - HOUR });
      await seedBottle(page, { start: T - HOUR });
      await seedSolids(page, { start: T - HOUR });

      await fresh(page, baseURL, `#/log/diaper/${ID_DIAPER}`);
      await openOptional(page);
      await setTime(page, 'Time', FUTURE_AT);
      await refused(page, 'Save', FUTURE);

      await fresh(page, baseURL, `#/log/feed/${ID_BOTTLE}`);
      await openOptional(page);
      await main(page).getByRole('textbox', { name: 'Amount (oz)' }).fill('');
      await refused(page, 'Save', 'Enter the amount.');

      await fresh(page, baseURL, `#/log/solids/${ID_SOLIDS}`);
      await openOptional(page);
      await main(page).getByRole('textbox', { name: 'Food' }).fill('');
      await refused(page, 'Save', 'Enter the food.');
    });

    test('F-07 N-01 edit forms: breast feed and sleep say a bad start or end by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await seedBreast(page, { id: ID_STOPPED_FEED, start: T - 2 * HOUR, end: T - 2 * HOUR + 20 * MIN });
      await seedSleep(page, { id: ID_STOPPED_SLEEP, start: T - 5 * HOUR, end: T - 4 * HOUR });

      await fresh(page, baseURL, `#/log/feed/${ID_STOPPED_FEED}`);
      await openOptional(page);
      await setTime(page, 'End', '2027-01-15T19:00');
      await refused(page, 'Save', 'The end is before the start.');

      await fresh(page, baseURL, `#/log/sleep/${ID_STOPPED_SLEEP}`);
      await openOptional(page);
      await setTime(page, 'End', '2027-01-15T16:00');
      await refused(page, 'Save', 'The end is before the start.');
      await setTime(page, 'End', '2027-01-15T18:00');
      await main(page).getByRole('textbox', { name: 'Time to put down' }).fill('999');
      await refused(page, 'Save', 'Enter whole minutes, 0 to 240.');
      await setTime(page, 'Start', FUTURE_AT);
      await refused(page, 'Save', FUTURE);
    });
  });
}

const typedBox = (page: Page, name: string) => group(page, name).locator('input[inputmode="numeric"]');
const box = (page: Page, name: string) => main(page).getByRole('textbox', { name, exact: true });

/** Types without leaving the box, as a parent does right before tapping Save. */
async function type(page: Page, field: ReturnType<typeof box>, value: string) {
  await field.fill(value);
  await expect(field).toBeFocused();
}

type Where = 'top' | 'centre' | 'bottom';

/** A real press: pointer down, held as a finger is, then up, at one height of the button as it is when pressed. */
async function press(page: Page, name: string, where: Where) {
  const button = btn(page, name);
  await button.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const b = (await button.boundingBox())!;
  const y = where === 'top' ? b.y + 3 : where === 'bottom' ? b.y + b.height - 3 : b.y + b.height / 2;
  await page.mouse.move(b.x + b.width / 2, y);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
}

interface Case {
  name: string;
  hash: string;
  button: string;
  seed?(page: Page): Promise<unknown>;
  /** Gets a refusal on screen, then corrects it by typing and leaves the box focused. */
  correct(page: Page): Promise<void>;
}

const count = async (page: Page) => (await allEntries(page)).filter((e) => e.deleted === 0).length;
const changes = async (page: Page) => (await allEntries(page)).reduce((n, e) => n + e.localSeq, 0);

/** A future time is refused; then 9:00 is typed. */
const badTime = (button: string, field = 'Time') => async (page: Page) => {
  await setTime(page, field, FUTURE_AT);
  await btn(page, button).click();
  await expect(line(page)).toHaveText(FUTURE);
  await type(page, typedBox(page, field), '9:00');
};

const NEW: Case[] = [
  { name: 'F-06 diaper Wet, typed time', hash: '#/log/diaper', button: 'Wet', correct: badTime('Wet') },
  { name: 'F-06 diaper Dirty, typed time', hash: '#/log/diaper', button: 'Dirty', correct: badTime('Dirty') },
  { name: 'F-01 breast Left, typed time', hash: '#/log/feed', button: 'Left', correct: badTime('Left') },
  { name: 'F-02 Nap, typed time', hash: '#/log/sleep', button: 'Nap', correct: badTime('Nap') },
  {
    name: 'F-01 bottle, typed time', hash: '#/log/feed/bottle', button: 'Save',
    async correct(page) {
      await box(page, 'Amount (oz)').fill('3');
      await btn(page, 'Formula').click();
      await badTime('Save')(page);
    },
  },
  {
    name: 'F-01 bottle, typed amount', hash: '#/log/feed/bottle', button: 'Save',
    async correct(page) {
      await btn(page, 'Formula').click();
      await box(page, 'Amount (oz)').fill('99');
      await btn(page, 'Save').click();
      await expect(line(page)).toHaveText('Between 0.5 and 32 oz.');
      await type(page, box(page, 'Amount (oz)'), '3');
    },
  },
  {
    name: 'F-01 past feed, typed time', hash: '#/log/feed/past', button: 'Save',
    async correct(page) {
      await badTime('Save')(page);
    },
  },
  {
    name: 'F-01 past feed, typed minutes', hash: '#/log/feed/past', button: 'Save',
    async correct(page) {
      await setTime(page, 'Time', '2027-01-15T21:00');
      await box(page, 'Minutes').fill('0');
      await btn(page, 'Save').click();
      await expect(line(page)).toHaveText('Minutes are 1 to 120 for each side.');
      await type(page, box(page, 'Minutes'), '10');
    },
  },
  {
    name: 'F-02 past sleep, typed start', hash: '#/log/sleep/past', button: 'Save',
    async correct(page) {
      await btn(page, 'Nap').click();
      await setTime(page, 'End', '2027-01-15T21:30');
      await badTime('Save', 'Start')(page);
    },
  },
  {
    name: 'F-18 solids, typed time', hash: '#/log/solids', button: 'Save',
    async correct(page) {
      await box(page, 'Food').fill('Banana');
      await group(page, 'How much did baby like it?').getByRole('button', { name: '3' }).click();
      await group(page, 'How much did baby eat?').getByRole('button', { name: '3' }).click();
      await badTime('Save')(page);
    },
  },
  {
    name: 'F-21 medicine, typed time', hash: '#/log/medicine', button: 'Save dose given',
    async correct(page) {
      await btn(page, 'Tylenol').click();
      await box(page, 'Dose').fill('1.5');
      await btn(page, 'mL').click();
      await badTime('Save dose given')(page);
    },
  },
  {
    name: 'F-21 medicine, typed dose', hash: '#/log/medicine', button: 'Save dose given',
    async correct(page) {
      await btn(page, 'Tylenol').click();
      await btn(page, 'mL').click();
      await box(page, 'Dose').fill('2,5');
      await btn(page, 'Save dose given').click();
      await expect(line(page)).toContainText('Use a point');
      await type(page, box(page, 'Dose'), '2.5');
    },
  },
  { name: 'F-10 temperature, typed time', hash: '#/log/temperature', button: 'Save reading taken', async correct(page) {
    await box(page, 'Reading').fill('98.6');
    await badTime('Save reading taken')(page);
  } },
  {
    name: 'F-10 temperature, typed reading', hash: '#/log/temperature', button: 'Save reading taken',
    async correct(page) {
      await box(page, 'Reading').fill('98,6');
      await btn(page, 'Save reading taken').click();
      await expect(line(page)).toContainText('Use a point');
      await type(page, box(page, 'Reading'), '98.6');
    },
  },
];

const EDIT: Case[] = [
  { name: 'F-07 edit diaper', hash: `#/log/diaper/${ID_DIAPER}`, button: 'Save', seed: (p) => seedDiaper(p, { start: T - HOUR }), correct: badTime('Save') },
  { name: 'F-07 edit bottle', hash: `#/log/feed/${ID_BOTTLE}`, button: 'Save', seed: (p) => seedBottle(p, { start: T - HOUR }), correct: badTime('Save') },
  {
    name: 'F-07 edit breast feed, typed end', hash: `#/log/feed/${ID_STOPPED_FEED}`, button: 'Save',
    seed: (p) => seedBreast(p, { id: ID_STOPPED_FEED, start: T - 2 * HOUR, end: T - 2 * HOUR + 20 * MIN }),
    async correct(page) {
      await setTime(page, 'End', '2027-01-15T19:00');
      await btn(page, 'Save').click();
      await expect(line(page)).toHaveText('The end is before the start.');
      await type(page, typedBox(page, 'End'), '8:30');
    },
  },
  {
    name: 'F-07 edit sleep, typed minutes', hash: `#/log/sleep/${ID_STOPPED_SLEEP}`, button: 'Save',
    seed: (p) => seedSleep(p, { id: ID_STOPPED_SLEEP, start: T - 5 * HOUR, end: T - 4 * HOUR }),
    async correct(page) {
      await box(page, 'Time to put down').fill('999');
      await btn(page, 'Save').click();
      await expect(line(page)).toContainText('0 to 240');
      await type(page, box(page, 'Time to put down'), '12');
    },
  },
  { name: 'F-07 edit solids', hash: `#/log/solids/${ID_SOLIDS}`, button: 'Save', seed: async (page) => {
    await seedSolids(page, { start: T - HOUR });
    const e = (await allEntries(page))[0]!;
    await putRaw(page, 'entries', { ...e, details: { ...e.details, liking: 3 } } as unknown as Record<string, unknown>);
  }, correct: badTime('Save') },
  {
    name: 'F-07 edit medicine', hash: `#/log/medicine/${stored(medicine(711)).id as string}`, button: 'Save dose given',
    async seed(page) {
      await putRaw(page, 'sharedSettings', stored(product()));
      await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - 5 * HOUR, doseHistoryConfirmed: 1 })));
    },
    async correct(page) {
      await btn(page, PRODUCT_LABEL).click();
      await badTime('Save dose given')(page);
    },
  },
  {
    name: 'F-07 edit temperature', hash: `#/log/temperature/${stored(temperature(712)).id as string}`, button: 'Save reading taken',
    seed: (p) => putRaw(p, 'entries', stored(temperature(712, {}, { start: T - 5 * HOUR }))),
    correct: badTime('Save reading taken'),
  },
];

test.describe('a save tapped straight from a corrected box', () => {
  test.use({ viewport: { width: 390, height: 664 } });
  for (const [cases, adds] of [[NEW, 1], [EDIT, 0]] as const) {
    for (const c of cases) {
      for (const where of ['top', 'centre', 'bottom'] as const) {
        test(`${c.name}: a press at the ${where} saves once`, async ({ page, context, baseURL }) => {
          await start(page, context, baseURL);
          await c.seed?.(page);
          await goTo(page, c.hash);
          await c.correct(page);
          const [n, seq] = [await count(page), await changes(page)];
          await press(page, c.button, where);
          await expect.poll(() => changes(page)).toBeGreaterThan(seq);
          await page.waitForTimeout(200);
          expect(await count(page)).toBe(n + adds);
        });
      }
    }
  }
});

for (const [width, height] of [[390, 664], [375, 667], [320, 568]] as const) {
  test.describe(`unreadable time ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });
    const FORMS: Array<[string, string, string, string]> = [
      ['F-18 solids', '#/log/solids', 'Time', 'Save'],
      ['F-07 edit solids', `#/log/solids/${ID_SOLIDS}`, 'Time', 'Save'],
      ['F-06 diaper', '#/log/diaper', 'Time', 'Wet'],
      ['F-02 past sleep', '#/log/sleep/past', 'Start', 'Save'],
      ['F-21 medicine', '#/log/medicine', 'Time', 'Save dose given'],
      ['F-10 temperature', '#/log/temperature', 'Time', 'Save reading taken'],
    ];
    for (const [name, hash, field, button] of FORMS) {
      test(`${name} N-01: an unreadable time is said by the button, with the box focused`, async ({ page, context, baseURL }) => {
        await start(page, context, baseURL);
        await seedSolids(page, { start: T - HOUR });
        await goTo(page, hash);
        await openOptional(page);
        await typedBox(page, field).fill('abc');
        await refused(page, button, UNREADABLE);
        await expect(typedBox(page, field)).toBeFocused();
      });
    }
  });
}

test.describe('the form line', () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test('F-01 N-01 a running timer card does not take the place of the form own reason', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await seedBreast(page, { start: T - 25 * HOUR });
    await seedBottle(page, { start: T - HOUR });
    await goTo(page, '#/log/feed');
    await expect(main(page).getByText('Running over 24 h. Set the end time.')).toBeVisible();
    await page.evaluate(() => {
      IDBObjectStore.prototype.add = () => {
        throw new DOMException('injected write failure', 'DataError');
      };
    });
    const repeat = main(page).getByRole('button', { name: /^Repeat/ });
    await repeat.click();
    await expect(line(page)).toHaveText(SAVE_FAILED);
    await setTime(page, 'Time', FUTURE_AT);
    await repeat.click();
    await expect(line(page)).toHaveText(FUTURE);
  });

  test('F-21 N-01 the same refusal written again is a new change, so it is announced again', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await putRaw(page, 'sharedSettings', stored(product()));
    await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - 5 * HOUR, doseHistoryConfirmed: 1 })));
    await btn(page, 'Meds').click();
    await expect(box(page, 'Dose')).toHaveValue('1.375');
    await putRaw(page, 'entries', stored(medicine(713, { dose: { value: 6.125, unit: 'mg' } }, { start: T - MIN, doseHistoryConfirmed: 1 })));
    await btn(page, 'Save dose given').click();
    await expect(line(page)).toContainText('the dose was cleared');
    const writes = await line(page).evaluate(async (el) => {
      let n = 0;
      new MutationObserver((list) => {
        for (const m of list) n += m.addedNodes.length;
      }).observe(el, { childList: true });
      (el.parentElement!.querySelector('button.btn-action') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 50));
      return n;
    });
    expect(writes).toBeGreaterThan(0);
  });
});
