// #313 pieces B1 to B3: the warning that a night looks like a nap, on Past sleep, Running, Edit and Catch-up (F-23.2 to .7
// and .9; F-15, N-02, N-03, D-10, D-11; design whole-nights-and-nap-warning.md 4). The line on the Sleep tab (F-23.8) is in
// nap-warning-stats.spec.ts. Fixed clock, made-up data. 2027-01-16T03:00Z = 10:00 PM EST on Fri 15 January 2027.
//
// ASSUMED MARKUP: the box is the element with role "status" that holds the words, and the button is in it or next to it.
// Toasts are role "status" too, so both are always found by their words.
import { devices, expect, test } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import {
  ID_SLEEP, SLEEP_URL, T, addCommentBtn, backBtn, btn, changeBtn, darkScan, entryOf, expectBefore, failNextEntryWrites, fixClock, goTo, group,
  injectedLeft, main, ofKind, open, ratingBtn, ratingGroup, saveBtn, saveFailedAlert, seedSleep, setNow, setTime, skipBtn, sleepDetails,
  sleepType, stopBtn,
} from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const WORDS = 'This looks like a nap: the start is between noon and 4 PM.';
/** A New York wall clock on Friday 15 January 2027 (-05:00). */
const at = (clock: string): number => Date.parse(`2027-01-15T${clock}:00-05:00`);
const local = (clock: string) => `2027-01-15T${clock}`;
const box = (where: Page | Locator) => where.getByRole('status').filter({ hasText: WORDS });
const toNap = (where: Locator) => where.getByRole('button', { name: 'Change to nap', exact: true });
const shown = async (page: Page) => {
  await expect(box(page)).toBeVisible();
  await expect(toNap(main(page))).toBeVisible();
};
const gone = async (page: Page) => {
  await expect(box(page)).toHaveCount(0);
  await expect(toNap(main(page))).toHaveCount(0);
};
const logged = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
const discardAsk = (page: Page) => page.getByText('Discard this entry?');
const askCard = (page: Page) => page.getByRole('region', { name: 'Put-down question' });
const rateRow = (page: Page) => main(page).getByRole('button', { name: /^Rate put-down/ });
const sleeps = (page: Page) => ofKind(page, 'sleep');
/** Longer than a burst of taps (ADR 0050): Save moves up to where the button was, and a quicker press on it is not taken. */
const betweenTaps = (page: Page) => page.waitForTimeout(BURST_WAIT_MS + 100);
const storedType = async (page: Page, id = ID_SLEEP) => sleepDetails(await entryOf(page, id)).type;

async function app(page: Page, context: BrowserContext, baseURL: string | undefined, now = T, hash = '') {
  await fixClock(context, now);
  await open(page, baseURL, hash);
}
async function pastForm(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await app(page, context, baseURL, T, '#/log/sleep/past');
  await expect(group(page, 'Start')).toBeVisible();
}
/** A night that is running since `start`, on its running screen. */
async function running(page: Page, context: BrowserContext, baseURL: string | undefined, start: number, over: { startZone?: string; rating?: number } = {}) {
  await app(page, context, baseURL);
  await seedSleep(page, { id: ID_SLEEP, type: 'night', start, ...over });
  await goTo(page, `#/log/sleep/${ID_SLEEP}`);
  await expect(stopBtn(page)).toBeVisible();
}
/** A stopped sleep of one hour, on its edit screen. */
async function edit(page: Page, context: BrowserContext, baseURL: string | undefined, start: number, over: { type?: 'nap' | 'night'; rating?: number; startZone?: string } = {}) {
  await app(page, context, baseURL);
  await seedSleep(page, { id: ID_SLEEP, type: 'night', start, end: start + 3_600_000, ...over });
  await goTo(page, `#/log/sleep/${ID_SLEEP}`);
  await expect(group(page, 'Start')).toBeVisible();
}
/** Where an element is in the page, however the page was scrolled. */
const place = (loc: Locator) =>
  loc.evaluate((el) => {
    let top = el.getBoundingClientRect().top + window.scrollY;
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) top += p.scrollTop;
    return Math.round(top);
  });
const places = async (list: Locator[]) => {
  const out: number[] = [];
  for (const l of list) out.push(await place(l));
  return out;
};
async function below(upper: Locator, lower: Locator) {
  expect(await place(lower)).toBeGreaterThanOrEqual((await place(upper)) + (await upper.boundingBox())!.height - 1);
}

/** A finger that stays down a moment: a box that comes on leaving a time box would move the target before the release. */
async function heldPress(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const r = (await target.boundingBox())!;
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
}
/** Types in a form's time box and stays in it, so the next press is what leaves it. */
async function typeAndStay(page: Page, groupName: string, text: string) {
  const g = group(page, groupName);
  await g.getByRole('button', { name: 'Other day…', exact: true }).click();
  await g.getByRole('button', { name: 'Today', exact: true }).click();
  await g.getByRole('button', { name: 'PM', exact: true }).click();
  const input = g.locator('input[inputmode="numeric"]');
  await input.fill(text);
  await expect(input).toBeFocused();
  await gone(page); // not applied yet
}

// ---------------------------------------------------------------- F-23.2 Past sleep

test('F-23.2 past sleep: the box needs Night and a set start, and follows both', async ({ page, context, baseURL }) => {
  await app(page, context, baseURL, at('13:00'), '#/log/sleep/past'); // the clock itself is in the hours: "Now" is not a set start
  await gone(page);
  await sleepType(page, 'Night').click();
  await expect(sleepType(page, 'Night')).toHaveAttribute('aria-pressed', 'true');
  await gone(page);
  await setTime(page, 'Start', local('12:30'));
  await shown(page);
  await sleepType(page, 'Nap').click();
  await gone(page);
  await sleepType(page, 'Night').click();
  await shown(page);
});

test('F-23.2 past sleep: noon and 3:59 PM warn, 11:59 AM and 4 PM do not', async ({ page, context, baseURL }) => {
  await pastForm(page, context, baseURL);
  await sleepType(page, 'Night').click();
  for (const [clock, warns] of [['11:59', false], ['12:00', true], ['15:59', true], ['16:00', false], ['13:00', true]] as const) {
    await setTime(page, 'Start', local(clock));
    await (warns ? shown(page) : gone(page));
  }
});

test('F-23.2 past sleep: the box stands below the chips and above the rating, and nothing above it moves', async ({ page, context, baseURL }) => {
  await pastForm(page, context, baseURL);
  await setTime(page, 'Start', local('13:00'));
  await sleepType(page, 'Nap').click();
  const above = [group(page, 'Start'), group(page, 'End'), sleepType(page, 'Nap'), sleepType(page, 'Night')];
  const before = await places(above);
  await sleepType(page, 'Night').click();
  await shown(page);
  expect(await places(above)).toEqual(before);
  await below(sleepType(page, 'Night'), box(page));
  await expectBefore(toNap(main(page)), 'the warning', ratingGroup(page), 'the put-down rating');
});

test('F-23.2 past sleep: one tap makes it a nap, and it is saved as a nap', async ({ page, context, baseURL }) => {
  await pastForm(page, context, baseURL);
  await setTime(page, 'Start', local('13:00'));
  await setTime(page, 'End', local('15:00'));
  await sleepType(page, 'Night').click();
  await toNap(main(page)).click();
  await gone(page);
  await expect(sleepType(page, 'Nap')).toHaveAttribute('aria-pressed', 'true');
  await expect(sleepType(page, 'Night')).toHaveAttribute('aria-pressed', 'false');
  expect(await sleeps(page)).toHaveLength(0); // the form only: Save stores it
  await betweenTaps(page);
  await saveBtn(page).click();
  await expect(logged(page, 'Sleep logged')).toBeVisible();
  const [e] = await sleeps(page);
  expect([sleepDetails(e!).type, e!.start, e!.end]).toEqual(['nap', at('13:00'), at('15:00')]);
});

test('F-23.2 past sleep: a night that is kept is saved as a night, with no extra tap', async ({ page, context, baseURL }) => {
  await pastForm(page, context, baseURL);
  await setTime(page, 'Start', local('13:00'));
  await setTime(page, 'End', local('15:00'));
  await sleepType(page, 'Night').click();
  await shown(page);
  await saveBtn(page).click();
  await expect(logged(page, 'Sleep logged')).toBeVisible();
  const [e] = await sleeps(page);
  expect([sleepDetails(e!).type, e!.start, e!.end]).toEqual(['night', at('13:00'), at('15:00')]);
});

test.describe('F-23.2 D-10 D-11 a phone in Paris, home zone Eastern', () => {
  test.use({ timezoneId: 'Europe/Paris' });
  test("F-23.2 D-11 the box goes by the phone's clock: 8 PM in Paris (2 PM Eastern) has none, 1 PM in Paris has it", async ({ page, context, baseURL }) => {
    await pastForm(page, context, baseURL); // 4 AM on Saturday 16 in Paris
    await sleepType(page, 'Night').click();
    await setTime(page, 'Start', local('20:00'));
    await gone(page);
    await setTime(page, 'Start', local('13:00'));
    await shown(page);
  });
});

test('F-23.2 D-10 past sleep: the box follows the zone the sleep will get, when the phone changes zone', async ({ page, context, baseURL }) => {
  await pastForm(page, context, baseURL);
  await setTime(page, 'Start', local('13:00'));
  await setTime(page, 'End', local('15:00'));
  await sleepType(page, 'Night').click();
  await shown(page);
  await page.evaluate(() => {
    const real = Intl.DateTimeFormat.prototype.resolvedOptions;
    Intl.DateTimeFormat.prototype.resolvedOptions = function () {
      return { ...real.call(this), timeZone: 'Europe/Paris' };
    };
  });
  await gone(page); // 1 PM in New York is 7 PM in Paris
  await saveBtn(page).click();
  await expect(logged(page, 'Sleep logged')).toBeVisible();
  const [e] = await sleeps(page);
  expect([e!.startZone, e!.start]).toEqual(['Europe/Paris', at('13:00')]);
});

test('F-23.2 N-03 past sleep: one held tap on a rating works while the typed start brings the box', async ({ page, context, baseURL }) => {
  await pastForm(page, context, baseURL);
  await sleepType(page, 'Night').click();
  await typeAndStay(page, 'Start', '1:30');
  await heldPress(page, ratingBtn(page, 4));
  await shown(page);
  await expect(ratingBtn(page, 4)).toHaveAttribute('aria-pressed', 'true');
});

// ---------------------------------------------------------------- F-23.3 two taps, then the box

test('F-23.3 N-03 a night at 1 PM still takes 2 taps; then one tap stores a nap and Stop asks for no rating', async ({ page, context, baseURL }) => {
  await app(page, context, baseURL, at('13:00'));
  await page.getByRole('button', { name: 'Sleep', exact: true }).click(); // tap 1
  await expect(btn(page, 'Night')).toBeVisible();
  await gone(page); // no warning on the chooser
  await btn(page, 'Night').click(); // tap 2
  await expect(page).toHaveURL(SLEEP_URL);
  await expect.poll(async () => (await sleeps(page)).map((e) => [sleepDetails(e).type, e.running])).toEqual([['night', 1]]);
  await shown(page);
  await toNap(main(page)).click();
  await expect.poll(async () => sleepDetails((await sleeps(page))[0]!).type).toBe('nap');
  await gone(page);
  await expect(sleepType(page, 'Nap')).toHaveAttribute('aria-pressed', 'true');
  await expect(sleepType(page, 'Nap')).toBeFocused();
  await expect(main(page).getByRole('heading', { name: /^Nap .* running$/ })).toBeVisible();
  await expect(skipBtn(page)).toHaveCount(0);
  await setNow(context, at('13:45'));
  await stopBtn(page).click();
  await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
  await expect(page).not.toHaveURL(SLEEP_URL);
  await expect(page.getByRole('button', { name: 'Sleep', exact: true })).toBeVisible();
  await expect(askCard(page)).toHaveCount(0);
});

test('F-23.3 F-15 a night kept at 1 PM stops with one tap and is asked for its rating as every night', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, at('13:00'));
  await shown(page);
  await skipBtn(page).click();
  await stopBtn(page).click();
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).running).toBe(0);
  await expect(askCard(page)).toBeVisible();
  await gone(page); // not on Home
  expect(await storedType(page)).toBe('night');
});

// ---------------------------------------------------------------- F-23.4 Running

test('F-23.4 running: the box stands below the chips, and showing it writes nothing', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, at('13:00'));
  await shown(page);
  await below(sleepType(page, 'Night'), box(page));
  await expectBefore(toNap(main(page)), 'the warning', ratingGroup(page), 'the put-down rating');
  const e = await entryOf(page, ID_SLEEP);
  expect([sleepDetails(e).type, e.localSeq]).toEqual(['night', 1]);
  await backBtn(page).click(); // Back works as if the box were not there
  await expect(page).not.toHaveURL(SLEEP_URL);
  await expect(discardAsk(page)).toHaveCount(0);
});

test('F-23.4 running: a changed start shows and hides the box, and nothing above it moves', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, at('11:59'));
  await gone(page);
  const chips = [sleepType(page, 'Nap'), sleepType(page, 'Night')];
  const before = await places(chips);
  await changeBtn(page).click();
  for (const [clock, warns] of [['12:00', true], ['16:00', false], ['15:59', true], ['11:59', false]] as const) {
    await setTime(page, 'Started', local(clock));
    await expect.poll(async () => (await entryOf(page, ID_SLEEP)).start).toBe(at(clock));
    await (warns ? shown(page) : gone(page));
  }
  expect(await places(chips)).toEqual(before);
});

test('F-23.4 running: if the write fails, the stored type and the box come back', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, at('13:00'));
  await shown(page);
  await failNextEntryWrites(page);
  await toNap(main(page)).click();
  await expect(saveFailedAlert(page)).toBeVisible();
  expect(await injectedLeft(page)).toBe(0);
  await shown(page);
  await expect(sleepType(page, 'Night')).toHaveAttribute('aria-pressed', 'true');
  await expect(sleepType(page, 'Nap')).toHaveAttribute('aria-pressed', 'false');
  await expect(main(page).getByRole('heading', { name: /^Night sleep .* running$/ })).toBeVisible();
  expect(await storedType(page)).toBe('night');
  await toNap(main(page)).click(); // and it works the next time
  await expect.poll(() => storedType(page)).toBe('nap');
  await gone(page);
});

test('F-23.4 running: the box follows a type changed on another screen', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, at('13:00'));
  await shown(page);
  const other = await context.newPage();
  await open(other, baseURL, `#/log/sleep/${ID_SLEEP}`);
  await sleepType(other, 'Nap').click();
  await gone(page);
  await sleepType(other, 'Night').click();
  await shown(page);
});

test("F-23.4 D-10 D-11 running: the box goes by the entry's own zone, not by the phone's or the home zone", async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, Date.parse('2027-01-15T19:00:00Z'), { startZone: 'Europe/Paris' }); // 8 PM there, 2 PM here
  await gone(page);
});

test('F-23.4 D-10 running: a start at 1 PM in Paris (7 AM here) has the box', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, Date.parse('2027-01-15T12:00:00Z'), { startZone: 'Europe/Paris' });
  await shown(page);
});

test('F-23.4 N-03 running: one held tap on Stop works after a typed start brings the box', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, at('11:00'));
  await skipBtn(page).click();
  await changeBtn(page).click();
  await typeAndStay(page, 'Started', '1:30');
  await heldPress(page, stopBtn(page));
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).running).toBe(0);
  expect((await entryOf(page, ID_SLEEP)).start).toBe(at('13:30'));
});

test('F-23.4 running: the box goes in the same moment as the Nap chip, not at the next tick', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, at('13:00'));
  await shown(page);
  const stillThere = await sleepType(page, 'Nap').evaluate((el, words) => {
    (el as HTMLButtonElement).click();
    return document.querySelector('main')!.textContent!.includes(words);
  }, WORDS);
  expect(stillThere).toBe(false);
});

// ---------------------------------------------------------------- F-23.5 Edit

test('F-23.5 edit: an old entry shows the box, and Back on it asks nothing and writes nothing', async ({ page, context, baseURL }) => {
  await edit(page, context, baseURL, at('13:00'));
  await shown(page);
  await below(sleepType(page, 'Night'), box(page));
  await backBtn(page).click();
  await expect(page).not.toHaveURL(SLEEP_URL);
  await expect(discardAsk(page)).toHaveCount(0);
  const e = await entryOf(page, ID_SLEEP);
  expect([sleepDetails(e).type, e.localSeq]).toEqual(['night', 1]);
});

test('F-23.5 edit: the button changes the form; Save stores a nap', async ({ page, context, baseURL }) => {
  await edit(page, context, baseURL, at('13:00'));
  await toNap(main(page)).click();
  await gone(page);
  await expect(sleepType(page, 'Nap')).toHaveAttribute('aria-pressed', 'true');
  await expect(sleepType(page, 'Nap')).toBeFocused();
  expect(await storedType(page)).toBe('night');
  await betweenTaps(page);
  await saveBtn(page).click();
  await expect(logged(page, 'Sleep updated')).toBeVisible();
  expect(await storedType(page)).toBe('nap');
});

test('F-23.5 edit: a second tap on the same spot, as Save moves up under it, saves nothing', async ({ page, context, baseURL }) => {
  await edit(page, context, baseURL, at('13:00'));
  await toNap(main(page)).scrollIntoViewIfNeeded();
  const r = (await toNap(main(page)).boundingBox())!;
  const spot = [r.x + r.width / 2, r.y + r.height / 2] as const;
  await page.mouse.click(...spot);
  await gone(page);
  const save = (await saveBtn(page).boundingBox())!;
  expect(spot[1]).toBeGreaterThanOrEqual(save.y); // Save is under the finger now
  expect(spot[1]).toBeLessThanOrEqual(save.y + save.height);
  await page.mouse.click(...spot);
  await betweenTaps(page);
  await expect(page).toHaveURL(SLEEP_URL);
  expect(await storedType(page)).toBe('night');
});

test('F-23.5 edit: the changed form is a changed form, so Back asks', async ({ page, context, baseURL }) => {
  await edit(page, context, baseURL, at('13:00'));
  await toNap(main(page)).click();
  await backBtn(page).click();
  await expect(discardAsk(page)).toBeVisible();
});

test('F-23.5 edit: the box follows the type and the start', async ({ page, context, baseURL }) => {
  await edit(page, context, baseURL, at('13:00'), { type: 'nap' });
  await gone(page);
  await sleepType(page, 'Night').click();
  await shown(page);
  await setTime(page, 'Start', local('11:59'));
  await gone(page);
  await setTime(page, 'Start', local('12:00'));
  await shown(page);
  await setTime(page, 'Start', local('16:00'));
  await gone(page);
});

test("F-23.5 D-10 D-11 edit: the box goes by the entry's own zone", async ({ page, context, baseURL }) => {
  await edit(page, context, baseURL, Date.parse('2027-01-15T19:00:00Z'), { startZone: 'Europe/Paris' }); // 8 PM there, 2 PM here
  await gone(page);
  await seedSleep(page, { id: ID_SLEEP, type: 'night', start: Date.parse('2027-01-15T12:00:00Z'), end: Date.parse('2027-01-15T13:00:00Z'), startZone: 'Europe/Paris' });
  await open(page, baseURL, `#/log/sleep/${ID_SLEEP}`); // 1 PM there, 7 AM here
  await shown(page);
});

test('F-23.5 N-03 edit: one held tap on Delete works while the typed start brings the box', async ({ page, context, baseURL }) => {
  await edit(page, context, baseURL, at('11:00'));
  await typeAndStay(page, 'Start', '1:30');
  await heldPress(page, main(page).getByRole('button', { name: 'Delete', exact: true }));
  await expect(logged(page, 'Sleep deleted')).toBeVisible();
  expect((await entryOf(page, ID_SLEEP)).deleted).toBeTruthy();
});

test('F-23.5 edit: with the start on "Now", the box comes when the clock reaches noon', async ({ page, context, baseURL }) => {
  await app(page, context, baseURL, at('11:59'));
  await seedSleep(page, { id: ID_SLEEP, type: 'night', start: at('09:00'), end: at('10:00') });
  await goTo(page, `#/log/sleep/${ID_SLEEP}`);
  await group(page, 'Start').getByRole('button', { name: 'Now', exact: true }).click();
  await gone(page);
  await setNow(context, at('12:00'));
  await shown(page);
});

// ---------------------------------------------------------------- F-23.6 Catch-up

const rows = (page: Page) => main(page).getByRole('listitem');
const saveAll = (page: Page) => main(page).getByRole('button', { name: /^Save (all|anyway) \(\d+\)$/ });
/** Types one time box of a row, then sets its AM or PM. */
async function rowTime(row: Locator, i: number, digits: string, ampm: 'AM' | 'PM') {
  const input = row.locator('input[inputmode="numeric"]').nth(i);
  await input.click();
  await input.fill('');
  await input.pressSequentially(digits);
  await input.blur();
  const toggle = row.getByRole('button', { name: /^(AM|PM)$/ }).nth(i);
  if ((await toggle.textContent())!.trim() !== ampm) await toggle.click();
  await expect(toggle).toHaveText(ampm);
}
async function sleepRow(page: Page, i: number, from: [string, 'AM' | 'PM'], to: [string, 'AM' | 'PM'], type: 'Nap' | 'Night') {
  await main(page).getByRole('button', { name: /^\+\s*Sleep$/ }).click();
  const row = rows(page).nth(i);
  await rowTime(row, 0, ...from);
  await rowTime(row, 1, ...to);
  await row.getByRole('button', { name: type, exact: true }).click();
  return row;
}
async function catchUp(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await app(page, context, baseURL, T, '#/catch-up');
  await expect(saveAll(page)).toBeVisible();
}

test('F-23.6 catch-up: the box is on its row only, below the chips, and stays when another row is opened', async ({ page, context, baseURL }) => {
  await catchUp(page, context, baseURL);
  const first = await sleepRow(page, 0, ['100', 'PM'], ['200', 'PM'], 'Night');
  await expect(box(first)).toBeVisible();
  await below(first.getByRole('button', { name: 'Night', exact: true }), box(first));
  const second = await sleepRow(page, 1, ['800', 'PM'], ['900', 'PM'], 'Night');
  await expect(box(first)).toBeVisible();
  await expect(box(second)).toHaveCount(0);
  await expect(box(page)).toHaveCount(1);
});

test('F-23.6 catch-up: Save needs no extra tap and keeps the night', async ({ page, context, baseURL }) => {
  await catchUp(page, context, baseURL);
  await sleepRow(page, 0, ['100', 'PM'], ['200', 'PM'], 'Night');
  await expect(box(page)).toBeVisible();
  await expect(saveAll(page)).toHaveText('Save all (1)');
  await saveAll(page).click();
  await expect(logged(page, '1 entry logged')).toBeVisible();
  expect((await sleeps(page)).map((e) => [sleepDetails(e).type, e.start])).toEqual([['night', at('13:00')]]);
});

test('F-23.6 catch-up: the button makes that row a nap', async ({ page, context, baseURL }) => {
  await catchUp(page, context, baseURL);
  const row = await sleepRow(page, 0, ['100', 'PM'], ['200', 'PM'], 'Night');
  await toNap(row).click();
  await gone(page);
  await expect(row.getByRole('button', { name: 'Nap', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(row.getByRole('button', { name: 'Nap', exact: true })).toBeFocused();
  await saveAll(page).click();
  await expect(logged(page, '1 entry logged')).toBeVisible();
  expect((await sleeps(page)).map((e) => sleepDetails(e).type)).toEqual(['nap']);
});

test('F-23.6 catch-up: of two nights, the button of one row leaves the other alone', async ({ page, context, baseURL }) => {
  await catchUp(page, context, baseURL);
  const first = await sleepRow(page, 0, ['1230', 'PM'], ['100', 'PM'], 'Night');
  await sleepRow(page, 1, ['200', 'PM'], ['300', 'PM'], 'Night');
  await expect(box(page)).toHaveCount(2);
  await toNap(first).click(); // the first row is closed by now
  await expect(box(first)).toHaveCount(0);
  await expect(first.locator('.catch-summary-btn')).toBeFocused(); // its Nap chip is not on screen
  await expect(box(rows(page).nth(1))).toBeVisible();
  await saveAll(page).click();
  await expect(logged(page, '2 entries logged')).toBeVisible();
  expect((await sleeps(page)).sort((a, b) => a.start - b.start).map((e) => sleepDetails(e).type)).toEqual(['nap', 'night']);
});

test('F-23.6 catch-up: the box follows the start and the type of its row', async ({ page, context, baseURL }) => {
  await catchUp(page, context, baseURL);
  const row = await sleepRow(page, 0, ['1159', 'AM'], ['200', 'PM'], 'Night');
  await gone(page);
  await rowTime(row, 0, '1200', 'PM');
  await expect(box(row)).toBeVisible();
  await row.getByRole('button', { name: 'Nap', exact: true }).click();
  await gone(page);
  await row.getByRole('button', { name: 'Night', exact: true }).click();
  await expect(box(row)).toBeVisible();
  await rowTime(row, 0, '1100', 'AM');
  await gone(page);
});

test('F-23.6 N-03 catch-up: one held tap on "+ Diaper" works while the typed start brings the box', async ({ page, context, baseURL }) => {
  await catchUp(page, context, baseURL);
  await main(page).getByRole('button', { name: /^\+\s*Sleep$/ }).click();
  const row = rows(page).nth(0);
  await row.getByRole('button', { name: 'Night', exact: true }).click();
  const toggle = row.getByRole('button', { name: /^(AM|PM)$/ }).first();
  if ((await toggle.textContent())!.trim() !== 'PM') await toggle.click();
  const input = row.locator('input[inputmode="numeric"]').first();
  await input.click();
  await input.fill('1:30');
  await expect(input).toBeFocused();
  await gone(page);
  await heldPress(page, main(page).getByRole('button', { name: /^\+\s*Diaper$/ }));
  await expect(rows(page)).toHaveCount(2);
  await expect(box(row)).toBeVisible();
});

test.describe('F-23.6 D-11 catch-up on a phone in Paris', () => {
  test.use({ timezoneId: 'Europe/Paris' });
  test("F-23.6 D-11 the box goes by the zone of the draft: 8 PM has none (2 PM Eastern), 1 PM has it", async ({ page, context, baseURL }) => {
    await catchUp(page, context, baseURL); // 4 AM on Saturday 16 in Paris
    await main(page).getByRole('group', { name: 'Day' }).getByRole('button', { name: 'Yesterday', exact: true }).click();
    const row = await sleepRow(page, 0, ['800', 'PM'], ['900', 'PM'], 'Night');
    await gone(page);
    await rowTime(row, 0, '100', 'PM');
    await expect(box(row)).toBeVisible();
  });
});

// ---------------------------------------------------------------- F-23.7 the rating [F-15]

test('F-23.7 F-15 past sleep: a rating given before the change is kept', async ({ page, context, baseURL }) => {
  await pastForm(page, context, baseURL);
  await setTime(page, 'Start', local('13:00'));
  await sleepType(page, 'Night').click();
  await ratingBtn(page, 4).click();
  await toNap(main(page)).click();
  await saveBtn(page).click();
  await expect(logged(page, 'Sleep logged')).toBeVisible();
  expect(sleepDetails((await sleeps(page))[0]!)).toMatchObject({ type: 'nap', rating: 4 });
});

test('F-23.7 F-15 past sleep: with no rating the question folds to its one optional row', async ({ page, context, baseURL }) => {
  await pastForm(page, context, baseURL);
  await setTime(page, 'Start', local('13:00'));
  await sleepType(page, 'Night').click();
  await expect(skipBtn(page)).toBeVisible();
  await toNap(main(page)).click();
  await expect(rateRow(page)).toBeVisible();
  await expect(skipBtn(page)).toHaveCount(0);
});

test('F-23.7 F-15 running: a rating given before the change is kept', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, at('13:00'));
  await ratingBtn(page, 4).click();
  await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBe(4);
  await toNap(main(page)).click();
  await expect.poll(() => storedType(page)).toBe('nap');
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBe(4);
  await expect(ratingBtn(page, 4)).toHaveAttribute('aria-pressed', 'true');
});

test('F-23.7 F-15 edit: a rating given before the change is kept', async ({ page, context, baseURL }) => {
  await edit(page, context, baseURL, at('13:00'), { rating: 2 });
  await ratingBtn(page, 4).click();
  await toNap(main(page)).click();
  await saveBtn(page).click();
  await expect(logged(page, 'Sleep updated')).toBeVisible();
  expect(sleepDetails(await entryOf(page, ID_SLEEP))).toMatchObject({ type: 'nap', rating: 4 });
});

// ---------------------------------------------------------------- F-23.9 the look [N-02]

/** WCAG contrast of an element's text against the first background behind it that is not clear. */
const contrast = (loc: Locator) =>
  loc.evaluate((el) => {
    const rgba = (c: string) => c.match(/[\d.]+/g)!.map(Number);
    const lum = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let back = [255, 255, 255];
    for (let n: Element | null = el; n; n = n.parentElement) {
      const c = rgba(getComputedStyle(n).backgroundColor);
      if ((c[3] ?? 1) > 0) {
        back = c;
        break;
      }
    }
    const [a, b] = [lum(rgba(getComputedStyle(el).color)), lum(back)].sort((x, y) => y - x) as [number, number];
    return (a + 0.05) / (b + 0.05);
  });
const sentence = (page: Page) => main(page).getByText(WORDS);

test('F-23.9 N-02 the box is a status with a border, the button is at least 48 px, and there is no other button', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, at('13:00'));
  await shown(page);
  expect((await toNap(main(page)).boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(box(page).getByRole('button', { name: /keep/i })).toHaveCount(0);
  await expect(main(page).getByRole('alert').filter({ hasText: WORDS })).toHaveCount(0); // a note, not an error
  const bordered = await sentence(page).evaluate((el) => {
    for (let n: Element | null = el; n && n.tagName !== 'MAIN'; n = n.parentElement) {
      if (parseFloat(getComputedStyle(n).borderTopWidth) > 0) return true;
    }
    return false;
  });
  expect(bordered).toBe(true);
});

test('F-23.9 the box takes no focus, on opening and while a start is typed', async ({ page, context, baseURL }) => {
  await pastForm(page, context, baseURL);
  await sleepType(page, 'Night').click();
  const start = group(page, 'Start');
  await start.getByRole('button', { name: 'Other day…', exact: true }).click();
  await start.getByRole('button', { name: 'Today', exact: true }).click();
  await start.getByRole('button', { name: 'PM', exact: true }).click();
  const input = start.locator('input[inputmode="numeric"]');
  await input.click();
  await input.fill('1:00');
  await input.press('Enter');
  await shown(page);
  await expect(input).toBeFocused();
});

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`F-23.9 N-02 ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test(`F-23.9 N-02 the words and the button can be read in ${scheme} mode`, async ({ page, context, baseURL }) => {
      await running(page, context, baseURL, at('13:00'));
      await shown(page);
      expect(await contrast(sentence(page))).toBeGreaterThanOrEqual(4.5);
      expect(await contrast(toNap(main(page)))).toBeGreaterThanOrEqual(4.5);
      if (scheme === 'dark') await darkScan(page);
    });
  });
}

for (const font of ['20px', '24px']) {
  test(`F-23.9 N-02 at 320 px with ${font} text the box fits`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await running(page, context, baseURL, at('13:00'));
    await page.evaluate((f) => (document.documentElement.style.fontSize = document.body.style.fontSize = f), font);
    await shown(page);
    await skipBtn(page).click(); // the five rating buttons are wider than 320 px by themselves, with or without the box
    await expect(addCommentBtn(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    for (const part of [box(page), sentence(page), toNap(main(page))]) {
      const r = (await part.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(320.5);
      expect(await part.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    expect((await toNap(main(page)).boundingBox())!.height).toBeGreaterThanOrEqual(48);
  });
}

// ---------------------------------------------------------------- where there is no box

test('F-23.3 the box is not on Home, the Timeline or the Sleep chooser', async ({ page, context, baseURL }) => {
  await app(page, context, baseURL, at('15:00'));
  await seedSleep(page, { id: '00000000-0000-4000-8000-000000000911', type: 'night', start: at('12:00'), end: at('12:30') });
  const none = async () => {
    await expect(page.getByText(/looks like a nap/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Change to nap' })).toHaveCount(0);
  };
  await open(page, baseURL, '#/log/sleep'); // nothing running: Nap and Night
  await expect(btn(page, 'Night')).toBeVisible();
  await none();
  await seedSleep(page, { id: ID_SLEEP, type: 'night', start: at('13:00') });
  await open(page, baseURL, '#/log/sleep'); // the running card
  await expect(stopBtn(page)).toBeVisible();
  await none();
  await open(page, baseURL, '#/');
  await expect(page.locator('section[aria-label="Running timers"]')).toContainText('Night sleep');
  await none();
  await open(page, baseURL, '#/timeline/2027-01-15');
  await expect(main(page)).toContainText('Night');
  await none();
});
