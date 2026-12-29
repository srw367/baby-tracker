import { test, expect, devices, type BrowserContext, type Page } from '@playwright/test';
import { allEntries, open } from './support';

// #5 locations (F-16, F-19). WebKit, iPhone profile, against `vite preview` of the production build.
// Synthetic data only. Entry-form parts (chips on the diaper chooser, "until I clear it") come with #6-#8.
//
// SELECTOR ASSUMPTIONS (the design gives the wording, not the markup); adapt with the PM if needed:
//  - Settings is at #/settings; places are <li> rows inside <main>; the first row is Home.
//  - Add: a textbox with an accessible name matching /add place/i and a button named "Add".
//  - Row buttons: "Use as default", "Rename", "Remove", then an inline confirm button "Remove".
//    Rename: an inline textbox in the row and a "Save" button.
//  - Home banner: text "At: <name> - default for new entries until cleared" with a "Clear" button,
//    mounted by the shell OUTSIDE <main>; Settings shows the same status inside <main>.
//  - Toast: role="status" with "New entries go to Home again" and an "Undo" button.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const STATUS = /default for new entries until cleared/;


async function readStored(page: Page, store: 'places' | 'sharedSettings', key: string): Promise<unknown> {
  return page.evaluate(
    ([s, k]) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('baby-tracker');
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const g = req.result.transaction(s as string, 'readonly').objectStore(s as string).get(k as string);
          g.onsuccess = () => {
            req.result.close();
            resolve(g.result ?? null);
          };
        };
      }),
    [store, key],
  );
}

async function addPlace(page: Page, name: string) {
  await page.getByRole('textbox', { name: /add place/i }).fill(name);
  await page.getByRole('button', { name: 'Add' }).click();
}

const row = (page: Page, name: string) => page.locator('main li').filter({ has: page.locator('bdi', { hasText: name }) });
const shellBanner = (page: Page) => page.locator('#app > *:not(main)').getByText(STATUS);

async function setDefault(page: Page, baseURL: string | undefined, name: string) {
  await open(page, baseURL, '#/settings');
  await addPlace(page, name);
  await row(page, name).getByRole('button', { name: 'Use as default' }).click();
}

test('F-16.13 Settings > Location: Home first without Remove; add, duplicate message, rename, soft remove', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/settings');
  const first = page.locator('main li').first();
  await expect(first).toContainText('Home');
  await expect(first.getByRole('button', { name: 'Remove' })).toHaveCount(0);

  await addPlace(page, 'Park');
  await expect(row(page, 'Park')).toBeVisible();
  await addPlace(page, 'park');
  await expect(page.getByText('You already have a place with that name.')).toBeVisible();
  await expect(page.locator('main li')).toHaveCount(2);

  await row(page, 'Park').getByRole('button', { name: 'Rename' }).click();
  await row(page, 'Park').getByRole('textbox').fill("Grandma's");
  await row(page, 'Park').getByRole('button', { name: 'Save' }).click();
  await expect(row(page, "Grandma's")).toBeVisible();
  await expect(row(page, 'Park')).toHaveCount(0);

  await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
  await row(page, "Grandma's").getByRole('button', { name: 'Remove' }).click();
  await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
  await row(page, "Grandma's").getByRole('button', { name: 'Remove' }).click(); // inline confirm
  await expect(row(page, "Grandma's")).toHaveCount(0);
  const places = (await page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('baby-tracker');
        req.onsuccess = () => {
          const g = req.result.transaction('places', 'readonly').objectStore('places').getAll();
          g.onsuccess = () => {
            req.result.close();
            resolve(g.result);
          };
        };
      }),
  )) as Array<{ name: string; deleted: number }>;
  expect(places.find((p) => p.name === "Grandma's")?.deleted).toBe(1); // soft delete, record kept
});

test('F-19.8 "Use as default" shows the banner on Home; not the shell banner on Settings, nor on a log route', async ({ page, baseURL }) => {
  await setDefault(page, baseURL, 'Grandma');
  // Settings: the status is inside the section, the shell banner is not shown
  await expect(page.locator('main').getByText(STATUS)).toBeVisible();
  await expect(shellBanner(page)).toHaveCount(0);

  await page.evaluate(() => (location.hash = '#/'));
  await expect(shellBanner(page)).toBeVisible();
  await expect(page.locator('#app > *:not(main)').locator('bdi', { hasText: 'Grandma' })).toBeVisible();

  await page.evaluate(() => (location.hash = '#/log/diaper'));
  await expect(shellBanner(page)).toHaveCount(0);
  await expect(page.getByText(STATUS)).toHaveCount(0);

  expect(await readStored(page, 'sharedSettings', 'tempLocation')).toMatchObject({
    value: { placeId: expect.any(String), name: 'Grandma' },
  });
});

test('F-19.9 the banner and default stay after a reload, a closed and reopened page, and home midnight; an entry logged after it gets the place', async ({ page, context, baseURL }) => {
  // 2027-01-15 11:50 PM New York = 2027-01-16T04:50Z
  await page.clock.install({ time: new Date('2027-01-16T04:50:00Z') });
  await setDefault(page, baseURL, 'Grandma');
  await page.evaluate(() => (location.hash = '#/'));
  await expect(shellBanner(page)).toBeVisible();

  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(shellBanner(page)).toBeVisible();

  await page.clock.fastForward(30 * 60 * 1000); // now 12:20 AM on the 16th, past home midnight
  await expect(shellBanner(page)).toBeVisible();

  await page.close();
  const again: Page = await (context as BrowserContext).newPage();
  await open(again, baseURL);
  await expect(shellBanner(again)).toBeVisible();
  await expect(again.locator('#app > *:not(main)').locator('bdi', { hasText: 'Grandma' })).toBeVisible();
  expect(await readStored(again, 'sharedSettings', 'tempLocation')).toMatchObject({ value: { name: 'Grandma' } });

  // #134: an entry logged after home midnight (05:00Z) still gets the temporary place.
  await again.getByRole('button', { name: 'Diaper' }).click();
  await again.waitForTimeout(450); // Home is longer than the screen: the next tap can land where this one was, and at once that is a double tap (ADR 0050).
  await again.locator('main').getByRole('button', { name: 'Wet', exact: true }).click();
  await expect(again.getByRole('status')).toContainText('Wet diaper logged');
  const [entry, ...more] = await allEntries(again);
  expect(more).toEqual([]);
  expect(entry!.start).toBeGreaterThanOrEqual(Date.parse('2027-01-16T05:00:00Z'));
  expect(entry!.location).toEqual({ placeId: expect.any(String), name: 'Grandma' });
  expect(entry!.location.placeId).not.toBe('home');
});

test('F-19.10 banner Clear is one tap, shows the Undo toast; Undo restores; without Undo the default is Home', async ({ page, baseURL }) => {
  await setDefault(page, baseURL, 'Grandma');
  await page.evaluate(() => (location.hash = '#/'));
  await expect(shellBanner(page)).toBeVisible();

  await page.locator('#app > *:not(main)').getByRole('button', { name: 'Clear' }).click();
  await expect(shellBanner(page)).toHaveCount(0);
  const toast = page.getByRole('status').filter({ hasText: 'New entries go to Home again' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(shellBanner(page)).toBeVisible();
  expect(await readStored(page, 'sharedSettings', 'tempLocation')).toMatchObject({ value: { name: 'Grandma' } });

  await page.locator('#app > *:not(main)').getByRole('button', { name: 'Clear' }).click();
  await expect(shellBanner(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(shellBanner(page)).toHaveCount(0);
  // cleared by writing null (a register value), not by deleting the record
  expect(await readStored(page, 'sharedSettings', 'tempLocation')).toMatchObject({ value: null });
});

test('F-19.11 Remove on the temporary-default place is replaced by "Clear the default first"', async ({ page, baseURL }) => {
  await setDefault(page, baseURL, 'Grandma');
  const r = row(page, 'Grandma');
  await expect(r.getByText('Clear the default first')).toBeVisible();
  await expect(r.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  // after clearing (Settings > Location > Clear) Remove is back
  await page.locator('main').getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(r.getByRole('button', { name: 'Remove' })).toBeVisible();
});

test('P-09.S11 place names are <bdi>: a right-to-left name does not reorder the surrounding words', async ({ page, baseURL }) => {
  const hebrew = 'שלום בית'; // synthetic Hebrew letters
  await setDefault(page, baseURL, hebrew);
  const settingsRow = row(page, hebrew);
  expect(await settingsRow.locator('bdi', { hasText: hebrew }).first().evaluate((el) => el.tagName)).toBe('BDI');

  await page.evaluate(() => (location.hash = '#/'));
  const banner = page.locator('#app > *:not(main)').filter({ hasText: STATUS });
  await expect(banner).toBeVisible();
  const bdi = banner.locator('bdi');
  await expect(bdi).toHaveText(hebrew);
  // the app words around the name stay in the same order: text before the name starts with "At:"
  // and the status words come after it in the DOM
  const parts = await banner.evaluate((el) => {
    const b = el.querySelector('bdi')!;
    const before: string[] = [];
    const after: string[] = [];
    let seen = false;
    const walk = (n: Node) => {
      if (n === b) return void (seen = true);
      if (n.nodeType === 3) (seen ? after : before).push(n.textContent ?? '');
      n.childNodes.forEach(walk);
    };
    walk(el);
    return { before: before.join('').replace(/\s+/g, ' ').trim(), after: after.join('').replace(/\s+/g, ' ').trim() };
  });
  expect(parts.before.endsWith('At:')).toBe(true);
  expect(parts.after).toContain('default for new entries until cleared');
});

test('P-09.S12 a sentinel place name never appears in a console message or page error', async ({ page, baseURL }) => {
  const seen: string[] = [];
  page.on('console', (m) => seen.push(m.text()));
  page.on('pageerror', (e) => seen.push(String(e.message)));
  await open(page, baseURL, '#/settings');
  await addPlace(page, 'ZZSENTINEL');
  await addPlace(page, 'zzsentinel'); // duplicate error path
  await row(page, 'ZZSENTINEL').getByRole('button', { name: 'Use as default' }).click();
  await page.evaluate(() => (location.hash = '#/'));
  await page.locator('#app > *:not(main)').getByRole('button', { name: 'Clear' }).click();
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  // the place really was created, so the test cannot pass vacuously
  expect(await page.evaluate(() => (document.body.textContent ?? '').length)).toBeGreaterThan(0);
  await page.evaluate(() => (location.hash = '#/settings'));
  await expect(row(page, 'ZZSENTINEL')).toBeVisible();
  expect(seen.filter((t) => t.toLowerCase().includes('zzsentinel'))).toEqual([]);
});
