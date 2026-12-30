// Two phones, the home build and the real local server (#253). Made-up data only.
import { commentBox, openComment, patchRaw, goTo, undoBtn } from '../integration/support';
import {
  CODE_A, CODE_B, NOT_CONNECTED, T0, TODAY, WRONG, arrives, btn, connect, connected, counter, deviceId, diaper, eid,
  entriesNow, expect, getAll, keepOnly, main, med, open, seed, setupCode, stored, syncNow, synced, tap, test, typeCode,
  asFile, envelope, fileDiaper, homePlace, pickFile, openImport, importButton, DEVICE, putDeviceId,
} from './support';

const CHANGED = 'The entry changed. Reopen it to review the current values.';

test('D-06 SYNC-01 D-02 F-09 two phones: a logged diaper reaches the server within 5 s and then the other phone', async ({ server, newPhone }) => {
  const a = await newPhone();
  const b = await newPhone();
  // Nothing is shown and nothing is sent before a phone is connected.
  await expect(a.page.getByText(/synced|not connected/i)).toHaveCount(0);
  await connect(server, a.page, 'iphone', CODE_A);
  await connect(server, b.page, 'android', CODE_B.toLowerCase()); // either case (section 6)
  await open(a.page, server.url, '#/');
  await expect(synced(a.page)).toBeVisible();
  await expect(a.page.getByText('The server has no backup yet.')).toBeVisible(); // P-06: this server never made one

  await goTo(a.page, '#/log/diaper');
  await btn(a.page, 'Wet').click();
  await expect.poll(async () => (await server.versions()).filter((v) => v.record.kind === 'diaper').length, { timeout: 5_000 }).toBe(1);
  const id = String((await entriesNow(a.page))[0]!.id);

  await open(b.page, server.url, '#/'); // sync on open
  await arrives(b.page, id);
  await expect(synced(b.page)).toBeVisible();
  await expect(b.page.getByText(/waiting/)).toHaveCount(0);
  await goTo(b.page, `#/timeline/${TODAY}`);
  await expect(main(b.page).locator('li.timeline-row').filter({ hasText: 'Wet diaper' })).toContainText('Other phone');
});

test('P-05 a wrong code connects nothing and says so; the right one then works', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  await server.code('iphone', CODE_A);
  await typeCode(page, server.url, WRONG);
  await expect(main(page).getByText("That code didn't work.")).toBeVisible();
  await expect(connected(page)).toHaveCount(0);
  expect((await getAll(page, 'deviceMeta')).filter((m) => m.key === 'sync')).toEqual([]);
  await setupCode(page).fill(CODE_A);
  await btn(page, 'Connect').click();
  await expect(connected(page)).toBeVisible();
});

test('P-05 D-07 a phone cut off keeps its entries, drops its token, and sends them after a new code', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  await seed(page, [diaper(1, 'me', T0)]);
  await connect(server, page, 'iphone', CODE_A);
  await expect.poll(() => server.newest(eid(1))).toBeTruthy();

  await server.control('revoke', { phone: 'iphone' });
  await seed(page, [diaper(2, 'me', T0 + 60_000, 'dirty')]);
  await open(page, server.url, '#/');
  await expect(main(page).or(page.locator('header')).getByText(NOT_CONNECTED).first()).toBeVisible();
  const sync = (await getAll<{ key: string; value: { token?: string } }>(page, 'deviceMeta')).find((m) => m.key === 'sync');
  expect(sync?.value.token ?? '').toBe('');
  expect((await entriesNow(page)).map((e) => e.id).sort()).toEqual([eid(1), eid(2)]);
  expect(await server.newest(eid(2))).toBeUndefined();

  await connect(server, page, 'iphone', CODE_B);
  await expect.poll(() => server.newest(eid(2))).toBeTruthy();
});

test('D-06 N-09 a change that arrives while a parent is typing keeps the typed text, and Save does not overwrite it', async ({ server, newPhone }) => {
  const a = await newPhone();
  const b = await newPhone();
  await seed(a.page, [diaper(1, 'me', T0)]);
  await connect(server, a.page, 'iphone', CODE_A);
  await connect(server, b.page, 'android', CODE_B);
  await arrives(b.page, eid(1));

  await open(b.page, server.url, '#/');
  await goTo(b.page, `#/log/diaper/${eid(1)}`);
  await openComment(b.page);
  await commentBox(b.page).fill('typed by Robin');

  const seq = Number((await stored(a.page, eid(1)))!.localSeq);
  await patchRaw(a.page, eid(1), { comment: 'from Alex', dirty: 1, localSeq: seq + 1 });
  await syncNow(a.page);
  await expect.poll(async () => (await server.newest(eid(1)))?.comment).toBe('from Alex');
  await syncNow(b.page);
  await arrives(b.page, eid(1), (e) => e.comment === 'from Alex');

  await expect(commentBox(b.page)).toHaveValue('typed by Robin');
  await btn(b.page, 'Save').click();
  await expect(b.page.getByText(CHANGED, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(commentBox(b.page)).toHaveValue('typed by Robin');
  expect((await stored(b.page, eid(1)))!.comment).toBe('from Alex');
});

test('D-12.63 F-21 a medicine entry deleted by the other phone is named on Home until tapped away, before other events', async ({ server, newPhone }) => {
  const a = await newPhone();
  const b = await newPhone();
  await seed(a.page, [med(1, 'me', T0)]);
  await connect(server, a.page, 'iphone', CODE_A);
  await connect(server, b.page, 'android', CODE_B);
  await arrives(b.page, eid(1));

  const seq = Number((await stored(a.page, eid(1)))!.localSeq);
  await patchRaw(a.page, eid(1), { deleted: 1, dirty: 1, localSeq: seq + 1 });
  // And one question of D-12: each phone logged a wet diaper, 3 minutes apart.
  await seed(a.page, [diaper(2, 'me', T0 + 60 * 60_000)]);
  await seed(b.page, [diaper(3, 'me', T0 + 63 * 60_000)]);
  await syncNow(a.page);
  await expect.poll(async () => (await server.newest(eid(1)))?.deleted).toBe(1);

  await open(b.page, server.url, '#/');
  await arrives(b.page, eid(1), (e) => e.deleted === 1);
  const flag = main(b.page).getByRole('button', { name: /Medicine: deleted entry to check/ });
  await expect(flag).toBeVisible();
  await open(b.page, server.url, '#/'); // also after a restart
  await expect(flag).toBeVisible();
  await flag.click();
  const named = main(b.page).getByText('Deleted: Tylenol · 2.5 mL · 2:20 AM');
  await expect(named).toBeVisible();
  await expect(counter(b.page, '1 of 2')).toBeVisible(); // medicine first
  await tap(b.page, btn(b.page, 'OK'));
  await expect(named).toHaveCount(0);
  await open(b.page, server.url, '#/');
  await expect(main(b.page).getByRole('button', { name: /events? to check|logged twice/ })).toBeVisible();
  await expect(flag).toBeHidden();
});

test('D-12.60 D-12.62 the same diaper on both phones: both ask; settled on one it is gone on the other; Undo brings both back on both', async ({
  server,
  newPhone,
}) => {
  const a = await newPhone();
  const b = await newPhone();
  await connect(server, a.page, 'iphone', CODE_A);
  await connect(server, b.page, 'android', CODE_B);
  await seed(a.page, [diaper(1, 'me', T0)]);
  await seed(b.page, [diaper(2, 'me', T0 + 3 * 60_000)]);
  await syncNow(a.page);
  await expect.poll(() => server.newest(eid(1))).toBeTruthy();
  await syncNow(b.page);
  await arrives(b.page, eid(1));
  await syncNow(a.page);
  await arrives(a.page, eid(2));
  const flag = (p: typeof a.page) => main(p).getByRole('button', { name: /may be logged twice/ });
  for (const p of [a.page, b.page]) {
    await open(p, server.url, '#/');
    await expect(flag(p)).toBeVisible();
  }

  await goTo(a.page, '#/twice');
  await tap(a.page, keepOnly(a.page, 1, '2:20 AM'));
  await expect.poll(async () => (await server.newest(eid(2)))?.deleted).toBe(1);
  await open(b.page, server.url, '#/');
  await arrives(b.page, eid(2), (e) => e.deleted === 1);
  await expect(flag(b.page)).toBeHidden();

  // The removal is synced: Undo makes a copy, and both events are there on both phones.
  await undoBtn(a.page).click();
  const live = async (p: typeof a.page) => (await entriesNow(p)).filter((e) => e.deleted === 0).map((e) => e.start).sort();
  await expect.poll(() => live(a.page)).toEqual([T0, T0 + 3 * 60_000]);
  await expect.poll(async () => (await server.versions()).filter((v) => v.table === 'entries' && v.id !== eid(1) && v.id !== eid(2)).length).toBe(1);
  await syncNow(b.page);
  await expect.poll(() => live(b.page)).toEqual([T0, T0 + 3 * 60_000]);
});

test('F-09 D-09 "Was this backup made on this phone?": Yes takes over the old id, also for what is sent', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  await openImport(page, server.url);
  const file = envelope({ entries: [fileDiaper(eid(1), T0)], places: [homePlace()] });
  await pickFile(page, asFile(file));
  await expect(main(page).getByText('Was this backup made on this phone?')).toBeVisible();
  await tap(page, btn(page, 'Yes'));
  await importButton(page).click();
  await expect.poll(async () => (await entriesNow(page)).length).toBe(1);
  expect(await deviceId(page)).toBe(DEVICE);
  await connect(server, page, 'iphone', CODE_A);
  await goTo(page, '#/log/diaper');
  await btn(page, 'Dirty').click();
  await expect.poll(async () => (await server.versions()).filter((v) => v.table === 'entries').map((v) => v.record.createdBy)).toEqual([DEVICE, DEVICE]);
});

test('N-01 the header line and the Settings part fit 320 px', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  await page.setViewportSize({ width: 320, height: 568 });
  await connect(server, page, 'iphone', CODE_A);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await fits()).toBe(true);
  expect((await btn(page, /Disconnect/).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await open(page, server.url, '#/');
  await expect(synced(page)).toBeInViewport();
  expect(await fits()).toBe(true);
});

test('N-04 Home of a connected phone opens within 2 s', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  await seed(page, Array.from({ length: 200 }, (_, i) => diaper(i + 1, 'me', T0 - i * 3_600_000)));
  await connect(server, page, 'iphone', CODE_A);
  await expect.poll(async () => (await server.versions()).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(200);
  await open(page, server.url, '#/');
  const started = Date.now();
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(synced(page)).toBeVisible();
  expect(Date.now() - started).toBeLessThan(2_000);
});

test('D-07 N-09 an answer to a notice can be undone: the other version is offered again', async ({ server, newPhone }) => {
  const a = await newPhone();
  const b = await newPhone();
  await seed(a.page, [diaper(1, 'me', T0)]);
  await connect(server, a.page, 'iphone', CODE_A);
  await expect.poll(async () => (await server.newest(eid(1)))?.kind).toBe('diaper');
  await connect(server, b.page, 'android', CODE_B);
  await arrives(b.page, eid(1));
  const edit = async (page: typeof a.page, comment: string) =>
    patchRaw(page, eid(1), { comment, dirty: 1, localSeq: Number((await stored(page, eid(1)))!.localSeq) + 1 });
  await edit(a.page, 'from Alex');
  await syncNow(a.page);
  await expect.poll(async () => (await server.newest(eid(1)))?.comment).toBe('from Alex');
  await edit(b.page, 'from Robin');
  await syncNow(b.page);

  await open(b.page, server.url, '#/twice');
  const told = main(b.page).getByText('The phones had different versions of this entry.');
  await expect(told).toBeVisible();
  await tap(b.page, btn(b.page, 'Keep as it is'));
  await expect(told).toHaveCount(0);
  await undoBtn(b.page).click();
  await expect(told).toBeVisible();
  await tap(b.page, btn(b.page, 'Use the other version'));
  await expect.poll(async () => (await stored(b.page, eid(1)))?.comment).toBe('from Alex');
  await undoBtn(b.page).click();
  await expect.poll(async () => (await stored(b.page, eid(1)))?.comment).toBe('from Robin');
  await expect(told).toBeVisible();
});

test('P-05 Settings: the code is left as typed by the phone, goes once another server answers it, and Cancel keeps the focus', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  await open(page, server.url, '#/settings');
  for (const [name, value] of [['autocorrect', 'off'], ['autocapitalize', 'characters'], ['spellcheck', 'false']]) {
    await expect(setupCode(page)).toHaveAttribute(name!, value!);
  }
  await connect(server, page, 'iphone', CODE_A);
  await btn(page, 'Disconnect').click();
  await btn(page, 'Cancel').click();
  await expect(btn(page, 'Disconnect')).toBeFocused();

  await server.control('new', { name: `o${Date.now()}`, server: '99999999-9999-4999-8999-999999999999' });
  await syncNow(page);
  await server.code('iphone', CODE_B);
  await typeCode(page, server.url, CODE_B);
  await expect(main(page).getByText('This is not the server this phone was connected to before.')).toBeVisible();
  await btn(page, 'Cancel').click();
  await expect(setupCode(page)).toBeFocused();
  await expect(setupCode(page)).toHaveValue('');
});

test("F-09 a phone that holds the other phone's ID is told when to stop, and can take an ID of its own", async ({ server, newPhone }) => {
  const a = await newPhone();
  const b = await newPhone();
  await connect(server, a.page, 'iphone', CODE_A);
  const taken = await deviceId(a.page);
  await putDeviceId(b.page, taken); // as a wrong "Yes" leaves it
  await open(b.page, server.url, '#/');
  await b.page.reload();
  await server.code('android', CODE_B);
  await typeCode(b.page, server.url, CODE_B);
  await expect(main(b.page).getByText("If that is the other parent's phone, stop.", { exact: false })).toBeVisible();
  await tap(b.page, btn(b.page, 'Give this phone a new ID'));
  await expect.poll(() => deviceId(b.page)).not.toBe(taken);
  await typeCode(b.page, server.url, CODE_B);
  await expect(connected(b.page)).toBeVisible();
});

test('N-04 Home opens within 2 s with 16,666 entries unsent and no connection', async ({ server, newPhone }) => {
  test.setTimeout(240_000);
  const { context, page } = await newPhone();
  await connect(server, page, 'iphone', CODE_A);
  await context.setOffline(true);
  await seed(page, Array.from({ length: 16_666 }, (_, i) => diaper(i + 1, 'me', T0 - i * 600_000)));
  await open(page, server.url, '#/');
  const started = Date.now();
  await page.reload();
  // Looked for on every frame: `expect` looks at ever longer intervals, which is coarse beside 2 s.
  const shown = () => !!document.querySelector('#app[data-state="ready"]') && /synced/i.test(document.querySelector('.server-head')?.textContent ?? '');
  await page.waitForFunction(shown, null, { polling: 'raf', timeout: 60_000 });
  const took = Date.now() - started;
  console.log(`N-04 16,666 unsent: ${took} ms`);
  expect(took).toBeLessThan(2_000);
  await expect(page.getByText(/16666 waiting/)).toBeVisible({ timeout: 60_000 });
});
