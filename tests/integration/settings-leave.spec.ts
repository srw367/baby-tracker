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
