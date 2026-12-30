// A conflict question on two phones (sync-and-server.md 4.5; SYNC-19): the home build in two browsers and the real
// local server. Made-up data only.
import { patchRaw } from '../integration/support';
import {
  CODE_A, CODE_B, T0, arrives, btn, connect, diaper, eid, expect, main, open, seed, stored, syncNow, tap, test, type Server,
} from './support';
import type { Page } from '@playwright/test';

// Comments that would do something if they were taken as HTML (P-09). Alex's change comes first and is replaced.
const ALEX = 'Alex <img src=x onerror="window.__injected=1">';
const ROBIN = 'Robin <b>bold</b><script>window.__injected=2</script>';

const told = (page: Page) => main(page).getByText('The phones had different versions of this entry.');
const flag = (page: Page) => main(page).getByRole('button', { name: /1 event to check/ });

async function edit(page: Page, comment: string) {
  const localSeq = Number((await stored(page, eid(1)))!.localSeq) + 1;
  await patchRaw(page, eid(1), { comment, dirty: 1, localSeq });
}

async function backOnline(page: Page) {
  await page.context().setOffline(false);
  await syncNow(page);
}

/** Both change one diaper offline, and both are then told. */
async function conflict(server: Server, newPhone: () => Promise<{ page: Page }>) {
  const alex = (await newPhone()).page;
  const robin = (await newPhone()).page;
  await seed(alex, [diaper(1, 'me', T0)]);
  await connect(server, alex, 'iphone', CODE_A);
  await connect(server, robin, 'android', CODE_B);
  await arrives(robin, eid(1));

  for (const page of [alex, robin]) await page.context().setOffline(true);
  await edit(alex, ALEX);
  await edit(robin, ROBIN);
  await backOnline(alex);
  await expect.poll(async () => (await server.newest(eid(1)))?.comment).toBe(ALEX);
  await backOnline(robin);
  await expect.poll(async () => (await server.newest(eid(1)))?.comment).toBe(ROBIN);
  await syncNow(alex);
  await arrives(alex, eid(1), (e) => e.comment === ROBIN);
  for (const page of [alex, robin]) {
    await open(page, server.url, '#/');
    await expect(flag(page)).toBeVisible();
  }
  return { alex, robin };
}

/** The question as one phone words it: both comments as the characters typed, and nothing made of them. */
async function asText(page: Page) {
  await expect(told(page)).toBeVisible();
  await expect(main(page).getByText(/^Here now:/)).toContainText(ROBIN);
  await expect(main(page).getByText(/^Other version:/)).toContainText(ALEX);
  await expect(main(page).locator('img, b, script')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __injected?: number }).__injected)).toBeUndefined();
}

const answers = async (server: Server) => (await server.versions()).filter((v) => v.id.startsWith('pair:gone:') || String(v.record.key).startsWith('pair:gone:'));

for (const [who, answer, left] of [
  ['the phone whose change was replaced', 'Keep as it is', ROBIN],
  ['the phone whose change won', 'Use the other version', ALEX],
] as const) {
  test(`D-12.91 SYNC-19 D-04 P-09 both Homes ask; ${who} taps "${answer}" and the button goes on the other phone`, async ({
    server,
    newPhone,
  }) => {
    const { alex, robin } = await conflict(server, newPhone);
    const [first, second] = who === 'the phone whose change won' ? [robin, alex] : [alex, robin];

    // The other parent reads the question too, then waits on Home.
    await flag(second).click();
    await asText(second);
    await open(second, server.url, '#/');
    await expect(flag(second)).toBeVisible();

    await flag(first).click();
    await asText(first);
    await tap(first, btn(first, answer));
    await expect(told(first)).toHaveCount(0);
    await expect.poll(async () => (await answers(server)).map((v) => v.record.value)).toEqual([true]);
    await expect.poll(async () => (await server.newest(eid(1)))?.comment).toBe(left);

    await syncNow(second);
    await expect(flag(second)).toBeHidden();
    await arrives(second, eid(1), (e) => e.comment === left);
    for (const page of [first, second]) {
      await open(page, server.url, '#/');
      await page.reload();
      await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
      await expect(flag(page)).toBeHidden();
      await open(page, server.url, '#/twice');
      await expect(main(page).getByText('Nothing left to check.')).toBeVisible();
      expect((await stored(page, eid(1)))!.comment).toBe(left);
    }
  });
}
