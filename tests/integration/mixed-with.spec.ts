// #226 several "Mixed with" choices in the browser (docs/design/solids.md 17.1 to 17.3, 17.5; ADR 0064): F-18.49 to
// F-18.51, F-18.48 on the timeline, and the layout at 320 px. Runs in the iPhone and the Android project, so no test sets a
// device here. Synthetic data only.
import { expect, test, type Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import {
  COULDNT_LOAD, HOUR, NY, T, backBtn, fixClock, getAll, goTo, group, main, ofKind, open, putRaw, saveBtn, toast,
} from './support';

test.use({ timezoneId: 'America/New_York' });
test.beforeEach(async ({ context }) => fixClock(context));

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const mixed = (page: Page) => group(page, /mixed with/i);
const chip = (page: Page, name: string) => mixed(page).getByRole('button', { name, exact: true });
const likingBtn = (page: Page, n: number) => group(page, /like/i).getByRole('button', { name: String(n), exact: true });
const mixedOf = async (page: Page) => (await ofKind(page, 'solids')).map((e) => (e.details as { mixedWith?: unknown }).mixedWith);
const storedEntry = async (page: Page) => (await ofKind(page, 'solids'))[0]!;

async function expectPressed(page: Page, on: string[], all: string[] = ['Formula', 'Breast milk', 'Cereal']) {
  await expect(mixed(page).getByRole('button')).toHaveCount(all.length);
  for (const name of all) await expect(chip(page, name), name).toHaveAttribute('aria-pressed', String(on.includes(name)));
}

async function newForm(page: Page, baseURL: string | undefined) {
  await open(page, baseURL, '#/log/solids');
  await main(page).getByRole('textbox', { name: /food/i }).fill('Rice');
  await likingBtn(page, 3).click();
  await group(page, /eat/i).getByRole('button', { name: '2', exact: true }).click();
}
async function save(page: Page, text = 'Solids logged') {
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(text);
}

async function seed(page: Page, baseURL: string | undefined, mixedWith: unknown) {
  await open(page, baseURL);
  const meta = (await getAll<{ key: string; value: string }>(page, 'deviceMeta')).find((x) => x.key === 'deviceId');
  await putRaw(page, 'entries', {
    id: ID, kind: 'solids', schemaVersion: SCHEMA_VERSION, createdBy: meta!.value, createdAt: T - HOUR, updatedAt: T - HOUR,
    rev: null, deleted: 0, start: T - HOUR, startZone: NY, end: null, endZone: null, running: 0,
    location: { placeId: 'home', name: 'Home' }, comment: '',
    details: { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith },
    dirty: 1, localSeq: 1,
  });
}
async function editForm(page: Page, baseURL: string | undefined, mixedWith: unknown) {
  await seed(page, baseURL, mixedWith);
  await goTo(page, `#/log/solids/${ID}`);
  await expect(page.getByText('Edit solids')).toBeVisible();
  await expect(mixed(page)).toBeVisible();
}

test('F-18.49 a new form offers exactly Formula, Breast milk and Cereal, none selected', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/log/solids');
  await expect(mixed(page).getByRole('button')).toHaveText(['Formula', 'Breast milk', 'Cereal']);
  await expectPressed(page, []);
});

const CHOICES: Array<[string, string[], unknown]> = [
  ['none', [], null],
  ['one', ['Cereal'], 'cereal'],
  ['two, tapped Cereal then Formula', ['Cereal', 'Formula'], ['formula', 'cereal']],
  ['three, tapped last first', ['Cereal', 'Breast milk', 'Formula'], ['formula', 'breast_milk', 'cereal']],
];
for (const [what, taps, stored] of CHOICES) {
  test(`F-18.49 choosing ${what} shows each as selected and stores ${JSON.stringify(stored)}`, async ({ page, baseURL }) => {
    await newForm(page, baseURL);
    for (const name of taps) await chip(page, name).click();
    await expectPressed(page, taps);
    await save(page);
    expect(await mixedOf(page)).toEqual([stored]);
  });
}

test('F-18.49 deselecting one of two leaves a plain code', async ({ page, baseURL }) => {
  await newForm(page, baseURL);
  await chip(page, 'Cereal').click();
  await chip(page, 'Formula').click();
  await chip(page, 'Formula').click();
  await expectPressed(page, ['Cereal']);
  await save(page);
  expect(await mixedOf(page)).toEqual(['cereal']);
});

test('F-18.49 deselecting all stores null', async ({ page, baseURL }) => {
  await newForm(page, baseURL);
  for (const name of ['Formula', 'Breast milk', 'Cereal']) await chip(page, name).click();
  for (const name of ['Breast milk', 'Cereal', 'Formula']) await chip(page, name).click();
  await expectPressed(page, []);
  await save(page);
  expect(await mixedOf(page)).toEqual([null]);
});

test('F-18.49 an entry with two choices opens with both selected; reselecting them in another order is no change', async ({ page, baseURL }) => {
  await editForm(page, baseURL, ['formula', 'cereal']);
  await expectPressed(page, ['Formula', 'Cereal']);
  await chip(page, 'Formula').click();
  await chip(page, 'Cereal').click();
  await chip(page, 'Cereal').click();
  await chip(page, 'Formula').click();
  await backBtn(page).click();
  await expect(main(page).getByText('Edit solids')).toHaveCount(0);
  await expect(page.getByText('Discard this entry?')).toBeHidden();
});

test('F-18.49 removing one choice of a stored entry and saving stores the other; Undo brings both back', async ({ page, baseURL }) => {
  await editForm(page, baseURL, ['formula', 'cereal']);
  await chip(page, 'Formula').click();
  await save(page, 'Solids updated');
  expect(await mixedOf(page)).toEqual(['cereal']);
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => mixedOf(page)).toEqual([['formula', 'cereal']]);
});

for (const [value, label] of [['nothing', 'Nothing'], ['other', 'Other']] as const) {
  const four = ['Formula', 'Breast milk', 'Cereal', label];

  test(`F-18.50 an old entry with ${label} shows it as a fourth selected chip, and a new form never does`, async ({ page, baseURL }) => {
    await editForm(page, baseURL, value);
    await expectPressed(page, [label], four);
    await open(page, baseURL, '#/log/solids');
    await expectPressed(page, []);
  });

  test(`F-18.50 saving an entry with ${label} without a change leaves the record untouched`, async ({ page, baseURL }) => {
    await editForm(page, baseURL, value);
    await expectPressed(page, [label], four);
    const before = await storedEntry(page);
    await save(page, 'Solids updated');
    expect(await storedEntry(page)).toEqual(before);
  });

  test(`F-18.50 changing the liking of an entry with ${label} keeps the value`, async ({ page, baseURL }) => {
    await editForm(page, baseURL, value);
    await expectPressed(page, [label], four);
    await likingBtn(page, 2).click();
    await save(page, 'Solids updated');
    expect((await storedEntry(page)).details).toMatchObject({ liking: 2, mixedWith: value });
  });

  test(`F-18.51 on an entry with ${label}, a new choice deselects it and tapping it brings it back; it can be cleared`, async ({ page, baseURL }) => {
    await editForm(page, baseURL, value);
    await chip(page, 'Cereal').click();
    await expectPressed(page, ['Cereal'], four);
    await chip(page, 'Formula').click();
    await expectPressed(page, ['Formula', 'Cereal'], four);
    await chip(page, label).click();
    await expectPressed(page, [label], four);
    await chip(page, label).click();
    await expectPressed(page, [], four);
    await save(page, 'Solids updated');
    expect(await mixedOf(page)).toEqual([null]);
  });

  test(`F-18.51 saving Cereal over ${label} stores "cereal"; Undo brings ${label} back`, async ({ page, baseURL }) => {
    await editForm(page, baseURL, value);
    await chip(page, 'Cereal').click();
    await expectPressed(page, ['Cereal'], four);
    await save(page, 'Solids updated');
    expect(await mixedOf(page)).toEqual(['cereal']);
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => mixedOf(page)).toEqual([value]);
  });
}

test('F-18.48 the timeline reads "With formula, breast milk and cereal" for an entry logged with all three', async ({ page, baseURL }) => {
  await newForm(page, baseURL);
  for (const name of ['Formula', 'Breast milk', 'Cereal']) await chip(page, name).click();
  await save(page);
  await goTo(page, '#/timeline');
  await expect(main(page).getByRole('listitem').filter({ hasText: 'Rice' })).toContainText('With formula, breast milk and cereal');
});

test('F-18.45 control: a stored faulty list shows the load error instead of the form', async ({ page, baseURL }) => {
  await seed(page, baseURL, ['cereal', 'formula']);
  await goTo(page, `#/log/solids/${ID}`);
  await expect(main(page).getByText(COULDNT_LOAD)).toBeVisible();
  await expect(mixed(page)).toHaveCount(0);
});

/** Every Mixed with chip is inside the 320 px screen, 60 px tall, with its label unclipped, and its group does not overflow. */
async function expectFits(page: Page, names: string[]) {
  for (const name of names) {
    const c = chip(page, name);
    await c.scrollIntoViewIfNeeded();
    const box = (await c.boundingBox())!;
    expect(box.x, `${name} left`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${name} right`).toBeLessThanOrEqual(320);
    expect(box.height, `${name} height`).toBeGreaterThanOrEqual(60);
    expect(await c.evaluate((b) => b.scrollWidth <= b.clientWidth), `${name} label`).toBe(true);
  }
  // Only this group: the 1-5 rows of this form are already wider than a 320 px screen (not part of #226).
  expect(await mixed(page).evaluate((g) => g.scrollWidth <= g.clientWidth), 'group').toBe(true);
}

test('F-18.49 at 320 px width the three chips of a new form fit, also when all are selected', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, baseURL, '#/log/solids');
  const three = ['Formula', 'Breast milk', 'Cereal'];
  await expectFits(page, three);
  for (const name of three) await chip(page, name).click();
  await expectPressed(page, three);
  await expectFits(page, three);
});

test('F-18.50 at 320 px width the four chips of an old entry fit', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await editForm(page, baseURL, 'nothing');
  await expectFits(page, ['Formula', 'Breast milk', 'Cereal', 'Nothing']);
});
