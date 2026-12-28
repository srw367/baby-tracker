import { test, expect, devices, type Locator, type Page } from '@playwright/test';
import { btn, fixClock, goTo, HOUR, MIN, main, open, putRaw, seedSleep, stopBtn, T } from './support';
import { eid, stored } from '../fixtures/export-builders';
import { medicine, product, PRODUCT_LABEL, temperature } from '../fixtures/phase-1b';

// #189, the rest: what a read fills in late must not move a control under a finger (N-01, F-13, F-21, S-13, S-18).
// As in late-content.spec.ts, one IndexedDB request is held from outside the app and released by the test, with the page
// clock stopped so that no time limit passes by itself. WebKit, iPhone profile. Made-up data only.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

interface Read { index?: boolean; method: 'get' | 'getAll' | 'openCursor'; name: string; key?: string }
type How = 'hold' | 'never' | 'UnknownError' | 'AbortError';
type Gate = { held: number; release?: boolean };

async function lateRead(page: Page, read: Read, how: How = 'hold') {
  await page.evaluate(
    ([read, how]) => {
      const gate: Gate = { held: 0 };
      (window as unknown as { gate: Gate }).gate = gate;
      const proto = (read.index ? IDBIndex.prototype : IDBObjectStore.prototype) as unknown as Record<string, (...a: unknown[]) => IDBRequest>;
      const orig = proto[read.method]!;
      proto[read.method] = function (this: IDBObjectStore | IDBIndex, ...args: unknown[]) {
        if (this.name !== read.name || (read.key !== undefined && args[0] !== read.key)) return orig.apply(this, args);
        gate.held++;
        if (how === 'UnknownError' || how === 'AbortError') throw new DOMException('test', how);
        const request = orig.apply(this, args);
        const store = 'objectStore' in this ? this.objectStore : this;
        let handler: ((e: Event) => void) | null = null;
        Object.defineProperty(request, 'onsuccess', { configurable: true, get: () => handler, set: (f) => (handler = f) });
        if (how === 'hold') {
          request.addEventListener('success', (ev) => {
            const spin = () => {
              store.count().onsuccess = () => {
                if (!gate.release) return spin();
                handler?.call(request, ev);
              };
            };
            spin();
          });
        }
        return request;
      };
    },
    [read, how] as const,
  );
}
const held = (page: Page) => page.evaluate(() => (window as unknown as { gate: Gate }).gate.held);
const reached = (page: Page) =>
  expect
    .poll(async () => {
      await page.clock.runFor(1); // liveQuery delivers on a timer
      return held(page);
    })
    .toBeGreaterThan(0);
const release = async (page: Page) => {
  await page.evaluate(() => void ((window as unknown as { gate: Gate }).gate.release = true));
  await page.clock.resume();
};
const boxOf = async (el: Locator) => (await el.boundingBox())!;

const shown = (page: Page, control: Locator) =>
  expect
    .poll(async () => {
      await page.clock.runFor(1);
      return control.isVisible();
    })
    .toBe(true);

/** A control that can be seen while the read is out is where it is once the read has landed. */
async function staysPut(page: Page, control: Locator, landed: () => Promise<unknown>) {
  const early = (await control.isVisible()) ? await boxOf(control) : undefined;
  await release(page);
  await landed();
  await expect(control).toBeVisible();
  if (early) expect(await boxOf(control), 'the control moved when the read landed').toEqual(early);
}

// ---------------------------------------------------------------- Settings
const jsonButton = (page: Page) => btn(page, 'Export backup (JSON)');
const zoneSelect = (page: Page) => main(page).getByRole('combobox', { name: 'Home time zone' });

test('F-13.21 Settings: "Last exported" arriving late does not move the export buttons', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'deviceMeta', { key: 'lastExportAt', value: T - HOUR });
  await lateRead(page, { method: 'get', name: 'deviceMeta', key: 'lastExportAt' });
  await page.clock.pauseAt(T + HOUR);
  await goTo(page, '#/settings');
  await reached(page);
  await shown(page, jsonButton(page));
  await staysPut(page, jsonButton(page), () => expect(main(page).locator('.last-exported')).toContainText('Last exported:'));
});

test('F-13.22 Settings: the time zone and its time arriving late move neither the list of zones nor what is below', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await lateRead(page, { method: 'get', name: 'sharedSettings', key: 'homeZone' });
  await page.clock.pauseAt(T + HOUR);
  await goTo(page, '#/settings');
  await reached(page);
  await shown(page, jsonButton(page));
  const before = [await boxOf(zoneSelect(page)), await boxOf(jsonButton(page))];
  await release(page);
  await expect(main(page).locator('.zone-now')).toContainText('Eastern');
  await expect(main(page).locator('.last-exported')).toContainText('Not exported yet');
  expect([await boxOf(zoneSelect(page)), await boxOf(jsonButton(page))]).toEqual(before);
});

// ---------------------------------------------------------------- medicine: the lines above Save
const SECOND = eid(720);
const SECOND_LABEL = 'Sample syrup';
const HISTORY: Read = { index: true, method: 'openCursor', name: '[kind+start]' };
const save = (page: Page) => main(page).getByRole('button', { name: 'Save dose given', exact: true });
const dose = (page: Page) => main(page).getByRole('textbox', { name: 'Dose' });

/** A new medicine form with the first product copied; the second has an older dose to copy. */
async function medicineForm(page: Page, baseURL: string | undefined) {
  await open(page, baseURL);
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'sharedSettings', stored(product(SECOND, SECOND_LABEL)));
  await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - HOUR, doseHistoryConfirmed: 1 })));
  const second = { medicineName: SECOND_LABEL, medicineProductId: SECOND, dose: { value: 2.5, unit: 'ml' } };
  await putRaw(page, 'entries', stored(medicine(721, second, { start: T - 5 * HOUR, doseHistoryConfirmed: 1 })));
  await btn(page, 'Meds').click();
  await expect(dose(page)).toHaveValue('1.375');
}
const chooseSecond = async (page: Page, how: How) => {
  await lateRead(page, HISTORY, how);
  await page.clock.pauseAt(T + MIN);
  await btn(page, SECOND_LABEL).click();
};

test('F-21.39 medicine: choosing another medicine, the lines about its last dose do not move Save under a finger', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await medicineForm(page, baseURL);
  await chooseSecond(page, 'hold');
  await expect.poll(() => held(page)).toBeGreaterThan(0);
  await staysPut(page, save(page), () => expect(dose(page)).toHaveValue('2.5'));
  await expect(main(page).getByText(/^Last recorded dose/)).toBeVisible();
});

test('F-21.40 medicine: when that read never ends, Save is back after 1 s', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await medicineForm(page, baseURL);
  await chooseSecond(page, 'never');
  await expect(save(page)).toBeHidden();
  await page.clock.runFor(1100);
  await expect(save(page)).toBeVisible();
  await expect(dose(page)).toHaveValue(''); // nothing was filled in
});

for (const how of ['UnknownError', 'AbortError'] as const) {
  test(`F-21.41 medicine: when that read fails (${how}), Save is shown at once`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await medicineForm(page, baseURL);
    await chooseSecond(page, how);
    await expect.poll(() => held(page)).toBeGreaterThan(0);
    await expect(save(page)).toBeVisible();
    await expect(main(page)).toContainText('Could not load the previous entry.');
  });
}

// ---------------------------------------------------------------- Home on opening
const RUNNING: Read = { index: true, method: 'getAll', name: 'running' };
const quick = (page: Page, name: string) => main(page).locator('.quick').getByRole('button', { name, exact: true, includeHidden: true });

/** Settings first, so that Home is then opened by the app itself, with its read held. */
async function openHomeLate(page: Page, how: How) {
  await goTo(page, '#/settings');
  await expect(jsonButton(page)).toBeVisible();
  await lateRead(page, RUNNING, how);
  await page.clock.pauseAt(T + HOUR);
  await goTo(page, '#/');
}
const HOME = [
  { id: 'S-13.24 F-04.59', what: 'a running timer card', seed: (page: Page) => seedSleep(page, { start: T - HOUR }), landed: (page: Page) => expect(stopBtn(page)).toBeVisible() },
  {
    id: 'S-13.25 S-18.1', what: 'the medicine and temperature tiles',
    seed: async (page: Page) => {
      await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - HOUR })));
      await putRaw(page, 'entries', stored(temperature(712, {}, { start: T - HOUR })));
    },
    landed: (page: Page) => expect(main(page)).toContainText(PRODUCT_LABEL),
  },
];
for (const h of HOME) {
  test(`${h.id} Home opening: ${h.what} never moves a quick-log button that can be seen`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await h.seed(page);
    await openHomeLate(page, 'hold');
    await reached(page);
    await staysPut(page, quick(page, 'Diaper'), () => h.landed(page));
    await expect(main(page).getByRole('button', { name: 'Catch up' })).toBeVisible();
  });
}

test('S-13.26 Home: when the read never ends, the buttons are there after 1 s and work', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await openHomeLate(page, 'never');
  await reached(page);
  await expect(quick(page, 'Diaper')).toBeHidden();
  await page.clock.runFor(1100);
  await expect(quick(page, 'Diaper')).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Catch up' })).toBeVisible();
  await page.clock.resume();
  await quick(page, 'Diaper').click();
  await expect(page).toHaveURL(/#\/log\/diaper$/);
});

for (const how of ['UnknownError', 'AbortError'] as const) {
  test(`S-13.27 Home: when the read fails (${how}), the buttons are shown at once`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await openHomeLate(page, how);
    await expect
      .poll(
        async () => {
          await page.clock.runFor(1).catch(() => {}); // the app rethrows a reported error from a timer
          return (await held(page)) > 0 && (await quick(page, 'Diaper').isVisible());
        },
        { intervals: [20], timeout: 800 },
      )
      .toBe(true);
  });
}

test('S-13.28 F-04.60 Home: a timer card that arrives after the 1 s limit takes no press until it could be read', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { start: T - HOUR });
  await openHomeLate(page, 'hold');
  await reached(page);
  await page.clock.runFor(1100);
  await expect(quick(page, 'Diaper')).toBeVisible();
  await page.evaluate(() => void ((window as unknown as { gate: Gate }).gate.release = true));
  await expect
    .poll(async () => {
      await page.clock.runFor(1);
      return stopBtn(page).count();
    })
    .toBe(1);
  await expect(stopBtn(page)).toHaveAttribute('aria-disabled', 'true');
});
