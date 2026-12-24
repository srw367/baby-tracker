// #112 part 2 (design data-model-and-storage.md 7.4.2 to 7.4.4 and 7.4.6, ADR 0049; pwa-shell.md 9.5 for the watchdog):
// the "Updating your data" screen, no timeout once the upgrade has started, and what may and may not end it.
// The upgrade under test is version 2 (or 1) to the current one, held with updating-support.ts. Synthetic data only.
import { dumpAll, errorScreen, openAtV2, pauseClock, ready, test, upgraded } from './second-tab-support';
import { expect } from '@playwright/test';
import { STORE_DB, controlled, open } from './support';
import {
  ADVICE,
  BODY,
  SENTINEL,
  TITLE,
  currentStamp,
  done,
  expectUpdating,
  held,
  installClock,
  instrument,
  loads,
  probe,
  release,
  setVisibility,
  statusTexts,
  storedAt,
  strayErrors,
  updating,
  v1History,
  v2History,
} from './updating-support';
import { KEEP_LINE, NEWER, TITLE as NEWER_TITLE, blankPage, retry, snapshot } from './version-support';

const FAILED_TITLE = 'The app could not update your data';
const QUOTA_TITLE = 'The phone is out of storage';
const byKey = (rows: Record<string, unknown>[]) => [...rows].sort((a, b) => String(a.id ?? a.key).localeCompare(String(b.id ?? b.key)));

// ---------------------------------------------------------------- the screen

test('N-07.21 5,000 records, the page clock moved past 4 s: the updating screen with no button, no error screen, and the app opens by itself with every record once', async ({ page, context, baseURL }) => {
  test.setTimeout(90_000); // the value N-07.13 already uses: 5,000 records take real seconds in WebKit
  await installClock(context);
  const records = v2History(5000);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { holdAt: 1200 });
  await page.goto(baseURL!);
  await held(page, 1200);

  await expectUpdating(page);
  await expect(updating(page)).toContainText(done(1200));
  await page.clock.runFor(10_000);
  await expectUpdating(page);
  await expect(page.locator('body'), 'a count, never data').not.toContainText(SENTINEL);
  expect(await probe(page, '__errorScreens')).toBe(0);

  await release(page);
  await ready(page).waitFor();
  await expect(updating(page)).toHaveCount(0);
  expect(await probe(page, '__errorScreens')).toBe(0);
  expect(await probe(page, '__appStarts')).toBe(1);
  expect(await loads(page)).toBe(1);
  const after = await dumpAll(page);
  expect(after.entries).toHaveLength(5000);
  expect(after).toEqual(upgraded(records));
});

test('N-07.32 the updating screen, also with the advice, carries the keep line and never offers deletion', async ({ page, context, baseURL }) => {
  await installClock(context);
  await storedAt(context, baseURL, page, 2, v2History(600));
  await instrument(page, { holdAt: 200 });
  await page.goto(baseURL!);
  await held(page, 200);
  const noDeletion = async () => {
    const text = (await updating(page).innerText()).replace(KEEP_LINE, '');
    expect(text).not.toMatch(/delete|erase|clear|reset|remove|reinstall/i);
  };
  await expectUpdating(page);
  await noDeletion();

  await page.clock.runFor(121_000);

  await expect(updating(page)).toContainText(ADVICE);
  await expectUpdating(page);
  await noDeletion();
});

test('N-07.35 the count rises; no advice while it rises, past 10 minutes; advice after 2 minutes without progress', async ({ page, context, baseURL }) => {
  await installClock(context);
  await storedAt(context, baseURL, page, 2, v2History(1800));
  await instrument(page, { holdAt: 200 });
  await page.goto(baseURL!);
  await held(page, 200);
  await expectUpdating(page);
  await expect(updating(page)).toContainText(done(200));
  await pauseClock(page);

  // Seven gaps of 101 s, each under 2 minutes: 11 min 47 s in all.
  for (let n = 400; n <= 1600; n += 200) {
    await page.clock.runFor(100_000);
    await expect(updating(page)).not.toContainText(ADVICE);
    await release(page, n);
    await held(page, n);
    await page.clock.runFor(1_000); // room for a display that is not updated at once
    await expect(updating(page)).toContainText(done(n));
  }

  await page.clock.runFor(117_000); // 118 s after the last progress
  await expect(updating(page)).not.toContainText(ADVICE);
  await page.clock.runFor(3_000); // 121 s
  await expect(updating(page)).toContainText(ADVICE);
  await expectUpdating(page);
  expect(await probe(page, '__errorScreens')).toBe(0);

  await release(page);
  await page.clock.resume();
  await ready(page).waitFor();
});

test('N-07.35 the 2 minutes without progress start again when the app becomes visible again', async ({ page, context, baseURL }) => {
  await installClock(context);
  await storedAt(context, baseURL, page, 2, v2History(600));
  await instrument(page, { holdAt: 200 });
  await page.goto(baseURL!);
  await held(page, 200);
  await expectUpdating(page);
  await pauseClock(page);

  await setVisibility(page, 'hidden');
  await page.clock.runFor(100_000);
  await setVisibility(page, 'visible');
  await page.clock.runFor(100_000); // over 3 minutes since the last progress, 100 s since it is visible
  await expect(updating(page)).not.toContainText(ADVICE);
  await page.clock.runFor(21_000);
  await expect(updating(page)).toContainText(ADVICE);
});

test('N-07.35 the advice goes when progress resumes, and comes back after another 2 minutes without it', async ({ page, context, baseURL }) => {
  await installClock(context);
  await storedAt(context, baseURL, page, 2, v2History(600));
  await instrument(page, { holdAt: 200 });
  await page.goto(baseURL!);
  await held(page, 200);
  await expectUpdating(page);
  await pauseClock(page);
  await page.clock.runFor(121_000);
  await expect(updating(page)).toContainText(ADVICE);

  await release(page, 400);
  await held(page, 400);

  await expect(updating(page)).toContainText(done(400));
  await expect(updating(page)).not.toContainText(ADVICE);
  await page.clock.runFor(121_000);
  await expect(updating(page)).toContainText(ADVICE);
});

test('N-07.35 a screen reader is told the title with the body, and the advice, each in its own status region, and not the count; the screen is the main landmark', async ({ page, context, baseURL }) => {
  await installClock(context);
  await storedAt(context, baseURL, page, 2, v2History(600));
  await instrument(page, { holdAt: 200 });
  await page.goto(baseURL!);
  await held(page, 200);
  await expectUpdating(page);
  await expect(page.getByRole('main')).toContainText(done(200));
  // The advice needs a region that is on screen, empty, before it: text that arrives with its region may not be announced.
  expect(await statusTexts(page)).toEqual([TITLE + BODY, '']);
  await pauseClock(page);

  await page.clock.runFor(121_000);

  await expect(updating(page)).toContainText(ADVICE);
  expect(await statusTexts(page)).toEqual([TITLE + BODY, ADVICE]);
});

// ---------------------------------------------------------------- another tab asks for a newer version

test('N-07.86 another tab asks for a newer version halfway through: it waits, the upgrade commits whole, then one reload to the newer-data screen, with every record', async ({ page, context, baseURL }) => {
  const records = v2History(600);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { holdAt: 200 });
  await page.goto(baseURL!);
  await held(page, 200);
  const other = await blankPage(context, baseURL);
  await other.evaluate(
    ([name, version]) => {
      const w = window as unknown as { __newer: string };
      w.__newer = 'waiting';
      const req = indexedDB.open(name, version);
      req.onerror = () => (w.__newer = 'failed');
      req.onsuccess = () => {
        req.result.close();
        w.__newer = 'open';
      };
    },
    [STORE_DB, NEWER] as [string, number],
  );
  const asked = () => other.evaluate(() => (window as unknown as { __newer: string }).__newer);
  await expectUpdating(page);
  expect(await asked(), 'the request waits behind the upgrade').toBe('waiting');
  expect(await loads(page)).toBe(1);

  await release(page);

  await expect(page.getByRole('heading', { name: NEWER_TITLE })).toBeVisible();
  await expect.poll(asked).toBe('open');
  expect(await loads(page), 'one reload').toBe(2);
  const stored = await snapshot(other);
  expect(stored.version).toBe(NEWER);
  for (const [store, rows] of Object.entries(upgraded(records))) expect(byKey(stored.stores[store]!.rows as Record<string, unknown>[]), store).toEqual(byKey(rows));
});

// ---------------------------------------------------------------- interrupted

test('N-07.22 control: reload during the upgrade: the next open finishes it, with every record once', async ({ page, context, baseURL }) => {
  const records = v2History(600);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { holdAt: 400 });
  await page.goto(baseURL!);
  await held(page, 400);

  await page.reload();

  await ready(page).waitFor();
  expect(await loads(page)).toBe(2);
  expect(await dumpAll(page)).toEqual(upgraded(records));
});

test('N-07.22 control: the app closed during the upgrade: the database is as it was, and the next open finishes it', async ({ page, context, baseURL }) => {
  const records = v2History(600);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { holdAt: 400 });
  await page.goto(baseURL!);
  await held(page, 400);

  await page.close();

  const next = await context.newPage(); // closed with the context
  await blankPage(context, baseURL, next);
  const stored = await snapshot(next);
  expect(stored.version).toBe(20);
  for (const [store, rows] of Object.entries(records)) expect(byKey(stored.stores[store]!.rows as Record<string, unknown>[]), store).toEqual(byKey(rows));
  await next.goto(baseURL!);
  await ready(next).waitFor();
  expect(await dumpAll(next)).toEqual(upgraded(records));
});

// ---------------------------------------------------------------- an upgrade behind an error screen

test('N-07.23 db-blocked on screen and the other tab closes: the upgrade runs, a Try again tap as it starts does not reload, and the app opens without a tap', async ({ page, holder, context, baseURL }) => {
  await installClock(context);
  const records = v2History(600);
  await openAtV2(holder, baseURL, records);
  await instrument(page, { holdAt: 200, tapAtFirstWrite: true });
  await page.goto(baseURL!);
  await page.waitForFunction(() => (window as unknown as { __blocked?: boolean }).__blocked);
  await page.clock.runFor(4_000);
  await expect(errorScreen(page)).toContainText('db-blocked');
  const button = (await retry(page).elementHandle())!;

  await holder.close();
  await held(page, 200);

  await expectUpdating(page);
  await button.evaluate((b) => (b as HTMLElement).click()); // a tap that was already on its way to the old button
  await page.clock.runFor(10_000);
  await expectUpdating(page);
  expect(await loads(page), 'no reload').toBe(1);

  await release(page);
  await ready(page).waitFor();
  expect(await loads(page)).toBe(1);
  expect(await probe(page, '__appStarts')).toBe(1);
  expect(await dumpAll(page)).toEqual(upgraded(records));
});

test('N-07.23 an upgrade that starts behind the db-timeout screen, after a late version read, replaces it and its Try again does nothing', async ({ page, context, baseURL }) => {
  await installClock(context);
  const records = v2History(600);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { lateRead: true, holdAt: 200 });
  await page.goto(baseURL!);
  await page.waitForFunction(() => !!(window as unknown as { __answerRead?: unknown }).__answerRead);
  await page.clock.runFor(4_000);
  await expect(errorScreen(page)).toContainText('db-timeout (open)');
  const button = (await retry(page).elementHandle())!;

  await page.evaluate(() => (window as unknown as { __answerRead: () => void }).__answerRead());
  await held(page, 200);

  await expectUpdating(page);
  await button.evaluate((b) => (b as HTMLElement).click());
  await page.clock.runFor(10_000);
  await expectUpdating(page);
  expect(await loads(page), 'no reload').toBe(1);

  await release(page);
  await ready(page).waitFor();
  expect(await probe(page, '__appStarts')).toBe(1);
  expect(await dumpAll(page)).toEqual(upgraded(records));
});

test('N-07.24 during an upgrade a second tab opens and reloads, and a stray page error arrives: no error screen, and both tabs end up ready', async ({ page, context, baseURL }) => {
  const records = v2History(600);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { holdAt: 200 });
  await page.goto(baseURL!);
  await held(page, 200);
  await expectUpdating(page);

  const second = await context.newPage();
  await second.goto(baseURL!);
  await second.reload();
  await strayErrors(page);

  await expectUpdating(page);
  expect(await probe(page, '__errorScreens')).toBe(0);
  await release(page);
  await ready(page).waitFor();
  await ready(second).waitFor();
  expect(await probe(page, '__appStarts')).toBe(1);
  expect(await loads(page)).toBe(1);
  expect(await dumpAll(second)).toEqual(upgraded(records));
});

// ---------------------------------------------------------------- failures and Try again

test('N-07.29 control: after an upgrade that fails, Try again reloads and the upgrade runs again', async ({ page, context, baseURL }) => {
  const records = v2History(600);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { failAt: 300, failName: 'UnknownError' });
  await page.goto(baseURL!);
  await expect(page.getByRole('heading', { name: FAILED_TITLE })).toBeVisible();

  await retry(page).click();

  await ready(page).waitFor();
  expect(await loads(page)).toBe(2);
  expect(await dumpAll(page)).toEqual(upgraded(records));
});

test('N-07.29 an upgrade that fails for full storage says so, and Try again reloads', async ({ page, context, baseURL }) => {
  const records = v2History(600);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { failAt: 300, failName: 'QuotaExceededError' });
  await page.goto(baseURL!);
  await expect(page.getByRole('heading', { name: QUOTA_TITLE })).toBeVisible();
  await expect(errorScreen(page)).toContainText(KEEP_LINE);

  await retry(page).click();

  await ready(page).waitFor();
  expect(await loads(page)).toBe(2);
  expect(await dumpAll(page)).toEqual(upgraded(records));
});

test('N-07.29 N-07.17 the check hangs after a long upgrade: db-timeout (check) 4 s after the upgrade and not sooner, and Try again reloads', async ({ page, context, baseURL }) => {
  await installClock(context);
  const records = v2History(600);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { holdAt: 200, hangCheck: true });
  await page.goto(baseURL!);
  await held(page, 200);
  await pauseClock(page);
  await page.clock.runFor(10_000);
  expect(await probe(page, '__errorScreens'), 'no timeout while upgrading').toBe(0);

  await release(page);
  await page.waitForFunction(() => (window as unknown as { __checkHeld?: boolean }).__checkHeld);
  await page.clock.runFor(3_900);
  expect(await probe(page, '__errorScreens'), 'not sooner than 4 s after the upgrade').toBe(0);
  await page.clock.runFor(200);
  await expect(errorScreen(page)).toContainText('db-timeout (check)');

  await page.clock.resume();
  await retry(page).click();
  await ready(page).waitFor();
  expect(await loads(page)).toBe(2);
  expect(await dumpAll(page)).toEqual(upgraded(records));
});

test('N-07.29 a failed upgrade checks for an app update, so that a fixed build is fetched', async ({ page, context, baseURL }) => {
  await open(page, baseURL);
  await controlled(page);
  await storedAt(context, baseURL, page, 2, v2History(600));
  await instrument(page, { failAt: 300, failName: 'UnknownError' });

  await page.goto(baseURL!);

  await expect(page.getByRole('heading', { name: FAILED_TITLE })).toBeVisible();
  await expect.poll(() => probe(page, '__updates')).toBe(1);
});

// ---------------------------------------------------------------- no screen is final until openDb settles

test('N-07.30 a stray error and rejection while blocked and then while upgrading end nothing: the app starts exactly once', async ({ page, holder, context, baseURL }) => {
  await installClock(context);
  const records = v2History(600);
  await openAtV2(holder, baseURL, records);
  await instrument(page, { holdAt: 200 });
  await page.goto(baseURL!);
  await page.waitForFunction(() => (window as unknown as { __blocked?: boolean }).__blocked);

  await strayErrors(page);
  expect(await probe(page, '__errorScreens')).toBe(0);
  await page.clock.runFor(4_000);
  await expect(errorScreen(page)).toContainText('db-blocked');

  await holder.close();
  await held(page, 200);
  await strayErrors(page);
  await expectUpdating(page);

  await release(page);
  await ready(page).waitFor();
  expect(await probe(page, '__appStarts')).toBe(1);
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(1);
  expect(await loads(page)).toBe(1);
});

test('N-07.30 after stray errors and a timeout, an upgrade that then fails shows its own error screen with a button', async ({ page, holder, context, baseURL }) => {
  await installClock(context);
  const records = v2History(600);
  await openAtV2(holder, baseURL, records);
  await instrument(page, { failAt: 300, failName: 'UnknownError' });
  await page.goto(baseURL!);
  await page.waitForFunction(() => (window as unknown as { __blocked?: boolean }).__blocked);
  await strayErrors(page);
  await page.clock.runFor(4_000);
  await expect(errorScreen(page)).toContainText('db-blocked');

  await holder.close();

  await expect(page.getByRole('heading', { name: FAILED_TITLE })).toBeVisible();
  await expect(errorScreen(page)).toContainText('db-upgrade-failed');
  await expect(retry(page)).toBeVisible();
  await retry(page).click();
  await ready(page).waitFor();
  expect(await dumpAll(page)).toEqual(upgraded(records));
});

// ---------------------------------------------------------------- screen code can't abort the upgrade

for (const { what, wakeLock } of [
  { what: 'no wakeLock API', wakeLock: 'missing' as const },
  { what: 'a wake lock request that throws', wakeLock: 'throws' as const },
]) {
  test(`N-07.31 with ${what} the upgrade completes and no error screen appears`, async ({ page, context, baseURL }) => {
    const records = v2History(600);
    await storedAt(context, baseURL, page, 2, records);
    await instrument(page, { holdAt: 200, wakeLock });
    await page.goto(baseURL!);
    await held(page, 200);
    await expectUpdating(page);
    if (wakeLock === 'throws') expect((await probe(page, '__wake')).types).toEqual(['screen']);

    await release(page);

    await ready(page).waitFor();
    expect(await probe(page, '__errorScreens')).toBe(0);
    expect(await dumpAll(page)).toEqual(upgraded(records));
  });
}

test('N-07.31 a wake lock refused after the app has opened shows no error and leaves no unhandled rejection', async ({ page, context, baseURL }) => {
  const records = v2History(600);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { wakeLock: 'refused-later' });
  await page.goto(baseURL!);
  await ready(page).waitFor();
  expect((await probe(page, '__wake')).types, 'it was asked for during the upgrade').toEqual(['screen']);

  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        (window as unknown as { __wake: { refuse: () => void } }).__wake.refuse();
        setTimeout(resolve, 0); // after the rejection has had its chance to be reported
      }),
  );

  await expect(ready(page)).toBeVisible();
  expect(await probe(page, '__errorScreens')).toBe(0);
  expect(await probe(page, '__strays')).toBe(0);
  expect(await dumpAll(page)).toEqual(upgraded(records));
});

test('N-07.31 the screen is kept on: asked for when the upgrade starts, again on return to the app, and released once it is open', async ({ page, context, baseURL }) => {
  await storedAt(context, baseURL, page, 2, v2History(600));
  await instrument(page, { holdAt: 200, wakeLock: 'granted' });
  await page.goto(baseURL!);
  await held(page, 200);
  await expectUpdating(page);
  expect((await probe(page, '__wake')).types).toEqual(['screen']);

  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  expect((await probe(page, '__wake')).types).toEqual(['screen', 'screen']);

  await release(page);
  await ready(page).waitFor();
  await page.waitForFunction(() => (window as unknown as { __wake: { released: boolean[] } }).__wake.released.at(-1) === true);
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  expect((await probe(page, '__wake')).types, 'not asked for once the app is open').toEqual(['screen', 'screen']);
});

test('N-07.31 a wake lock granted only after the upgrade has ended is released at once', async ({ page, context, baseURL }) => {
  await storedAt(context, baseURL, page, 2, v2History(600));
  await instrument(page, { wakeLock: 'granted-later' });
  await page.goto(baseURL!);
  await ready(page).waitFor();
  expect((await probe(page, '__wake')).released, 'asked for during the upgrade, not granted yet').toEqual([false]);

  await page.evaluate(() => (window as unknown as { __wake: { grant: () => void } }).__wake.grant());

  await page.waitForFunction(() => (window as unknown as { __wake: { released: boolean[] } }).__wake.released[0] === true);
});

test('N-07.31 a progress display that throws does not abort the upgrade', async ({ page, context, baseURL }) => {
  const records = v2History(600);
  await storedAt(context, baseURL, page, 2, records);
  await instrument(page, { progressThrows: true });
  await page.goto(baseURL!);

  await ready(page).waitFor();
  expect(await probe(page, '__threw'), 'the display was hit').toBeGreaterThan(0);
  expect(await probe(page, '__errorScreens')).toBe(0);
  await expect(page.getByRole('heading', { name: TITLE })).toHaveCount(0);
  expect(await dumpAll(page)).toEqual(upgraded(records));
});

// ---------------------------------------------------------------- every record, in WebKit

for (const { from, history } of [
  { from: 1 as const, history: v1History },
  { from: 2 as const, history: v2History },
]) {
  test(`N-07.34 control: from version ${from} every raw record carries the current schema version after the upgrade`, async ({ page, context, baseURL }) => {
    const records = history(600);
    await storedAt(context, baseURL, page, from, records);

    await page.goto(baseURL!);
    await ready(page).waitFor();

    const after = await dumpAll(page);
    for (const store of ['entries', 'places', 'sharedSettings'] as const) {
      expect(after[store].length, store).toBeGreaterThanOrEqual(records[store].length);
      expect(new Set(after[store].map((r) => r.schemaVersion)), store).toEqual(new Set([currentStamp]));
    }
    expect(after.entries).toEqual(upgraded(records).entries);
  });
}
