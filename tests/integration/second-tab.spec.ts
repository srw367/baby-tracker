// #75: another tab or window holds the database (design pwa-shell.md 9.5, 11; ADR 0047). WebKit, iPhone profile.
// Page A ("holder") is the other tab, `page` (B) is the app under test. Holds are released by the test or by closing A.
// Tests about a waiting write open B first and take the hold afterwards, then control the 5 s with the page clock.
// SELECTOR ASSUMPTIONS (design 9.5 gives wording and roles): the notice is role "alertdialog" named "Not saved yet"; the
// failure toast is role "status"; the boot screen shows title, help, "db-timeout (check)" style code line and "Try again".
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import { expect, devices, type Page } from '@playwright/test';
import { stored } from '../fixtures/export-builders';
import { medicine, product, temperature } from '../fixtures/phase-1b';
import {
  ALL_STORES,
  NOTICE_TEXT,
  NOT_SAVED_TOAST,
  SAVE_FAILED,
  T,
  MIN,
  abortNextWrites,
  allEntries,
  asFile,
  btn,
  patchRaw,
  backBtn,
  commentBox,
  dumpAll,
  envelope,
  errorScreen,
  fileDiaper,
  getAll,
  goTo,
  hold,
  importButton,
  installAndSimulateUpdate,
  main,
  manyV2Records,
  navLink,
  notice,
  ofKind,
  open,
  openAtV2,
  openComment,
  openImport,
  passSlowWrite,
  pauseClock,
  persistCalls,
  pickFile,
  putRaw,
  quickLog,
  ready,
  saveBtn,
  seedBottle,
  stubPersist,
  systemBack,
  test,
  toastWith,
  upgraded,
  v2Records,
} from './second-tab-support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const COMMENT = 'synthetic comment';
const retryButton = (page: Page) => page.getByRole('button', { name: 'Try again' });
// Behind the modal dialog the page is inert, so what is there is found by element, not by role.
const behindButton = (page: Page, text: string) => main(page).locator('button').filter({ hasText: new RegExp(`^${text}$`) });
const behindComment = (page: Page) => main(page).locator('textarea');
const places = async (page: Page) => (await getAll<{ name: string; deleted: number }>(page, 'places')).filter((p) => p.deleted === 0);

/** B ready on Home, then A takes a read transaction on every table: B can read, and its next write waits. */
async function bothOpen(page: Page, holder: Page, baseURL: string | undefined) {
  await open(holder, baseURL);
  await open(page, baseURL);
  return hold(holder, ALL_STORES, 'readonly');
}

async function openDiaper(page: Page) {
  await quickLog(page, 'diaper').click();
  await expect(btn(page, 'Wet')).toBeVisible();
  await page.clock.runFor(BURST_WAIT_MS); // Home is longer than the screen: the next tap can land where this one was, and at once that is a double tap (ADR 0050).
}

/** Pauses the clock, taps `save` and passes the 5 s. */
async function saveAndWait(page: Page, save: ReturnType<typeof btn>) {
  await pauseClock(page);
  await save.click();
  await expect(save).toBeDisabled();
  await passSlowWrite(page);
}

test.describe('booting while the other tab holds the database', () => {
  test('N-04.20 with a read transaction held on every table and persist() answering differently from the old row, the app reaches ready and writes nothing', async ({ page, holder, context, baseURL }) => {
    await context.clock.install({ time: new Date(T) });
    await open(holder, baseURL);
    await putRaw(holder, 'deviceMeta', { key: 'persisted', value: true });
    const other = await hold(holder, ALL_STORES, 'readonly');
    await stubPersist(page, false);

    await page.goto(baseURL ?? '/');
    await expect(ready(page)).toBeVisible();
    await expect.poll(() => persistCalls(page), 'persist() is still requested').toBeGreaterThan(0);

    await other.release();
    const meta = await getAll<{ key: string; value: unknown }>(page, 'deviceMeta');
    expect(meta.find((r) => r.key === 'persisted')?.value).toBe(true);
  });

  test('N-04.21 with a write transaction held, the boot screen is db-timeout (check) with the other-tab text; close the other tab and it opens without a tap, with the same records', async ({ page, holder, baseURL }) => {
    await open(holder, baseURL);
    const before = await dumpAll(holder);
    await hold(holder, ['entries', 'places', 'sharedSettings'], 'readwrite');

    await page.goto(baseURL ?? '/');
    const screen = errorScreen(page);
    await expect(screen).toBeVisible({ timeout: 10_000 });
    await expect(screen).toContainText('The app is taking too long to open');
    await expect(screen).toContainText(
      'It may also be open in a browser tab. If so, open that tab, let any saving finish, close it, then tap Try again. If not, close the app fully and open it again. Your entries are stored inside this app, so don\'t delete it or clear website data.',
    );
    await expect(screen).toContainText('db-timeout (check)');
    expect((await retryButton(page).boundingBox())!.height).toBeGreaterThanOrEqual(60);

    await holder.close();
    await expect(ready(page), 'boot went on waiting for the same open (#112 part 2)').toBeVisible();
    expect(await dumpAll(page)).toEqual(before);
  });

  test('N-04.22 with an older build holding the v2 database, the boot screen is db-blocked; close it and it opens without a tap, every v2 record upgraded', async ({ page, holder, baseURL }) => {
    const records = v2Records();
    await openAtV2(holder, baseURL, records);

    await page.goto(baseURL ?? '/');
    const screen = errorScreen(page);
    await expect(screen).toBeVisible({ timeout: 10_000 });
    await expect(screen).toContainText('The app is open in another tab');
    await expect(screen).toContainText('Open the app in that tab or window and let any saving finish. Then close it, come back and tap Try again. Your entries are stored inside this app, so don\'t delete it or clear website data.');
    await expect(screen).toContainText('db-blocked (blocked)');

    await holder.close();
    await expect(ready(page)).toBeVisible();
    expect(await dumpAll(page)).toEqual(upgraded(records));
  });

  test('N-07.13 as N-04.22 with 5,000 v2 records, reloading as soon as the older tab closes: ready, every record present once at the current version', async ({ page, holder, baseURL }) => {
    // 5,000 records outlast the 4 s watchdog: since #112 part 2 a running upgrade is not timed.
    test.setTimeout(90_000);
    const records = manyV2Records(5000);
    await openAtV2(holder, baseURL, records);
    await page.goto(baseURL ?? '/');
    await expect(errorScreen(page)).toBeVisible({ timeout: 15_000 });

    await holder.close();
    await page.reload();
    await ready(page).or(errorScreen(page)).waitFor(); // bounded by the test's timeout: the upgrade takes real time
    await expect(ready(page), 'no timeout screen instead').toBeVisible();

    const after = await dumpAll(page);
    const expected = upgraded(records);
    expect(after.entries).toHaveLength(5000);
    expect(after).toEqual(expected);
  });

  test('D-09.43 after a JSON import in the other tab, which stays open and holds a read transaction, the app opens and shows the imported entry', async ({ page, holder, context, baseURL }) => {
    await context.clock.install({ time: new Date(T) });
    await openImport(holder, baseURL);
    await pickFile(holder, asFile(envelope({ entries: [fileDiaper('00000001-0000-4000-8000-000000000001', T - 10 * MIN)] })));
    await importButton(holder).click();
    await expect(main(holder).getByText(/Imported: .*\d+ new/)).toBeVisible();
    await hold(holder, ALL_STORES, 'readonly');

    await open(page, baseURL, '#/timeline/2027-01-15');
    const rows = main(page).locator('li.timeline-row');
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('Wet diaper');
  });
});

test.describe('a write that waits', () => {
  test.beforeEach(async ({ context }) => {
    await context.clock.install({ time: new Date(T) });
  });

  test('D-07.6 the "Not saved yet" dialog appears with focus inside and the page behind inert; after release it closes, the toast shows on Home and one diaper is stored', async ({ page, holder, baseURL }) => {
    await open(holder, baseURL);
    await putRaw(holder, 'deviceMeta', { key: 'persisted', value: true });
    const other = await hold(holder, ALL_STORES, 'readonly');
    await stubPersist(page, false);
    await open(page, baseURL);
    await openDiaper(page);

    await saveAndWait(page, btn(page, 'Wet'));
    await expect(notice(page)).toContainText(NOTICE_TEXT);
    const behind = await page.evaluate(() => {
      const dialog = document.querySelector('dialog[open]')!;
      const link = document.querySelector<HTMLElement>('nav a[href="#/timeline"]')!;
      const focusedOnOpen = dialog.contains(document.activeElement);
      link.focus();
      return { focusedOnOpen, modal: dialog.matches(':modal'), linkTookFocus: document.activeElement === link };
    });
    expect(behind).toEqual({ focusedOnOpen: true, modal: true, linkTookFocus: false });

    await other.release();
    await page.clock.resume();
    await expect(notice(page)).toBeHidden();
    await expect(toastWith(page, 'Wet diaper logged')).toBeVisible();
    await expect(page).toHaveURL(/#\/$/);
    expect(await ofKind(page, 'diaper')).toHaveLength(1);
  });

  test('D-07.8 the app is closed while its diaper save waits: nothing is stored, and logging it again stores exactly one', async ({ page, holder, context, baseURL }) => {
    await bothOpen(page, holder, baseURL);
    await openDiaper(page);
    await saveAndWait(page, btn(page, 'Wet'));
    await page.clock.resume();

    await page.close();
    await holder.close();
    const again = await context.newPage(); // closed with the context
    await open(again, baseURL);
    expect(await ofKind(again, 'diaper')).toHaveLength(0);
    await openDiaper(again);
    await btn(again, 'Wet').click();
    await expect(toastWith(again, 'Wet diaper logged')).toBeVisible();
    expect(await ofKind(again, 'diaper')).toHaveLength(1);
  });

  test('D-07.8 the app is reloaded while its diaper save waits: nothing is stored, and logging it again stores exactly one', async ({ page, holder, baseURL }) => {
    await bothOpen(page, holder, baseURL);
    await openDiaper(page);
    await saveAndWait(page, btn(page, 'Wet'));
    await page.clock.resume();

    await page.reload();
    await expect(ready(page)).toBeVisible();
    await holder.close();
    await open(page, baseURL);
    await goTo(page, '#/');
    await expect(quickLog(page, 'diaper')).toBeVisible();
    expect(await ofKind(page, 'diaper')).toHaveLength(0);
    await openDiaper(page);
    await btn(page, 'Wet').click();
    await expect(toastWith(page, 'Wet diaper logged')).toBeVisible();
    expect(await ofKind(page, 'diaper')).toHaveLength(1);
  });

  test('D-07.9 while the dialog is open system Back keeps the same form and asks no Discard question, Escape does not close it, and one diaper is stored after release', async ({ page, holder, baseURL }) => {
    const other = await bothOpen(page, holder, baseURL);
    await openDiaper(page);
    await (await openComment(page)).fill(COMMENT); // a dirty form: Back would normally ask
    await saveAndWait(page, btn(page, 'Wet'));

    await systemBack(page);
    await expect(page).toHaveURL(/#\/log\/diaper$/);
    await expect(behindButton(page, 'Wet')).toBeDisabled(); // the same form, not a new one
    await expect(behindComment(page)).toHaveValue(COMMENT);
    await expect(page.getByText('Discard this entry?')).toBeHidden();
    await expect(notice(page)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(notice(page)).toBeVisible();
    await page.keyboard.press('Escape'); // a second one can close a dialog whose cancel was prevented; it must come back
    await expect(notice(page)).toBeVisible();

    await other.release();
    await page.clock.resume();
    await expect(notice(page)).toBeHidden();
    await expect(toastWith(page, 'Wet diaper logged')).toBeVisible();
    expect(await ofKind(page, 'diaper')).toHaveLength(1);
  });

  test('D-07.15 a nav.go to the current hash while the dialog is open lets no later Back through', async ({ page, holder, baseURL }) => {
    await open(holder, baseURL);
    await open(page, baseURL);
    await pauseClock(page); // from here the first toast lives exactly as long as the test advances the clock
    await openDiaper(page);
    await btn(page, 'Wet').click();
    await expect(toastWith(page, 'Wet diaper logged')).toBeVisible();
    const [entry] = await ofKind(page, 'diaper');
    const editHash = `#/log/diaper/${entry!.id}`;
    await goTo(page, editHash);
    await expect(saveBtn(page)).toBeVisible();
    await page.clock.runFor(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
    // Dirty the form with a type chip: the first toast, still alive on the stopped clock, covers "Add a comment".
    await btn(page, 'Both').click();
    await expect(btn(page, 'Both')).toHaveAttribute('aria-pressed', 'true');
    const other = await hold(holder, ALL_STORES, 'readonly');
    await saveBtn(page).click();
    await expect(saveBtn(page)).toBeDisabled();
    await passSlowWrite(page);

    // The first toast's Edit button calls nav.go with the hash already shown. It is inert for the parent; click it in code.
    const clicked = await page.evaluate(() => {
      const edit = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="status"] button')).find((b) => b.textContent === 'Edit');
      edit?.click();
      return !!edit;
    });
    expect(clicked, 'the Edit button of the first toast is still there').toBe(true);

    await systemBack(page);
    expect(await page.evaluate(() => location.hash)).toBe(editHash);
    await expect(behindButton(page, 'Save')).toBeDisabled();
    await expect(behindButton(page, 'Both')).toHaveAttribute('aria-pressed', 'true'); // the same form, not a new one
    await expect(page.getByText('Discard this entry?')).toBeHidden();
    await expect(notice(page)).toBeVisible();

    await other.release();
    await page.clock.resume();
    await expect(notice(page)).toBeHidden();
  });

  const FORMS = [
    {
      form: 'diaper',
      kind: 'diaper',
      logged: 'Wet diaper logged',
      before: 0,
      seed: async (_holder: Page) => {},
      open: openDiaper,
      save: (page: Page) => btn(page, 'Wet'),
    },
    {
      form: 'bottle',
      kind: 'feed',
      logged: 'Bottle logged',
      before: 1,
      // An earlier bottle prefills amount and milk, so an untouched form can be saved.
      seed: (holder: Page) => seedBottle(holder, { start: T - 3 * 60 * MIN }),
      open: async (page: Page) => {
        await goTo(page, '#/log/feed/bottle');
        await expect(btn(page, 'Formula')).toHaveAttribute('aria-pressed', 'true');
      },
      save: saveBtn,
    },
  ];

  // The medicine and temperature forms (design 11, D-07.17 and D-07.18). An earlier entry prefills the dose; a temperature is typed (PO decision 315).
  const CARE_FORMS: Array<(typeof FORMS)[number] & { typed?: boolean }> = [
    {
      form: 'medicine',
      kind: 'medicine',
      logged: 'Medicine logged',
      before: 1,
      seed: async (holder: Page) => {
        await putRaw(holder, 'sharedSettings', stored(product()));
        await putRaw(holder, 'entries', stored(medicine(711, {}, { doseHistoryConfirmed: 1 })));
      },
      open: async (page: Page) => {
        await goTo(page, '#/log/medicine');
        await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'true');
      },
      save: (page: Page) => btn(page, 'Save dose given'),
    },
    {
      form: 'temperature',
      kind: 'temperature',
      typed: true, // typed in to save, so Back asks before leaving
      logged: 'Temperature logged',
      before: 1,
      seed: async (holder: Page) => {
        await putRaw(holder, 'entries', stored(temperature()));
      },
      open: async (page: Page) => {
        await goTo(page, '#/log/temperature');
        await main(page).getByRole('textbox', { name: 'Reading' }).fill('99.25');
      },
      save: (page: Page) => btn(page, 'Save reading taken'),
    },
  ];

  /** B on the filled-in form with the hold taken. */
  async function formUnderHold(page: Page, holder: Page, baseURL: string | undefined, f: (typeof FORMS)[number]) {
    await open(holder, baseURL);
    await f.seed(holder);
    await open(page, baseURL);
    const other = await hold(holder, ALL_STORES, 'readonly');
    await f.open(page);
    return other;
  }

  /** Taps Save, leaves the form inside the first 5 s (the clock is stopped), opens Timeline and passes the 5 s. */
  async function saveLeaveAndWait(page: Page, save: ReturnType<typeof btn>, leave: 'back' | 'discard') {
    await pauseClock(page);
    await save.click();
    await expect(save).toBeDisabled();
    await backBtn(page).click();
    if (leave === 'discard') await btn(page, 'Discard').click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(notice(page)).toBeHidden();
    await navLink(page, 'Timeline').click();
    await expect(page).toHaveURL(/#\/timeline$/);
    await passSlowWrite(page);
  }

  const backOrDiscard = (f: { typed?: boolean }) => (f.typed ? 'discard' : 'back') as 'discard' | 'back';

  const LEFT_FORMS: Array<(typeof FORMS)[number] & { typed?: boolean; savedId: string; failedId: string }> = [
    ...FORMS.map((f) => ({ ...f, savedId: 'D-07.10', failedId: 'D-07.11' })),
    ...CARE_FORMS.map((f) => ({ ...f, savedId: 'D-07.17', failedId: 'D-07.18' })),
  ];

  for (const f of LEFT_FORMS) {
    for (const leave of f.typed ? ['discard'] as const : ['back', 'discard'] as const) {
      const how = leave === 'back' ? 'by Back on an untouched form' : 'by Discard on a dirty form';
      test(`${f.savedId} ${f.form}: left ${how} within 5 s, the dialog appears on Timeline; after release the logged toast shows, the parent stays there and one entry is stored`, async ({ page, holder, baseURL }) => {
        const other = await formUnderHold(page, holder, baseURL, f);
        if (leave === 'discard') await (await openComment(page)).fill(COMMENT);
        await saveLeaveAndWait(page, f.save(page), leave);

        await other.release();
        await page.clock.resume();
        await expect(notice(page)).toBeHidden();
        await expect(toastWith(page, f.logged)).toBeVisible();
        await expect(toastWith(page, f.logged).getByRole('button', { name: 'Undo' })).toBeVisible();
        await expect(page).toHaveURL(/#\/timeline$/);
        expect(await ofKind(page, f.kind)).toHaveLength(f.before + 1);
      });
    }

    test(`${f.failedId} ${f.form}: left within 5 s and the write fails on release: the "not saved" toast shows and nothing is stored`, async ({ page, holder, baseURL }) => {
      const other = await formUnderHold(page, holder, baseURL, f);
      await abortNextWrites(page, 'entries');
      await saveLeaveAndWait(page, f.save(page), backOrDiscard(f));

      await other.release();
      await page.clock.resume();
      await expect(toastWith(page, NOT_SAVED_TOAST)).toBeVisible();
      await expect(notice(page)).toBeHidden();
      await expect(page).toHaveURL(/#\/timeline$/);
      expect(await ofKind(page, f.kind)).toHaveLength(f.before);
    });

    test(`${f.failedId} ${f.form}: the write fails on release with the form still open: it keeps its values and shows its own error, the toast shows, and a retry stores exactly one`, async ({ page, holder, baseURL }) => {
      const other = await formUnderHold(page, holder, baseURL, f);
      await (await openComment(page)).fill(COMMENT);
      await abortNextWrites(page, 'entries');
      const formHash = await page.evaluate(() => location.hash);
      await saveAndWait(page, f.save(page));

      await other.release();
      await page.clock.resume();
      await expect(toastWith(page, NOT_SAVED_TOAST)).toBeVisible();
      await expect(notice(page)).toBeHidden();
      await expect(page.getByRole('alert').filter({ hasText: SAVE_FAILED })).toBeVisible();
      expect(await page.evaluate(() => location.hash)).toBe(formHash);
      await expect(commentBox(page)).toHaveValue(COMMENT);
      expect(await ofKind(page, f.kind)).toHaveLength(f.before);

      await f.save(page).click();
      await expect(toastWith(page, f.logged)).toBeVisible();
      expect(await ofKind(page, f.kind)).toHaveLength(f.before + 1);
    });
  }

  // #116: a save that fails after the form was left says so, once.
  /** Every message the toast is given from now on, including one that replaces another at once. */
  const recordToasts = (page: Page) =>
    page.evaluate(() => {
      const w = window as unknown as { __toasts: string[] };
      w.__toasts = [];
      new MutationObserver((records) => {
        for (const r of records) for (const n of r.addedNodes) if (n.nodeName === 'SPAN') w.__toasts.push(n.textContent ?? '');
      }).observe(document.querySelector('.toast')!, { childList: true });
    });
  const toasts = (page: Page) => page.evaluate(() => (window as unknown as { __toasts: string[] }).__toasts);

  for (const f of CARE_FORMS) {
    const lost = `${f.form === 'medicine' ? 'Medicine' : 'Temperature'} entry was not saved.`;

    test(`D-07.19 ${f.form}: left, then the write fails inside 5 s: one message says the entry was not saved`, async ({ page, holder, baseURL }) => {
      const other = await formUnderHold(page, holder, baseURL, f);
      await abortNextWrites(page, 'entries');
      await pauseClock(page);
      await recordToasts(page);
      await f.save(page).click();
      await expect(f.save(page)).toBeDisabled();
      await backBtn(page).click();
      if (f.typed) await btn(page, 'Discard').click();
      await navLink(page, 'Timeline').click();
      await expect(page).toHaveURL(/#\/timeline$/);

      await other.release();
      await expect(toastWith(page, lost)).toBeVisible();
      await expect(notice(page)).toBeHidden();
      expect(await toasts(page)).toEqual([lost]);
      await expect(page).toHaveURL(/#\/timeline$/);
      expect(await ofKind(page, f.kind)).toHaveLength(f.before);
    });

    test(`D-07.20 ${f.form}: left, then the write fails after 5 s: exactly one message`, async ({ page, holder, baseURL }) => {
      const other = await formUnderHold(page, holder, baseURL, f);
      await abortNextWrites(page, 'entries');
      await recordToasts(page);
      await saveLeaveAndWait(page, f.save(page), backOrDiscard(f));

      await other.release();
      await page.clock.resume();
      await expect(toastWith(page, NOT_SAVED_TOAST)).toBeVisible();
      await expect(notice(page)).toBeHidden();
      expect(await toasts(page)).toEqual([NOT_SAVED_TOAST]);
      expect(await ofKind(page, f.kind)).toHaveLength(f.before);
    });
  }

  test('D-07.21 medicine edit: left, then the write fails: the message says the changes were not saved', async ({ page, holder, baseURL }) => {
    const f = CARE_FORMS[0]!;
    const other = await formUnderHold(page, holder, baseURL, {
      ...f,
      open: async (p: Page) => {
        await goTo(p, `#/log/medicine/${medicine(711).id as string}`);
        await expect(btn(p, 'mL')).toHaveAttribute('aria-pressed', 'true');
      },
    });
    await (await openComment(page)).fill(COMMENT);
    await abortNextWrites(page, 'entries');
    await pauseClock(page);
    await btn(page, 'Save dose given').click();
    await expect(btn(page, 'Save dose given')).toBeDisabled();
    await backBtn(page).click();
    await btn(page, 'Discard').click();

    await other.release();
    await expect(toastWith(page, 'Changes to the medicine entry were not saved.')).toBeVisible();
    expect((await ofKind(page, 'medicine'))[0]).toMatchObject({ comment: '' });
  });

  // #116: the same for a delete, so a parent never thinks a dose or reading was removed when it was not.
  for (const f of CARE_FORMS) {
    const kept = `The ${f.form} entry was not deleted.`;
    const id = (f.form === 'medicine' ? medicine(711) : temperature()).id as string;
    const editForm = {
      ...f,
      open: async (page: Page) => {
        await goTo(page, `#/log/${f.kind}/${id}`);
        await expect(btn(page, 'Delete')).toBeVisible();
      },
    };
    const stillThere = async (page: Page) =>
      expect(await ofKind(page, f.kind)).toEqual([expect.objectContaining({ id, deleted: 0 })]);

    test(`D-07.22 ${f.form}: left, then the delete fails inside 5 s: one message says the entry was not deleted`, async ({ page, holder, baseURL }) => {
      const other = await formUnderHold(page, holder, baseURL, editForm);
      await abortNextWrites(page, 'entries');
      await pauseClock(page);
      await recordToasts(page);
      await btn(page, 'Delete').click();
      await expect(btn(page, 'Delete')).toBeDisabled();
      await backBtn(page).click();
      await navLink(page, 'Timeline').click();
      await expect(page).toHaveURL(/#\/timeline$/);

      await other.release();
      await expect(toastWith(page, kept)).toBeVisible();
      await expect(notice(page)).toBeHidden();
      expect(await toasts(page)).toEqual([kept]);
      await stillThere(page);
    });

    test(`D-07.23 ${f.form}: left, then the delete fails after 5 s: exactly one message`, async ({ page, holder, baseURL }) => {
      const other = await formUnderHold(page, holder, baseURL, editForm);
      await abortNextWrites(page, 'entries');
      await recordToasts(page);
      await pauseClock(page);
      await btn(page, 'Delete').click();
      await expect(btn(page, 'Delete')).toBeDisabled();
      await backBtn(page).click();
      await navLink(page, 'Timeline').click();
      await passSlowWrite(page);

      await other.release();
      await page.clock.resume();
      await expect(toastWith(page, NOT_SAVED_TOAST)).toBeVisible();
      await expect(notice(page)).toBeHidden();
      expect(await toasts(page)).toEqual([NOT_SAVED_TOAST]);
      await stillThere(page);
    });
  }

  // #116: the delete fails because another tab had already deleted the entry, so "was not deleted" would be untrue.
  for (const f of CARE_FORMS) {
    const gone = `The ${f.form} entry was already deleted.`;
    const id = (f.form === 'medicine' ? medicine(711) : temperature()).id as string;

    for (const slow of [false, true]) {
      const testId = slow ? 'D-07.25' : 'D-07.24';
      test(`${testId} ${f.form}: another tab deleted it, then this delete is left and fails ${slow ? 'after' : 'inside'} 5 s: the message says it was already deleted`, async ({ page, holder, baseURL }) => {
        await open(holder, baseURL);
        await f.seed(holder);
        await open(page, baseURL);
        await goTo(page, `#/log/${f.kind}/${id}`);
        await expect(btn(page, 'Delete')).toBeVisible();
        await patchRaw(holder, id, { deleted: 1, localSeq: 2 });
        const other = await hold(holder, ALL_STORES, 'readonly');
        await recordToasts(page);
        await pauseClock(page);
        await btn(page, 'Delete').click();
        await expect(btn(page, 'Delete')).toBeDisabled();
        await backBtn(page).click();
        await navLink(page, 'Timeline').click();
        await expect(page).toHaveURL(/#\/timeline$/);
        if (slow) await passSlowWrite(page);

        await other.release();
        if (slow) await page.clock.resume();
        await expect(toastWith(page, gone)).toBeVisible();
        await expect(notice(page)).toBeHidden();
        expect((await toasts(page)).at(-1)).toBe(gone);
        expect(await toasts(page)).not.toContain(`The ${f.form} entry was not deleted.`);
      });
    }
  }

  test('F-04.U8 with a worker waiting, a save held and Back to Home: Reload before the dialog does nothing; after release one entry is stored and Reload works', async ({ page, holder, baseURL }) => {
    await open(holder, baseURL); // before the new worker exists: the holder must not apply it
    await installAndSimulateUpdate(page, baseURL ?? '/');
    const banner = page.locator('.banner').filter({ hasText: 'New version ready' });
    const reload = banner.getByRole('button', { name: /reload/i });
    await expect(banner).toBeVisible();
    const other = await hold(holder, ALL_STORES, 'readonly');
    await openDiaper(page);
    await page.evaluate(() => {
      const w = window as unknown as { __old: number; __posted: unknown[] };
      w.__old = 1;
      w.__posted = [];
      const orig = ServiceWorker.prototype.postMessage;
      ServiceWorker.prototype.postMessage = function (this: ServiceWorker, ...args: unknown[]) {
        w.__posted.push(args[0]);
        return (orig as (...a: unknown[]) => void).apply(this, args);
      } as typeof orig;
    });
    const posted = () => page.evaluate(() => (window as unknown as { __posted: unknown[] }).__posted);

    await pauseClock(page);
    await btn(page, 'Wet').click();
    await expect(btn(page, 'Wet')).toBeDisabled();
    await backBtn(page).click();
    await expect(banner).toBeVisible();
    await expect(notice(page)).toBeHidden();
    await reload.click();
    expect(await posted(), 'no SKIP_WAITING while the save is pending').toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __old?: number }).__old), 'not reloaded').toBe(1);

    await passSlowWrite(page);
    await other.release();
    await page.clock.resume();
    await expect(notice(page)).toBeHidden();
    await expect(toastWith(page, 'Wet diaper logged')).toBeVisible();
    expect(await ofKind(page, 'diaper')).toHaveLength(1);

    await Promise.all([page.waitForEvent('load'), reload.click()]);
    await expect(ready(page)).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __old?: number }).__old)).toBeUndefined();
    expect(await ofKind(page, 'diaper')).toHaveLength(1);
  });

  test('D-07.16 controllerchange while a save is held: the booted app does not reload until the entry is stored, then reloads exactly once', async ({ page, holder, baseURL }) => {
    await open(holder, baseURL); // before the new worker exists: the holder must not apply it
    await installAndSimulateUpdate(page, baseURL ?? '/');
    const reload = page.locator('.banner').filter({ hasText: 'New version ready' }).getByRole('button', { name: /reload/i });
    await expect(reload).toBeVisible();
    // Keep SKIP_WAITING back, so the real controllerchange can be made to arrive after a save has started.
    await page.evaluate(() => {
      const w = window as unknown as { __old: number; __send?: () => void };
      w.__old = 1;
      const orig = ServiceWorker.prototype.postMessage;
      ServiceWorker.prototype.postMessage = function (this: ServiceWorker, ...args: unknown[]) {
        w.__send = () => (orig as (...a: unknown[]) => void).apply(this, args);
      } as typeof orig;
      // In sessionStorage, so it can still be read if the page wrongly reloads.
      navigator.serviceWorker.addEventListener('controllerchange', () => sessionStorage.setItem('test:changed', '1'));
    });
    await reload.click(); // nothing is pending yet: the app asks the waiting worker to take over
    await page.waitForFunction(() => !!(window as unknown as { __send?: unknown }).__send);
    let loads = 0;
    page.on('load', () => loads++);

    const other = await hold(holder, ALL_STORES, 'readonly');
    await openDiaper(page);
    await pauseClock(page);
    await btn(page, 'Wet').click();
    await expect(btn(page, 'Wet')).toBeDisabled();
    await page.evaluate(() => (window as unknown as { __send: () => void }).__send());
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('test:changed')), 'controllerchange fired').toBe('1');
    await page.waitForTimeout(1_500); // real time: a reload that did not wait would have loaded by now
    expect(loads, 'no reload while the save waits').toBe(0);
    await expect(btn(page, 'Wet')).toBeDisabled();

    await page.clock.resume();
    await other.release();
    await expect.poll(() => loads, 'the reload follows the save').toBe(1);
    await expect(ready(page)).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(loads, 'exactly one reload').toBe(1);
    expect(await page.evaluate(() => (window as unknown as { __old?: number }).__old)).toBeUndefined();
    expect(await ofKind(page, 'diaper')).toHaveLength(1);
  });

  /** B ready, A holding the places table, a diaper with a typed new place saved and waiting. */
  async function newPlaceUnderHold(page: Page, holder: Page, baseURL: string | undefined) {
    await open(holder, baseURL);
    await open(page, baseURL);
    const other = await hold(holder, ['places'], 'readonly');
    await openDiaper(page);
    await logAtNewPlace(page, async () => {
      await pauseClock(page);
      await btn(page, 'Wet').click();
      await expect(btn(page, 'Wet')).toBeDisabled();
      await passSlowWrite(page);
    });
    return other;
  }
  async function logAtNewPlace(page: Page, save: () => Promise<void>) {
    await btn(page, '+ New').click();
    await page.getByRole('textbox', { name: /new place/i }).fill('Clinic');
    await btn(page, 'Use').click();
    await expect(btn(page, /Clinic \(new\)/)).toHaveAttribute('aria-pressed', 'true');
    await save();
  }
  const expectOnePlaceOneDiaper = async (page: Page) => {
    expect((await places(page)).filter((p) => p.name === 'Clinic')).toHaveLength(1);
    expect(await ofKind(page, 'diaper')).toHaveLength(1);
  };

  test('F-16.27 a diaper with a typed new place held on places: the dialog appears before any entry write; after release one place and one diaper are stored', async ({ page, holder, baseURL }) => {
    const other = await newPlaceUnderHold(page, holder, baseURL);
    expect(await allEntries(page), 'no entry write has started').toHaveLength(0);

    await other.release();
    await page.clock.resume();
    await expect(notice(page)).toBeHidden();
    await expect(toastWith(page, 'Wet diaper logged')).toBeVisible();
    await expectOnePlaceOneDiaper(page);
  });

  test('F-16.27 reload during the wait for a new place and log again: still one place and one diaper', async ({ page, holder, baseURL }) => {
    const other = await newPlaceUnderHold(page, holder, baseURL);
    await page.clock.resume();
    await page.reload();
    await expect(ready(page)).toBeVisible();
    await other.release();

    await goTo(page, '#/');
    await expect(quickLog(page, 'diaper')).toBeVisible();
    await openDiaper(page);
    await logAtNewPlace(page, () => btn(page, 'Wet').click());
    await expect(toastWith(page, 'Wet diaper logged')).toBeVisible();
    await expectOnePlaceOneDiaper(page);
  });
});
