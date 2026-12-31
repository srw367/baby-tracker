// #325, design pwa-shell.md 14.3: the record of openings stays on the phone, so no request to the home server holds it.
// The home build against the real home server (tests/home-app/support.ts). Made-up data only.
import { CODE_A, T, connect, expect, open, syncNow, synced, test } from './support';
import { seedDiaper } from '../integration/transfer-support';

const KEY = 'baby-tracker:openings';
// A made-up older row: its numbers can be searched for in a request.
const SEEDED = { t: 1798765432123, marks: [1111, 2222, 3333, 4444], seen: 4444, why: 'left' };

test('P-09.S51 after some openings, no request to the home server holds the record of them', async ({ server, newPhone }) => {
  const { context, page } = await newPhone();
  const sent: string[] = [];
  context.on('request', (r) => sent.push(`${r.url()} ${JSON.stringify(r.headers())} ${r.postData() ?? ''}`));
  await page.evaluate(([k, row]) => localStorage.setItem(k!, JSON.stringify([row])), [KEY, SEEDED] as const);
  await connect(server, page, 'iphone', CODE_A);
  await seedDiaper(page, { start: T });
  await open(page, server.url, '#/');
  await syncNow(page);
  await expect(synced(page)).toBeVisible();
  await expect.poll(async () => (await server.versions()).length, { message: 'something was sent' }).toBeGreaterThan(0);

  const list = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]') as unknown[], KEY);
  expect(list.length, 'the app records openings').toBeGreaterThan(1);
  expect(list.at(-1)).toEqual(SEEDED);
  for (const request of sent) for (const word of ['openings', String(SEEDED.t), '"marks"']) expect(request).not.toContain(word);
});

test('N-04.35 in the home build the section stands right after "Home server"', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  await open(page, server.url, '#/settings');
  const pair = async () => {
    const names = await page.locator('main h2:visible').allInnerTexts();
    return names.slice(names.indexOf('Home server'), names.indexOf('Home server') + 2);
  };
  await expect.poll(pair).toEqual(['Home server', 'Opening times']);
});
