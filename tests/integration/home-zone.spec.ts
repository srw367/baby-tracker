// #133 Settings > Home time zone (D-11). WebKit, iPhone profile, against `vite preview` of the production build.
// Synthetic data only. T = 2027-01-16T03:00Z = 10:00 PM Eastern on 15 January.
import { test, expect, devices, type Page } from '@playwright/test';
import { stored } from '../fixtures/export-builders';
import { temperature } from '../fixtures/phase-1b';
import {
  allEntries, btn, fixClock, getAll, goTo, HOUR, main, MIN, open, putRaw, seedDiaper, seedSleep, setNow, T,
} from './support';
import { asFile, envelope, installShareStub, openImport, pickFile, sharedFiles, zoneSetting } from './transfer-support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const at = (iso: string) => Date.parse(iso);
const CHI = 'America/Chicago';
const picker = (page: Page) => main(page).getByRole('combobox', { name: 'Home time zone' });
const nowLine = (page: Page) => main(page).locator('.zone-now');
const card = (page: Page, name: string) => main(page).getByRole('region', { name, exact: true });
const setting = async (page: Page) =>
  (await getAll<{ key: string; value: unknown; localSeq: number }>(page, 'sharedSettings')).find((s) => s.key === 'homeZone')!;
const putZone = (page: Page, value: string) =>
  putRaw(page, 'sharedSettings', stored({ key: 'homeZone', value, schemaVersion: 3, updatedAt: T, rev: null }));

async function choose(page: Page, zone: string) {
  await goTo(page, '#/settings');
  await picker(page).selectOption(zone);
  await expect.poll(async () => (await setting(page)).value).toBe(zone);
}

test('D-11.14 Settings shows the current zone in plain words with its time, the note, and US zones first', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await expect(main(page).getByRole('heading', { name: 'Home time zone' })).toBeVisible();
  await expect(nowLine(page)).toHaveText('Eastern · 10:00 PM');
  await expect(picker(page)).toHaveValue('America/New_York');
  await expect(main(page).getByText("Days and totals use this time zone. Your entries don't change.")).toBeVisible();
  const options = await picker(page).locator('option').allTextContents();
  expect(options.slice(0, 7)).toEqual(['Eastern', 'Central', 'Mountain', 'Arizona', 'Pacific', 'Alaska', 'Hawaii']);
  expect(options.length).toBeGreaterThan(300);
  expect(options).toContain('Europe/London');
  const box = (await picker(page).boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(48);
  await setNow(context, T + 5 * MIN);
  await expect(nowLine(page)).toHaveText('Eastern · 10:05 PM');
});

test('D-11.11 the choice applies at once and persists after a reload; the nav stays on screen', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await picker(page).focus();
  await picker(page).selectOption(CHI);
  await expect(nowLine(page)).toHaveText('Central · 9:00 PM');
  await expect(page.locator('nav')).toBeVisible();
  await page.reload();
  await expect(nowLine(page)).toHaveText('Central · 9:00 PM');
  await expect(picker(page)).toHaveValue(CHI);
});

test('D-11.2 an entry near midnight moves to the other day on Home and Timeline and back; no stored record changes', async ({ page, context, baseURL }) => {
  await fixClock(context, at('2027-01-16T06:30:00Z'));
  await open(page, baseURL);
  await seedDiaper(page, { start: at('2027-01-16T05:30:00Z') }); // 00:30 Eastern, 11:30 PM Central
  await open(page, baseURL);
  const before = await allEntries(page);
  await expect(card(page, 'Diapers')).toContainText('Diapers · 1');

  await choose(page, CHI);
  await goTo(page, '#/');
  await expect(card(page, 'Diapers')).toContainText('Diapers · 0');
  await goTo(page, '#/timeline/2027-01-15');
  await expect(main(page).locator('.timeline-row')).toContainText('11:30 PM');
  await expect(main(page).locator('.day-zone')).toHaveText('CT');

  await choose(page, 'America/New_York');
  await goTo(page, '#/');
  await expect(card(page, 'Diapers')).toContainText('Diapers · 1');
  await goTo(page, '#/timeline');
  await expect(main(page).locator('.timeline-row')).toContainText('12:30 AM');
  expect(await allEntries(page)).toEqual(before);
});

test('D-11.12 a running sleep keeps its elapsed time and stored record across a change', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { start: T - 2 * HOUR });
  await open(page, baseURL);
  const timer = main(page).locator('.timer-card');
  await expect(timer).toContainText(/2 h|2:00/);
  const shown = await timer.innerText();
  const before = await allEntries(page);
  await choose(page, 'Pacific/Honolulu');
  await goTo(page, '#/');
  await expect(timer).toHaveText(shown, { useInnerText: true });
  expect(await allEntries(page)).toEqual(before);
});

test('D-11.13 a spring-forward night after a change: still 7 h, shown in the new zone', async ({ page, context, baseURL }) => {
  await fixClock(context, at('2027-03-14T14:00:00Z'));
  await open(page, baseURL);
  await seedSleep(page, { start: at('2027-03-14T03:00:00Z'), end: at('2027-03-14T10:00:00Z') });
  await choose(page, CHI);
  await goTo(page, '#/');
  await expect(card(page, 'Last night')).toContainText(/7 ?h( 0 ?m(in)?)? asleep/);
  await expect(card(page, 'Last night')).toContainText('9:00 PM');
  await expect(card(page, 'Last night')).toContainText('5:00 AM');
});

test('D-11.15 forms opened after a change label days and times in the new zone', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 98.5, unit: 'f' } }, { start: T - 5 * HOUR })));
  await goTo(page, '#/log/temperature');
  await expect(main(page)).toContainText('Jan 15, 5:00 PM');
  await choose(page, CHI);
  await goTo(page, '#/log/temperature');
  await expect(main(page)).toContainText('Jan 15, 4:00 PM CT (5:00 PM EST)');
});

test.describe('D-11 phone in another zone', () => {
  test.use({ timezoneId: 'Asia/Kolkata' });

  test('D-11.16 the phone zone never changes the home zone; only the parent does', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await expect(nowLine(page)).toHaveText('Eastern · 10:00 PM');
    await page.reload();
    await expect(picker(page)).toHaveValue('America/New_York');
    expect(await setting(page)).toMatchObject({ value: 'America/New_York', localSeq: 1 });
    await choose(page, 'America/Los_Angeles');
    await page.reload();
    await expect(nowLine(page)).toHaveText('Pacific · 7:00 PM');
    // The entry form still takes the time where the phone is, and says so.
    await goTo(page, '#/log/diaper');
    await expect(main(page).getByRole('group', { name: 'Time' })).toContainText(/Now · 8:30 AM GMT\+5:30/);
  });
});

for (const odd of ['US/Pacific', '+05:30']) {
  test(`D-11.9 an imported zone outside the list (${odd}) is shown and kept until the parent picks another`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await putZone(page, odd);
    await open(page, baseURL, '#/settings');
    await expect(picker(page)).toHaveValue(odd);
    await expect(nowLine(page)).toHaveText(`${odd} · ${odd === '+05:30' ? '8:30 AM' : '7:00 PM'}`);
    await page.reload();
    await expect(picker(page)).toHaveValue(odd);
    expect((await setting(page)).value).toBe(odd);
    await choose(page, CHI);
    await expect(nowLine(page)).toHaveText('Central · 9:00 PM');
  });
}

test('D-11.17 a failed write says so and shows the stored zone', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await expect(picker(page)).toBeEnabled();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await picker(page).selectOption(CHI);
  await expect(main(page).getByRole('alert').filter({ hasText: "Couldn't save. Try again." })).toBeVisible();
  await expect(picker(page)).toHaveValue('America/New_York');
  await expect(nowLine(page)).toHaveText('Eastern · 10:00 PM');
});

test('D-11.18 a CSV prepared before a change is dropped; the next one uses the new zone for day_home', async ({ page, context, baseURL }) => {
  await installShareStub(page, 'share');
  await fixClock(context, at('2027-01-16T12:00:00Z'));
  await open(page, baseURL);
  await seedDiaper(page, { start: at('2027-01-16T05:30:00Z') });
  await open(page, baseURL, '#/settings');
  await btn(page, 'Export spreadsheet (CSV)').click();
  await expect(btn(page, 'Save file')).toBeVisible();
  await picker(page).selectOption(CHI);
  await expect(btn(page, 'Save file')).toHaveCount(0);
  await btn(page, 'Export spreadsheet (CSV)').click();
  await btn(page, 'Save file').click();
  await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
  const [file] = await sharedFiles(page);
  expect(file!.text).toContain('2027-01-15 23:30');
  expect(file!.text).toContain(CHI);
});

test('D-11.19 offline: the whole list is there and a choice is saved (P-01)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await page.goto(baseURL ?? '/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await choose(page, 'Europe/London');
  await expect(nowLine(page)).toHaveText('Europe/London · 3:00 AM');
  expect(await picker(page).locator('option').count()).toBeGreaterThan(300);
  await page.reload();
  await expect(picker(page)).toHaveValue('Europe/London');
});

// #134: the change reaches screens that are already open in another tab, with no reload there.
for (const screen of ['Home', 'Timeline'] as const) {
  test(`D-11.20 an open ${screen} follows a home zone change made in a second tab, and back`, async ({ page, context, baseURL }) => {
    await fixClock(context, at('2027-01-16T06:30:00Z')); // 1:30 AM on the 16th Eastern, 12:30 AM Central
    await open(page, baseURL);
    await seedDiaper(page, { start: at('2027-01-16T05:30:00Z') }); // 12:30 AM on the 16th Eastern, 11:30 PM on the 15th Central
    await open(page, baseURL, screen === 'Home' ? '' : '#/timeline/2027-01-16');
    const shows = async (zone: 'eastern' | 'central') => {
      if (screen === 'Home') {
        await expect(card(page, 'Diapers')).toContainText(zone === 'eastern' ? 'Diapers · 1' : 'Diapers · 0');
        return;
      }
      await expect(main(page).locator('.timeline-row')).toHaveCount(zone === 'eastern' ? 1 : 0);
      if (zone === 'eastern') await expect(main(page).locator('.timeline-row')).toContainText('12:30 AM');
    };
    await shows('eastern');
    await page.evaluate(() => ((window as unknown as { __same?: number }).__same = 1));

    const second = await context.newPage();
    await open(second, baseURL, '#/settings');
    await choose(second, CHI);
    await shows('central');
    await choose(second, 'America/New_York');
    await shows('eastern');
    expect(await page.evaluate(() => (window as unknown as { __same?: number }).__same), 'the first tab never reloaded').toBe(1);
  });
}

async function importZone(page: Page, baseURL: string | undefined, zone: string) {
  await openImport(page, baseURL);
  await pickFile(page, asFile(envelope({ sharedSettings: [zoneSetting(zone)] })));
}

test('D-11.21 a chosen zone survives importing a file with another zone', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await choose(page, CHI);
  const before = await setting(page);
  await importZone(page, baseURL, 'America/Los_Angeles');
  await expect(main(page).getByText('Everything in this file is already on this phone.')).toBeVisible();
  await expect(main(page).getByRole('button', { name: /^Import (\d|settings)/ })).toHaveCount(0); // nothing to write
  expect(await setting(page)).toEqual(before);
  await goTo(page, '#/settings');
  await expect(picker(page)).toHaveValue(CHI);
});

test('D-11.22 an untouched default zone is replaced by the zone of an imported file', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  expect(await setting(page)).toMatchObject({ value: 'America/New_York', localSeq: 1 });
  await importZone(page, baseURL, CHI);
  await main(page).getByRole('button', { name: 'Import settings', exact: true }).click();
  await expect.poll(async () => (await setting(page)).value).toBe(CHI);
  await goTo(page, '#/settings');
  await expect(picker(page)).toHaveValue(CHI);
  await expect(nowLine(page)).toHaveText('Central · 9:00 PM');
});
