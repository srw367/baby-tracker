import { test, expect, devices, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
  ID_DIAPER, ID_FEED, ID_SLEEP, HOUR, MIN, T, addCommentBtn, addPlaces, btn, commentBox, entryOf, fixClock, goTo, group, main,
  ofKind, open, patchRaw, putRaw, saveBtn, seedBreast, seedDiaper, seedSleep, seedSolids, setTime, stopBtn, toast,
  aimedTap } from './support';
import { eid, stored } from '../fixtures/export-builders';
import { fRunningOuting } from '../fixtures/growth-outing';
import { medicine, product, temperature } from '../fixtures/phase-1b';

// #189: content that loads a moment late must not move a control under a finger. F-16 location chips, F-18 recent foods,
// F-04 running timers, F-07 editing. WebKit, iPhone profile. Made-up data only.
//
// The late read is made late from outside the app: the IndexedDB request for it is held, then released by the test.
//  - 'places' is the list behind the location chips (getAll on the places store).
//  - 'foods' is the list behind the recent-food chips (getAll on the [kind+start] index).
// Each held test also checks that the read was really held, so it cannot pass because the app now reads another way.
//
// The page clock is stopped while a read is held, so an app that waits for the list, with a time limit, cannot reach its limit.
// The assertion does not say how to fix it: a control the parent can see and tap while the read is out must not move when
// the list lands. A control that is only shown once the list is in passes too.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

type Late = 'places' | 'foods';
type How = 'hold' | 'never' | 'UnknownError' | 'AbortError' | 'abort';
type Gate = { held: number; release?: boolean; landed?: boolean };

/** From now on in this document, the named read is held, never answers, or fails. */
async function lateRead(page: Page, which: Late, how: How) {
  await page.evaluate(
    ([which, how]) => {
      const gate: Gate = { held: 0 };
      (window as unknown as { gate: Gate }).gate = gate;
      const proto = (which === 'places' ? IDBObjectStore.prototype : IDBIndex.prototype) as unknown as Record<string, (...a: unknown[]) => IDBRequest>;
      const name = which === 'places' ? 'places' : '[kind+start]';
      const getAll = proto.getAll!;
      proto.getAll = function (this: IDBObjectStore | IDBIndex, ...args: unknown[]) {
        if (this.name !== name) return getAll.apply(this, args);
        gate.held++;
        if (how === 'UnknownError' || how === 'AbortError') throw new DOMException('test', how);
        const request = getAll.apply(this, args);
        const store = 'objectStore' in this ? this.objectStore : this;
        if (how === 'abort') {
          store.transaction.abort();
          return request;
        }
        // The app's handler is kept here and called only when the test says so.
        let handler: ((e: Event) => void) | null = null;
        Object.defineProperty(request, 'onsuccess', { configurable: true, get: () => handler, set: (f) => (handler = f) });
        if (how === 'hold') {
          request.addEventListener('success', (ev) => {
            const spin = () => {
              store.count().onsuccess = () => {
                if (!gate.release) return spin();
                handler?.call(request, ev);
                gate.landed = true;
              };
            };
            spin();
          });
        }
        return request;
      };
    },
    [which, how] as const,
  );
}
const held = (page: Page) => page.evaluate(() => (window as unknown as { gate: Gate }).gate.held);
const release = async (page: Page) => {
  await page.evaluate(() => void ((window as unknown as { gate: Gate }).gate.release = true));
  await page.clock.resume();
};

/**
 * Opens `hash` with `which` held and the clock stopped. Returns once the read is out and `part`, the part of the screen
 * under test, is in the page. It may still be hidden.
 */
async function openWithHeld(page: Page, which: Late, hash: string, part: Locator, how: 'hold' | 'never' = 'hold') {
  await lateRead(page, which, how);
  await page.clock.pauseAt(T + HOUR);
  await goTo(page, hash);
  await expect
    .poll(async () => {
      await page.clock.runFor(1); // liveQuery delivers on a timer
      return (await held(page)) > 0 && (await part.count()) === 1;
    })
    .toBe(true);
}

const centred = (el: Locator) => el.evaluate((n) => n.scrollIntoView({ block: 'center' }));
async function boxOf(el: Locator) {
  const b = await el.boundingBox();
  expect(b, 'control has a box').not.toBeNull();
  return b!;
}

/**
 * The parent looks at `control` and aims; then the late list lands (`landed` waits for it to be on screen). Returns the
 * spot aimed at. When the control is not offered before the list is in, the parent aims once it is.
 * Fails (softly, so that the tap's effect is checked too) if a control that could be tapped has moved.
 */
async function aimThenLand(page: Page, control: Locator, landed: () => Promise<unknown>) {
  const offered = (await control.isVisible()) && (await control.isEnabled());
  if (offered) await centred(control);
  const early = offered ? await boxOf(control) : undefined;
  await release(page);
  await landed();
  await expect(control).toBeVisible();
  await expect(control).toBeEnabled();
  if (!early) await centred(control);
  const late = await boxOf(control);
  const aim = early ?? late;
  expect.soft(Math.abs(late.y - aim.y), 'px the control moved down or up when the list landed').toBeLessThanOrEqual(1);
  expect.soft(Math.abs(late.x - aim.x), 'px the control moved sideways when the list landed').toBeLessThanOrEqual(1);
  return { x: aim.x + aim.width / 2, y: aim.y + aim.height / 2 };
}
const tapAt = (page: Page, p: { x: number; y: number }) => page.touchscreen.tap(p.x, p.y);

const builtGroup = (page: Page, name: string | RegExp) => main(page).getByRole('group', { name, includeHidden: true });

// ---------------------------------------------------------------- location chips (F-16)
const PLACES = ['Daycare', 'Grandma’s house', 'Library playroom', 'Aunt May’s flat', 'Park pavilion', 'Neighbour’s yard'];
const HOME = { placeId: 'home', name: 'Home' };
const newPlaceChip = (page: Page) => group(page, 'Location').getByRole('button', { name: '+ New', exact: true });
const placeChip = (page: Page, name: string) => group(page, 'Location').getByRole('button', { name, exact: true });
const placesLanded = (page: Page) => () => expect(placeChip(page, PLACES.at(-1)!)).toBeAttached();

async function places(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await fixClock(context);
  await addPlaces(page, baseURL, '#/', ...PLACES);
}

const RUNNING = [
  { kind: 'sleep', comment: 'F-04.48 F-16.31', plus: 'F-04.50 F-16.33', unread: 'F-04.52 F-16.36', id: ID_SLEEP, seed: (page: Page) => seedSleep(page, { start: T - HOUR, location: HOME }) },
  { kind: 'breast feed', comment: 'F-04.49 F-16.32', plus: 'F-04.51 F-16.34', unread: 'F-04.53 F-16.37', id: ID_FEED, seed: (page: Page) => seedBreast(page, { start: T - 10 * MIN, location: HOME }) },
] as const;
const hashOf = (r: (typeof RUNNING)[number]) => `#/log/${r.id === ID_SLEEP ? 'sleep' : 'feed'}/${r.id}`;

for (const r of RUNNING) {
  test(`${r.comment} running ${r.kind}: a tap for "Add a comment" while the places load does not save another place`, async ({ page, context, baseURL }) => {
    await places(page, context, baseURL);
    await r.seed(page);
    await openWithHeld(page, 'places', hashOf(r), builtGroup(page, 'Location'));
    await tapAt(page, await aimThenLand(page, addCommentBtn(page), placesLanded(page)));
    await expect.soft(commentBox(page)).toBeVisible();
    // A place chip saves at once; the chip shows what was chosen.
    await expect.soft(main(page).locator('.chips button[aria-pressed="true"]', { hasText: 'Home' })).toBeVisible();
    expect((await entryOf(page, r.id)).location).toEqual(HOME);
  });
}

for (const r of RUNNING) {
  test(`${r.plus} running ${r.kind}: a tap for "+ New" while the places load opens New place and saves no other place`, async ({ page, context, baseURL }) => {
    await places(page, context, baseURL);
    await r.seed(page);
    await openWithHeld(page, 'places', hashOf(r), builtGroup(page, 'Location'));
    await tapAt(page, await aimThenLand(page, newPlaceChip(page), placesLanded(page)));
    await expect.soft(main(page).getByRole('textbox', { name: 'New place' })).toBeVisible();
    expect((await entryOf(page, r.id)).location).toEqual(HOME);
  });
}

test('F-16.35 F-07.56 editing a diaper: a tap for "Add a comment" while the places load does not change the place that Save stores', async ({ page, context, baseURL }) => {
  await places(page, context, baseURL);
  await seedDiaper(page, { start: T - HOUR });
  await openWithHeld(page, 'places', `#/log/diaper/${ID_DIAPER}`, builtGroup(page, 'Location'));
  await tapAt(page, await aimThenLand(page, addCommentBtn(page), placesLanded(page)));
  await expect.soft(commentBox(page)).toBeVisible();
  await saveBtn(page).click();
  await expect(toast(page)).toBeVisible();
  expect((await entryOf(page, ID_DIAPER)).location).toEqual(HOME);
});

// ---------------------------------------------------------------- solids: recent-food chips (F-18)
const FOODS = ['Sweet potato mash', 'Banana slices', 'Oatmeal cereal', 'Ripe avocado', 'Peach puree', 'Green peas'];
const ID_SOLIDS = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const foodBox = (page: Page) => main(page).getByRole('textbox', { name: /food/i });
const liking = (page: Page, n: number) => group(page, /like/i).getByRole('button', { name: String(n), exact: true });
const amount = (page: Page, n: number) => group(page, /eat/i).getByRole('button', { name: String(n), exact: true });
const foodsLanded = (page: Page) => () => expect(group(page, /recent foods/i).getByRole('button', { name: FOODS[0], exact: true })).toBeVisible();
const seedFoods = async (page: Page) => {
  for (const [i, food] of FOODS.entries()) await seedSolids(page, { id: `cccccccc-cccc-4ccc-8ccc-ccccccccccc${i}`, start: T - (i + 2) * HOUR, food });
};

test('F-18.37 Solids: a tap for the liking while the recent foods load rates it and keeps the typed food', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedFoods(page);
  await openWithHeld(page, 'foods', '#/log/solids', builtGroup(page, /like/i));
  if (await foodBox(page).isVisible()) await foodBox(page).fill('Rice');
  const aim = await aimThenLand(page, liking(page, 4), foodsLanded(page));
  if ((await foodBox(page).inputValue()) === '') await foodBox(page).fill('Rice');
  await tapAt(page, aim);
  await expect.soft(foodBox(page)).toHaveValue('Rice');
  await expect.soft(liking(page, 4)).toHaveAttribute('aria-pressed', 'true');
  await amount(page, 3).click();
  await aimedTap(saveBtn(page));
  // Refused ("Choose how much baby liked it.") if the tap did not reach the liking.
  await expect(toast(page)).toContainText('Solids logged');
  const saved = (await ofKind(page, 'solids')).filter((e) => e.start >= T);
  expect(saved.map((e) => [e.details.food, e.details.liking])).toEqual([['Rice', 4]]);
});

test('F-18.38 F-07.57 editing solids: a tap for the liking while the recent foods load keeps the food that Save stores', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedFoods(page);
  await seedSolids(page, { id: ID_SOLIDS, start: T - HOUR, food: 'Pear' });
  await openWithHeld(page, 'foods', `#/log/solids/${ID_SOLIDS}`, builtGroup(page, /like/i));
  await tapAt(page, await aimThenLand(page, liking(page, 4), foodsLanded(page)));
  await expect.soft(foodBox(page)).toHaveValue('Pear');
  await aimedTap(saveBtn(page));
  // Refused ("Choose how much baby liked it.") if the tap did not reach the liking.
  await expect(toast(page)).toContainText('Solids updated');
  expect((await entryOf(page, ID_SOLIDS)).details).toMatchObject({ food: 'Pear', liking: 4 });
});

// ---------------------------------------------------------------- the late read fails or never lands: the screen stays usable
// liveQuery reports no AbortError to its error callback, so each way of failing is tried (#186).
const BROKEN = [
  ['fails', 'UnknownError'],
  ['throws AbortError', 'AbortError'],
  ['has its transaction aborted', 'abort'],
  ['never ends', 'never'],
] as const;
const broken = async (page: Page, which: Late, how: How, hash: string) => {
  await lateRead(page, which, how);
  await goTo(page, hash);
  await expect.poll(() => held(page), { message: 'the read was reached' }).toBeGreaterThan(0);
};

for (const r of RUNNING) {
  for (const [says, how] of BROKEN) {
    test(`${r.unread} running ${r.kind}: when the places read ${says}, Stop is still there and stops the timer`, async ({ page, context, baseURL }) => {
      await places(page, context, baseURL);
      await r.seed(page);
      await broken(page, 'places', how, hashOf(r));
      await stopBtn(page).click(); // waits until it is visible and enabled
      await expect.poll(async () => (await entryOf(page, r.id)).running).toBe(0);
      expect((await entryOf(page, r.id)).location).toEqual(HOME);
    });
  }
}

for (const [says, how] of BROKEN) {
  test(`F-18.39 Solids: when the recent foods read ${says}, the form can still be filled and saved`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedFoods(page);
    await broken(page, 'foods', how, '#/log/solids');
    await foodBox(page).fill('Rice');
    await liking(page, 4).click();
    await amount(page, 3).click();
    await aimedTap(saveBtn(page));
    await expect(toast(page)).toContainText('Solids logged');
    expect((await ofKind(page, 'solids')).filter((e) => e.details.food === 'Rice')).toHaveLength(1);
  });

  test(`F-18.40 F-16.38 editing solids: when the places read ${says}, Save is still there and saves`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await addPlaces(page, baseURL, '#/', 'Daycare');
    await seedSolids(page, { id: ID_SOLIDS, start: T - HOUR, food: 'Pear' });
    await broken(page, 'places', how, `#/log/solids/${ID_SOLIDS}`);
    await btn(page, 'S').click();
    await liking(page, 2).click();
    await saveBtn(page).click();
    await expect(toast(page)).toContainText('Solids updated');
    expect((await entryOf(page, ID_SOLIDS)).details).toMatchObject({ liking: 2, reaction: 's' });
    expect((await entryOf(page, ID_SOLIDS)).location).toEqual(HOME);
  });
}

// ---------------------------------------------------------------- a list later than the time limit is left out (#189)
/** Lets the time limit pass with the read still held: the controls are then in use without the list. */
async function passLimit(page: Page, control: Locator) {
  await expect(control).toBeHidden();
  await page.clock.runFor(1100);
  await expect(control).toBeVisible();
}
/** The held list lands now; the pause gives the app time to paint it, if it were going to. */
async function landLate(page: Page) {
  await release(page);
  await page.waitForFunction(() => (window as unknown as { gate: Gate }).gate.landed);
  await page.waitForTimeout(300);
}

test('F-16.39 F-04.54 running sleep: places that arrive after the time limit move nothing; a place added then shows', async ({ page, context, baseURL }) => {
  await places(page, context, baseURL);
  const daycare = await page.evaluate(
    () =>
      new Promise<{ placeId: string; name: string }>((resolve, reject) => {
        const open = indexedDB.open('baby-tracker');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('places').objectStore('places').getAll();
          all.onsuccess = () => {
            const p = (all.result as Array<{ id: string; name: string }>).find((x) => x.name === 'Daycare')!;
            open.result.close();
            resolve({ placeId: p.id, name: p.name });
          };
        };
      }),
  );
  await seedSleep(page, { start: T - HOUR, location: daycare });
  await openWithHeld(page, 'places', `#/log/sleep/${ID_SLEEP}`, builtGroup(page, 'Location'));
  await passLimit(page, newPlaceChip(page));
  await expect(placeChip(page, 'Daycare')).toHaveAttribute('aria-pressed', 'true');
  await centred(addCommentBtn(page));
  const before = await boxOf(addCommentBtn(page));
  await landLate(page);
  expect(await boxOf(addCommentBtn(page))).toEqual(before);
  await expect(placeChip(page, PLACES.at(-1)!)).toHaveCount(0);
  await expect(placeChip(page, 'Daycare')).toHaveAttribute('aria-pressed', 'true');

  await newPlaceChip(page).click();
  await main(page).getByRole('textbox', { name: 'New place' }).fill('Treehouse');
  await btn(page, 'Use').click();
  // A running screen keeps the typed name as that place's only chip, pressed (#196); the rest of the list now shows too.
  await expect(placeChip(page, 'Treehouse (new)')).toHaveAttribute('aria-pressed', 'true');
  await expect(placeChip(page, 'Treehouse')).toHaveCount(0);
  await expect(placeChip(page, PLACES.at(-1)!)).toBeVisible();
  expect((await entryOf(page, ID_SLEEP)).location.name).toBe('Treehouse');
  // The stored place is read back a moment later; without the #196 fix it then comes up as a second chip (#199).
  await page.waitForTimeout(500);
  await expect(placeChip(page, 'Treehouse')).toHaveCount(0);
});

test('F-18.41 F-07.58 editing solids: recent foods that arrive after the time limit are left out and move nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedFoods(page);
  await seedSolids(page, { id: ID_SOLIDS, start: T - HOUR, food: 'Pear' });
  await openWithHeld(page, 'foods', `#/log/solids/${ID_SOLIDS}`, builtGroup(page, /like/i));
  await passLimit(page, liking(page, 4));
  await centred(liking(page, 4));
  const before = await boxOf(liking(page, 4));
  await landLate(page);
  expect(await boxOf(liking(page, 4))).toEqual(before);
  await expect(main(page).getByRole('button', { name: FOODS[0], exact: true })).toHaveCount(0);
  await expect(foodBox(page)).toHaveValue('Pear');
});

// ---------------------------------------------------------------- the double-tap guard: a hidden control was not seen (#189, ADR 0050)
const pageNow = (page: Page) => page.evaluate(() => Date.now());
/** The id of Daycare, which `places` has added. */
const daycareRef = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ placeId: string; name: string }>((resolve, reject) => {
        const open = indexedDB.open('baby-tracker');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('places').objectStore('places').getAll();
          all.onsuccess = () => {
            const p = (all.result as Array<{ id: string; name: string }>).find((x) => x.name === 'Daycare')!;
            open.result.close();
            resolve({ placeId: p.id, name: p.name });
          };
        };
      }),
  );

// The list is still out when the time limit shows the controls where they were laid out: nothing moves, so only their
// having been hidden can tell the second tap of a double tap that the parent never saw them.
const UNSEEN = [
  { id: 'F-07.59 F-18.42', name: 'Delete', check: async (page: Page) => expect((await entryOf(page, ID_SOLIDS)).deleted).toBe(0), done: async (page: Page) => expect.poll(async () => (await entryOf(page, ID_SOLIDS)).deleted).toBe(1) },
  { id: 'F-07.60 F-18.43', name: 'Save', check: async (page: Page) => expect((await entryOf(page, ID_SOLIDS)).details).toMatchObject({ food: 'Pear' }), done: async (page: Page) => expect.poll(async () => (await entryOf(page, ID_SOLIDS)).details).toMatchObject({ food: 'Rice' }) },
] as const;
for (const u of UNSEEN) {
  test(`${u.id} editing solids: a double tap where ${u.name} is still hidden does nothing when ${u.name} shows between the taps`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSolids(page, { id: ID_SOLIDS, start: T - HOUR, food: 'Pear' });
    // Already rated, so that Save has nothing to refuse.
    await patchRaw(page, ID_SOLIDS, { details: { food: 'Pear', liking: 3, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: null } });
    // 'never', not 'hold': a held read keeps a transaction open on the entries, and a write could then not happen at all.
    await openWithHeld(page, 'foods', `#/log/solids/${ID_SOLIDS}`, builtGroup(page, /like/i), 'never');
    await foodBox(page).fill('Rice');
    const control = main(page).getByRole('button', { name: u.name, exact: true, includeHidden: true });
    await expect(control).toBeHidden();
    await centred(control);
    const box = await boxOf(control);
    const aim = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.clock.runFor(900); // short of the 1 s limit
    await expect(control).toBeHidden();
    await tapAt(page, aim);
    await page.clock.runFor(150); // the limit passes; the second tap is 150 ms after the first
    await expect(control).toBeVisible();
    expect(await boxOf(control)).toEqual(box);
    await tapAt(page, aim);
    await page.clock.runFor(100);
    await page.waitForTimeout(300); // time for a write that should not happen
    await u.check(page);
    // Once the burst is over the same tap works.
    await page.clock.runFor(500);
    await tapAt(page, aim);
    await page.clock.resume();
    await u.done(page);
  });
}

// ---------------------------------------------------------------- places later than the limit: a change of place shows them all
test('F-16.40 F-04.55 running sleep: after late places, a tap on another place shows every place; a quick second tap changes nothing', async ({ page, context, baseURL }) => {
  await places(page, context, baseURL);
  const daycare = await daycareRef(page);
  await seedSleep(page, { start: T - HOUR, location: daycare });
  await openWithHeld(page, 'places', `#/log/sleep/${ID_SLEEP}`, builtGroup(page, 'Location'));
  await passLimit(page, newPlaceChip(page));
  await landLate(page);
  await expect(placeChip(page, PLACES.at(-1)!)).toHaveCount(0);
  await centred(placeChip(page, 'Home'));
  const home = await boxOf(placeChip(page, 'Home'));
  const aim = { x: home.x + home.width / 2, y: home.y + home.height / 2 };
  const stored = async () => (await entryOf(page, ID_SLEEP)).location.name;

  await page.clock.pauseAt((await pageNow(page)) + 1000);
  await tapAt(page, aim);
  await expect.soft(placeChip(page, 'Daycare'), 'the place just left is still one tap away').toBeVisible({ timeout: 1000 });
  await expect(placeChip(page, PLACES.at(-1)!)).toBeVisible({ timeout: 1000 });
  // Another chip now lies where Home was tapped: without the guard the second tap would choose it.
  const under = await page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.closest('button')?.textContent, aim);
  expect(under, 'a different chip is under the finger').toBeTruthy();
  expect(under).not.toBe('Home');
  await page.clock.runFor(150);
  await tapAt(page, aim);
  await page.clock.runFor(100);
  await page.clock.resume();
  await expect.poll(stored).toBe('Home');
  await page.waitForTimeout(300);
  expect(await stored()).toBe('Home');
  await expect(placeChip(page, 'Home')).toHaveAttribute('aria-pressed', 'true');
  // One tap undoes the mis-tap, and a saved place other than the default can be kept.
  await placeChip(page, 'Daycare').click();
  await expect.poll(stored).toBe('Daycare');
  await expect(main(page).getByRole('checkbox', { name: 'Use for all new entries until I clear it' })).toBeVisible();
});

// ---------------------------------------------------------------- a failed read shows the controls at once, not at the limit (#189)
/** Fails the read with the clock stopped, then expects `control` short of the 1 s limit: a poll's steps add at most 251 ms. */
async function shownAtOnce(page: Page, which: Late, how: How, hash: string, control: Locator) {
  await lateRead(page, which, how);
  await page.clock.pauseAt(T + HOUR);
  await goTo(page, hash);
  await expect
    .poll(
      async () => {
        // The app rethrows a reported error from a timer, which the stopped clock hands to runFor.
        await page.clock.runFor(1).catch((e: Error) => {
          if (how !== 'UnknownError' || !e.message.includes(how)) throw e;
        });
        return (await held(page)) > 0 && (await control.isVisible());
      },
      { intervals: [20] },
    )
    .toBe(true);
}

for (const [says, how] of BROKEN.filter(([, how]) => how !== 'never')) {
  test(`F-04.56 F-16.41 running sleep: when the places read ${says}, "+ New" is shown at once`, async ({ page, context, baseURL }) => {
    await places(page, context, baseURL);
    await seedSleep(page, { start: T - HOUR, location: HOME });
    await shownAtOnce(page, 'places', how, `#/log/sleep/${ID_SLEEP}`, newPlaceChip(page));
    await expect(addCommentBtn(page)).toBeVisible();
  });

  test(`F-18.44 Solids: when the recent foods read ${says}, the liking is shown at once`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedFoods(page);
    await shownAtOnce(page, 'foods', how, '#/log/solids', liking(page, 4));
  });
}

// ---------------------------------------------------------------- Delete below the location field (medicine, temperature)
const CARE = [
  { id: 'F-07.61 F-16.42', kind: 'medicine', record: () => medicine(711) },
  { id: 'F-07.62 F-16.43', kind: 'temperature', record: () => temperature(712) },
] as const;
for (const c of CARE) {
  test(`${c.id} editing ${c.kind}: Delete is hidden while the places are out and shown once they are in`, async ({ page, context, baseURL }) => {
    await places(page, context, baseURL);
    await putRaw(page, 'sharedSettings', stored(product()));
    const rec = c.record();
    await putRaw(page, 'entries', stored(rec));
    const del = main(page).getByRole('button', { name: 'Delete', exact: true, includeHidden: true });
    await openWithHeld(page, 'places', `#/log/${c.kind}/${eid(c.kind === 'medicine' ? 711 : 712)}`, del);
    await expect(del).toBeHidden();
    await release(page);
    await placesLanded(page)();
    await expect(del).toBeVisible();
  });
}

// ---------------------------------------------------------------- outings (#157): Location stands above Stop or Save (F-14)
// Everything below the location field waits for the places, so Stop and Save must be back at the limit, or at once on a
// failed read.
const RUNNING_OUTING = {
  what: 'running outing', ids: { moves: 'F-14.30 F-16.67', broken: 'F-14.31 F-16.68', late: 'F-14.32 F-16.69' },
  button: (page: Page) => btn(page, 'Stop and save'),
  hidden: (page: Page) => main(page).getByRole('button', { name: 'Stop and save', includeHidden: true }),
  hash: `#/log/outing/${eid(1)}`,
  seed: (page: Page) => putRaw(page, 'entries', stored(fRunningOuting(1, 'walk', { start: T - HOUR }))),
  fill: async (_page: Page) => {},
  done: async (page: Page) => {
    await expect.poll(async () => (await entryOf(page, eid(1))).running).toBe(0);
    expect((await entryOf(page, eid(1))).location).toEqual(HOME);
  },
};
const PAST_OUTING = {
  what: 'past outing form', ids: { moves: 'F-14.33 F-16.70', broken: 'F-14.34 F-16.71', late: 'F-14.35 F-16.72' },
  button: saveBtn,
  hidden: (page: Page) => main(page).getByRole('button', { name: 'Save', exact: true, includeHidden: true }),
  hash: '#/log/outing/past',
  seed: async (_page: Page) => {},
  fill: async (page: Page) => {
    await setTime(page, 'Start', '2027-01-15T20:00');
    await group(page, 'Type').getByRole('button', { name: 'Walk / hike', exact: true }).click();
  },
  done: async (page: Page) => {
    await expect(toast(page)).toContainText('logged');
    expect((await ofKind(page, 'outing')).map((e) => e.location)).toEqual([HOME]);
  },
};

for (const o of [RUNNING_OUTING, PAST_OUTING]) {
  const openOuting = async (page: Page, context: BrowserContext, baseURL: string | undefined) => {
    await places(page, context, baseURL);
    await o.seed(page);
  };

  test(`${o.ids.moves} ${o.what}: the button under Location does not move when the places land, and works`, async ({ page, context, baseURL }) => {
    await openOuting(page, context, baseURL);
    await openWithHeld(page, 'places', o.hash, builtGroup(page, 'Location'));
    await o.fill(page);
    await tapAt(page, await aimThenLand(page, o.button(page), placesLanded(page)));
    await o.done(page);
  });

  for (const [says, how] of BROKEN) {
    const when = how === 'never' ? 'shown at the time limit' : 'shown at once';
    test(`${o.ids.broken} ${o.what}: when the places read ${says}, the button under Location is ${when} and works`, async ({ page, context, baseURL }) => {
      await openOuting(page, context, baseURL);
      if (how === 'never') {
        await openWithHeld(page, 'places', o.hash, builtGroup(page, 'Location'), 'never');
        await passLimit(page, o.hidden(page));
      } else await shownAtOnce(page, 'places', how, o.hash, o.button(page));
      await page.clock.resume();
      await o.fill(page);
      await o.button(page).click();
      await o.done(page);
    });
  }

  test(`${o.ids.late} ${o.what}: places that arrive after the time limit move nothing`, async ({ page, context, baseURL }) => {
    await openOuting(page, context, baseURL);
    await openWithHeld(page, 'places', o.hash, builtGroup(page, 'Location'));
    await passLimit(page, o.hidden(page));
    await centred(o.button(page));
    const before = await boxOf(o.button(page));
    await landLate(page);
    expect(await boxOf(o.button(page))).toEqual(before);
    await expect(placeChip(page, PLACES.at(-1)!)).toHaveCount(0);
  });
}
