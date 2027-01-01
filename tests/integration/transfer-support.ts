// Shared helpers for the #12 Playwright specs (export.spec.ts, import.spec.ts). Not a spec file.
// Synthetic data only (public repo): ids are the design's aaaaaaaa-... / 0000000N-... pattern; names are generic.
//
// SELECTOR ASSUMPTIONS (the design, docs/design/export-import.md 8, gives the wording and the roles, not the markup):
//  - Settings (#/settings) has a "Data" section (<h2>Data</h2>) with three buttons named "Export backup (JSON)",
//    "Export spreadsheet (CSV)" and "Import a backup..." (a button or a link), a "Last exported: ..." line or "Not exported yet".
//  - The export panel shows the file name, size, counts, then buttons "Save file" and "Cancel"; states "Preparing the file...",
//    "Saved. ...", "Not saved.", "Couldn't make the file. Nothing was saved.", "Couldn't open the share sheet (<code>).".
//  - #/settings/import has an <input type="file"> (shown through a "Choose file" control), then the states of 8.2: a summary
//    <table>, buttons "Import ..." / "Cancel" / "Export this phone first" / "Done" / "Delete and import" / "Back" /
//    "Choose another file" / "Check again", a deletion block with role "alert", and the app texts of 8.2.
//  - A problem row is an <li> in <main> that starts with "Entry N", "Place N" or "Setting N"; each variable part is in a <bdi>.
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { T, getAll, main } from './support';

export * from './support';

export const DEVICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const SENTINEL = 'ZZSENTINEL';
export const IMG = '<img src=x onerror=alert(1)>';
export const DAY = 24 * 60 * 60_000;

/** App texts of design 8.2 (reason table) and 8.1/8.2 states. */
export const TXT = {
  cantImport: "This file can't be imported.",
  nothingChanged: 'Nothing was changed.',
  empty: 'The file is empty.',
  tooBig: "The file is larger than 25 MB. This app can't import it.",
  notBackup: "This isn't a backup file from this app.",
  newer: 'This file was made by a newer version of the app. Update the app (close and reopen it), then try again.',
  damaged: "Some records in the file can't be read.",
  future: 'Some times in the file are too far in the future.',
  running: 'A timer is running. Stop it on this phone, then check the file again.',
  already: 'Everything in this file is already on this phone.',
  cantUndo: "This can't be undone.",
  notSaved: 'Not saved.',
  makeFailed: "Couldn't make the file. Nothing was saved.",
  shareFailed: "Couldn't open the share sheet.",
  checkHint: 'Check the file with Import a backup.',
  futureEntries: "Some entries have times in the future. Check the phone's date and time.",
  deletedOnlyInJson: 'Deleted entries are only in the JSON backup.',
} as const;

export const STORES = ['entries', 'places', 'sharedSettings', 'deviceMeta'] as const;
export type Dump = Record<(typeof STORES)[number], Record<string, unknown>[]>;

/** All four stores through the raw IndexedDB API, each sorted by primary key. */
export async function dumpAll(page: Page): Promise<Dump> {
  const out = {} as Dump;
  for (const s of STORES) {
    const rows = await getAll<Record<string, unknown>>(page, s);
    out[s] = rows.sort((a, b) => String(a.id ?? a.key).localeCompare(String(b.id ?? b.key)));
  }
  return out;
}
export const withoutLocal = (rows: Record<string, unknown>[]) =>
  rows.map((r) => {
    const { dirty: _d, localSeq: _l, ...rest } = r;
    return rest;
  });
export async function deviceId(page: Page): Promise<string> {
  const rows = await getAll<{ key: string; value: string }>(page, 'deviceMeta');
  return rows.find((r) => r.key === 'deviceId')!.value;
}
export async function lastExportAt(page: Page): Promise<number | undefined> {
  const rows = await getAll<{ key: string; value: number }>(page, 'deviceMeta');
  return rows.find((r) => r.key === 'lastExportAt')?.value;
}

// ---------------------------------------------------------------- the share sheet and downloads

export type ShareMode = 'share' | 'abort' | 'fail' | 'cannot' | 'none';
/**
 * Before any page script runs: stub navigator.share / canShare. 'share' captures the File and resolves; 'abort' captures it
 * and rejects with AbortError (the parent closed the sheet); 'fail' captures it and rejects with NotAllowedError; 'cannot'
 * has canShare answer false (share would still capture, so "not called" can be checked); 'none' removes both, so sharing
 * is unavailable. Captured files are in window.__shared as { name, type, text }.
 */
export async function installShareStub(page: Page, mode: ShareMode) {
  await page.addInitScript((m) => {
    const w = window as unknown as { __shared: { name: string; type: string; text: string }[] };
    w.__shared = [];
    if (m === 'none') {
      Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true });
      Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined, configurable: true });
      return;
    }
    Object.defineProperty(navigator, 'canShare', { value: () => m !== 'cannot', configurable: true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: { files?: File[] }) => {
        for (const f of data.files ?? []) w.__shared.push({ name: f.name, type: f.type, text: new TextDecoder("utf-8", { ignoreBOM: true }).decode(await f.arrayBuffer()) }); // keep a leading BOM (File.text() strips it)
        if (m === 'abort') throw new DOMException('closed', 'AbortError');
        if (m === 'fail') throw new DOMException('no', 'NotAllowedError');
      },
    });
  }, mode);
}
export const sharedFiles = (page: Page) =>
  page.evaluate(() => (window as unknown as { __shared: { name: string; type: string; text: string }[] }).__shared);

/** Makes the export's JSON.stringify of an export envelope return truncated text (a serialising bug) for D-09.13. */
export async function corruptExportStringify(page: Page) {
  await page.addInitScript(() => {
    const real = JSON.stringify;
    JSON.stringify = ((value: unknown, ...rest: unknown[]) => {
      const text = (real as (...a: unknown[]) => string)(value, ...rest);
      return (value as { format?: unknown } | null)?.format === 'baby-tracker-export' ? text.slice(0, Math.floor(text.length / 2)) : text;
    }) as typeof JSON.stringify;
  });
}

/** Records every CSP violation in window.__csp (directive names). */
export async function recordCsp(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { __csp: string[] }).__csp.push(e.violatedDirective),
    );
  });
}
export const cspViolations = (page: Page) => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);

export function watchPage(page: Page) {
  const messages: string[] = [];
  const errors: string[] = [];
  const dialogs: string[] = [];
  let beenOffline = false;
  page.on('console', (m) => messages.push(m.text()));
  page.on('pageerror', (e) => {
    const text = String(e.message ?? e);
    // WebKit reports a service worker script load that failed or was cut off as a page error, although the app catches the
    // rejected update() and register() (src/sw/client.ts check, src/ui/boot.ts; #331). Playwright splits the text at the
    // URL's first colon, hence the slice. Only this message, and only once the test has gone offline.
    if (beenOffline && text === `${new URL('/baby-tracker/sw.js', page.url()).href.slice('http:/'.length)} due to access control checks.`) return;
    errors.push(text);
  });
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  /** Use instead of context.setOffline(true). */
  const goOffline = () => {
    beenOffline = true;
    return page.context().setOffline(true);
  };
  return { messages, errors, dialogs, goOffline };
}

// ---------------------------------------------------------------- files to pick

export const asFile = (content: string | object, name = 'backup.json', mimeType = 'application/json') => ({
  name,
  mimeType,
  buffer: Buffer.from(typeof content === 'string' ? content : JSON.stringify(content)),
});
/** An export envelope (compact JSON object). Records are passed in canonical field order by the caller. */
export function envelope(over: Record<string, unknown> = {}) {
  return {
    format: 'baby-tracker-export',
    schemaVersion: SCHEMA_VERSION, // Records copied from the app may use the current version.
    exportedAt: T,
    exportedBy: DEVICE,
    appVersion: '0.4.0',
    entries: [],
    places: [],
    sharedSettings: [],
    ...over,
  };
}
export const homePlace = (over: Record<string, unknown> = {}) => ({
  id: 'home',
  name: 'Home',
  schemaVersion: 1,
  createdBy: DEVICE,
  createdAt: Date.UTC(2027, 0, 1),
  updatedAt: Date.UTC(2027, 0, 1),
  rev: null,
  deleted: 0,
  ...over,
});
export const zoneSetting = (zone: string, over: Record<string, unknown> = {}) => ({
  key: 'homeZone',
  value: zone,
  schemaVersion: 1,
  updatedAt: Date.UTC(2027, 0, 1),
  rev: null,
  ...over,
});
/** A valid diaper in file form (no dirty or localSeq), wet, at `start`. */
export const fileDiaper = (id: string, start: number, over: Record<string, unknown> = {}) => ({
  id,
  kind: 'diaper',
  schemaVersion: 1,
  createdBy: DEVICE,
  createdAt: start,
  updatedAt: start,
  rev: null,
  deleted: 0,
  start,
  startZone: 'America/New_York',
  end: null,
  endZone: null,
  running: 0,
  location: { placeId: 'home', name: 'Home' },
  comment: '',
  details: { type: 'wet' },
  ...over,
});
export const fileRunningSleep = (id: string, start: number, over: Record<string, unknown> = {}) => ({
  ...fileDiaper(id, start),
  kind: 'sleep',
  running: 1,
  details: { type: 'night', rating: null, settleMinutes: null },
  ...over,
});

/** The stored entry as it would appear in a file (no dirty/localSeq), changed by `over`. */
export async function fileCopyOf(page: Page, id: string, over: Record<string, unknown> = {}) {
  const rows = await getAll<Record<string, unknown>>(page, 'entries');
  const { dirty: _d, localSeq: _l, ...rest } = rows.find((r) => r.id === id)!;
  return { ...rest, ...over };
}

export const deepArrayText = (n: number) => '['.repeat(n) + ']'.repeat(n);

// ---------------------------------------------------------------- locators

export const fileInput = (page: Page) => page.locator('input[type="file"]');
export async function pickFile(page: Page, file: ReturnType<typeof asFile>) {
  await fileInput(page).setInputFiles(file);
}
export const importButton = (page: Page) => main(page).getByRole('button', { name: /^Import \d/ });
export const exportJsonButton = (page: Page) => main(page).getByRole('button', { name: 'Export backup (JSON)' });
export const exportCsvButton = (page: Page) => main(page).getByRole('button', { name: 'Export spreadsheet (CSV)' });
export const importLink = (page: Page) =>
  main(page).getByRole('button', { name: /^Import a backup/ }).or(main(page).getByRole('link', { name: /^Import a backup/ }));
export const saveFileButton = (page: Page) => main(page).getByRole('button', { name: 'Save file' });
export const cancelButton = (page: Page) => main(page).getByRole('button', { name: 'Cancel', exact: true });
export const deletionBlock = (page: Page) => page.getByRole('alert').filter({ hasText: /will be deleted/i });
export const summaryRow = (page: Page, label: string) => main(page).getByRole('row').filter({ hasText: new RegExp(`^\\s*${label}\\b`) });
export const problemRows = (page: Page) => main(page).locator('li').filter({ hasText: /^\s*(Entry|Place|Setting) \d+/ });

export async function openImport(page: Page, baseURL: string | undefined) {
  await page.goto((baseURL ?? '/') + '#/settings/import');
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(fileInput(page)).toBeAttached();
}

/** A 60 px touch target (N-01.x): width and height at least 60 CSS px. */
export async function expectTouchTarget(loc: Locator, label: string) {
  await expect(loc.first(), `${label} visible`).toBeVisible();
  const box = await loc.first().boundingBox();
  expect(box, `${label} box`).not.toBeNull();
  expect(box!.height, `${label} height`).toBeGreaterThanOrEqual(60);
  expect(box!.width, `${label} width`).toBeGreaterThanOrEqual(60);
}


// ---------------------------------------------------------------- is the export panel in view (#111)

export const SCREENS = [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
] as const;

/** Top and bottom, in viewport px, of the file name, the panel and `last`, and the top of the fixed nav. One read. */
export const panelRects = (page: Page) =>
  page.evaluate(() => {
    const rect = (s: string) => document.querySelector(s)?.getBoundingClientRect();
    const panel = rect('.export-panel')!;
    const first = document.querySelector('.export-panel > :first-child')!.getBoundingClientRect();
    const last = document.querySelector('.export-panel > :last-child')!.getBoundingClientRect();
    return { panelTop: panel.top, panelBottom: panel.bottom, firstTop: first.top, lastBottom: last.bottom, navTop: rect('nav.nav')!.top };
  });

/**
 * The panel's first line and its last row (the buttons) are on screen above the nav; with `whole`, all of it is.
 * Polls, so it can follow the panel's state change.
 */
export async function expectPanelInView(page: Page, whole: boolean) {
  await expect
    .poll(async () => {
      const r = await panelRects(page);
      const hidden: string[] = [];
      if (r.firstTop < 0) hidden.push(`first line above the screen (${r.firstTop})`);
      if (r.lastBottom > r.navTop + 0.5) hidden.push(`buttons behind the nav (${r.lastBottom} > ${r.navTop})`);
      if (whole && (r.panelTop < 0 || r.panelBottom > r.navTop + 0.5)) hidden.push(`panel ${r.panelTop}..${r.panelBottom}, nav ${r.navTop}`);
      return hidden;
    })
    .toEqual([]);
}
