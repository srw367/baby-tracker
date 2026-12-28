import { test, expect, devices, type Locator, type Page } from '@playwright/test';
import { btn, main, open } from './support';

// #177 (F-16, F-09): leaving Settings by the nav bar, a link or Back asks before it drops typed text.
// WebKit, iPhone profile, against the production build. Made-up data only.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const QUESTION = 'Discard what you typed?';
const question = (page: Page) => page.getByText(QUESTION);
const navLink = (page: Page, name: string) => page.locator('nav').getByRole('link', { name, exact: true });
const homeRow = (page: Page) => main(page).locator('.places li').first();
const addBox = (page: Page) => main(page).getByRole('textbox', { name: 'Add place' });
const nameBox = (page: Page) => main(page).getByRole('textbox', { name: "This phone's name" });
const newNameBox = (page: Page) => main(page).getByRole('textbox', { name: 'New name' });
const onSettings = async (page: Page) => {
  await expect(page).toHaveURL(/#\/settings$/);
  await expect(main(page).locator('.places > li')).not.toHaveCount(0);
};
const rename = (page: Page) => homeRow(page).getByRole('button', { name: 'Rename' }).click();

/** Home first, then Settings, so that Back has somewhere to go. */
async function toSettings(page: Page, baseURL: string | undefined) {
  await open(page, baseURL);
  await navLink(page, 'Settings').click();
  await onSettings(page);
}
/** The nav is hidden while a text field has the focus: the parent closes the keyboard first. */
async function tapNav(page: Page, name: string) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await navLink(page, name).click();
}

const FIELDS = [
  {
    id: 'F-16.47',
    what: 'a place being renamed',
    type: async (page: Page) => {
      await rename(page);
      await newNameBox(page).fill('Test home');
    },
    box: newNameBox,
    text: 'Test home',
    dropped: async (page: Page) => {
      await expect(newNameBox(page)).toHaveCount(0);
      await expect(homeRow(page)).toContainText('Home');
    },
  },
  {
    id: 'F-16.48',
    what: 'a name typed in Add place',
    type: (page: Page) => addBox(page).fill('Test room'),
    box: addBox,
    text: 'Test room',
    dropped: async (page: Page) => {
      await expect(addBox(page)).toHaveValue('');
      await expect(main(page).locator('.places > li')).toHaveCount(1);
    },
  },
  {
    id: 'F-09.11',
    what: "this phone's name",
    type: (page: Page) => nameBox(page).fill('Test phone'),
    box: nameBox,
    text: 'Test phone',
    dropped: (page: Page) => expect(nameBox(page)).toHaveValue(''),
  },
];

for (const f of FIELDS) {
  for (const how of ['the nav bar', 'Back'] as const) {
    test(`${f.id} ${f.what}: leaving by ${how} asks; Keep editing keeps the text and focus; Discard leaves and drops it`, async ({ page, baseURL }) => {
      await toSettings(page, baseURL);
      await f.type(page);
      const leave = () => (how === 'Back' ? page.evaluate(() => history.back()) : tapNav(page, 'Home'));

      await leave();
      await expect(question(page)).toBeVisible();
      await onSettings(page);
      await btn(page, 'Keep editing').click();
      await expect(question(page)).toBeHidden();
      await expect(f.box(page)).toHaveValue(f.text);
      await expect(f.box(page)).toBeFocused();

      await leave();
      await btn(page, 'Discard').click();
      await expect(page).toHaveURL(/#\/$/);
      await navLink(page, 'Settings').click();
      await onSettings(page);
      await f.dropped(page);
    });
  }
}

test('F-16.49 F-09.12 the "Import a backup…" link leaves Settings too: it asks, and Discard goes to the import screen', async ({ page, baseURL }) => {
  await toSettings(page, baseURL);
  await addBox(page).fill('Test room');
  await main(page).getByRole('link', { name: 'Import a backup…' }).click();
  await expect(question(page)).toBeVisible();
  await onSettings(page);
  await btn(page, 'Discard').click();
  await expect(page).toHaveURL(/#\/settings\/import$/);
});

test('F-16.50 F-09.13 control: nothing typed, or text equal to what is stored: leaving asks nothing', async ({ page, baseURL }) => {
  await toSettings(page, baseURL);
  const leavesAtOnce = async () => {
    await tapNav(page, 'Home');
    await expect(page).toHaveURL(/#\/$/);
    await expect(question(page)).toHaveCount(0);
    await navLink(page, 'Settings').click();
    await onSettings(page);
  };
  await leavesAtOnce();
  await rename(page); // opened, not changed
  await leavesAtOnce();
  await addBox(page).fill('Test room');
  await addBox(page).fill('');
  await nameBox(page).fill('Test phone');
  await nameBox(page).fill('');
  await leavesAtOnce();
  await addBox(page).fill('home'); // a stored place's name: it could not be added again
  await leavesAtOnce();
});

test('F-16.51 F-09.14 each field saved first, then leaving asks nothing; the stored name typed again asks nothing', async ({ page, baseURL }) => {
  await toSettings(page, baseURL);
  await rename(page);
  await newNameBox(page).fill('Test home');
  await homeRow(page).getByRole('button', { name: 'Save' }).click();
  await expect(homeRow(page)).toContainText('Test home');
  await addBox(page).fill('Test room');
  await main(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(main(page).locator('.places > li')).toHaveCount(2);
  await nameBox(page).fill('Test phone');
  await nameBox(page).press('Enter');
  await expect(main(page)).toContainText('Saved.');
  await nameBox(page).fill('Test phone'.slice(0, -1));
  await nameBox(page).fill('Test phone');
  await tapNav(page, 'Home');
  await expect(page).toHaveURL(/#\/$/);
  await expect(question(page)).toHaveCount(0);
});

test('F-16.52 F-09.15 Save or Add tapped and Settings left before the write is done: no question, and it is stored', async ({ page, baseURL }) => {
  await toSettings(page, baseURL);
  /** The tap and the leaving happen in one turn, so the write cannot have finished between them. */
  const saveAndLeave = async (button: Locator) => {
    await button.evaluate((b: HTMLButtonElement) => {
      b.click();
      location.hash = '#/';
    });
    await expect(page).toHaveURL(/#\/$/);
    await expect(question(page)).toHaveCount(0);
    await navLink(page, 'Settings').click();
    await onSettings(page);
  };
  await rename(page);
  await newNameBox(page).fill('Test home');
  await saveAndLeave(homeRow(page).getByRole('button', { name: 'Save' }));
  await expect(homeRow(page)).toContainText('Test home');
  await addBox(page).fill('Test room');
  await saveAndLeave(main(page).getByRole('button', { name: 'Add', exact: true }));
  await expect(main(page).locator('.places > li')).toHaveCount(2);
  await nameBox(page).fill('Test phone');
  await saveAndLeave(main(page).locator('section[aria-labelledby="name-h"]').getByRole('button', { name: 'Save' }));
  await expect(nameBox(page)).toHaveValue('Test phone');
});

const LOST = [
  {
    id: 'F-16.53',
    what: 'a place rename',
    said: 'The new place name was not saved.',
    type: async (page: Page) => {
      await rename(page);
      await newNameBox(page).fill('Test home');
    },
    button: (page: Page) => homeRow(page).getByRole('button', { name: 'Save' }),
  },
  {
    id: 'F-16.54',
    what: 'Add place',
    said: 'The new place was not added.',
    type: (page: Page) => addBox(page).fill('Test room'),
    button: (page: Page) => main(page).getByRole('button', { name: 'Add', exact: true }),
  },
  {
    id: 'F-09.16',
    what: "this phone's name",
    said: "This phone's name was not saved.",
    type: (page: Page) => nameBox(page).fill('Test phone'),
    button: (page: Page) => main(page).locator('section[aria-labelledby="name-h"]').getByRole('button', { name: 'Save' }),
  },
];

for (const f of LOST) {
  test(`${f.id} ${f.what}: Settings left while the write is under way and the write fails: the screen reached says so`, async ({ page, baseURL }) => {
    await toSettings(page, baseURL);
    await f.type(page);
    await page.evaluate(() => {
      for (const method of ['add', 'put'] as const) {
        IDBObjectStore.prototype[method] = () => {
          throw new DOMException('test', 'UnknownError');
        };
      }
    });
    await f.button(page).evaluate((b: HTMLButtonElement) => {
      b.click();
      location.hash = '#/';
    });
    await expect(page).toHaveURL(/#\/$/);
    await expect(question(page)).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: f.said })).toBeVisible();
  });
}

// ---------------------------------------------------------------- #199
/** The tap and the typing happen in one turn, so the write is still under way when the text changes. */
const typedWhileSaving = async (page: Page, button: Locator, box: Locator, text: string) => {
  const b = (await button.elementHandle())!;
  const input = (await box.elementHandle())!;
  await page.evaluate(
    ([b, input, value]) => {
      (b as HTMLButtonElement).click();
      (input as HTMLInputElement).value = value as string;
      (input as HTMLInputElement).dispatchEvent(new Event('input', { bubbles: true }));
    },
    [b, input, text] as const,
  );
};

test('F-16.55 a new place name typed while the rename is saved stays in the box', async ({ page, baseURL }) => {
  await toSettings(page, baseURL);
  await rename(page);
  await newNameBox(page).fill('Test home');
  await typedWhileSaving(page, homeRow(page).getByRole('button', { name: 'Save' }), newNameBox(page), 'Test house');
  await expect(main(page).locator('.places bdi').first()).toHaveText('Test home');
  await expect(newNameBox(page)).toHaveValue('Test house');
  await homeRow(page).getByRole('button', { name: 'Save' }).click();
  await expect(homeRow(page)).toContainText('Test house');
  await expect(newNameBox(page)).toHaveCount(0);
});

test('F-16.56 a name typed in Add place while the last one is saved stays in the box', async ({ page, baseURL }) => {
  await toSettings(page, baseURL);
  await addBox(page).fill('Test room');
  await typedWhileSaving(page, main(page).getByRole('button', { name: 'Add', exact: true }), addBox(page), 'Test yard');
  await expect(main(page).locator('.places > li')).toHaveCount(2);
  await page.waitForTimeout(300);
  await expect(addBox(page)).toHaveValue('Test yard');
});

test("F-09.17 this phone's name typed while it is saved stays in the box and is still asked about", async ({ page, baseURL }) => {
  await toSettings(page, baseURL);
  await nameBox(page).fill('Test phone');
  await typedWhileSaving(page, main(page).locator('section[aria-labelledby="name-h"]').getByRole('button', { name: 'Save' }), nameBox(page), 'Test tablet');
  await page.waitForTimeout(300);
  await expect(nameBox(page)).toHaveValue('Test tablet');
  await tapNav(page, 'Home');
  await expect(question(page)).toBeVisible();
});

const row = (page: Page, n: number) => main(page).locator('.places > li').nth(n);
async function twoPlaces(page: Page, baseURL: string | undefined) {
  await toSettings(page, baseURL);
  await addBox(page).fill('Test room');
  await main(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(main(page).locator('.places > li')).toHaveCount(2);
}

for (const other of [
  { id: 'F-16.57', action: 'Rename', done: (page: Page) => expect(row(page, 1).getByRole('textbox', { name: 'New name' })).toHaveValue('Test room') },
  { id: 'F-16.58', action: 'Remove', done: (page: Page) => expect(row(page, 1)).toContainText('Old entries keep the name.') },
]) {
  test(`${other.id} ${other.action} on another place while a changed rename is open asks first`, async ({ page, baseURL }) => {
    await twoPlaces(page, baseURL);
    await rename(page);
    await newNameBox(page).fill('Test home');
    await row(page, 1).getByRole('button', { name: other.action }).click();
    await expect(question(page)).toBeVisible();
    await btn(page, 'Keep editing').click();
    await expect(newNameBox(page)).toHaveValue('Test home');
    await expect(newNameBox(page)).toBeFocused();
    await row(page, 1).getByRole('button', { name: other.action }).click();
    await btn(page, 'Discard').click();
    await other.done(page);
    await expect(homeRow(page).getByRole('textbox')).toHaveCount(0);
    await expect(homeRow(page)).toContainText('Home');
  });
}

test('F-16.59 F-09.18 blanks only, a trailing space or an emptied rename: nothing is asked', async ({ page, baseURL }) => {
  await twoPlaces(page, baseURL);
  const leavesAtOnce = async () => {
    await tapNav(page, 'Home');
    await expect(page).toHaveURL(/#\/$/);
    await expect(question(page)).toHaveCount(0);
    await navLink(page, 'Settings').click();
    await onSettings(page);
  };
  await addBox(page).fill(' ');
  await nameBox(page).fill('  ');
  await leavesAtOnce();
  await rename(page);
  await newNameBox(page).fill('Home ');
  await leavesAtOnce();
  await rename(page);
  await newNameBox(page).fill(' ');
  await row(page, 1).getByRole('button', { name: 'Rename' }).click();
  await expect(question(page)).toBeHidden();
  await newNameBox(page).fill('Test room ');
  await leavesAtOnce();
});

test('F-16.60 leaving Settings leaves no focusin listener behind on the page', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    const live = new Set<unknown>();
    (window as unknown as { focusins: Set<unknown> }).focusins = live;
    const { addEventListener: add, removeEventListener: remove } = HTMLElement.prototype;
    HTMLElement.prototype.addEventListener = function (this: HTMLElement, type: string, fn: never, o?: never) {
      if (type === 'focusin' && this.tagName === 'MAIN') live.add(fn);
      add.call(this, type, fn, o);
    } as never;
    HTMLElement.prototype.removeEventListener = function (this: HTMLElement, type: string, fn: never, o?: never) {
      if (type === 'focusin' && this.tagName === 'MAIN') live.delete(fn);
      remove.call(this, type, fn, o);
    } as never;
  });
  const count = () => page.evaluate(() => (window as unknown as { focusins: Set<unknown> }).focusins.size);
  await open(page, baseURL);
  const home = await count();
  for (let i = 0; i < 3; i++) {
    await navLink(page, 'Settings').click();
    await onSettings(page);
    await navLink(page, 'Home').click();
    await expect(page).toHaveURL(/#\/$/);
  }
  expect(await count()).toBe(home);
});
