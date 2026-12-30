import { test, expect, devices } from '@playwright/test';
import { darkScan, failNextWrites, main, open, patchRaw, toast, undoBtn, watchPage } from './transfer-support';
import {
  DAY, HOUR, IMG, MIN, T0, allButtons, backButton, bringBack, counter, del, diaper, eid, entriesNow, expectNothingWritten,
  heading, keepBoth, keepOnly, leaveBoth, liveIds, med, pair, pairsNow, solids, start, tap, btn, expectTouchTarget,
} from './twice-support';

// D-12 the screen (docs/design/same-event.md 4): D-12.41, D-12.44 to .46, D-12.48, D-12.50, P-09.S40. WebKit, iPhone.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const x = diaper(1, 'me', T0);
const y = diaper(2, 'other', T0 + 3 * MIN, 'both', { comment: 'rash cream' });
const m = med(3, 'me', T0 + 42 * MIN, 2.5);
const n = med(4, 'other', T0 + 54 * MIN, 5);

// ---------------------------------------------------------------- logged twice

test('D-12.41 the question shows both entries, offline, with the buttons of the design', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/twice');
  await context.setOffline(true);
  await expect(heading(page, 'Logged twice?')).toBeVisible();
  await expect(counter(page, '1 of 1')).toBeVisible();
  await expect(main(page)).toContainText('These were logged on different phones, 3 min apart.');
  await expect(main(page)).toContainText('Totals may count both until you choose.');
  for (const text of ['2:20 AM', 'Wet diaper', 'This phone', '2:23 AM', 'Wet + dirty diaper', 'Other phone', 'rash cream']) {
    await expect(main(page)).toContainText(text);
  }
  await expect(keepOnly(page, 1, '2:20 AM')).toBeVisible();
  await expect(keepOnly(page, 2, '2:23 AM')).toBeVisible();
  await expect(keepBoth(page)).toBeVisible();
});

test('D-12.41 keep only 2: one entry is left; Undo brings both back and asks again', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/twice');
  await context.setOffline(true);
  await keepOnly(page, 2, '2:23 AM').click();
  await expect(toast(page)).toContainText('1 entry removed.');
  expect(await liveIds(page)).toEqual([y.id]);
  await expect(main(page)).toContainText('Nothing left to check.');
  await undoBtn(page).click();
  await expect(heading(page, 'Logged twice?')).toBeVisible();
  expect(await liveIds(page)).toEqual([x.id, y.id]);
});

test('D-12.41 keep both: both stay, the toast says so, and a reload does not ask again', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/twice');
  await keepBoth(page).click();
  await expect(toast(page)).toContainText('Both kept.');
  await expect(undoBtn(page)).toBeVisible();
  expect(await pairsNow(page)).toEqual({ [pair.two(x, y)]: true });
  await open(page, baseURL, '#/twice');
  await expect(main(page)).toContainText('Nothing left to check.');
});

for (const store of ['entries', 'sharedSettings']) {
  test(`D-12.41 D-07 a write to ${store} that fails says so and changes nothing`, async ({ page, context, baseURL }) => {
    await start(page, context, baseURL, [del(x), del(y)], '#/twice');
    const before = await entriesNow(page);
    await expect(leaveBoth(page)).toBeVisible();
    // "Bring back" adds an entry and a pair record: fail whichever store is named.
    await page.evaluate((name) => {
      for (const method of ['add', 'put'] as const) {
        const orig = IDBObjectStore.prototype[method];
        IDBObjectStore.prototype[method] = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
          if (this.name === name) throw new DOMException('injected', 'DataError');
          return orig.apply(this, args);
        };
      }
    }, store);
    await bringBack(page, 1, '2:20 AM').click();
    await expect(main(page).or(toast(page)).getByText("Couldn't save. Nothing was changed.")).toBeVisible();
    await expectNothingWritten(page, before);
  });
}

test('D-12.41 D-07 keep only: the entry that cannot be written stays live', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/twice');
  const before = await entriesNow(page);
  await expect(keepBoth(page)).toBeVisible();
  await failNextWrites(page, 'entries');
  await keepOnly(page, 1, '2:20 AM').click();
  await expect(main(page).or(toast(page)).getByText("Couldn't save. Nothing was changed.")).toBeVisible();
  await expectNothingWritten(page, before);
});

// ---------------------------------------------------------------- medicine

test('D-12.44 F-21 medicine comes first and states what was logged', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y, m, n], '#/twice');
  await expect(counter(page, '1 of 2')).toBeVisible();
  await expect(main(page)).toContainText('Tylenol was logged on both phones, 12 min apart.');
  await expect(main(page)).toContainText('Is this one dose or two?');
  for (const text of ['3:02 AM', '2.5 mL', 'This phone', '3:14 AM', '5 mL', 'Other phone']) await expect(main(page)).toContainText(text);
  await expect(btn(page, 'One dose: keep only 1 \u00b7 3:02 AM')).toBeVisible();
  await expect(btn(page, 'One dose: keep only 2 \u00b7 3:14 AM')).toBeVisible();
  await expect(btn(page, 'Two doses: keep both')).toBeVisible();
  await expect(main(page)).not.toContainText(/duplicate|too much|too soon|\bsafe\b|overdose/i);
});

test('D-12.44 a press in the first 800 ms does not count', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [m, n], '#/twice');
  const before = await entriesNow(page);
  const both = btn(page, 'Two doses: keep both');
  await both.click({ force: true });
  await expect(heading(page, 'Logged twice?')).toBeVisible();
  await page.waitForTimeout(200);
  await expectNothingWritten(page, before);
  await expect(both).not.toHaveAttribute('aria-disabled', 'true');
  await both.click();
  await expect(toast(page)).toContainText('Both kept.');
});

test('D-12.44 F-21 removing a dose asks once more, with name, dose, time and phone; Cancel writes nothing', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [m, n], '#/twice');
  const before = await entriesNow(page);
  await btn(page, 'One dose: keep only 1 \u00b7 3:02 AM').click();
  await expect(main(page)).toContainText('Remove this entry? Tylenol \u00b7 5 mL \u00b7 3:14 AM \u00b7 Other phone');
  await expect(btn(page, 'Two doses: keep both')).toBeHidden();
  await expectNothingWritten(page, before);
  await tap(page, btn(page, 'Cancel'));
  await expect(btn(page, 'Two doses: keep both')).toBeVisible();
  await expectNothingWritten(page, before);
});

test('D-12.44 F-21 the confirmation removes that dose only', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [m, n], '#/twice');
  await btn(page, 'One dose: keep only 1 \u00b7 3:02 AM').click();
  await tap(page, btn(page, 'Remove'));
  await expect(toast(page)).toContainText('1 entry removed.');
  expect(await liveIds(page)).toEqual([m.id]);
});

test('D-12.44 F-21 leaving doses deleted asks once more, with both', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [del(m), del(n)], '#/twice');
  await expect(heading(page, 'Deleted')).toBeVisible();
  await expect(main(page)).toContainText('Both entries are deleted.');
  const before = await entriesNow(page);
  await leaveBoth(page).click();
  await expect(main(page)).toContainText('Leave these deleted?');
  await expect(main(page)).toContainText('2.5 mL');
  await expect(main(page)).toContainText('5 mL');
  await expectNothingWritten(page, before);
  await tap(page, btn(page, 'Leave deleted'));
  await expect(toast(page)).toContainText('Left deleted.');
  expect(await pairsNow(page)).toEqual({ [`pair:gone:${m.id}`]: true, [`pair:gone:${n.id}`]: true });
});

test('D-12.44 bring back: the entry is back and Undo takes it away again', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [del(x), del(y)], '#/twice');
  await expect(main(page)).toContainText('These looked like one event, 3 min apart.');
  await bringBack(page, 2, '2:23 AM').click();
  await expect(toast(page)).toContainText('Entry is back.');
  expect(await liveIds(page)).toHaveLength(1);
  await undoBtn(page).click();
  await expect(heading(page, 'Deleted')).toBeVisible();
  expect(await liveIds(page)).toEqual([]);
});

test('D-12.44 N-09 Back writes nothing and returns where the parent came from', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/settings');
  const before = await entriesNow(page);
  await page.evaluate(() => (location.hash = '#/twice'));
  await expect(heading(page, 'Logged twice?')).toBeVisible();
  await backButton(page).click();
  await expect(page).toHaveURL(/#\/settings$/);
  await expectNothingWritten(page, before);
});

test('D-12.44 #/twice/<id> shows that question and returns to the Timeline of its day', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y, m, n], '#/timeline/2027-01-15');
  await page.evaluate((id) => (location.hash = `#/twice/${id}`), y.id as string);
  await expect(main(page)).toContainText('Wet + dirty diaper');
  await expect(main(page)).not.toContainText('Tylenol');
  await keepBoth(page).click();
  await expect(page).toHaveURL(/#\/timeline\/2027-01-15$/);
});

test('D-12.44 nothing to ask: the screen says so', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [], '#/twice');
  await expect(main(page)).toContainText('Nothing left to check.');
  await expect(keepBoth(page)).toHaveCount(0);
});

// ---------------------------------------------------------------- quick taps and another tab

test('D-12.45 N-09 a double tap settles one question, not the next', async ({ page, context, baseURL }) => {
  const older = [diaper(5, 'me', T0 - 2 * HOUR), diaper(6, 'other', T0 - 2 * HOUR)];
  await start(page, context, baseURL, [x, y, ...older], '#/twice');
  await expect(counter(page, '1 of 2')).toBeVisible();
  await expect(keepBoth(page)).not.toHaveAttribute('aria-disabled', 'true'); // it could have been read
  const box = (await keepBoth(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(counter(page, '2 of 2')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await pairsNow(page)).toEqual({ [pair.two(x, y)]: true });
});

test('D-12.46 changed meanwhile without the screen knowing: nothing is written and the new values show', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/twice');
  await expect(keepBoth(page)).toBeVisible();
  await patchRaw(page, y.id as string, { comment: 'changed elsewhere', localSeq: 2 });
  await keepOnly(page, 1, '2:20 AM').click();
  await expect(main(page).or(toast(page)).getByText('These entries changed. Look again.')).toBeVisible();
  await expect(main(page)).toContainText('changed elsewhere');
  expect(await liveIds(page)).toEqual([x.id, y.id]);
  expect(await pairsNow(page)).toEqual({});
});

test('D-12.46 edited in a second tab: the screen follows, and the answer keeps the edit', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/twice');
  await expect(keepBoth(page)).toBeVisible();
  const other = await context.newPage();
  await open(other, baseURL, `#/log/diaper/${y.id as string}`);
  await other.getByRole('textbox', { name: /comment/i }).fill('typed in the other tab');
  await other.locator('main').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(other).not.toHaveURL(/#\/log\//);
  await expect(main(page)).toContainText('typed in the other tab');
  await tap(page, keepOnly(page, 2, '2:23 AM'));
  await expect(toast(page)).toContainText('1 entry removed.');
  expect((await entriesNow(page)).find((e) => e.id === y.id)!.comment).toBe('typed in the other tab');
});

// ---------------------------------------------------------------- the first line of each case, and the lines beside

const later = diaper(7, 'other', T0 + 8 * MIN);

test('D-12.50 "Also logged then" names the third entry', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y, later], '#/twice');
  await expect(main(page)).toContainText(/Also logged then:\s*2:28 AM\s*Wet diaper/);
});
test('D-12.50 "Also deleted" names a deleted third entry', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [del(x), del(y), del(later)], '#/twice');
  await expect(main(page)).toContainText(/Also deleted:\s*2:28 AM\s*Wet diaper/);
});

const original = del(diaper(8, 'me', T0));
const second = del(diaper(9, 'other', T0));
const copy1 = diaper(10, 'me', T0);
const copy2 = diaper(11, 'me', T0);
test('D-12.50 two copies of one entry', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [original, copy1, copy2], '#/twice', [pair.back(original, copy1), pair.back(original, copy2)]);
  await expect(main(page)).toContainText('Both were brought back from the same deleted entry.');
  await expect(main(page).getByRole('button', { name: /^Bring back/ })).toHaveCount(0);
});
test('D-12.50 two copies of two entries', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [original, second, copy1, copy2], '#/twice', [pair.back(original, copy1), pair.back(second, copy2)]);
  await expect(main(page)).toContainText('Both were brought back.');
  await expect(main(page)).not.toContainText('from the same');
});
test('D-12.50 kept as two: the deleted card says so and only it can be brought back', async ({ page, context, baseURL }) => {
  const live = diaper(1, 'me', T0);
  const dead = del(diaper(2, 'other', T0 + 3 * MIN));
  await start(page, context, baseURL, [live, dead], '#/twice', [pair.two(live, dead)]);
  await expect(main(page)).toContainText('These were kept as two events. 2 is deleted.');
  await expect(main(page).getByText('Deleted', { exact: false }).nth(1)).toBeVisible();
  await expect(bringBack(page, 2, '2:23 AM')).toBeVisible();
  await expect(main(page).getByRole('button', { name: /^Bring back/ })).toHaveCount(1);
});
test('D-12.50 replaced, but changed since', async ({ page, context, baseURL }) => {
  const dead = del(diaper(1, 'me', T0));
  const kept = diaper(2, 'other', T0 + 3 * HOUR);
  await start(page, context, baseURL, [dead, kept], '#/twice', [pair.one(dead, kept)]);
  await expect(main(page)).toContainText('1 was removed because it looked like 2. They differ now.');
  await expect(main(page).getByRole('button', { name: /^Bring back/ })).toHaveCount(1);
});
test('D-12.50 F-21 medicine from one phone, both deleted', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [del(med(1, 'me', T0)), del(med(2, 'me', T0 + 4 * MIN))], '#/twice');
  await expect(main(page)).toContainText('Both were logged on one phone, 4 min apart. Both entries are deleted.');
});
test('D-12.50 D-11 a date shows when the two are on different days', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [diaper(1, 'me', T0 - 2 * HOUR - 22 * MIN), diaper(2, 'other', T0 - 2 * HOUR - 17 * MIN)], '#/twice');
  await expect(main(page)).toContainText('Jan 14');
  await expect(main(page)).toContainText('11:58 PM');
  await expect(main(page)).toContainText('12:03 AM');
});

// ---------------------------------------------------------------- sizes, dark mode, names, keyboard

const LONG = 'Sample'.repeat(13); // 78 characters with no space
const longRows = [
  solids(1, 'me', T0, LONG, { comment: LONG, location: { placeId: null, name: LONG } }),
  solids(2, 'other', T0 + 3 * MIN, LONG),
];
for (const [width, height] of [[320, 568], [375, 667], [390, 844]] as const) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`D-12.48 N-01 N-02 ${width} px ${scheme}: buttons at least 60 px, long names wrap, also with larger text`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: scheme });
      await start(page, context, baseURL, longRows, '#/twice');
      await expect(keepBoth(page)).toBeVisible();
      for (const font of ['', '22px']) {
        await page.evaluate((f) => (document.body.style.fontSize = f), font);
        const count = await allButtons(page).count();
        expect(count).toBeGreaterThanOrEqual(3);
        for (let i = 0; i < count; i++) await expectTouchTarget(allButtons(page).nth(i), `button ${i}`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `overflow at ${font || 'normal'}`).toBeLessThanOrEqual(0);
      }
      if (scheme === 'dark') await darkScan(page);
    });
  }
}
test('D-12.48 no button is highlighted over the others', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/twice');
  await expect(keepBoth(page)).toBeVisible();
  const looks = await main(page).getByRole('button', { name: /^Keep/ }).evaluateAll((els) =>
    els.map((el) => `${getComputedStyle(el).backgroundColor} ${getComputedStyle(el).color} ${getComputedStyle(el).borderColor}`),
  );
  expect(looks).toHaveLength(3);
  expect(new Set(looks).size).toBe(1);
});

test('D-12.48 N-01 keyboard and screen reader: named buttons, Enter answers, focus stays on the screen and on no answer', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y, diaper(5, 'me', T0 - DAY), diaper(6, 'other', T0 - DAY)], '#/twice');
  await expect(heading(page, 'Logged twice?')).toBeVisible();
  await expect(backButton(page)).toBeVisible();
  await expect(keepBoth(page)).not.toHaveAttribute('aria-disabled', 'true'); // it could have been read
  await keepBoth(page).focus();
  await page.waitForTimeout(450);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('Both kept.');
  await expect(counter(page, '2 of 2')).toBeVisible();
  const focus = await page.evaluate(() => ({
    inMain: !!document.activeElement?.closest('main'),
    tag: document.activeElement?.tagName,
  }));
  expect(focus.inMain).toBe(true);
  expect(focus.tag).not.toBe('BUTTON');
});

// ---------------------------------------------------------------- user text

test('P-09.S40 HTML in a food, place and comment shows as text and the console stays empty', async ({ page, context, baseURL }) => {
  const { errors, messages, dialogs } = watchPage(page);
  const rows = [
    solids(1, 'me', T0, IMG, { comment: IMG, location: { placeId: null, name: IMG } }),
    solids(2, 'other', T0 + 3 * MIN, IMG),
  ];
  await start(page, context, baseURL, rows, '#/twice');
  await expect(main(page).locator('bdi', { hasText: IMG }).first()).toBeVisible();
  expect(await main(page).locator('img').count()).toBe(0);
  expect([errors, messages, dialogs]).toEqual([[], [], []]);
});
test('P-09.S40 HTML in a medicine name shows as text, also in the second question', async ({ page, context, baseURL }) => {
  const { errors, messages, dialogs } = watchPage(page);
  await start(page, context, baseURL, [med(1, 'me', T0, 2.5, IMG), med(2, 'other', T0 + 12 * MIN, 5, IMG)], '#/twice');
  await btn(page, 'One dose: keep only 1 \u00b7 2:20 AM').click();
  await expect(main(page)).toContainText('Remove this entry?');
  await expect(main(page)).toContainText(IMG);
  expect(await main(page).locator('img').count()).toBe(0);
  expect([errors, messages, dialogs]).toEqual([[], [], []]);
});

// Every question, not only medicine, takes no press until it could have been read (ADR 0050).
for (const [name, rows, label] of [
  ['logged twice', [x, y], 'Keep both'],
  ['deleted', [del(x), del(y)], 'Leave both deleted'],
] as const) {
  test(`D-12.45 N-09 ${name}: a press in the first 800 ms does not count`, async ({ page, context, baseURL }) => {
    await start(page, context, baseURL, [...rows], '#/twice');
    const before = await entriesNow(page);
    const answer = btn(page, label);
    await answer.click({ force: true });
    await page.waitForTimeout(200);
    await expectNothingWritten(page, before);
    await expect(answer).not.toHaveAttribute('aria-disabled', 'true');
  });
}

test('D-12.45 N-09 the next question also waits', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y, diaper(5, 'me', T0 - DAY), diaper(6, 'other', T0 - DAY)], '#/twice');
  await keepBoth(page).click();
  await expect(main(page).getByText('2 of 2', { exact: true })).toBeVisible();
  await expect(keepBoth(page)).toHaveAttribute('aria-disabled', 'true');
  await page.waitForTimeout(450); // not a burst any more: only the wait is left
  await keepBoth(page).click({ force: true });
  await page.waitForTimeout(100);
  expect(Object.keys(await pairsNow(page))).toHaveLength(1);
});

test('D-12.45 N-09 the wait is counted from when the question is on screen, not from when it was built', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/settings');
  const before = await entriesNow(page);
  // A slow phone: the thread is held for longer than the wait, between building the question and showing it.
  await page.evaluate(() => {
    const watch = new MutationObserver(() => {
      if (!document.querySelector('.twice-answers')) return;
      watch.disconnect();
      const until = performance.timeOrigin + performance.now() + 1200;
      while (performance.timeOrigin + performance.now() < until);
    });
    watch.observe(document.body, { childList: true, subtree: true });
    location.hash = '#/twice';
  });
  await expect(keepBoth(page)).toBeVisible();
  await page.waitForTimeout(200);
  await keepBoth(page).click({ force: true });
  await page.waitForTimeout(100);
  await expectNothingWritten(page, before);
});
