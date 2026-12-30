import { test, expect, devices } from '@playwright/test';
import { HOUR, MIN, T, asFile, envelope, fileDiaper, fixClock, getAll, importButton, main, open, openImport, pickFile } from './transfer-support';

// Two running timers of one kind (ADR 0076): a backup of a synced phone holds the nap or feed each phone started. Both come
// in, Home shows both, and each can be switched, stopped and undone while the other runs. Made-up data only.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const FIRST = '00000001-0000-4000-8000-000000000001';
const SECOND = '00000002-0000-4000-8000-000000000002';
const OTHER_PHONE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const feed = (id: string, start: number, over: Record<string, unknown> = {}) => ({
  ...fileDiaper(id, start),
  kind: 'feed',
  running: 1,
  details: { method: 'breast', segments: [{ side: 'left', start, startZone: 'America/New_York', end: null, endZone: null }] },
  ...over,
});

test('F-04 D-09 two running feeds from a backup both show on Home; each is switched, stopped and undone', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await openImport(page, baseURL);
  await pickFile(page, asFile(envelope({ entries: [feed(FIRST, T - HOUR), feed(SECOND, T - 20 * MIN, { createdBy: OTHER_PHONE })] })));
  await importButton(page).click();
  // Leaving before the summary would reload the page in the middle of the import.
  await expect(main(page).getByText(/Imported: .*2 new/)).toBeVisible();
  await open(page, baseURL, '#/');
  const cards = main(page).locator('.timer-card');
  await expect(cards).toHaveCount(2);
  const running = async () => (await getAll<{ id: string; running: number }>(page, 'entries')).filter((e) => e.running === 1).map((e) => e.id).sort();

  await cards.first().getByRole('button', { name: 'Switch to Right' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(cards.first().getByRole('button', { name: 'Switch to Right' })).toBeEnabled();

  await cards.first().getByRole('button', { name: 'Stop' }).click();
  await expect(cards).toHaveCount(1);
  expect(await running()).toEqual([SECOND]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(cards).toHaveCount(2);
  expect(await running()).toEqual([FIRST, SECOND]);

  for (const left of [1, 0]) {
    await cards.first().getByRole('button', { name: 'Stop' }).click();
    await expect(cards).toHaveCount(left);
  }
  expect(await running()).toEqual([]);
});
