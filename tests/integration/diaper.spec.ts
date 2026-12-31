import { test, expect, devices, type Page } from '@playwright/test';
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import { FORM_CONTROLS, expectNewToast, measureControls, open, setTime } from './support';

// #6 diaper and the shared entry form (F-03, F-06, F-08, F-16, F-19, N-01, N-03) plus the #24 follow-ups.
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
//
// SELECTOR ASSUMPTIONS (design 4.1, 3.4, 4.3, 4.4, 6.1 give wording, not markup); adapt with the PM if needed:
//  - Home buttons are role=button named "Diaper"; the chooser is at #/log/diaper.
//  - Wet / Dirty / Both are role=button with exactly those names, in <main>.
//  - Time chips are buttons: /^Now/, /^[-−]5 min/, /^[-−]15 min/, /^[-−]30 min/, /^[-−]1 h/.
//    Other time is an <input type="datetime-local"> in <main>.
//  - Comment: a button "Add a comment" reveals a textarea (role textbox, name /comment/i), maxlength 1000.
//  - Location chips are buttons named by the place with aria-pressed; "+ New" is a button; it reveals a textbox
//    named /new place/i and a button "Use". A typed place shows as a pressed chip "<name> (new)".
//  - The default checkbox is role=checkbox named /until I clear it/i.
//  - Back is a button or link named /back/i; the discard bar says "Discard this entry?" with
//    buttons "Discard" and "Keep editing".
//  - Toast: role=status, text "<Type> diaper logged", with an "Edit" button.
//  - Settings (#5) markup as in locations.spec.ts.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

// 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027 (hand-calculated)
const T = new Date('2027-01-16T03:00:00Z');
const T_MS = T.getTime();
const MIN = 60_000;
const STATUS = /default for new entries until cleared/;
const STORE_DB = 'baby-tracker';


/** Fixed clock: Date.now() is T for the whole test, so stored times are exact. */
async function fixClock(page: Page) {
  await page.clock.install({ time: T });
  await page.clock.setFixedTime(T);
}

async function getAll<R = Record<string, unknown>>(page: Page, store: string): Promise<R[]> {
  return page.evaluate(
    ([db, s]) =>
      new Promise<R[]>((resolve, reject) => {
        const req = indexedDB.open(db as string);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const g = req.result.transaction(s as string, 'readonly').objectStore(s as string).getAll();
          g.onsuccess = () => {
            req.result.close();
            resolve(g.result as R[]);
          };
        };
      }),
    [STORE_DB, store],
  );
}

interface StoredEntry {
  id: string;
  kind: string;
  details: { type: string };
  start: number;
  startZone: string;
  comment: string;
  location: { placeId: string | null; name: string };
  deleted: number;
}
const entries = async (page: Page) => (await getAll<StoredEntry>(page, 'entries')).filter((e) => e.deleted === 0);

async function readSetting(page: Page, key: string): Promise<unknown> {
  const rows = await getAll<{ key?: string; id?: string; value: unknown }>(page, 'sharedSettings');
  return rows.find((r) => r.key === key || r.id === key)?.value ?? null;
}

async function addPlace(page: Page, name: string) {
  await page.getByRole('textbox', { name: /add place/i }).fill(name);
  await page.getByRole('button', { name: 'Add' }).click();
}
const settingsRow = (page: Page, name: string) =>
  page.locator('main li').filter({ has: page.locator('bdi', { hasText: name }) });

async function withPlaces(page: Page, baseURL: string | undefined, ...names: string[]) {
  await open(page, baseURL, '#/settings');
  for (const n of names) await addPlace(page, n);
}
async function goTo(page: Page, hash: string) {
  await page.evaluate((h) => (location.hash = h), hash);
}
const chip = (page: Page, name: string | RegExp) => page.locator('main').getByRole('button', { name });
const timeChip = (page: Page, label: RegExp) => page.locator('main').getByRole('button', { name: label });
const type = (page: Page, t: 'Wet' | 'Dirty' | 'Both') => page.locator('main').getByRole('button', { name: t, exact: true });
const toast = (page: Page) => page.getByRole('status').and(page.locator('.toast'));

test('F-03.4 / N-03 Home > Diaper > Wet / Dirty / Both: two taps each; type, Home, empty comment, start within 1 s', async ({ page, baseURL }) => {
  await page.clock.install(); // time runs as usual; the clock can also be moved on
  await open(page, baseURL);
  const taps: string[] = [];
  for (const t of ['Wet', 'Dirty', 'Both'] as const) {
    await goTo(page, '#/');
    await expect(page.getByRole('button', { name: 'Diaper' })).toBeVisible();
    const before = await page.evaluate(() => Date.now());
    await page.getByRole('button', { name: 'Diaper' }).click(); // tap 1
    // A choice can come up where Diaper was, and tapped at once there it is a double tap, ignored (ADR 0050, #190). The
    // page's clock is moved past the burst; no time is waited.
    await expect(type(page, t)).toBeVisible();
    await page.clock.runFor(BURST_WAIT_MS);
    await expectNewToast(page, () => type(page, t).click(), /logged/); // tap 2
    taps.push(t);
    const after = await page.evaluate(() => Date.now());
    const stored = [...(await entries(page))].sort((a, b) => a.start - b.start).at(-1)!; // newest by start
    expect(stored.kind).toBe('diaper');
    expect(stored.details.type).toBe(t.toLowerCase());
    expect(stored.location).toEqual({ placeId: 'home', name: 'Home' });
    expect(stored.comment).toBe('');
    expect(stored.start).toBeGreaterThanOrEqual(before - 1000);
    expect(stored.start).toBeLessThanOrEqual(after + 1000);
  }
  expect(await entries(page)).toHaveLength(3);
  expect(taps).toEqual(['Wet', 'Dirty', 'Both']);
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'ready');
  expect(new URL(page.url()).hash).toMatch(/^(#\/?)?$/); // back on Home after each save
});

test('F-06.10 "-15 min" (1 tap) then Wet stores start = the chip tap time - 15 min', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/log/diaper');
  await fixClock(page);
  await timeChip(page, /^[-−]15 min/).click();
  await expect(timeChip(page, /15 min ago/)).toHaveAttribute('aria-pressed', 'true');
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  const [e] = await entries(page);
  expect(e!.start).toBe(T_MS - 15 * MIN);
});

test.describe('F-06.10 every chip offset', () => {
  for (const [label, min] of [
    [/^[-−]5 min/, 5],
    [/^[-−]30 min/, 30],
    [/^[-−]1 h/, 60],
  ] as const) {
    test(`F-06.10 chip ${min} min stores start = now - ${min} min`, async ({ page, baseURL }) => {
      await open(page, baseURL, '#/log/diaper');
      await fixClock(page);
      await timeChip(page, label).click();
      await type(page, 'Dirty').click();
      await expect(toast(page)).toContainText(/logged/);
      expect((await entries(page))[0]!.start).toBe(T_MS - min * MIN);
    });
  }
});

test('F-06.11 "Other time" set to 3 h ago in the picker: stored start matches and startZone is the device zone', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/log/diaper');
  await fixClock(page);
  // 3 h before 10:00 PM EST = 7:00 PM EST = 2027-01-16T00:00Z
  await setTime(page, 'Time', '2027-01-15T19:00');
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  const [e] = await entries(page);
  expect(e!.start).toBe(Date.UTC(2027, 0, 16, 0, 0));
  expect(e!.startZone).toBe('America/New_York');
});

test('F-06.12 a picker time 10 min in the future shows "That time is in the future." and saves nothing', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/log/diaper');
  await fixClock(page);
  await setTime(page, 'Time', '2027-01-15T22:10');
  await type(page, 'Wet').click();
  await expect(page.getByRole('alert').filter({ hasText: 'That time is in the future.' })).toBeVisible();
  expect(await entries(page)).toHaveLength(0);
  expect(new URL(page.url()).hash).toBe('#/log/diaper');
  // the buttons work again after the message (one write per tap, never stuck disabled)
  await expect(type(page, 'Wet')).toBeEnabled();
});

test('F-06.12 a picker time exactly 5 min ahead is accepted (tolerance)', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/log/diaper');
  await fixClock(page);
  await setTime(page, 'Time', '2027-01-15T22:05');
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  expect(await entries(page)).toHaveLength(1);
});

test('F-08.3 a comment is stored trimmed; the textarea has maxlength 1000', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/log/diaper');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  const box = page.getByRole('textbox', { name: /comment/i });
  await expect(box).toHaveAttribute('maxlength', '1000');
  await box.fill('   Synthetic note\nline two   ');
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await entries(page))[0]!.comment).toBe('Synthetic note\nline two');
});

test('F-08.3 with no comment typed the stored comment is empty; whitespace only is also empty', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/log/diaper');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await page.getByRole('textbox', { name: /comment/i }).fill('   \n  ');
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await entries(page))[0]!.comment).toBe('');
});

test('F-16.14 one tap on a saved place chip selects it (aria-pressed); the entry has its placeId and name', async ({ page, baseURL }) => {
  await withPlaces(page, baseURL, 'Park', 'Daycare');
  await goTo(page, '#/log/diaper');
  await expect(chip(page, 'Home')).toHaveAttribute('aria-pressed', 'true');
  await chip(page, 'Park').click(); // one tap
  await expect(chip(page, 'Park')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, 'Home')).toHaveAttribute('aria-pressed', 'false');
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  const places = await getAll<{ id: string; name: string }>(page, 'places');
  const park = places.find((p) => p.name === 'Park')!;
  expect((await entries(page))[0]!.location).toEqual({ placeId: park.id, name: 'Park' });
});

test('F-16.15 "+ New" "Park" creates a place on save; next time "park" selects that place and adds none', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/log/diaper');
  await chip(page, '+ New').click();
  await page.getByRole('textbox', { name: /new place/i }).fill('Park');
  await page.getByRole('button', { name: 'Use' }).click();
  await expect(chip(page, /Park.*\(new\)/)).toHaveAttribute('aria-pressed', 'true');
  expect((await getAll(page, 'places')).map((p) => (p as { name: string }).name)).toEqual(['Home']); // not created yet
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  const places = await getAll<{ id: string; name: string }>(page, 'places');
  expect(places.map((p) => p.name).sort()).toEqual(['Home', 'Park']);
  const park = places.find((p) => p.name === 'Park')!;
  expect((await entries(page))[0]!.location).toEqual({ placeId: park.id, name: 'Park' });

  await goTo(page, '#/log/diaper');
  await chip(page, '+ New').click();
  await page.getByRole('textbox', { name: /new place/i }).fill('  park ');
  await page.getByRole('button', { name: 'Use' }).click();
  await expect(chip(page, /^Park$/)).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, /\(new\)/)).toHaveCount(0);
  await expectNewToast(page, () => type(page, 'Dirty').click(), /logged/);
  expect(await getAll(page, 'places')).toHaveLength(2);
  expect((await entries(page)).at(-1)!.location).toEqual({ placeId: park.id, name: 'Park' });
});

test('F-16.15 a cancelled form leaves no place behind', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/log/diaper');
  await chip(page, '+ New').click();
  await page.getByRole('textbox', { name: /new place/i }).fill('Never saved');
  await page.getByRole('button', { name: 'Use' }).click();
  await page.getByRole('button', { name: /back/i }).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  expect((await getAll<{ name: string }>(page, 'places')).map((p) => p.name)).toEqual(['Home']);
  expect(await entries(page)).toHaveLength(0);
});

test('F-19.8 a temporary default is the selected place on a new diaper; the entry is saved there (F-16 default applied)', async ({ page, baseURL }) => {
  await withPlaces(page, baseURL, 'Grandma');
  await settingsRow(page, 'Grandma').getByRole('button', { name: 'Use as default' }).click();
  await goTo(page, '#/log/diaper');
  await expect(chip(page, 'Grandma')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(STATUS)).toHaveCount(0); // no banner on a log route
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  const grandma = (await getAll<{ id: string; name: string }>(page, 'places')).find((p) => p.name === 'Grandma')!;
  expect((await entries(page))[0]!.location).toEqual({ placeId: grandma.id, name: 'Grandma' });
});

test('F-19.10 (#24 item 3) after the banner Clear, a new diaper gets Home, not the cleared place', async ({ page, baseURL }) => {
  await withPlaces(page, baseURL, 'Grandma');
  await settingsRow(page, 'Grandma').getByRole('button', { name: 'Use as default' }).click();
  await goTo(page, '#/');
  await page.locator('#app > *:not(main)').getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('#app > *:not(main)').getByText(STATUS)).toHaveCount(0);
  await page.getByRole('button', { name: 'Diaper' }).click();
  await page.waitForTimeout(450); // Home is longer than the screen: the next tap can land where this one was, and at once that is a double tap (ADR 0050).
  await expect(chip(page, 'Home')).toHaveAttribute('aria-pressed', 'true');
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await entries(page))[0]!.location).toEqual({ placeId: 'home', name: 'Home' });
});

test('F-19.10 (#24 item 6) Clear, Remove that place, then Undo keeps Home', async ({ page, baseURL }) => {
  await withPlaces(page, baseURL, 'Grandma');
  await settingsRow(page, 'Grandma').getByRole('button', { name: 'Use as default' }).click();
  await page.locator('main').getByRole('button', { name: 'Clear', exact: true }).click();
  const undo = page.getByRole('status').filter({ hasText: 'New entries go to Home again' }).getByRole('button', { name: 'Undo' });
  await expect(undo).toBeVisible();
  await settingsRow(page, 'Grandma').getByRole('button', { name: 'Remove' }).click();
  await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
  await settingsRow(page, 'Grandma').getByRole('button', { name: 'Remove' }).click(); // inline confirm
  await expect(settingsRow(page, 'Grandma')).toHaveCount(0);
  await expect(undo).toBeVisible(); // still inside the 6 s window; Undo is required, not optional
  await undo.click();
  expect(await readSetting(page, 'tempLocation')).toBeNull();
  await goTo(page, '#/log/diaper');
  await expect(chip(page, 'Home')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, 'Grandma')).toHaveCount(0);
  await goTo(page, '#/');
  await expect(page.getByText(STATUS)).toHaveCount(0);
});

test('F-19.12 "until I clear it" + Wet saves at that place, shows the banner on Home, and the next entry defaults to it', async ({ page, baseURL }) => {
  await withPlaces(page, baseURL, 'Daycare');
  await goTo(page, '#/log/diaper');
  const box = page.getByRole('checkbox', { name: /until I clear it/i });
  await expect(box).toHaveCount(0); // only shown when the selection differs from the default
  await chip(page, 'Daycare').click();
  await expect(box).toBeVisible();
  await expect(box).not.toBeChecked();
  await box.check();
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  const daycare = (await getAll<{ id: string; name: string }>(page, 'places')).find((p) => p.name === 'Daycare')!;
  expect((await entries(page))[0]!.location).toEqual({ placeId: daycare.id, name: 'Daycare' });
  await expect(page.locator('#app > *:not(main)').getByText(STATUS)).toBeVisible();
  await expect(page.locator('#app > *:not(main)').locator('bdi', { hasText: 'Daycare' })).toBeVisible();
  await page.getByRole('button', { name: 'Diaper' }).click();
  await expect(chip(page, 'Daycare')).toHaveAttribute('aria-pressed', 'true');
  await expectNewToast(page, () => type(page, 'Dirty').click(), /logged/);
  expect((await entries(page)).at(-1)!.location.name).toBe('Daycare');
});

test('F-19.12 without the box the default is not changed; a failed or unchecked save leaves no banner', async ({ page, baseURL }) => {
  await withPlaces(page, baseURL, 'Daycare');
  await goTo(page, '#/log/diaper');
  await chip(page, 'Daycare').click();
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  expect(await readSetting(page, 'tempLocation')).toBeNull();
  await expect(page.getByText(STATUS)).toHaveCount(0);
});

test('F-03.5 a double tap on Wet stores exactly one entry', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/log/diaper');
  await type(page, 'Wet').dblclick();
  await expect(toast(page)).toContainText(/logged/);
  await page.waitForTimeout(300);
  expect(await entries(page)).toHaveLength(1);
});

test('F-06.16 a dirty form + Back asks "Discard this entry?"; Keep editing stays; Discard leaves; history.back() is caught', async ({ page, baseURL }) => {
  await open(page, baseURL);
  await page.getByRole('button', { name: 'Diaper' }).click();
  // a clean form leaves at once
  await page.getByRole('button', { name: /back/i }).click();
  await expect(page.getByRole('button', { name: 'Diaper' })).toBeVisible();

  await page.getByRole('button', { name: 'Diaper' }).click();
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await page.getByRole('textbox', { name: /comment/i }).fill('typed');
  await page.getByRole('button', { name: /back/i }).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByText('Discard this entry?')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: /comment/i })).toHaveValue('typed');
  expect(new URL(page.url()).hash).toBe('#/log/diaper');

  await page.evaluate(() => history.back());
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/log/diaper'); // the old hash was put back
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('button', { name: 'Diaper' })).toBeVisible();
  expect(await entries(page)).toHaveLength(0);
});

test('F-06.16 a time chip alone makes the form dirty (leaving asks); a saved form leaves without asking', async ({ page, baseURL }) => {
  await open(page, baseURL);
  await page.getByRole('button', { name: 'Diaper' }).click();
  await timeChip(page, /^[-−]5 min/).click();
  await page.getByRole('button', { name: /back/i }).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  await expect(page.getByText('Discard this entry?')).toHaveCount(0);
  expect(await entries(page)).toHaveLength(1);
});

test('F-04.U6 N-01.15 the nav bar is present on every log route', async ({ page, baseURL }) => {
  await open(page, baseURL);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  for (const kind of ['diaper', 'feed', 'sleep']) {
    await goTo(page, `#/log/${kind}`);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  }
  await goTo(page, '#/');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
});

test('N-01.1 every button, chip, input and textarea on the diaper form and its toast is at least 60 px tall; Wet/Dirty/Both and Home quick-log at least 72', async ({ page, baseURL }) => {
  await open(page, baseURL);
  for (const name of ['Feed', 'Sleep', 'Diaper']) {
    const box = await page.getByRole('button', { name }).boundingBox();
    expect(box!.height, `Home ${name}`).toBeGreaterThanOrEqual(72);
  }
  await page.getByRole('button', { name: 'Diaper' }).click();
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await chip(page, '+ New').click();
  const controls = (await measureControls(page, FORM_CONTROLS)).filter((c) => c.shown);
  expect(controls.length).toBeGreaterThanOrEqual(10); // 3 type + 6 time (5 chips + picker) + comment + location chips ...
  for (const c of controls) expect(c.height, `control "${c.label}"`).toBeGreaterThanOrEqual(60);
  for (const t of ['Wet', 'Dirty', 'Both'] as const) {
    expect((await type(page, t).boundingBox())!.height, t).toBeGreaterThanOrEqual(72);
  }
  await type(page, 'Wet').click();
  const edit = toast(page).getByRole('button', { name: 'Edit' });
  await expect(edit).toBeVisible();
  expect((await edit.boundingBox())!.height).toBeGreaterThanOrEqual(60);
});

test('N-01.1 the "until I clear it" checkbox row is at least 60 px tall', async ({ page, baseURL }) => {
  await withPlaces(page, baseURL, 'Park');
  await goTo(page, '#/log/diaper');
  await chip(page, 'Park').click();
  const row = page.locator('main label').filter({ has: page.getByRole('checkbox', { name: /until I clear it/i }) });
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(60);
});

// The #6 "lower half" reach check was replaced by N-01.8 (top-third rule and fit without scrolling) in tests/integration/layout.spec.ts (#34).

test('P-09.S10 a place named <b>x</b> and a comment <img src=x onerror=alert(1)> show as literal text; no element, no dialog', async ({ page, baseURL }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(e.violatedDirective));
  });
  const place = '<b>x</b>';
  const comment = '<img src=x onerror=alert(1)>';
  await open(page, baseURL, '#/log/diaper');
  await chip(page, '+ New').click();
  await page.getByRole('textbox', { name: /new place/i }).fill(place);
  await page.getByRole('button', { name: 'Use' }).click();
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await page.getByRole('textbox', { name: /comment/i }).fill(comment);
  await expect(page.locator('main bdi', { hasText: place })).toHaveText(new RegExp(place.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  expect(await page.locator('main b, main img').count()).toBe(0);
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  const [e] = await entries(page);
  expect(e!.location.name).toBe(place);
  expect(e!.comment).toBe(comment);
  await goTo(page, '#/log/diaper');
  await expect(page.locator('main bdi', { hasText: place }).first()).toHaveText(place);
  expect(await page.locator('main b, main img, #app b, #app img').count()).toBe(0);
  await page.waitForTimeout(200);
  expect(dialogs).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
});

test('P-09.S11 every location chip name is a bdi element; a right-to-left place name does not reorder app text', async ({ page, baseURL }) => {
  const hebrew = 'שלום בית'; // synthetic Hebrew letters
  await withPlaces(page, baseURL, hebrew);
  await goTo(page, '#/log/diaper');
  // Place chips only: the siblings of "+ New". Time chips are toggles too but hold no user text.
  await expect(chip(page, 'Home')).toBeVisible();
  await expect(page.locator('main bdi', { hasText: hebrew }).first()).toBeVisible(); // async mount done
  const chips = chip(page, '+ New').locator('xpath=..').locator(':scope > [aria-pressed]');
  const total = await chips.count();
  expect(total).toBeGreaterThanOrEqual(2); // Home and the Hebrew place
  for (let i = 0; i < total; i++) {
    expect(await chips.nth(i).locator('bdi').count(), `chip ${i} has a bdi`).toBeGreaterThanOrEqual(1);
  }
  await expect(chip(page, 'Home')).toBeVisible();
  await expect(page.locator('main bdi', { hasText: hebrew }).first()).toBeVisible();
  // word order: the name is isolated in its bdi and holds the whole chip text
  const hebrewChip = chips.filter({ has: page.locator('bdi', { hasText: hebrew }) });
  const parts = await hebrewChip.first().evaluate((el) => {
    const b = el.querySelector('bdi')!;
    return { before: b.previousSibling?.textContent ?? '', after: b.nextSibling?.textContent ?? '', name: b.textContent, tag: b.tagName };
  });
  expect(parts).toEqual({ before: '', after: '', name: hebrew, tag: 'BDI' });
  // a typed new place shows "<name> (new)": the name stays first, the app word "(new)" stays after the bdi
  const newName = 'שלום חדש';
  await chip(page, '+ New').click();
  await page.getByRole('textbox', { name: /new place/i }).fill(newName);
  await page.getByRole('button', { name: 'Use' }).click();
  const newChip = chip(page, /\(new\)/);
  const order = await newChip.evaluate((el) => {
    const b = el.querySelector('bdi')!;
    return { nameFirst: el.firstChild === b, after: (b.nextSibling?.textContent ?? '').trim(), name: b.textContent };
  });
  expect(order).toEqual({ nameFirst: true, after: '(new)', name: newName });
});

test('P-09.S12 a sentinel place and comment never appear in a console message or page error, including on a validation error', async ({ page, baseURL }) => {
  const seen: string[] = [];
  page.on('console', (m) => seen.push(m.text()));
  page.on('pageerror', (e) => seen.push(String(e.message)));
  await open(page, baseURL, '#/log/diaper');
  await fixClock(page);
  await chip(page, '+ New').click();
  await page.getByRole('textbox', { name: /new place/i }).fill('ZZSENTINEL');
  await page.getByRole('button', { name: 'Use' }).click();
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await page.getByRole('textbox', { name: /comment/i }).fill('ZZSENTINEL comment');
  await setTime(page, 'Time', '2027-01-15T22:30'); // future: validation message
  await type(page, 'Wet').click();
  await expect(page.getByRole('alert').filter({ hasText: 'That time is in the future.' })).toBeVisible();
  await setTime(page, 'Time', '2027-01-15T21:30');
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await entries(page))[0]!.location.name).toBe('ZZSENTINEL'); // not vacuous
  expect(seen.filter((t) => t.toLowerCase().includes('zzsentinel'))).toEqual([]);
  expect(await page.locator('main [role="alert"], main .field-error').allTextContents()).not.toContain('ZZSENTINEL');
});

test('N-01.11 Home quick log: Feed and Solids share the first row (Feed left), Sleep and Diaper (Sleep left) share the second, at 390 px and at 320 px, also with larger text, with no wrapped label or overflow', async ({ page, baseURL }) => {
  for (const [width, font] of [[390, ''], [320, ''], [320, '20px']] as const) {
    await page.setViewportSize({ width, height: 800 });
    await open(page, baseURL);
    await page.evaluate((f) => (document.body.style.fontSize = f), font);
    const q = page.getByRole('region', { name: 'Quick log' });
    const box = async (name: string) => (await q.getByRole('button', { name, exact: true }).boundingBox())!;
    const [feed, solids, sleep, diaper, grid] = [await box('Feed'), await box('Solids'), await box('Sleep'), await box('Diaper'), (await q.boundingBox())!];
    expect(Math.abs(feed.y - solids.y), `top ${width}`).toBeLessThan(1);
    expect(feed.x).toBeLessThan(solids.x);
    expect(Math.abs(feed.width - solids.width)).toBeLessThan(2);
    expect(feed.width).toBeLessThan(grid.width * 0.55);
    expect(sleep.y).toBeGreaterThan(feed.y + feed.height - 1);
    expect(Math.abs(sleep.y - diaper.y), `second row ${width}`).toBeLessThan(1);
    expect(sleep.x).toBeLessThan(diaper.x);
    expect(Math.abs(sleep.width - diaper.width)).toBeLessThan(2);
    expect(sleep.width).toBeLessThan(grid.width * 0.55);
    for (const b of [feed, solids, sleep, diaper]) {
      expect(b.height).toBeGreaterThanOrEqual(72);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(width);
    }
    const wraps = await q.getByRole('button').evaluateAll((els) => els.some((e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight));
    expect(wraps).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
