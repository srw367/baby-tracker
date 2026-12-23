import { expect, test, devices } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { CHI, NY, d, feedA, feedB, feedC, feedD, manySides, sd, z } from '../fixtures/feed-sides';
import type { BreastSegment } from '../../src/domain/types';
import {
  ID_STOPPED_FEED,
  backBtn,
  btn,
  entryOf,
  entryPutLog,
  expectTime,
  fixClock,
  goTo,
  group,
  main,
  open,
  openComment,
  patchRaw,
  saveBtn,
  seedBreast,
  segsOf,
  setTime,
  startEntryPutLog,
  toast,
  undoBtn,
} from './support';

// #57 edit the sides of a stopped breast feed (F-07): docs/design/outings-and-growth.md 8 and 9.6, ADR 0054.
// iPhone, WebKit, fixed clock. Synthetic feeds A to D of tests/fixtures/feed-sides.ts; instants written by hand.
//
// SELECTOR ASSUMPTIONS (design 8.1 gives the names): the button "Edit sides" opens the list; each side has a group
// "Side N" with buttons "Left"/"Right" (aria-pressed); "Side N from" is a textbox whose AM/PM button is its sibling (the
// catch-up time box); "Remove side N"; "Add switch" and its textbox "New switch time". The "Which time?" buttons are
// named like a Timeline time. A box applies on Enter. Opening the list waits out the burst window: a test taps faster
// than a person, and a new control on the spot just tapped is ignored for 400 ms (ADR 0050).
test.use({ ...devices['iPhone 13'], timezoneId: NY });

// 2027-01-15T15:00Z = 10:00 AM EST on 15 Jan, the morning after feeds A, B and C
const NOW = Date.parse('2027-01-15T15:00:00Z');
const ID = ID_STOPPED_FEED;
const EDIT_URL = new RegExp(`#/log/feed/${ID}$`);
const CHANGED = 'The entry changed. Reopen it to review the current values.';
const AFTER_FIRST = 'The start must be before the first side switch.';
const AFTER_LAST = 'The end must be after the last side switch.';
const BEFORE_START = 'The end is before the start.';
const UNREADABLE = 'Type a time like 7:45';

/** A stopped feed with these sides, written straight to the store. */
async function seed(page: Page, sides: BreastSegment[]) {
  const first = sides[0]!;
  const last = sides[sides.length - 1]!;
  await seedBreast(page, { id: ID, start: first.start, end: last.end });
  await patchRaw(page, ID, { startZone: first.startZone, endZone: last.endZone }, { segments: sides });
}
async function start(page: Page, context: BrowserContext, baseURL: string | undefined, sides: BreastSegment[]) {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seed(page, sides);
  await goTo(page, `#/log/feed/${ID}`);
  await expect(page.getByText('Edit feed')).toBeVisible();
}
/** start() with the side list open. */
async function sidesOpen(page: Page, context: BrowserContext, baseURL: string | undefined, sides: BreastSegment[]) {
  await start(page, context, baseURL, sides);
  await btn(page, 'Edit sides').click();
  await page.waitForTimeout(400);
}

const chip = (page: Page, n: number, side: 'Left' | 'Right') => group(page, `Side ${n}`).getByRole('button', { name: side, exact: true });
const fromBox = (page: Page, n: number) => main(page).getByRole('textbox', { name: `Side ${n} from`, exact: true });
const newBox = (page: Page) => main(page).getByRole('textbox', { name: 'New switch time', exact: true });
const ampmOf = (box: Locator) => box.locator('xpath=..').getByRole('button', { name: /^(AM|PM)$/ });
const shown = (page: Page, text: string) => main(page).getByText(text).filter({ visible: true }).first();
const removeSide = (page: Page, n: number) => btn(page, `Remove side ${n}`);

async function typeTime(box: Locator, value: string) {
  await box.fill(value);
  await box.press('Enter');
}
async function addAt(page: Page, value: string) {
  await btn(page, 'Add switch').click();
  await typeTime(newBox(page), value);
}
async function newPlace(page: Page, name: string) {
  await btn(page, '+ New').click();
  await main(page).getByRole('textbox', { name: 'New place' }).fill(name);
  await btn(page, 'Use').click();
}
const record = (page: Page) => entryOf(page, ID);
const sidesOf = async (page: Page) => segsOf(await record(page));

/** Scrolled into view, Save can land on the spot just tapped: without the pause the tap is ignored (ADR 0050). */
async function tapSave(page: Page) {
  await page.waitForTimeout(400);
  await saveBtn(page).click();
}
/** Save stores nothing and the edit screen stays. */
async function saveBlocked(page: Page) {
  const before = await record(page);
  await tapSave(page);
  await page.waitForTimeout(300);
  expect(await record(page)).toEqual(before);
  await expect(page).toHaveURL(EDIT_URL);
}
/** Save, and the one write it made: these sides, with the entry times mirroring them. */
async function saveGives(page: Page, sides: BreastSegment[]) {
  const seq = (await record(page)).localSeq;
  await tapSave(page);
  await expect(toast(page)).toContainText('Feed updated');
  const e = await record(page);
  expect(segsOf(e)).toEqual(sides);
  const first = sides[0]!;
  const last = sides[sides.length - 1]!;
  expect(e).toMatchObject({ start: first.start, startZone: first.startZone, end: last.end, endZone: last.endZone, localSeq: seq + 1 });
}

// ---------------------------------------------------------------- from the Timeline

test('F-07.45 from the Timeline: swap a wrong side, move a switch, add a forgotten one, remove a mistaken one; the row shows the new minutes; one Undo restores the feed', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seed(page, feedA());
  await goTo(page, '#/timeline/2027-01-14');
  const row = page.locator('main li', { hasText: 'Breast feed' });
  await expect(row).toContainText('L 21m · R 10m');
  await row.click();
  await expect(page.getByText('Edit feed')).toBeVisible();
  await btn(page, 'Edit sides').click();
  await expect(main(page)).toContainText('from 9:00 PM');
  await expect(main(page)).toContainText('ends 9:31 PM');
  await expect(fromBox(page, 1)).toHaveCount(0);
  await expect(removeSide(page, 1)).toHaveCount(0);

  await expect(chip(page, 1, 'Left')).toHaveAttribute('aria-pressed', 'true');
  await chip(page, 1, 'Right').click(); // wrong side
  await expect(chip(page, 1, 'Right')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, 1, 'Left')).toHaveAttribute('aria-pressed', 'false');
  await expect(chip(page, 2, 'Right')).toHaveAttribute('aria-pressed', 'true');

  await expect(fromBox(page, 2)).toHaveValue('9:10');
  await typeTime(fromBox(page, 2), '9:12'); // the switch was tapped late or early
  await expect(main(page)).toContainText('Left 11:00 · Right 20:00');

  await addAt(page, '9:05'); // a forgotten switch
  await expect(fromBox(page, 2)).toHaveValue('9:05');
  await expect(chip(page, 2, 'Left')).toHaveAttribute('aria-pressed', 'true');
  await expect(fromBox(page, 4)).toHaveValue('9:20');

  await removeSide(page, 4).click(); // a switch tapped by mistake
  await expect(group(page, 'Side 4')).toHaveCount(0);
  await expect(main(page)).toContainText('Left 7:00 · Right 24:00');

  await saveGives(page, [sd('right', z('02:00'), z('02:05')), sd('left', z('02:05'), z('02:12')), sd('right', z('02:12'), z('02:31'))]);
  await expect(row).toContainText('L 7m · R 24m');

  await undoBtn(page).click();
  await expect.poll(() => sidesOf(page)).toEqual(feedA());
  expect(await record(page)).toMatchObject({ start: z('02:00'), end: z('02:31') });
  await expect(row).toContainText('L 21m · R 10m');
});

// ---------------------------------------------------------------- one save, unreadable boxes

test('F-07.46 Start, End, sides, place and comment changed together are one save, and one Undo restores all', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await startEntryPutLog(page);
  await setTime(page, 'Start', '2027-01-14T20:55');
  await setTime(page, 'End', '2027-01-14T21:35');
  await chip(page, 1, 'Right').click();
  await typeTime(fromBox(page, 3), '9:22');
  await newPlace(page, 'Nursery');
  await (await openComment(page)).fill('synthetic note');
  await expect(main(page)).toContainText('Left 13:00 · Right 27:00');

  await saveGives(page, [sd('right', z('01:55'), z('02:10')), sd('right', z('02:10'), z('02:22')), sd('left', z('02:22'), z('02:35'))]);
  expect(await record(page)).toMatchObject({ comment: 'synthetic note', location: { name: 'Nursery' } });
  expect(await entryPutLog(page)).toHaveLength(1);

  await undoBtn(page).click();
  await expect.poll(() => sidesOf(page)).toEqual(feedA());
  expect(await record(page)).toMatchObject({ start: z('02:00'), end: z('02:31'), comment: '', location: { placeId: 'home', name: 'Home' } });
});

for (const [name, text] of [['emptied', ''], ['unreadable', '7:75']] as const) {
  test(`F-07.46 an ${name} "from" box blocks Save with its text and takes the focus`, async ({ page, context, baseURL }) => {
    await sidesOpen(page, context, baseURL, feedA());
    await chip(page, 1, 'Right').click();
    await typeTime(fromBox(page, 2), text);
    await expect(shown(page, UNREADABLE)).toBeVisible();
    await saveBlocked(page);
    await expect(fromBox(page, 2)).toBeFocused();
    await expect(shown(page, UNREADABLE)).toBeVisible();
    await typeTime(fromBox(page, 2), '9:12'); // corrected: saves
    await saveGives(page, [sd('right', z('02:00'), z('02:12')), sd('right', z('02:12'), z('02:20')), sd('left', z('02:20'), z('02:31'))]);
  });
}

test('F-07.46 an unreadable "New switch time" box blocks Save with its text', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await chip(page, 1, 'Right').click();
  await addAt(page, '2560');
  await expect(shown(page, UNREADABLE)).toBeVisible();
  await saveBlocked(page);
  await expect(newBox(page)).toBeFocused();
});

test('F-07.46 an empty "New switch time" box closes and does not block Save', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await btn(page, 'Add switch').click();
  await newBox(page).press('Enter');
  await expect(newBox(page)).toHaveCount(0);
  await btn(page, 'Add switch').click(); // and left open and empty at Save
  await expect(newBox(page)).toBeVisible();
  await chip(page, 1, 'Right').click();
  await saveGives(page, [sd('right', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:20')), sd('left', z('02:20'), z('02:31'))]);
});

test('F-07.46 an unreadable box counts as unsaved input: Back asks before leaving', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await typeTime(fromBox(page, 2), '7:75');
  await backBtn(page).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await btn(page, 'Keep editing').click();
  await expect(page).toHaveURL(EDIT_URL);
});

// ---------------------------------------------------------------- refused switch times

const REFUSALS: Array<[string, () => BreastSegment[], 'add' | 'move', string, string]> = [
  ['an added switch beyond the end of the feed', feedA, 'add', '9:45', 'Must be between 9:00 PM and 9:31 PM.'],
  ['an added switch on a switch', feedA, 'add', '9:10', 'There is already a switch at that time.'],
  ['an added switch inside a break', feedB, 'add', '9:20', 'That time is in a break between sides.'],
  ['a 21st side', () => manySides(20), 'add', '9:01', 'A feed can have up to 20 sides.'],
  ['a switch moved past the next one', feedA, 'move', '9:25', 'Must be between 9:00 PM and 9:20 PM.'],
];
for (const [name, feed, how, typed, message] of REFUSALS) {
  test(`F-07.41 ${name} is refused with its text, and Save is blocked`, async ({ page, context, baseURL }) => {
    await sidesOpen(page, context, baseURL, feed());
    if (how === 'add') await addAt(page, typed);
    else await typeTime(fromBox(page, 2), typed);
    await expect(shown(page, message)).toBeVisible();
    await saveBlocked(page);
    await expect(how === 'add' ? newBox(page) : fromBox(page, 2)).toBeFocused();
    expect(await sidesOf(page)).toEqual(feed());
  });
}

// ---------------------------------------------------------------- zones

test('F-07.44 a side that started in Chicago shows and reads its switch time in Chicago, and keeps that zone', async ({ page, context, baseURL }) => {
  // 02:00Z = 8:00 PM CST; the phone and the home zone are Eastern
  await sidesOpen(page, context, baseURL, [sd('left', z('02:00'), z('02:10'), CHI, CHI), sd('right', z('02:10'), z('02:20'), CHI, CHI)]);
  await expect(main(page)).toContainText(/8:00 PM\s*CST/);
  await expect(fromBox(page, 2)).toHaveValue('8:10');
  await typeTime(fromBox(page, 2), '8:12');
  await saveGives(page, [sd('left', z('02:00'), z('02:12'), CHI, CHI), sd('right', z('02:12'), z('02:20'), CHI, CHI)]);
});

// ---------------------------------------------------------------- changed elsewhere

test('F-07.47 the sides are changed while the feed is changed in another tab: Save stores nothing and says so', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await chip(page, 1, 'Right').click();
  await typeTime(fromBox(page, 2), '9:12');

  const other = await context.newPage();
  await open(other, baseURL, `#/log/feed/${ID}`);
  await (await openComment(other)).fill('changed in the other tab');
  await saveBtn(other).click();
  await expect(toast(other)).toContainText('Feed updated');
  const theirs = await record(other);

  await saveBtn(page).click();
  await expect(shown(page, CHANGED)).toBeVisible();
  expect(await record(page)).toEqual(theirs);
  await expect(page).toHaveURL(EDIT_URL);
});

const ONLY: Array<[string, (page: Page) => Promise<unknown>]> = [
  ['Start', (page) => setTime(page, 'Start', '2027-01-14T20:55')],
  ['End', (page) => setTime(page, 'End', '2027-01-14T21:35')],
  ['the place', (page) => newPlace(page, 'Nursery')],
  ['the comment', async (page) => (await openComment(page)).fill('synthetic note')],
];
for (const [name, change] of ONLY) {
  test(`F-07.52 with the entry changed elsewhere, a save that changes only ${name} stores nothing`, async ({ page, context, baseURL }) => {
    await start(page, context, baseURL, feedA());
    // the other change: side 1 is Right, one write later
    await patchRaw(page, ID, { localSeq: 2 }, { segments: [sd('right', z('02:00'), z('02:10')), feedA()[1]!, feedA()[2]!] });
    const theirs = await record(page);
    await startEntryPutLog(page);
    await change(page);
    await saveBtn(page).click();
    await expect(shown(page, CHANGED)).toBeVisible();
    expect(await record(page)).toEqual(theirs);
    expect(await entryPutLog(page)).toHaveLength(0);
    await expect(page).toHaveURL(EDIT_URL);
  });
}

// ---------------------------------------------------------------- removing a side after a break

test('F-07.48 on B, removing side 2 leaves 10 minutes of Left and none of Right, and End moves back to 9:10', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedB());
  await expect(group(page, 'Side 2')).toBeVisible();
  await expect(main(page)).toContainText('break before this');
  await removeSide(page, 2).click();
  await expect(group(page, 'Side 2')).toHaveCount(0);
  await expect(main(page)).toContainText('Left 10:00 · Right 0:00');
  await expectTime(page, 'End', '2027-01-14T21:10');
  expect(await sidesOf(page)).toEqual(feedB());
  await saveGives(page, [sd('left', z('02:00'), z('02:10'))]);
});

test('F-07.48 with a later touching side, only the removed side goes and End stays', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, [sd('left', z('02:00'), z('02:10')), sd('right', z('02:30'), z('02:40')), sd('left', z('02:40'), z('02:50'))]);
  await removeSide(page, 2).click();
  await expect(main(page)).toContainText('Left 20:00 · Right 0:00');
  await expectTime(page, 'End', '2027-01-14T21:50');
  await saveGives(page, [sd('left', z('02:00'), z('02:10')), sd('left', z('02:40'), z('02:50'))]);
});

// ---------------------------------------------------------------- a time that fits twice

/** Both buttons are offered and neither is pressed. */
async function asksWhich(page: Page, a: string, b: string) {
  await expect(shown(page, 'Which time?')).toBeVisible();
  for (const name of [a, b]) {
    await expect(btn(page, name)).toBeVisible();
    await expect(btn(page, name)).not.toHaveAttribute('aria-pressed', 'true');
  }
}

test('F-07.49 on C, adding a switch at 9:15 offers 9:15 PM and 9:15 AM; nothing changes and Save is blocked until one is tapped', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedC());
  await addAt(page, '9:15');
  await asksWhich(page, '9:15 PM', '9:15 AM');
  await expect(group(page, 'Side 2')).toHaveCount(0);
  await expect(main(page)).toContainText('Left 12:30:00 · Right 0:00');
  await saveBlocked(page);
  await backBtn(page).click(); // unanswered is unsaved input
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await btn(page, 'Keep editing').click();

  await btn(page, '9:15 AM').click();
  await expect(group(page, 'Side 2')).toBeVisible();
  await expect(main(page)).toContainText('Left 12:15:00 · Right 15:00');
  await saveGives(page, [sd('left', z('02:00'), z('14:15')), sd('right', z('14:15'), z('14:30'))]);
});

/** C with a switch at 10:00 PM. */
const longTwo = () => [sd('left', z('02:00'), z('03:00')), sd('right', z('03:00'), z('14:30'))];

test('F-07.49 moving a switch of a long feed to 9:15 asks which, also though the box shows PM; the tapped one is applied', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, longTwo());
  await expect(ampmOf(fromBox(page, 2))).toHaveText('PM');
  await typeTime(fromBox(page, 2), '9:15');
  await asksWhich(page, '9:15 PM', '9:15 AM');
  await expect(main(page)).toContainText('Left 1:00:00 · Right 11:30:00');
  await saveBlocked(page);
  await btn(page, '9:15 PM').click();
  await expect(main(page)).toContainText('Left 15:00 · Right 12:15:00');
  await saveGives(page, [sd('left', z('02:00'), z('02:15')), sd('right', z('02:15'), z('14:30'))]);
});

test('F-07.49 once AM is tapped only the morning is tried: no question', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, longTwo());
  await ampmOf(fromBox(page, 2)).click(); // PM to AM: 10:00 AM is past the end of the feed
  await expect(shown(page, 'Must be between 9:00 PM and 9:30 AM.')).toBeVisible();
  await typeTime(fromBox(page, 2), '9:15');
  await expect(main(page)).toContainText('Left 12:15:00 · Right 15:00');
  await expect(main(page).getByText('Which time?').filter({ visible: true })).toHaveCount(0);
  await saveGives(page, [sd('left', z('02:00'), z('14:15')), sd('right', z('14:15'), z('14:30'))]);
});

test('F-07.49 an added time that fits two different sides asks which', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, longTwo());
  await addAt(page, '9:15'); // 9:15 PM is in side 1, 9:15 AM in side 2
  await asksWhich(page, '9:15 PM', '9:15 AM');
  await expect(group(page, 'Side 3')).toHaveCount(0);
  await btn(page, '9:15 AM').click();
  await saveGives(page, [sd('left', z('02:00'), z('03:00')), sd('right', z('03:00'), z('14:15')), sd('left', z('14:15'), z('14:30'))]);
});

test('F-07.49 retyping the minute a switch already has keeps its exact instant', async ({ page, context, baseURL }) => {
  const sides = () => [sd('left', z('02:00'), z('02:10:42.123')), sd('right', z('02:10:42.123'), z('02:20'))];
  await sidesOpen(page, context, baseURL, sides());
  await expect(fromBox(page, 2)).toHaveValue('9:10');
  await typeTime(fromBox(page, 2), '910');
  await (await openComment(page)).fill('synthetic note');
  await saveGives(page, sides());
});

// ---------------------------------------------------------------- the repeated autumn hour

test('F-07.50 on D, 1:30 offers EDT and EST; the new side shows both with its own pressed, and the other moves it one hour', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedD());
  await addAt(page, '1:30');
  await asksWhich(page, '1:30 AM EDT', '1:30 AM EST');
  await expect(group(page, 'Side 2')).toHaveCount(0);
  await saveBlocked(page);

  await btn(page, '1:30 AM EDT').click();
  await expect(group(page, 'Side 2')).toBeVisible();
  await expect(btn(page, '1:30 AM EDT')).toHaveAttribute('aria-pressed', 'true');
  await expect(btn(page, '1:30 AM EST')).toHaveAttribute('aria-pressed', 'false');
  await expect(main(page)).toContainText('Left 40:00 · Right 1:40:00');

  await btn(page, '1:30 AM EST').click();
  await expect(btn(page, '1:30 AM EST')).toHaveAttribute('aria-pressed', 'true');
  await expect(btn(page, '1:30 AM EDT')).toHaveAttribute('aria-pressed', 'false');
  await expect(main(page)).toContainText('Left 1:40:00 · Right 40:00');
  await saveGives(page, [sd('left', d('04:50'), d('06:30')), sd('right', d('06:30'), d('07:10'))]);
});

test('F-07.50 a stored side that starts in the repeated hour shows both times with its own pressed, without typing', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, [sd('left', d('04:50'), d('06:30')), sd('right', d('06:30'), d('07:10'))]);
  await expect(btn(page, '1:30 AM EST')).toHaveAttribute('aria-pressed', 'true');
  await expect(btn(page, '1:30 AM EDT')).toHaveAttribute('aria-pressed', 'false');
  await btn(page, '1:30 AM EDT').click();
  await saveGives(page, [sd('left', d('04:50'), d('05:30')), sd('right', d('05:30'), d('07:10'))]);
});

// ---------------------------------------------------------------- limits follow the edited Start and End

test('F-07.51 a refused box is read again when End moves later, and the switch after the old end is added', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await addAt(page, '9:40');
  await expect(shown(page, 'Must be between 9:00 PM and 9:31 PM.')).toBeVisible();
  await saveBlocked(page);
  await setTime(page, 'End', '2027-01-14T21:50');
  await expect(group(page, 'Side 4')).toBeVisible();
  await expect(fromBox(page, 4)).toHaveValue('9:40');
  await expect(main(page).getByText('Must be between').filter({ visible: true })).toHaveCount(0);
  await expect(main(page)).toContainText('Left 30:00 · Right 20:00');
  await saveGives(page, [sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:20')), sd('left', z('02:20'), z('02:40')), sd('right', z('02:40'), z('02:50'))]);
});

test('F-07.51 with Start moved later, a switch before it is refused, naming the new Start', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await setTime(page, 'Start', '2027-01-14T21:05');
  await typeTime(fromBox(page, 2), '9:02');
  await expect(shown(page, 'Must be between 9:05 PM and 9:20 PM.')).toBeVisible();
  await saveBlocked(page);
  await typeTime(fromBox(page, 2), '9:12');
  await addAt(page, '9:02');
  await expect(shown(page, 'Must be between 9:05 PM and 9:31 PM.')).toBeVisible();
  await saveBlocked(page);
  await typeTime(newBox(page), '');
  await saveGives(page, [sd('left', z('02:05'), z('02:12')), sd('right', z('02:12'), z('02:20')), sd('left', z('02:20'), z('02:31'))]);
});

test('F-07.51 a refused box is read again when another switch changes', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await typeTime(fromBox(page, 3), '9:05');
  await expect(shown(page, 'Must be between 9:10 PM and 9:31 PM.')).toBeVisible();
  await typeTime(fromBox(page, 2), '9:02');
  await expect(main(page)).toContainText('Left 28:00 · Right 3:00');
  await saveGives(page, [sd('left', z('02:00'), z('02:02')), sd('right', z('02:02'), z('02:05')), sd('left', z('02:05'), z('02:31'))]);
});

test('F-07.51 Start on or after the first switch, and End on or before the last, show their texts and block Save', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  for (const v of ['2027-01-14T21:10', '2027-01-14T21:15']) {
    await setTime(page, 'Start', v);
    await saveBlocked(page);
    await expect(shown(page, AFTER_FIRST)).toBeVisible();
  }
  await setTime(page, 'Start', '2027-01-14T21:00');
  for (const [v, message] of [['2027-01-14T21:20', AFTER_LAST], ['2027-01-14T21:15', AFTER_LAST], ['2027-01-14T20:50', BEFORE_START]] as const) {
    await setTime(page, 'End', v);
    await saveBlocked(page);
    await expect(shown(page, message)).toBeVisible();
  }
});

test('F-07.51 a Start past the stored first switch is accepted once that switch has moved', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await typeTime(fromBox(page, 2), '9:15');
  await setTime(page, 'Start', '2027-01-14T21:12');
  await saveGives(page, [sd('left', z('02:12'), z('02:15')), sd('right', z('02:15'), z('02:20')), sd('left', z('02:20'), z('02:31'))]);
});

test('F-07.51 an End before a switch that has moved later is refused', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await typeTime(fromBox(page, 3), '9:25');
  await setTime(page, 'End', '2027-01-14T21:22');
  await saveBlocked(page);
  await expect(shown(page, AFTER_LAST)).toBeVisible();
});

test('F-07.51 with End on Now, the limit is the current time', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await group(page, 'End').getByRole('button', { name: 'Now', exact: true }).click();
  await addAt(page, '11:00'); // 11:00 PM; 11:00 AM on 15 Jan is after now
  await expect(fromBox(page, 4)).toHaveValue('11:00');
  await saveGives(page, [sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:20')), sd('left', z('02:20'), z('04:00')), sd('right', z('04:00'), NOW)]);
});

// ---------------------------------------------------------------- the totals line

test('F-07.53 the totals line follows each side, switch, removal, Start and End change before Save, and nothing is stored', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  const before = await record(page);
  await startEntryPutLog(page);
  const totals = (text: string) => expect(main(page)).toContainText(text);

  await totals('Left 21:00 · Right 10:00');
  await chip(page, 2, 'Left').click();
  await totals('Left 31:00 · Right 0:00');
  await chip(page, 2, 'Right').click();
  await totals('Left 21:00 · Right 10:00');
  await typeTime(fromBox(page, 2), '9:12');
  await totals('Left 23:00 · Right 8:00');
  await setTime(page, 'Start', '2027-01-14T20:58');
  await totals('Left 25:00 · Right 8:00');
  await totals('from 8:58 PM');
  await setTime(page, 'End', '2027-01-14T21:35');
  await totals('Left 29:00 · Right 8:00');
  await totals('ends 9:35 PM');
  await removeSide(page, 3).click();
  await totals('Left 14:00 · Right 23:00');
  await addAt(page, '9:30');
  await totals('Left 19:00 · Right 18:00');

  expect(await record(page)).toEqual(before);
  expect(await entryPutLog(page)).toHaveLength(0);
});

test('F-07.53 the totals line follows End while the side list is closed', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, feedA());
  await expect(main(page)).toContainText('Left 21:00 · Right 10:00');
  const before = await record(page);
  await setTime(page, 'End', '2027-01-14T21:35');
  await expect(main(page)).toContainText('Left 25:00 · Right 10:00');
  expect(await record(page)).toEqual(before);
});

// ---------------------------------------------------------------- the minute of a switch, and a skipped time

const IN_MINUTE: Array<[string, () => BreastSegment[], string]> = [
  ['of a switch', () => [sd('left', z('02:00'), z('02:10:42')), sd('right', z('02:10:42'), z('02:20'))], '9:10'],
  ['a break begins in', () => [sd('left', z('02:00'), z('02:10:42')), sd('right', z('02:30'), z('02:40'))], '9:10'],
  ['a break ends in', () => [sd('left', z('02:00'), z('02:10')), sd('right', z('02:30:20'), z('02:40'))], '9:30'],
];
for (const [name, feed, typed] of IN_MINUTE) {
  test(`F-07.41 a switch added in the minute ${name} is refused as already there`, async ({ page, context, baseURL }) => {
    await sidesOpen(page, context, baseURL, feed());
    await addAt(page, typed);
    await expect(shown(page, 'There is already a switch at that time.')).toBeVisible();
    await expect(group(page, 'Side 3')).toHaveCount(0);
    await saveBlocked(page);
    expect(await sidesOf(page)).toEqual(feed());
  });
}

test('F-07.50 a time the spring change skipped shows its message, moved or added, and nothing changes', async ({ page, context, baseURL }) => {
  // 2027-03-14: 1:00 AM EST = 06:00Z, 2:00-3:00 AM is skipped, 5:00 AM EDT = 09:00Z
  const s = (hms: string) => Date.parse(`2027-03-14T${hms}Z`);
  const night = () => [sd('left', s('06:00'), s('06:30')), sd('right', s('06:30'), s('09:00'))];
  await fixClock(context, s('15:00'));
  await open(page, baseURL);
  await seed(page, night());
  await goTo(page, `#/log/feed/${ID}`);
  await btn(page, 'Edit sides').click();
  await page.waitForTimeout(400);

  await typeTime(fromBox(page, 2), '2:30');
  await expect(shown(page, 'The clocks skipped that time.')).toBeVisible();
  await expect(main(page)).toContainText('Left 30:00 · Right 2:30:00');
  await saveBlocked(page);
  await typeTime(fromBox(page, 2), '1:30'); // the time it had
  await addAt(page, '2:30');
  await expect(shown(page, 'The clocks skipped that time.')).toBeVisible();
  await expect(group(page, 'Side 3')).toHaveCount(0);
  await saveBlocked(page);
  expect(await sidesOf(page)).toEqual(night());
});

test('F-07.51 an End after now is refused also when the sides change too', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await chip(page, 1, 'Right').click();
  await setTime(page, 'End', '2027-01-15T10:03'); // NOW is 10:00 AM; the repository alone would allow 5 minutes
  await saveBlocked(page);
  await expect(shown(page, 'That time is in the future.')).toBeVisible();
});

// ---------------------------------------------------------------- review of #57: regressions

test('F-07.40 a switch added at a Start that has passed the first switch gets its own row, and no box for side 1', async ({ page, context, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await sidesOpen(page, context, baseURL, feedA());
  await setTime(page, 'Start', '2027-01-14T21:15'); // past the first switch: side 1 is refused at Save until it is set back
  await addAt(page, '9:15'); // splits side 2 (9:10-9:20) at the new Start
  await expect(fromBox(page, 3)).toHaveValue('9:15');
  await expect(fromBox(page, 1)).toHaveCount(0);
  await setTime(page, 'Start', '2027-01-14T21:00');
  await typeTime(fromBox(page, 2), '9:05');
  await saveGives(page, [sd('left', z('02:00'), z('02:05')), sd('right', z('02:05'), z('02:15')), sd('left', z('02:15'), z('02:20')), sd('left', z('02:20'), z('02:31'))]);
  expect(errors).toEqual([]);
});

test('F-07.49 AM tapped from the "New switch time" box reads the typed text as AM, not first as PM', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedC());
  await btn(page, 'Add switch').click();
  await page.waitForTimeout(400);
  await ampmOf(newBox(page)).click(); // empty: the box stays open
  await expect(ampmOf(newBox(page))).toHaveText('AM');
  await page.waitForTimeout(400); // the button says something new: a tap right after is ignored (ADR 0050)
  await ampmOf(newBox(page)).click();
  await expect(ampmOf(newBox(page))).toHaveText('PM');
  await page.waitForTimeout(400);
  await newBox(page).fill('9:45'); // not applied yet
  await ampmOf(newBox(page)).click();
  await expect(shown(page, 'Must be between 9:00 PM and 9:30 AM.')).toBeVisible();
  await expect(ampmOf(newBox(page))).toHaveText('AM');
  await expect(newBox(page)).toHaveValue('9:45');
  await expect(group(page, 'Side 2')).toHaveCount(0);
  await saveBlocked(page);
});

test('F-07.49 AM tapped from the box of an existing switch reads the typed text as AM', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, [sd('left', z('02:20'), z('03:00')), sd('right', z('03:00'), z('14:30'))]);
  await expect(ampmOf(fromBox(page, 2))).toHaveText('PM');
  await fromBox(page, 2).fill('9:15'); // not applied yet
  await ampmOf(fromBox(page, 2)).click();
  await expect(ampmOf(fromBox(page, 2))).toHaveText('AM');
  await expect(fromBox(page, 2)).toHaveValue('9:15');
  await expect(main(page).getByText('Must be between').filter({ visible: true })).toHaveCount(0);
  await saveGives(page, [sd('left', z('02:20'), z('14:15')), sd('right', z('14:15'), z('14:30'))]);
});

/** Asks which 9:15, then taps an answer while the box holds a newer text that was not applied yet. */
async function tapOldAnswer(page: Page, box: Locator) {
  await asksWhich(page, '9:15 PM', '9:15 AM');
  await box.fill('9:45'); // only 9:45 PM fits
  await page.waitForTimeout(400);
  await btn(page, '9:15 AM').click();
}

test('F-07.49 an old "Which time?" button of a new switch does nothing once newer text is typed', async ({ page, context, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await sidesOpen(page, context, baseURL, feedC());
  await addAt(page, '9:15');
  await tapOldAnswer(page, newBox(page));
  await expect(fromBox(page, 2)).toHaveValue('9:45');
  await expect(group(page, 'Side 3')).toHaveCount(0);
  await saveGives(page, [sd('left', z('02:00'), z('02:45')), sd('right', z('02:45'), z('14:30'))]);
  expect(errors).toEqual([]);
});

test('F-07.49 an old "Which time?" button of an existing switch does not override newer text', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, longTwo());
  await typeTime(fromBox(page, 2), '9:15');
  await tapOldAnswer(page, fromBox(page, 2));
  await expect(fromBox(page, 2)).toHaveValue('9:45');
  await saveGives(page, [sd('left', z('02:00'), z('02:45')), sd('right', z('02:45'), z('14:30'))]);
});

/** A stored 0-second side 2 between two sides. */
const zeroMiddle = () => [sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:10')), sd('left', z('02:10'), z('02:20'))];

test("F-07.42 beside a stored 0-second side, a switch's own time can be typed back", async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, zeroMiddle());
  for (const n of [2, 3]) {
    await typeTime(fromBox(page, n), '9:25');
    await expect(shown(page, 'Must be between')).toBeVisible();
    await typeTime(fromBox(page, n), '9:10');
    await expect(main(page).getByText('Must be between').filter({ visible: true })).toHaveCount(0);
    await expect(fromBox(page, n)).toHaveValue('9:10');
  }
  await chip(page, 1, 'Right').click();
  await saveGives(page, [sd('right', z('02:00'), z('02:10')), zeroMiddle()[1]!, zeroMiddle()[2]!]);
});

const BOTH_READINGS: Array<[string, () => BreastSegment[], string, string, BreastSegment[]]> = [
  [
    'AM or PM',
    () => [sd('left', z('02:00'), z('02:15')), sd('right', z('02:15'), z('14:30'))],
    '9:15',
    '9:15 AM',
    [sd('left', z('02:00'), z('02:15')), sd('right', z('02:15'), z('14:15')), sd('left', z('14:15'), z('14:30'))],
  ],
  [
    'the repeated autumn hour',
    () => [sd('left', d('04:50'), d('05:30')), sd('right', d('05:30'), d('07:10'))],
    '1:30',
    '1:30 AM EST',
    [sd('left', d('04:50'), d('05:30')), sd('right', d('05:30'), d('06:30')), sd('left', d('06:30'), d('07:10'))],
  ],
];
for (const [name, feed, typed, other, saved] of BOTH_READINGS) {
  test(`F-07.49 one reading on a switch and one that fits (${name}): it says so and offers the other, adding nothing`, async ({ page, context, baseURL }) => {
    await sidesOpen(page, context, baseURL, feed());
    await addAt(page, typed);
    await expect(shown(page, 'There is already a switch at that time.')).toBeVisible();
    await expect(shown(page, 'Which time?')).toBeVisible();
    // a side that starts in the repeated hour has buttons of its own: these are the new switch's
    const offered = main(page).locator('.side-row', { hasText: 'New switch' }).getByRole('button', { name: other, exact: true });
    await expect(offered).toBeVisible();
    await expect(group(page, 'Side 3')).toHaveCount(0);
    await saveBlocked(page);
    await offered.click();
    await expect(group(page, 'Side 3')).toBeVisible();
    await expect(main(page).getByText('There is already').filter({ visible: true })).toHaveCount(0);
    await saveGives(page, saved);
  });
}

test('F-07.51 with Start and End more than 24 hours apart no times are listed, and Save is blocked', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await setTime(page, 'Start', '2026-01-14T21:00'); // the wrong year
  await addAt(page, '9:15');
  await expect(shown(page, "That's over 24 hours. Check the start and end.")).toBeVisible();
  await expect(main(page).getByText('Which time?').filter({ visible: true })).toHaveCount(0);
  await saveBlocked(page);
  await setTime(page, 'Start', '2027-01-14T21:00'); // corrected: the box is read again
  await expect(fromBox(page, 3)).toHaveValue('9:15');
  await expect(main(page).getByText("That's over 24 hours").filter({ visible: true })).toHaveCount(0);
});

test('F-07.52 Delete with the feed changed elsewhere deletes nothing and says so', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, feedA());
  await patchRaw(page, ID, { localSeq: 2 }, { segments: [sd('right', z('02:00'), z('02:10')), feedA()[1]!, feedA()[2]!] });
  const theirs = await record(page);
  await btn(page, 'Delete').click();
  await expect(shown(page, CHANGED)).toBeVisible();
  expect(await record(page)).toEqual(theirs);
  await expect(page).toHaveURL(EDIT_URL);
  await expect(btn(page, 'Delete')).toBeEnabled();
});

test('F-07.46 Back asks before discarding applied side changes', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await chip(page, 1, 'Right').click();
  await backBtn(page).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await btn(page, 'Discard').click();
  await expect(page).not.toHaveURL(EDIT_URL);
  expect(await sidesOf(page)).toEqual(feedA());
});

test('F-07.48 an End on "Now" is cleared when the last side, after a break, is removed', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedB());
  await group(page, 'End').getByRole('button', { name: 'Now', exact: true }).click();
  await expect(main(page)).toContainText('ends 10:00 AM');
  await removeSide(page, 2).click();
  await expectTime(page, 'End', '2027-01-14T21:10');
  await expect(main(page)).toContainText('ends 9:10 PM');
  await saveGives(page, [sd('left', z('02:00'), z('02:10'))]);
});

test('F-07.46 a tap while a box still holds unread text is not lost when its message appears', async ({ page, context, baseURL }) => {
  await sidesOpen(page, context, baseURL, feedA());
  await fromBox(page, 2).fill('7:75'); // not applied yet: the message appears above side 3 when the box is left
  await page.waitForTimeout(400);
  await chip(page, 3, 'Right').click();
  await expect(shown(page, UNREADABLE)).toBeVisible();
  await expect(chip(page, 3, 'Right')).toHaveAttribute('aria-pressed', 'true');
});
