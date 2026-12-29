// #230 point 4: the bottle, diaper, solids and sleep edit forms refuse Save and Delete when the entry changed or was deleted
// behind the open form, as the breast feed, weight and height, outing, medicine and temperature forms already do
// (ADR 0038, 0054). The change behind the form is a raw write that raises localSeq, as every real write does. Synthetic data only.
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  ID_BOTTLE, ID_DIAPER, ID_STOPPED_SLEEP, HOUR, T, btn, commentBox, entryOf, fixClock, goTo, group, main, open, openComment,
  patchRaw, ratingBtn, seedBottle, seedDiaper, seedSleep, seedSolids, toast,
} from './support';

test.use({ timezoneId: 'America/New_York' });

const CHANGED = 'The entry changed. Reopen it to review the current values.';
const ID_SOLIDS = '99999999-9999-4999-8999-999999999999';
const chip = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const food = (page: Page) => main(page).getByRole('textbox', { name: 'Food' });
const said = (page: Page) => page.getByText(CHANGED, { exact: true }).filter({ visible: true }).first();

interface Form {
  name: string;
  route: string;
  id: string;
  seed(page: Page): Promise<unknown>;
  /** The parent's own change, not yet saved. */
  edit(page: Page): Promise<void>;
  /** The change is still on the form. */
  kept(page: Page): Promise<void>;
}
const FORMS: Form[] = [
  {
    name: 'bottle', route: 'feed', id: ID_BOTTLE,
    seed: (p) => seedBottle(p, { start: T - HOUR }),
    edit: (p) => chip(p, 'Breast milk').click(),
    kept: (p) => expect(chip(p, 'Breast milk')).toHaveAttribute('aria-pressed', 'true'),
  },
  {
    name: 'diaper', route: 'diaper', id: ID_DIAPER,
    seed: (p) => seedDiaper(p, { start: T - HOUR }),
    edit: (p) => chip(p, 'Dirty').click(),
    kept: (p) => expect(chip(p, 'Dirty')).toHaveAttribute('aria-pressed', 'true'),
  },
  {
    name: 'solids', route: 'solids', id: ID_SOLIDS,
    seed: (p) => seedSolids(p, { start: T - HOUR }),
    // Liking is required: the seeded record has none.
    edit: async (p) => {
      await food(p).fill('Pear');
      await main(p).getByRole('group', { name: /like/i }).getByRole('button', { name: '4', exact: true }).click();
    },
    kept: (p) => expect(food(p)).toHaveValue('Pear'),
  },
  {
    name: 'sleep', route: 'sleep', id: ID_STOPPED_SLEEP,
    seed: (p) => seedSleep(p, { id: ID_STOPPED_SLEEP, start: T - 3 * HOUR, end: T - HOUR, type: 'night', rating: 3 }),
    edit: (p) => group(p, 'Sleep type').getByRole('button', { name: 'Nap', exact: true }).click(),
    kept: (p) => expect(group(p, 'Sleep type').getByRole('button', { name: 'Nap', exact: true })).toHaveAttribute('aria-pressed', 'true'),
  },
];

async function openForm(page: Page, context: BrowserContext, baseURL: string | undefined, f: Form) {
  await fixClock(context);
  await open(page, baseURL);
  await f.seed(page);
  await goTo(page, `#/log/${f.route}/${f.id}`);
  await expect(btn(page, 'Save')).toBeVisible();
}
/** Another tab or phone writes the entry while the form is open. Returns what is stored now. */
async function behind(page: Page, id: string, what: 'changed' | 'deleted') {
  await patchRaw(page, id, what === 'changed' ? { comment: 'theirs', localSeq: 2 } : { deleted: 1, localSeq: 2 });
  return entryOf(page, id);
}

for (const f of FORMS) {
  for (const what of ['changed', 'deleted'] as const) {
    test(`F-07.69 D-05 ${f.name} form, the entry ${what} behind it: Save says so, writes nothing and keeps what the parent chose`, async ({ page, context, baseURL }) => {
      await openForm(page, context, baseURL, f);
      await f.edit(page);
      const theirs = await behind(page, f.id, what);
      await btn(page, 'Save').click();
      await expect(said(page)).toBeVisible();
      expect(await entryOf(page, f.id)).toEqual(theirs);
      await f.kept(page);
      expect(page.url()).toContain(f.id);
      await expect(btn(page, 'Save')).toBeEnabled();
    });
  }

  test(`F-07.70 D-05 ${f.name} form, the entry changed behind it: Delete deletes nothing and says so`, async ({ page, context, baseURL }) => {
    await openForm(page, context, baseURL, f);
    const theirs = await behind(page, f.id, 'changed');
    await page.clock.runFor(BURST_WAIT_MS); // a control under the last tap takes no press at once (ADR 0050)
    await btn(page, 'Delete').click();
    await expect(said(page)).toBeVisible();
    expect(await entryOf(page, f.id)).toEqual(theirs);
    await expect(btn(page, 'Delete')).toBeEnabled();
  });

  test(`F-07.71 ${f.name} form, nothing changed behind it: Save stores the change and Delete still works`, async ({ page, context, baseURL }) => {
    await openForm(page, context, baseURL, f);
    await f.edit(page);
    await btn(page, 'Save').click();
    await expect.poll(async () => (await entryOf(page, f.id)).localSeq).toBe(2);
    await expect(toast(page)).toContainText(/updated/i); // the save has left the form
    await goTo(page, `#/log/${f.route}/${f.id}`);
    await page.clock.runFor(BURST_WAIT_MS); // a control under the last tap takes no press at once (ADR 0050)
    await btn(page, 'Delete').click();
    await expect.poll(async () => (await entryOf(page, f.id)).deleted).toBe(1);
  });

  test(`F-07.72 D-07 ${f.name} form with a stored localSeq that is text still opens and saves, and it restarts at 1`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await f.seed(page);
    await patchRaw(page, f.id, { localSeq: '5' });
    await goTo(page, `#/log/${f.route}/${f.id}`);
    await f.edit(page);
    await btn(page, 'Save').click();
    await expect.poll(async () => (await entryOf(page, f.id)).localSeq).toBe(1);
  });
}

const sleep = FORMS[3]!;
for (const [what, edit] of [
  ['only the rating', (p: Page) => ratingBtn(p, 5).click()],
  ['only the comment', async (p: Page) => (await openComment(p)).fill('mine')],
  ['the rating and the comment', async (p: Page) => {
    await ratingBtn(p, 5).click();
    await (await openComment(p)).fill('mine');
  }],
] as Array<[string, (p: Page) => Promise<void>]>) {
  test(`F-07.73 F-15 sleep form, ${what} edited while the entry changed behind it: neither of its two writes is made`, async ({ page, context, baseURL }) => {
    await openForm(page, context, baseURL, sleep);
    await edit(page);
    await patchRaw(page, sleep.id, { localSeq: 2 }, { settleMinutes: 30 });
    const theirs = await entryOf(page, sleep.id);
    await btn(page, 'Save').click();
    await expect(said(page)).toBeVisible();
    expect(await entryOf(page, sleep.id)).toEqual(theirs);
  });
}

test('F-07.74 N-09 sleep form: rating and comment saved together with no conflict, and one Undo puts both back', async ({ page, context, baseURL }) => {
  await openForm(page, context, baseURL, sleep);
  await ratingBtn(page, 5).click();
  await (await openComment(page)).fill('mine');
  await btn(page, 'Save').click();
  await expect.poll(async () => (await entryOf(page, sleep.id)).comment).toBe('mine');
  expect((await entryOf(page, sleep.id)).details).toMatchObject({ rating: 5 });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await entryOf(page, sleep.id)).comment).toBe('');
  expect((await entryOf(page, sleep.id)).details).toMatchObject({ rating: 3 });
  await expect(commentBox(page)).toHaveCount(0);
});
