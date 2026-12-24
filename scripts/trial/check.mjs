// Rehearses the trial in WebKit (iPhone) and Chromium (Android): old app, made-up data, switch, update, check.
//   node scripts/trial/build.mjs && node scripts/trial/check.mjs [--port 4188] [--size 15700]
// Starts its own server and stops it again.
import { spawn, execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium, devices, webkit } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const option = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const port = Number(option('--port', 4188));
const sizes = option('--size', '300,5000,15700').split(',').map(Number);
const origin = `http://127.0.0.1:${port}`;
const url = `${origin}/baby-tracker-test/`;
const serve = join(here, 'serve.mjs');
const switchTo = (name) => execFileSync(process.execPath, [serve, '--switch', name], { stdio: 'ignore' });
const number = (n) => n.toLocaleString('en-US');

const ready = (page) => page.locator('#app[data-state="ready"]').waitFor({ timeout: 180_000 });
const panel = (page) => page.getByRole('dialog', { name: 'Test tools' });

async function panelText(page) {
  if (!(await panel(page).isVisible())) await page.getByRole('button', { name: 'Test tools' }).click();
  await panel(page).getByText(/made-up records are there|MISSING|No records/).waitFor({ timeout: 120_000 });
  return panel(page).innerText();
}
const closePanel = (page) => panel(page).getByRole('button', { name: 'Close' }).click();

async function fill(page, size, verb = 'Fill with') {
  await page.getByRole('button', { name: 'Test tools' }).click();
  await panel(page).getByRole('button', { name: `${verb} ${number(size)} records` }).click();
  await page.evaluate(() => (window.beforeFill = true));
  await panel(page).getByRole('button', { name: 'Yes, replace the made-up data' }).click();
  // The app reloads to fill and again when it is done: wait for the app that follows, not the page being left.
  await page.waitForFunction(() => !window.beforeFill && ['ready', 'upgrading'].includes(document.getElementById('app')?.dataset.state), undefined, { timeout: 300_000 });
}

/** What a parent does after a switch: open the app, wait for "New version ready", tap Reload. */
async function update(page) {
  await page.reload();
  await ready(page);
  await page.locator('.banner').getByRole('button', { name: 'Reload' }).click({ timeout: 60_000 });
}

async function updated(page, name, size) {
  await panel(page).waitFor({ timeout: 180_000 }); // opens by itself after an update
  const text = await panelText(page);
  assert.match(text, new RegExp(`${name} version`));
  assert.match(text, new RegExp(`All ${number(size)} made-up records are there`), text);
  assert.match(text, /All are in the same, current format/, text);
  const seconds = Number(/update took ([\d.]+) seconds/.exec(text)?.[1]);
  const gap = Number(/without the count moving was ([\d.]+) seconds/.exec(text)?.[1]);
  assert.ok(seconds >= 0 && gap >= 0, text);
  await closePanel(page);
  return { seconds, gap };
}

async function rehearse(page, context, browserName, size) {
  await ready(page);
  await page.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => r?.active?.state === 'activated'));
  await fill(page, size);
  let text = await panelText(page);
  assert.match(text, /OLD version/);
  assert.match(text, new RegExp(`All ${number(size)} made-up records are there`), text);
  await closePanel(page);
  await page.getByRole('button', { name: /^Stop/ }).first().waitFor(); // the running timer

  // A second tab of the old app, left open with a typed comment (N-07.73 a).
  const tab = await context.newPage();
  await tab.goto(`${url}#/log/diaper`);
  await ready(tab);
  await tab.getByRole('button', { name: 'Add a comment' }).click();
  await tab.getByRole('textbox', { name: /comment/i }).fill('typed in the other tab');
  // And a third with nothing typed.
  const idle = await context.newPage();
  await idle.goto(url);
  await ready(idle);

  switchTo('new');
  await page.bringToFront();
  await update(page);
  const result = await updated(page, 'NEW', size);
  await idle.getByText(/TEST · made-up data only/).waitFor();
  await ready(idle);
  await idle.getByRole('button', { name: 'Test tools' }).click();
  await panel(idle).getByText(/NEW version/).waitFor({ timeout: 60_000 });
  await tab.getByText(/Nothing more can be saved until you reload/).waitFor({ timeout: 60_000 });
  assert.equal(await tab.getByRole('textbox', { name: /comment/i }).inputValue(), 'typed in the other tab');
  await tab.close();
  await idle.close();

  const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => `${d.name} ${d.version}`));
  assert.deepEqual(dbs, ['baby-tracker-TEST 40']);
  await page.getByRole('button', { name: /^Stop/ }).first().waitFor(); // the timer still runs

  // The backup file checks itself: it is only offered when every record can be read.
  await page.goto(`${url}#/settings`);
  await page.getByRole('button', { name: /JSON/ }).click();
  await page.locator('.export-panel .file-name').waitFor({ timeout: 120_000 });
  assert.match(await page.locator('.export-panel .file-name').innerText(), /^TEST-baby-tracker-/);
  assert.equal(await page.locator('.export-panel .warn').count(), 0, 'unreadable records');
  await page.goto(`${url}#/`);
  await ready(page);

  // The same update again without switching back (N-07.25, .26).
  await fill(page, size, 'Redo with');
  const redo = await updated(page, 'NEW', size);

  // One schema version higher (N-07.73 c).
  switchTo('newer');
  await update(page);
  const newer = await updated(page, 'NEWER', size);
  console.log(`${browserName} ${size}: update ${result.seconds} s (longest gap ${result.gap} s); redo ${redo.seconds} s (${redo.gap} s); next version ${newer.seconds} s (${newer.gap} s)`);
}

/** The reload notice on request (N-07.45), once per browser. */
async function notice(browser, device) {
  switchTo('new');
  const context = await browser.newContext(device);
  const page = await context.newPage();
  await page.goto(url);
  await ready(page);
  await page.getByRole('button', { name: 'Test tools' }).click();
  await panel(page).getByRole('button', { name: 'Show the reload notice in 15 seconds' }).click();
  await page.getByText(/Nothing more can be saved until you reload/).waitFor({ timeout: 30_000 });
  await context.close();
}

const server = spawn(process.execPath, [serve, '--port', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve);
    server.once('exit', () => reject(new Error(`the server did not start on port ${port}`)));
  });
  for (const [name, type, device] of [['WebKit iPhone 13', webkit, devices['iPhone 13']], ['Chromium Pixel 7', chromium, devices['Pixel 7']]]) {
    for (const size of sizes) {
      switchTo('old');
      const browser = await type.launch();
      try {
        const context = await browser.newContext(device);
        const outside = [];
        context.on('request', (r) => !r.url().startsWith(origin) && !r.url().startsWith('blob:') && outside.push(r.url()));
        const errors = [];
        context.on('weberror', (e) => errors.push(e.error().message));
        const page = await context.newPage();
        await page.goto(url);
        await rehearse(page, context, name, size);
        assert.deepEqual(outside, [], 'requests outside the TEST server');
        assert.deepEqual(errors, []);
        if (size === sizes[0]) await notice(browser, device);
      } finally {
        await browser.close();
      }
    }
  }
  console.log('trial check: passed');
} finally {
  switchTo('old');
  server.kill();
}
