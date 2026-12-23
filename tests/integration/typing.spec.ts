// #128 (N-01, F-06): a tap on a text or date box leaves the keyboard focus in it, so it can be typed in, on every running
// screen and log form. Typed with the keyboard, never fill(). Synthetic data only.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  HOUR, ID_FEED, ID_SLEEP, ID_STOPPED_SLEEP, MIN, T,
  allEntries, btn, changeBtn, commentBox, entryOf, fixClock, goTo, group, main, open, openComment, seedBreast, seedSleep, settleBox, sleepDetails,
} from './support';

test.use({ timezoneId: 'America/New_York', viewport: { width: 390, height: 664 } });

type How = 'mouse' | 'touch';
const HOWS = ['mouse', 'touch'] as const;
const tap = (target: Locator, how: How) => (how === 'mouse' ? target.click() : target.tap());

/** Taps the box, types over what it holds, taps it again half way (as a parent does to move the cursor) and types on. */
async function typeInto(page: Page, box: Locator, text: string, how: How) {
  await tap(box, how);
  await expect(box).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(text.slice(0, 1));
  await tap(box, how);
  await expect(box).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.type(text.slice(1));
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(text);
}

/** A tap on the date box of a time field leaves the focus in it. */
async function tapDate(page: Page, field: string, how: How) {
  await group(page, field).getByRole('button', { name: 'Other day…' }).click();
  const date = group(page, field).locator('input[type="date"]');
  await tap(date, how);
  await expect(date).toBeFocused();
  await tap(date, how);
  await expect(date).toBeFocused();
}

const timeBox = (page: Page, field: string) => group(page, field).locator('input[inputmode="numeric"]');
const textbox = (page: Page, name: string) => main(page).getByRole('textbox', { name, exact: true });

async function typeComment(page: Page, how: How) {
  await openComment(page);
  await typeInto(page, commentBox(page), 'slept well', how);
}
async function typePlace(page: Page, how: How) {
  await btn(page, '+ New').click();
  await typeInto(page, textbox(page, 'New place'), 'Park', how);
  await tap(btn(page, 'Use'), how);
}
const TYPED = { location: { name: 'Park' }, comment: 'slept well' };

async function start(page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined) {
  await fixClock(context);
  await open(page, baseURL);
}

const newest = async (page: Page) => (await allEntries(page)).sort((x, y) => y.updatedAt - x.updatedAt)[0]!;

interface Form {
  name: string;
  hash: string;
  save: string;
  /** Types into every box of the form's own and taps the choices Save needs. */
  type(page: Page, how: How): Promise<unknown>;
  stored: Record<string, unknown>;
  seed?(page: Page): Promise<unknown>;
}

const time = async (page: Page, how: How, field = 'Time', text = '9:00') => {
  await tapDate(page, field, how);
  await typeInto(page, timeBox(page, field), text, how);
};

const FORMS: Form[] = [
  { name: 'diaper', hash: '#/log/diaper', save: 'Wet', type: (p, h) => time(p, h), stored: { start: T - HOUR } },
  { name: 'breast feed start', hash: '#/log/feed', save: 'Left', type: (p, h) => time(p, h), stored: { start: T - HOUR, running: 1 } },
  { name: 'sleep start', hash: '#/log/sleep', save: 'Nap', type: (p, h) => time(p, h), stored: { start: T - HOUR, running: 1 } },
  {
    name: 'bottle', hash: '#/log/feed/bottle', save: 'Save', stored: { start: T - HOUR, details: { amount: { value: 3 } } },
    async type(p, h) {
      await typeInto(p, textbox(p, 'Amount (oz)'), '3', h);
      await btn(p, 'Formula').click();
      await time(p, h);
    },
  },
  {
    name: 'past feed', hash: '#/log/feed/past', save: 'Save', stored: { start: T - HOUR, end: T - 35 * MIN },
    async type(p, h) {
      await time(p, h);
      await typeInto(p, textbox(p, 'Minutes'), '25', h);
    },
  },
  {
    name: 'past sleep', hash: '#/log/sleep/past', save: 'Save', stored: { start: T - 2 * HOUR, end: T - HOUR, details: { settleMinutes: 12 } },
    async type(p, h) {
      await time(p, h, 'Start', '8:00');
      await time(p, h, 'End', '9:00');
      await btn(p, 'Nap').click();
      await typeInto(p, settleBox(p), '12', h);
    },
  },
  {
    name: 'solids', hash: '#/log/solids', save: 'Save', stored: { start: T - HOUR, details: { food: 'Banana' } },
    async type(p, h) {
      const food = textbox(p, 'Food');
      await typeInto(p, food, 'Banana', h);
      await tap(main(p).locator('label', { hasText: 'Food' }), h); // its own label
      await expect(food).toBeFocused();
      await group(p, 'How much did baby like it?').getByRole('button', { name: '3' }).click();
      await group(p, 'How much did baby eat?').getByRole('button', { name: '3' }).click();
      await time(p, h);
    },
  },
  {
    name: 'medicine', hash: '#/log/medicine', save: 'Save dose given', stored: { start: T - HOUR, details: { dose: { value: 1.5, unit: 'ml' } } },
    async type(p, h) {
      await btn(p, 'Add medicine').click();
      await typeInto(p, textbox(p, 'Product name'), 'Vitamin D', h);
      await btn(p, 'Cancel').click();
      await btn(p, 'Tylenol').click();
      const dose = textbox(p, 'Dose');
      await typeInto(p, dose, '1.5', h);
      await tap(main(p).getByText('Dose given', { exact: true }), h); // its own label
      await expect(dose).toBeFocused();
      await btn(p, 'mL').click();
      await time(p, h);
    },
  },
  {
    name: 'temperature', hash: '#/log/temperature', save: 'Save reading taken', stored: { start: T - HOUR, details: { reading: { value: 98.6 } } },
    async type(p, h) {
      await typeInto(p, textbox(p, 'Reading'), '98.6', h);
      await time(p, h);
    },
  },
  {
    name: 'edit sleep', hash: `#/log/sleep/${ID_STOPPED_SLEEP}`, save: 'Save', stored: { start: T - 6 * HOUR, details: { settleMinutes: 12 } },
    seed: (p) => seedSleep(p, { id: ID_STOPPED_SLEEP, start: T - 5 * HOUR, end: T - 4 * HOUR }),
    async type(p, h) {
      await time(p, h, 'Start', '4:00');
      await typeInto(p, settleBox(p), '12', h);
    },
  },
];

for (const how of HOWS) {
  for (const f of FORMS) {
    test(`N-01 F-06 ${f.name} form: every box keeps the focus after a ${how} tap, and what is typed is stored`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await f.seed?.(page);
      await goTo(page, f.hash);
      await f.type(page, how);
      await typeComment(page, how);
      await typePlace(page, how);
      await tap(btn(page, f.save), how);
      await expect.poll(async () => (await newest(page))?.location.name).toBe('Park');
      expect(await newest(page)).toMatchObject({ ...TYPED, ...f.stored });
    });
  }
}

const RUNNING = [
  { name: 'sleep', id: ID_SLEEP, stop: 'Stop and save', seed: (p: Page) => seedSleep(p, { start: T - 2 * HOUR, type: 'nap' }) },
  { name: 'breast feed', id: ID_FEED, stop: 'Stop', seed: (p: Page) => seedBreast(p, { start: T - 2 * HOUR }) },
] as const;

for (const how of HOWS) {
  for (const r of RUNNING) {
    test(`N-01 F-04 running ${r.name}: every box keeps the focus after a ${how} tap, and what is typed is stored`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await r.seed(page);
      await goTo(page, `#/log/${r.name === 'sleep' ? 'sleep' : 'feed'}/${r.id}`);
      await typeComment(page, how);
      await typePlace(page, how);
      await changeBtn(page).click();
      await time(page, how, 'Started', '7:30');
      await time(page, how, 'Ended', '9:00');
      if (r.name === 'sleep') await typeInto(page, settleBox(page), '12', how);
      await tap(btn(page, r.stop), how);
      await expect.poll(async () => (await entryOf(page, r.id)).running).toBe(0);
      const e = await entryOf(page, r.id);
      expect(e).toMatchObject({ ...TYPED, start: T - 150 * MIN, end: T - HOUR });
      if (r.name === 'sleep') expect(sleepDetails(e).settleMinutes).toBe(12);
    });
  }
}
