// #156b in the browser, only what a unit test can't show: the upgrade of a phone's version 3 data in WebKit (N-07.34),
// the Settings line for the reserved `baby` setting (S-07.5), and the Stop of a running outing on Home (F-14.7).
// Synthetic data only; the birth date and sex are made up.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { fRunningOuting } from '../fixtures/growth-outing';
import { fixClock, getAll, open, putRaw, timers } from './support';
import { storedAt } from './updating-support';

type Row = Record<string, unknown>;
// The frozen version 3 sample, read as a file: Playwright's loader won't import JSON through schema/v3.ts.
const v3Sample = JSON.parse(readFileSync(new URL('../fixtures/exports/v3-sample.json', import.meta.url), 'utf8')) as {
  exportedBy: string; entries: Row[]; places: Row[]; sharedSettings: Row[];
};
const local = (rows: object[]) => rows.map((r, i) => ({ ...(r as Row), dirty: 1, localSeq: i + 1 }));
const sorted = (rows: Row[]) => [...rows].sort((a, b) => String(a.id ?? a.key).localeCompare(String(b.id ?? b.key)));

test('N-07.34 from version 3 every raw record carries version 5 after the upgrade, and nothing else changed', async ({ page, context, baseURL }) => {
  const records = {
    entries: local(v3Sample.entries),
    places: local(v3Sample.places),
    sharedSettings: local(v3Sample.sharedSettings),
    deviceMeta: [{ key: 'deviceId', value: v3Sample.exportedBy }],
  };
  await storedAt(context, baseURL, page, 3, records);

  await open(page, baseURL);

  for (const store of ['entries', 'places', 'sharedSettings'] as const) {
    const expected = records[store].map((r) => ({ ...r, schemaVersion: 5 }));
    expect(sorted(await getAll<Row>(page, store)), store).toEqual(sorted(expected));
  }
});

const SAVED = "Baby's birth date and sex are saved.";
const QUESTION = "Clear the baby's birth date and sex?";
const VALUES = /2026-03-04|Mar 4|March 4|female/i;

test('S-07.5 Settings shows the line and Clear only when a value is stored; Clear asks, then stores null; no value is shown or logged', async ({ page, baseURL }) => {
  const said: string[] = [];
  page.on('console', (m) => said.push(m.text()));
  page.on('pageerror', (e) => said.push(e.message));
  const main = page.locator('main');
  const clear = page.getByRole('button', { name: 'Clear', exact: true });
  const baby = async () => (await getAll<Row>(page, 'sharedSettings')).find((s) => s.key === 'baby');

  await open(page, baseURL, '#/settings');
  await expect(main.getByText(SAVED)).toHaveCount(0);
  await expect(clear).toHaveCount(0);

  await putRaw(page, 'sharedSettings', {
    key: 'baby', value: { birthDate: '2026-03-04', sex: 'female' }, schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.UTC(2027, 0, 1), rev: null, dirty: 1, localSeq: 1,
  });
  await open(page, baseURL, '#/settings');
  await expect(main.getByText(SAVED)).toBeVisible();
  await expect(main).not.toContainText(VALUES);

  await clear.click();
  await expect(page.getByText(QUESTION)).toBeVisible();
  await expect(main).not.toContainText(VALUES);
  expect((await baby())!.value).not.toBeNull(); // asked, not yet done
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText(QUESTION)).toBeHidden();
  expect((await baby())!.localSeq).toBe(1);

  await clear.click();
  await clear.last().click(); // the confirming button
  await expect.poll(async () => (await baby())?.value, { message: 'stored as null, the record kept' }).toBeNull();
  expect(await baby()).toMatchObject({ key: 'baby', value: null, localSeq: 2, dirty: 1 });
  await expect(main.getByText(SAVED)).toHaveCount(0);
  await open(page, baseURL, '#/settings');
  await expect(main.getByText(SAVED)).toHaveCount(0);
  await expect(clear).toHaveCount(0);
  expect(said.filter((line) => VALUES.test(line))).toEqual([]);
});

test('F-14.7 the card of a running walk says Walk, and so does the toast after Stop', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', { ...fRunningOuting(1, 'walk'), schemaVersion: SCHEMA_VERSION, dirty: 1, localSeq: 1 });
  await open(page, baseURL);

  await expect(timers(page)).toContainText('Walk');
  await expect(timers(page)).not.toContainText('Bottle');
  await timers(page).getByRole('button', { name: 'Stop', exact: true }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Walk stopped' })).toBeVisible();
  await expect.poll(async () => (await getAll<Row>(page, 'entries'))[0]!.running).toBe(0);
});

// PM decision on #156b: a stored value that can't be read must still be removable, and none of it is shown.
test("S-07.5 a birth date and sex that can't be read are named without their values, and Clear removes them", async ({ page, baseURL }) => {
  const said: string[] = [];
  page.on('console', (m) => said.push(m.text()));
  page.on('pageerror', (e) => said.push(e.message));
  const main = page.locator('main');
  const clear = page.getByRole('button', { name: 'Clear', exact: true });
  const baby = async () => (await getAll<Row>(page, 'sharedSettings')).find((s) => s.key === 'baby');
  const unreadable = "A birth date and sex are stored but can't be read.";
  const values = /2026-02-30|Feb 30|February|female/i;

  await open(page, baseURL, '#/settings');
  await putRaw(page, 'sharedSettings', {
    key: 'baby', value: { birthDate: '2026-02-30', sex: 'female' }, schemaVersion: SCHEMA_VERSION,
    updatedAt: Date.UTC(2027, 0, 1), rev: null, dirty: 1, localSeq: 1,
  });
  await open(page, baseURL, '#/settings');
  await expect(main.getByText(unreadable)).toBeVisible();
  await expect(main.getByText(SAVED)).toHaveCount(0);
  await expect(main).not.toContainText(values);

  await clear.click();
  await expect(page.getByText(QUESTION)).toBeVisible();
  await expect(main).not.toContainText(values);
  await clear.last().click();
  await expect.poll(async () => (await baby())?.value).toBeNull();
  await expect(main.getByText(unreadable)).toHaveCount(0);
  await expect(clear).toHaveCount(0);
  expect(said.filter((line) => values.test(line))).toEqual([]);
});
