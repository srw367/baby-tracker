// Source inspection: the app never hard-deletes data (D-05.4) and never talks to
// the network in Phase 1 (P-09). Scans every file under src/ for forbidden calls.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = join(__dirname, '..', '..', '..', 'src');

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

const files = listFiles(SRC);
const contents = files.map((f) => ({ file: f.slice(SRC.length + 1).split(sep).join('/'), text: readFileSync(f, 'utf8') }));

const offenders = (needle: string | RegExp) =>
  contents
    .filter(({ text }) => (typeof needle === 'string' ? text.includes(needle) : needle.test(text)))
    .map((c) => c.file);

describe('source scan sanity', () => {
  test('D-05.4 / P-09 the scan finds source files under src/', () => {
    expect(files.length).toBeGreaterThan(5);
  });
});

describe('N-07 / ADR 0010 the domain layer is storage-free', () => {
  test("N-07 ADR 0010 no file under src/domain imports 'dexie'", () => {
    const domain = contents.filter((c) => c.file.startsWith('domain/'));
    expect(domain.length).toBeGreaterThan(0);
    const importsDexie = /(from|import|require\()\s*\(?\s*['"]dexie['"]/;
    expect(domain.filter((c) => importsDexie.test(c.text)).map((c) => c.file)).toEqual([]);
  });
});

// Decision 60: the hard-delete ban covers the data layer (src/db, src/repo) only.
const HARD_DELETE = /\.\s*(delete|bulkDelete|clear)\s*\(/;
const inDataLayer = (file: string) => /^(db|repo)\//.test(file);
const DB_DESTROY = /(indexedDB\s*\.\s*deleteDatabase|Dexie\s*\.\s*delete)\b/;
const BRACKET_DELETE = /\[\s*['"`]delete['"`]\s*\]/;

describe('D-05.4 no hard-delete calls in the data layer (src/db, src/repo)', () => {
  test('D-05.4 the data layer has files to scan', () => {
    expect(contents.filter((c) => inDataLayer(c.file)).length).toBeGreaterThan(0);
  });

  test('D-05.4 no real file under src/db or src/repo matches the whitespace-tolerant HARD_DELETE regex', () => {
    const bad = contents.filter((c) => inDataLayer(c.file) && HARD_DELETE.test(c.text)).map((c) => c.file);
    expect(bad).toEqual([]);
  });

  test.each([
    ['delete', /\.\s*delete\s*\(/],
    ['clear', /\.\s*clear\s*\(/],
    ['bulkDelete', /\.\s*bulkDelete\s*\(/],
  ])('D-05.4 no file under src/db or src/repo calls .%s( (whitespace tolerant)', (_n, re) => {
    const bad = contents.filter((c) => inDataLayer(c.file) && re.test(c.text)).map((c) => c.file);
    expect(bad).toEqual([]);
  });

  test('D-05.4 the narrowed rule flags a synthetic table.delete(id) in a src/repo-like fixture', () => {
    expect(HARD_DELETE.test('await db.entries.delete(id);')).toBe(true);
    expect(HARD_DELETE.test('table.delete(id)')).toBe(true);
  });

  test('D-05.4 the narrowed rule flags a synthetic bulkDelete and clear', () => {
    expect(HARD_DELETE.test('await db.entries.bulkDelete(ids);')).toBe(true);
    expect(HARD_DELETE.test('await db.entries.clear();')).toBe(true);
  });

  test('D-05.4 the narrowed rule does not flag soft deletes', () => {
    expect(HARD_DELETE.test('await db.entries.update(id, { deleted: 1 });')).toBe(false);
  });

  test('D-05.4 the data-layer path filter covers db/ and repo/ but not sw/', () => {
    expect(inDataLayer('repo/entries.ts')).toBe(true);
    expect(inDataLayer('db/open.ts')).toBe(true);
    expect(inDataLayer('sw/worker.ts')).toBe(false);
  });

  test('D-05.4 no indexedDB.deleteDatabase or Dexie.delete anywhere in src/', () => {
    expect(contents.filter((c) => DB_DESTROY.test(c.text)).map((c) => c.file)).toEqual([]);
    expect(DB_DESTROY.test('indexedDB.deleteDatabase("x")')).toBe(true);
    expect(DB_DESTROY.test('Dexie.delete("x")')).toBe(true);
  });

  test('D-05.4 (decision 60) caches.delete( is allowed in src/sw/worker.ts (cache cleanup, not user data)', () => {
    const sw = contents.find((c) => c.file === 'sw/worker.ts');
    expect(sw).toBeDefined();
    expect(inDataLayer('sw/worker.ts')).toBe(false);
    expect(sw!.text).toMatch(/caches\.delete\(/);
  });

  test("D-05.4 (decision 60) no bracket-notation ['delete'] anywhere in src/ (it would dodge the scan)", () => {
    expect(contents.filter((c) => BRACKET_DELETE.test(c.text)).map((c) => c.file)).toEqual([]);
    expect(BRACKET_DELETE.test("caches['delete'](name)")).toBe(true);
  });
});

describe('P-09 no network access in src/', () => {
  test.each(['XMLHttpRequest', 'WebSocket', 'sendBeacon', 'EventSource'])(
    'P-09 no file under src/ contains %s',
    (needle) => {
      expect(offenders(needle)).toEqual([]);
    },
  );

  // Phase 2 (sync-and-server.md section 1): the page has one fetch, src/sync/http.ts, and only the home build takes it
  // along (tests/unit/build/home-build.test.ts).
  const PAGE_FETCH = 'sync/http.ts';

  test('P-09 (decision 57) fetch( appears only in src/sw/worker.ts and src/sync/http.ts', () => {
    expect(offenders('fetch(').filter((f) => f !== 'sw/worker.ts' && f !== PAGE_FETCH)).toEqual([]);
  });

  test('P-09 (decision 57) src/sw/worker.ts exists and is the one file of the worker that fetches (same-origin fallback)', () => {
    expect(offenders('fetch(').filter((f) => f !== PAGE_FETCH)).toEqual(['sw/worker.ts']);
  });

  test('P-09 D-02 src/sync/http.ts is where the page fetches', () => {
    expect(offenders('fetch(')).toContain(PAGE_FETCH);
  });

  test('D-07 src/sync/ reaches storage only through src/repo/sync.ts: it imports no Dexie and no db module', () => {
    const sync = contents.filter((c) => c.file.startsWith('sync/'));
    expect(sync.length).toBeGreaterThan(0);
    expect(sync.filter((c) => /from\s+['"](dexie|[./]*\/db\/)/.test(c.text)).map((c) => c.file)).toEqual([]);
  });

  test.each(['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function'])(
    'P-09.S2 no file under src/ contains %s',
    (needle) => {
      expect(offenders(needle)).toEqual([]);
    },
  );

  test('P-09.S3 dexie (and dexie/ subpaths) is imported only from db/, repo/ and ui/live.ts', () => {
    const re = /(?:from|import|require\()\s*\(?\s*['"]dexie(?:\/[^'"]*)?['"]/;
    const bad = contents.filter((c) => re.test(c.text)).map((c) => c.file).filter((f) => !/^(db\/|repo\/|ui\/live\.ts$)/.test(f));
    expect(bad).toEqual([]);
  });

  // Decision 430: createElementNS needs the SVG namespace. It is a name, never fetched. Only this whole string, as a
  // literal of its own, and only in the one file that draws SVG.
  const SVG_FILE = 'ui/charts/svg.ts';
  const SVG_NAMESPACE = /(['"`])http:\/\/www\.w3\.org\/2000\/svg\1/g;
  const hasUrl = (file: string, text: string) => /https?:\/\//.test(file === SVG_FILE ? text.replace(SVG_NAMESPACE, '') : text);

  test('P-09 no file under src/ contains an http:// or https:// URL', () => {
    expect(contents.filter((c) => hasUrl(c.file, c.text)).map((c) => c.file)).toEqual([]);
  });

  test('P-09 decision 430 the URL scan allows the SVG namespace in ui/charts/svg.ts and still catches everything else', () => {
    const ns = "createElementNS('http://www.w3.org/2000/svg', tag)";
    expect(hasUrl(SVG_FILE, ns)).toBe(false);
    for (const file of ['ui/charts/bars.ts', 'ui/dom.ts', 'sw/worker.ts', 'charts/svg.ts']) expect(hasUrl(file, ns), file).toBe(true);
    for (const text of [
      "'http://example.com/a.js'",
      `${ns}; load('https://example.com')`,
      "'http://www.w3.org/1999/xlink'",
      "'http://www.w3.org/2000/svg/more'",
      "'http://www.w3.org/2000/svg.example.com'",
      "'http://www.w3.org/2000/svg?q=1'",
      "'https://www.w3.org/2000/svg'",
    ]) {
      expect(hasUrl(SVG_FILE, text), text).toBe(true);
    }
  });
});

// #85 (design export-import 7.1, ADR 0055): the user agent is read in one place, the export panel, and passed on from there.
describe('P-09.S24 navigator.userAgent is read only by the export panel', () => {
  // navigator.userAgent, navigator?.userAgent, navigator['userAgent'], any other `.userAgent`, or destructuring from navigator.
  const READS = /\.\s*userAgent\b|\[\s*['"`]userAgent['"`]\s*\]|\{[^{}]*\buserAgent\b[^{}]*\}\s*=\s*(?:globalThis\.|window\.)?navigator\b/;

  test('P-09.S24 in src/ only ui/components/export-panel.ts reads userAgent', () => {
    expect(offenders(READS)).toEqual(['ui/components/export-panel.ts']);
  });

  test('P-09.S24 the scan itself catches each way of reading it, and not a parameter of that name', () => {
    for (const s of ['navigator.userAgent', 'navigator?.userAgent', "navigator['userAgent']", 'const { userAgent } = navigator;', 'globalThis.navigator.userAgent']) {
      expect(READS.test(s), s).toBe(true);
    }
    expect(READS.test('const sharePlatform = (userAgent: string) => /iPhone/.test(userAgent);')).toBe(false);
  });
});
