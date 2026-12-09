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

describe('D-05.4 no hard-delete calls in src/', () => {
  test.each(['.delete(', '.clear(', '.bulkDelete('])('D-05.4 no file under src/ contains %s', (needle) => {
    expect(offenders(needle)).toEqual([]);
  });
});

describe('P-09 no network access in src/', () => {
  test.each(['XMLHttpRequest', 'WebSocket', 'sendBeacon', 'EventSource'])(
    'P-09 no file under src/ contains %s',
    (needle) => {
      expect(offenders(needle)).toEqual([]);
    },
  );

  test('P-09 (decision 57) fetch( appears only in src/sw/worker.ts', () => {
    expect(offenders('fetch(').filter((f) => f !== 'sw/worker.ts')).toEqual([]);
  });

  test('P-09 (decision 57) src/sw/worker.ts exists and is the one file that fetches (same-origin fallback)', () => {
    expect(offenders('fetch(')).toEqual(['sw/worker.ts']);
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

  test('P-09 no file under src/ contains an http:// or https:// URL', () => {
    expect(offenders(/https?:\/\//)).toEqual([]);
  });
});
