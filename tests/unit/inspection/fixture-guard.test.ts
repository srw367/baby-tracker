// #12 (docs/design/export-import.md 14 task 6, 13 P-09.S23): the public repo must never hold a real export.
// CI fails if .gitignore re-allows everything under tests/fixtures, if an export-shaped file is committed under tests/,
// or if a fixture export holds an id that is not obviously synthetic. Real exports hold real device ids and entries.
//
// Synthetic ids (the design's patterns): one repeated hex character apart from the version and variant digits
// (aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa), or the counter form 0000000N-0000-4000-8000-00000000000N.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, test } from 'vitest';

const ROOT = join(__dirname, '..', '..', '..');
const TESTS = join(ROOT, 'tests');
const listFiles = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? listFiles(join(dir, n)) : [join(dir, n)])) : [];

const UUID_ANY = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g;
const REPEATED = /^([0-9a-f])\1{7}-\1{4}-4\1{3}-[89ab]\1{3}-\1{12}$/;
const COUNTER = /^[0-9]{8}-0000-4000-8000-[0-9]{12}$/;
const isSyntheticId = (id: string): boolean => REPEATED.test(id) || COUNTER.test(id);
const nonSyntheticIds = (text: string): string[] => (text.match(UUID_ANY) ?? []).filter((id) => !isSyntheticId(id));

/** Names an export or a spreadsheet copy would have (the app's export file names, and any CSV). */
const EXPORT_NAME = /^baby-tracker-.*\.json$|\.csv$/i;
/** Files allowed to look like an export. None today; add a path (relative to tests/) here only for a synthetic fixture. */
const NAME_EXCEPTIONS: string[] = [];

describe('P-09.S23 .gitignore keeps real exports out of the repository', () => {
  const lines = readFileSync(join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/).map((l) => l.trim());

  test('P-09.S23 there is no "!tests/fixtures/**" line (it would re-allow any file under tests/fixtures)', () => {
    expect(lines).not.toContain('!tests/fixtures/**');
    expect(lines.filter((l) => /^!tests\/fixtures\/\*/.test(l))).toEqual([]);
  });

  test('P-09.S23 every exception ("!" line) names one fixture file: no wildcard and no directory', () => {
    const exceptions = lines.filter((l) => l.startsWith('!') && /fixtures/.test(l));
    for (const e of exceptions) {
      expect(e, e).toMatch(/^!tests\/fixtures\/[A-Za-z0-9_./-]+\.[a-z]+$/);
    }
  });

  test('P-09.S23 the ignore patterns for real exports are still there: *export*.json, *.csv, baby-tracker-*.json', () => {
    for (const p of ['*export*.json', '*.csv', 'baby-tracker-*.json']) expect(lines, p).toContain(p);
  });
});

describe('P-09.S23 committed export fixtures use only synthetic ids', () => {
  const exportsDir = join(TESTS, 'fixtures', 'exports');
  const fixtures = listFiles(exportsDir).filter((f) => f.endsWith('.json'));

  test('P-09.S23 there is at least the frozen v1-sample.json', () => {
    expect(fixtures.map((f) => f.slice(exportsDir.length + 1))).toContain('v1-sample.json');
  });

  test.each(fixtures.map((f) => [f.slice(exportsDir.length + 1), f] as const))('P-09.S23 %s: every UUID is synthetic', (_name, file) => {
    const text = readFileSync(file, 'utf8');
    expect((text.match(UUID_ANY) ?? []).length).toBeGreaterThan(0);
    expect(nonSyntheticIds(text)).toEqual([]);
  });

  test('P-09.S23 the id check accepts the design\'s two patterns and rejects an ordinary random v4', () => {
    for (const ok of ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '00000001-0000-4000-8000-000000000001', '00000042-0000-4000-8000-000000000042']) {
      expect(isSyntheticId(ok), ok).toBe(true);
    }
    for (const bad of ['3f2b8c1e-5d4a-4b7e-9c10-6a2d8e4f1b37', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab', '11111111-1111-4111-8111-111111112111', '00000001-0000-4000-8000-00000000000a']) {
      expect(isSyntheticId(bad), bad).toBe(false);
    }
  });

  test('P-09.S23 the guard finds a made-up real-looking export', () => {
    const fake = '{"createdBy":"3f2b8c1e-5d4a-4b7e-9c10-6a2d8e4f1b37","id":"00000001-0000-4000-8000-000000000001"}';
    expect(nonSyntheticIds(fake)).toEqual(['3f2b8c1e-5d4a-4b7e-9c10-6a2d8e4f1b37']);
  });
});

describe('P-09.S23 no file under tests/ is named like an export', () => {
  const files = listFiles(TESTS).map((f) => f.slice(TESTS.length + 1).split(sep).join('/'));

  test('P-09.S23 the scan finds the test files', () => {
    expect(files.length).toBeGreaterThan(40);
  });

  test('P-09.S23 no baby-tracker-*.json and no *.csv under tests/ (except the listed exceptions, none today)', () => {
    const bad = files.filter((f) => EXPORT_NAME.test(f.split('/').pop()!) && !NAME_EXCEPTIONS.includes(f));
    expect(bad).toEqual([]);
  });

  test('P-09.S23 the name check flags the app\'s export names and any csv', () => {
    for (const n of ['baby-tracker-2026-12-10-0930.json', 'baby-tracker-x.json', 'data.csv', 'EXPORT.CSV']) expect(EXPORT_NAME.test(n), n).toBe(true);
    for (const n of ['v1-sample.json', 'export-builders.ts', 'csv-parse.ts', 'baby-tracker.test.ts']) expect(EXPORT_NAME.test(n), n).toBe(false);
  });
});
