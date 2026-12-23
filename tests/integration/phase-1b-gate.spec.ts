// #123: the Phase 1b gate findings. Synthetic data only.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { stored } from '../fixtures/export-builders';
import { medicine, phase1bFile, PRODUCT_LABEL, product, temperature } from '../fixtures/phase-1b';
import { HOUR, MIN, SAVE_FAILED, T, btn, fixClock, goTo, lum, main, ofKind, open, openComment, putRaw, setTime } from './support';
import { asFile, importButton, openImport, pickFile } from './transfer-support';

test.use({ timezoneId: 'America/New_York' });

const dose = (page: Page) => main(page).getByRole('textbox', { name: 'Dose' });
const reading = (page: Page) => main(page).getByRole('textbox', { name: 'Reading' });

async function start(page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined) {
  await fixClock(context);
  await open(page, baseURL);
}

/** Refuses every `add` to the entries store: a new entry's save fails. */
const failAdds = (page: Page) => page.evaluate(() => {
  const orig = IDBObjectStore.prototype.add;
  IDBObjectStore.prototype.add = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['add']>) {
    if (this.name === 'entries') throw new DOMException('injected write failure', 'DataError');
    return orig.apply(this, args);
  };
});

/** Puts `button` just above the nav (the lowest place a parent can tap it) and taps that spot, with no auto-scroll. */
async function tapLow(page: Page, button: Locator) {
  // The nav hides while a field has focus; measure with it back, or the button is not placed low.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(page.locator('.nav')).toBeVisible();
  await button.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - document.querySelector('.nav')!.getBoundingClientRect().top));
  const box = (await button.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** The message is on screen, above the nav, directly above the button, with no scrolling by the test. */
async function expectBy(page: Page, button: Locator, text: string) {
  const alert = main(page).getByRole('alert').filter({ hasText: text }).last();
  await expect(alert).toHaveText(text);
  await expect.poll(async () => {
    const [a, b, nav] = await Promise.all([alert.boundingBox(), button.boundingBox(), page.locator('.nav').boundingBox()]);
    if (!a || !b || !nav) return 'missing';
    const gap = b.y - (a.y + a.height);
    return a.y >= 0 && a.y + a.height <= nav.y && gap > -1 && gap < 24 ? 'by the button' : `alert ${a.y}+${a.height}, button ${b.y}, nav ${nav.y}`;
  }).toBe('by the button');
}

const NO_DOSE = 'Choose the medicine and enter the dose given and its unit.';
const COMMA = 'Use a point for decimals, not a comma.';
const TRAILING = 'Add a digit after the point, or remove the point.';
const DIGITS = 'Enter a number using digits, with a point for decimals.';

for (const [width, height] of [[390, 664], [375, 667]] as const) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test('F-21 F-10 every refused medicine Save shows its message by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await btn(page, 'Meds').click();
      const save = btn(page, 'Save dose given');
      const refuses = async (text: string) => {
        await tapLow(page, save);
        await expectBy(page, save, text);
      };
      await refuses(NO_DOSE); // no medicine
      await btn(page, 'Tylenol').click();
      await refuses(NO_DOSE); // no dose
      await dose(page).fill('1.5');
      await refuses(NO_DOSE); // no unit
      await btn(page, 'mL').click();
      for (const [value, text] of [['2,5', COMMA], ['5.', TRAILING], ['abc', DIGITS], ['0', NO_DOSE]] as const) {
        await dose(page).fill(value);
        await refuses(text);
      }
      expect(await ofKind(page, 'medicine')).toEqual([]);
      await dose(page).fill('1.5');
      await failAdds(page);
      await refuses(SAVE_FAILED);
    });

    test('F-10 every refused temperature Save shows its message by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await btn(page, 'Temp').click();
      const save = btn(page, 'Save reading taken');
      for (const [value, text] of [['', 'Enter the temperature reading taken.'], ['98,6', COMMA], ['5.', TRAILING], ['abc', DIGITS]] as const) {
        await reading(page).fill(value);
        await tapLow(page, save);
        await expectBy(page, save, text);
      }
      expect(await ofKind(page, 'temperature')).toEqual([]);
      await reading(page).fill('98.6');
      await failAdds(page);
      await tapLow(page, save);
      await expectBy(page, save, SAVE_FAILED);
    });

    test('F-10 a refused time is also said by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await btn(page, 'Temp').click();
      await reading(page).fill('98.6');
      await setTime(page, 'Time', '2027-01-15T23:30');
      const save = btn(page, 'Save reading taken');
      await tapLow(page, save);
      await expect.poll(async () => {
        const texts = await main(page).getByRole('alert').allInnerTexts();
        return texts.filter((t) => /future/i.test(t)).length;
      }).toBe(2);
      const bySave = main(page).getByRole('alert').filter({ hasText: /future/i }).last();
      await expectBy(page, save, await bySave.innerText());
    });

    test('F-01 F-02 a failed save on the diaper, bottle and feed forms is said above their buttons', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await failAdds(page);
      await goTo(page, '#/log/diaper');
      await tapLow(page, btn(page, 'Wet'));
      await expectBy(page, btn(page, 'Wet'), SAVE_FAILED);
      await open(page, baseURL, '#/log/feed/bottle'); // a fresh page: the refused form is still dirty
      await failAdds(page);
      await main(page).getByRole('textbox', { name: 'Amount (oz)' }).fill('3');
      await btn(page, 'Formula').click();
      await tapLow(page, btn(page, 'Save'));
      await expectBy(page, btn(page, 'Save'), SAVE_FAILED);
      await open(page, baseURL, '#/log/sleep'); // a fresh page: the refused form is still dirty
      await failAdds(page);
      await tapLow(page, btn(page, 'Nap'));
      await expectBy(page, btn(page, 'Nap'), SAVE_FAILED);
    });
  });
}

async function seedDose(page: Page) {
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - 5 * HOUR, doseHistoryConfirmed: 1 })));
}

test('F-21 tapping the same medicine keeps a typed dose and a picked unit, and fills an empty or copied one', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await seedDose(page);
  await btn(page, 'Meds').click();
  await expect(dose(page)).toHaveValue('1.375');
  await btn(page, PRODUCT_LABEL).click();
  await expect(dose(page)).toHaveValue('1.375');
  await dose(page).fill('');
  await btn(page, PRODUCT_LABEL).click();
  await expect(dose(page)).toHaveValue('1.375');
  await dose(page).fill('2.5');
  await btn(page, PRODUCT_LABEL).click();
  await page.waitForTimeout(300);
  await expect(dose(page)).toHaveValue('2.5');
  await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'true');
  await dose(page).fill('');
  await btn(page, 'mg').click();
  await btn(page, PRODUCT_LABEL).click();
  await page.waitForTimeout(300);
  await expect(dose(page)).toHaveValue('');
  await expect(btn(page, 'mg')).toHaveAttribute('aria-pressed', 'true');
});

test('F-21 a different medicine takes no typed dose over; a first choice keeps it', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await btn(page, 'Meds').click();
  await dose(page).fill('2.5');
  await btn(page, 'mL').click();
  await btn(page, 'Tylenol').click();
  await expect(dose(page)).toHaveValue('2.5');
  await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'true');
  await btn(page, 'Motrin').click();
  await expect(dose(page)).toHaveValue('');
  await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'false');
});

test('F-21 F-07 tapping the saved medicine on the edit form keeps the saved dose', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await seedDose(page);
  await goTo(page, `#/log/medicine/${(await ofKind(page, 'medicine'))[0]!.id}`);
  await expect(dose(page)).toHaveValue('1.375');
  await btn(page, PRODUCT_LABEL).click();
  await expect(dose(page)).toHaveValue('1.375');
  await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'true');
});

test('F-21 D-09 a restored dose says that it must be entered and saved once', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - 5 * HOUR }))); // no local confirmation marker
  await btn(page, 'Meds').click();
  await btn(page, PRODUCT_LABEL).click();
  await expect(main(page).getByText(/history unavailable/i)).toHaveText(
    'Medicine history unavailable for this product. After a restore, enter the dose given and save it once; it can be filled in after that.',
  );
});

const LONG = 'Sampleformulationwithaverylongunbrokennameforwrappingtestsonlyabcdefghijklmnopq';

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The words under `el` that are drawn over more than one line. */
const brokenWords = (el: Locator) => el.evaluateAll((roots) => roots.flatMap((root) => {
  const broken: string[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    for (const word of node.textContent!.matchAll(/[A-Za-z]+/g)) {
      const range = document.createRange();
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const tops = new Set(Array.from(range.getClientRects()).filter((r) => r.width > 0).map((r) => Math.round(r.top)));
      if (tops.size > 1) broken.push(word[0]);
    }
  }
  return broken;
}));

const WIDTHS = [390, 375, 320] as const;

for (const scheme of ['light', 'dark'] as const) {
  for (const width of WIDTHS) {
    test(`S-18 N-02 ordinary medicine names stay whole on Home, the Timeline and the form (${width} px, ${scheme})`, async ({ page, context, baseURL }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 664 });
      await start(page, context, baseURL);
      await putRaw(page, 'entries', stored(temperature(712, {}, { start: T - HOUR })));
      for (const name of ['Acetaminophen', 'Simethicone', 'Diphenhydramine']) {
        await putRaw(page, 'sharedSettings', stored(product(undefined, name)));
        await putRaw(page, 'entries', stored(medicine(711, { medicineName: name }, { start: T - MIN, doseHistoryConfirmed: 1 })));
        await open(page, baseURL);
        const tiles = main(page).locator('section[aria-label="Recent care"] .tile');
        await expect(tiles.filter({ hasText: 'ago' })).toHaveCount(2);
        expect(await brokenWords(tiles), `Home, ${name}`).toEqual([]);
        expect(await tiles.evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).length), `Home, ${name}`).toBe(0);
        expect(await sideways(page)).toBe(0);
        await goTo(page, '#/timeline');
        await expect(main(page).getByText(name)).toBeVisible();
        expect(await brokenWords(main(page).locator('.row-main')), `Timeline, ${name}`).toEqual([]);
        await goTo(page, '#/log/medicine');
        await expect(btn(page, name)).toHaveAttribute('aria-pressed', 'true');
        expect(await brokenWords(main(page).locator('.form-body button')), `form, ${name}`).toEqual([]);
      }
    });
  }
}

for (const width of WIDTHS) {
  test(`S-18 F-11 a long unbroken medicine name does not scroll Home, the Timeline or the form sideways (${width} px)`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 664 });
    await start(page, context, baseURL);
    await putRaw(page, 'sharedSettings', stored(product(undefined, LONG)));
    await putRaw(page, 'entries', stored(medicine(711, { medicineName: LONG }, { start: T - MIN, doseHistoryConfirmed: 1 })));
    await page.reload();
    await expect(main(page).getByText(LONG)).toBeVisible();
    expect(await sideways(page), page.url()).toBe(0);
    await goTo(page, '#/timeline');
    await expect(main(page).getByText(LONG)).toBeVisible();
    expect(await sideways(page), page.url()).toBe(0);
    await goTo(page, '#/log/medicine');
    await expect(dose(page)).toHaveValue('1.375');
    expect(await sideways(page), page.url()).toBe(0);
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test(`S-18 N-02 all text on the medicine and temperature tiles is at least 4.5:1 in ${scheme} mode`, async ({ page, context, baseURL }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await start(page, context, baseURL);
    await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - HOUR })));
    await putRaw(page, 'entries', stored(temperature(712, {}, { start: T - HOUR })));
    await page.reload();
    const tiles = main(page).locator('section[aria-label="Recent care"] .tile');
    await expect(tiles.filter({ hasText: 'ago' })).toHaveCount(2);
    const rows = await tiles.evaluateAll((els) => els.flatMap((tile) =>
      Array.from(tile.children, (el) => [el.textContent, getComputedStyle(el).color, getComputedStyle(tile).backgroundColor])));
    expect(rows).toHaveLength(6);
    for (const [text, color, background] of rows) {
      const [hi, lo] = [lum(color!), lum(background!)].sort((a, b) => b - a) as [number, number];
      expect((hi + 0.05) / (lo + 0.05), `${text}: ${color} on ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  });
}

// PO 2026-12-23: only reasonable temperatures can be entered.
const RANGE_F = 'Check the reading. It must be between 86 and 113 °F.';
const RANGE_C = 'Check the reading. It must be between 30 and 45 °C.';
const UNIT_HINT = ' Is the unit right?';
const saveReading = (page: Page) => btn(page, 'Save reading taken');
const temps = (page: Page) => ofKind(page, 'temperature');

for (const [unit, refused, accepted] of [
  ['us', [['85.9', RANGE_F], ['113.1', RANGE_F], ['986', RANGE_F], ['37', RANGE_F + UNIT_HINT]], ['86', '113']],
  ['metric', [['29.9', RANGE_C], ['45.1', RANGE_C], ['986', RANGE_C], ['98.6', RANGE_C + UNIT_HINT]], ['30', '45']],
] as const) {
  test(`F-10 F-13 an unreasonable typed temperature is refused by Save and both limits save (${unit})`, async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await putRaw(page, 'deviceMeta', { key: 'units', value: unit });
    for (const value of accepted) {
      await open(page, baseURL, '#/log/temperature');
      for (const [bad, text] of refused) {
        const before = (await temps(page)).length;
        await reading(page).fill(bad);
        await tapLow(page, saveReading(page));
        await expectBy(page, saveReading(page), text);
        expect((await temps(page)).length).toBe(before);
      }
      await reading(page).fill(value);
      await saveReading(page).click();
      await expect.poll(async () => (await temps(page)).map((r) => (r.details as { reading: { value: number } }).reading.value)).toContain(Number(value));
    }
    expect(await temps(page)).toHaveLength(2);
  });
}

test('F-10 F-06 a copied reading that is out of range is refused like a typed one', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 986, unit: 'f' } }, { start: T - HOUR })));
  await btn(page, 'Temp').click();
  await expect(reading(page)).toHaveValue('986');
  await tapLow(page, saveReading(page));
  await expectBy(page, saveReading(page), RANGE_F);
  expect(await temps(page)).toHaveLength(1);
});

test('F-07 D-09 an old out-of-range reading loads, takes a comment or method edit, and refuses a reading edit', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 986, unit: 'f' } }, { start: T - HOUR })));
  const id = (await temps(page))[0]!.id;
  await goTo(page, `#/log/temperature/${id}`);
  await expect(reading(page)).toHaveValue('986');
  await (await openComment(page)).fill('typed by mistake');
  await btn(page, 'Rectal').click();
  await saveReading(page).click();
  await expect.poll(async () => (await temps(page))[0]!.comment).toBe('typed by mistake');
  expect((await temps(page))[0]!.details).toMatchObject({ reading: { value: 986, unit: 'f' }, method: 'rectal' });
  await open(page, baseURL, `#/log/temperature/${id}`); // a fresh page: no toast over the button
  await reading(page).fill('987');
  await tapLow(page, saveReading(page));
  await expectBy(page, saveReading(page), RANGE_F);
  expect((await temps(page))[0]!.details).toMatchObject({ reading: { value: 986, unit: 'f' } });
});

test('D-09 F-11 an out-of-range reading imports and shows in the Timeline', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await openImport(page, baseURL);
  await pickFile(page, asFile(phase1bFile({ entries: [temperature(712, { reading: { value: 986, unit: 'f' } }, { start: T - HOUR })] })));
  await importButton(page).click();
  await expect(main(page).getByText(/^Imported:/)).toBeVisible();
  await goTo(page, '#/timeline');
  await expect(main(page).getByText('986 °F')).toBeVisible();
});

test('F-10 P-10 a medicine dose has no such limit', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await btn(page, 'Meds').click();
  await btn(page, 'Tylenol').click();
  await dose(page).fill('986');
  await btn(page, 'mL').click();
  await btn(page, 'Save dose given').click();
  await expect.poll(async () => (await ofKind(page, 'medicine')).length).toBe(1);
});

// The refusal text is loaded after the values are cleared: a parent can act in between.
/** What the parent does: type into a field, or tap a button or field. Data, as the page's CSP has no eval. */
type Step = { type: string; text: string } | { tap: string } | { touch: string };

/** Runs `steps` in the page straight after `el` next gets `value` written to `what`, before any read resolves. */
const afterClear = (el: Locator, what: 'value' | 'aria-pressed', steps: Step[]) => el.evaluate((node, [what, steps]) => {
  const field = (label: string) => document.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
  const run = () => queueMicrotask(() => {
    for (const step of steps) {
      if ('type' in step) {
        const input = field(step.type);
        input.focus();
        input.value = step.text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      } else if ('tap' in step) {
        [...document.querySelectorAll<HTMLButtonElement>('main button')].find((b) => b.textContent === step.tap)!.click();
      } else field(step.touch).click();
    }
    document.body.dataset.acted = 'yes';
  });
  if (what === 'value') {
    const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
    Object.defineProperty(node, 'value', {
      configurable: true,
      get() { return proto.get!.call(node); },
      set(v: string) {
        proto.set!.call(node, v);
        if (v !== '') return;
        delete (node as { value?: string }).value;
        run();
      },
    });
    return;
  }
  const set = node.setAttribute.bind(node);
  node.setAttribute = (name: string, v: string) => {
    set(name, v);
    if (name !== what || v !== 'false') return;
    node.setAttribute = set;
    run();
  };
}, [what, steps] as const);

async function actedWhileRefusing(page: Page, save: Locator) {
  await save.click();
  await expect(page.locator('body')).toHaveAttribute('data-acted', 'yes');
  await expect(save).toBeEnabled();
  await page.waitForTimeout(600); // long enough for the refusal text to load
  await expect(main(page).getByRole('alert').filter({ hasText: /was recorded|history changed/ })).toHaveCount(0);
}

const newerDose = () => stored(medicine(713, { dose: { value: 6.125, unit: 'mg' } }, { start: T - MIN, doseHistoryConfirmed: 1 }));

for (const [what, act, expected] of [
  ['types a dose', [{ type: 'Dose', text: '2.25' }, { tap: 'mL' }], { value: 2.25, unit: 'ml' }],
  ['taps the medicine again', [{ tap: PRODUCT_LABEL }], { value: 6.125, unit: 'mg' }],
] as const) {
  test(`F-21 a parent who ${what} while the refusal loads can save at once`, async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await seedDose(page);
    await btn(page, 'Meds').click();
    await expect(dose(page)).toHaveValue('1.375');
    await putRaw(page, 'entries', newerDose());
    const save = btn(page, 'Save dose given');
    await afterClear(dose(page), 'value', [...act]);
    await actedWhileRefusing(page, save);
    await expect(dose(page)).toHaveValue(String(expected.value));
    await save.click();
    await expect.poll(async () => (await ofKind(page, 'medicine')).length).toBe(3);
    expect((await ofKind(page, 'medicine')).map((r) => (r.details as { dose: unknown }).dose)).toContainEqual(expected);
  });
}

async function openReading(page: Page) {
  await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 98.5, unit: 'f' } }, { start: T - 5 * HOUR })));
  await btn(page, 'Temp').click();
  await expect(reading(page)).toHaveValue('98.5');
}
const newerReading = () => stored(temperature(713, { reading: { value: 99.5, unit: 'f' }, method: 'rectal' }, { start: T - MIN }));

test('F-10 a parent who types a reading while the refusal loads can save at once', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await openReading(page);
  await putRaw(page, 'entries', newerReading());
  await afterClear(reading(page), 'value', [{ type: 'Reading', text: '100.25' }]);
  await actedWhileRefusing(page, saveReading(page));
  await saveReading(page).click();
  await expect.poll(async () => (await temps(page)).length).toBe(3);
  expect((await temps(page)).map((r) => (r.details as { reading: { value: number } }).reading.value)).toContain(100.25);
});

test('F-10 a parent who taps a kept reading while the refusal loads can save at once', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await openReading(page); // its method, "ear", stays copied after the reading is typed over
  await reading(page).fill('100.25');
  await putRaw(page, 'entries', newerReading());
  await afterClear(btn(page, 'Ear'), 'aria-pressed', [{ touch: 'Reading' }]);
  await actedWhileRefusing(page, saveReading(page));
  await saveReading(page).click();
  await expect.poll(async () => (await temps(page)).length).toBe(3);
});
