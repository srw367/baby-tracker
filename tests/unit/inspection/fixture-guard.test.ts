// #12 (docs/design/export-import.md 14 task 6, 13 P-09.S23): the public repo must never hold a real export.
// CI fails if .gitignore re-allows everything under tests/fixtures, if an export-shaped file is tracked anywhere in the
// repository (git ls-files, #85), or if a fixture export holds an id that is not obviously synthetic. Real exports hold real device ids and entries.
//
// Synthetic ids (the design's patterns): one repeated hex character apart from the version and variant digits
// (aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa), or the counter form 0000000N-0000-4000-8000-00000000000N.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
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

/**
 * Names an export or a spreadsheet copy would have: the app's export file names, renamed copies of them ("Copy of ...",
 * " (1)", ".json.txt", ".txt.zip", no ending), and any CSV.
 */
const EXPORT_NAME = /baby-tracker-[0-9]|^baby-tracker-.*\.(json|txt)$|\.csv$/i;
/** Files allowed to look like an export; add a path (from the repository root) here only for synthetic data. */
const NAME_EXCEPTIONS: string[] = [
  'tools/paper_logs/sample.csv', // made-up example table of the paper log script (#246)
];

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

  test('P-09.S23 the ignore patterns for real exports are still there: *export*.json, *.csv, baby-tracker-*.json and .txt, *baby-tracker-[0-9]*', () => {
    for (const p of ['*export*.json', '*.csv', 'baby-tracker-*.json', 'baby-tracker-*.txt', '*baby-tracker-[0-9]*']) expect(lines, p).toContain(p);
  });
});

describe('P-09.S23 committed export fixtures use only synthetic ids', () => {
  const exportsDir = join(TESTS, 'fixtures', 'exports');
  const fixtures = listFiles(exportsDir); // every file, whatever its ending (#85)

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

/** The names design 14.1 / P-09.S23 lists: the .txt backup and the ways it gets renamed, plain and after "Copy of ". */
const STEM = 'baby-tracker-2026-12-10-0930';
const BACKUP_NAMES = ['.txt', ' (1).txt', '.json.txt', '.txt.zip', ''].flatMap((end) => [`${STEM}${end}`, `Copy of ${STEM}${end}`]);

describe('P-09.S23 no tracked file is named like an export', () => {
  // All tracked files, not only tests/. Works in CI: actions/checkout gives a git work tree.
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);

  test('P-09.S23 the scan finds the tracked files, inside tests/ and outside it', () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files).toContain('package.json');
    expect(files).toContain('tests/fixtures/exports/v1-sample.json');
  });

  test('P-09.S23 no tracked file is named like an export (except the listed exceptions)', () => {
    const bad = files.filter((f) => EXPORT_NAME.test(f.split('/').pop()!) && !NAME_EXCEPTIONS.includes(f));
    expect(bad).toEqual([]);
  });

  test('P-09.S23 the name check flags the backup as .txt and every renamed copy of it', () => {
    expect(BACKUP_NAMES).toHaveLength(10);
    for (const n of BACKUP_NAMES) expect(EXPORT_NAME.test(n), n).toBe(true);
  });

  test('P-09.S23 the name check flags the app\'s export names and any csv, and not ordinary files', () => {
    for (const n of [`${STEM}.json`, 'baby-tracker-x.json', 'baby-tracker-x.txt', 'data.csv', 'EXPORT.CSV']) expect(EXPORT_NAME.test(n), n).toBe(true);
    for (const n of ['v1-sample.json', 'export-builders.ts', 'csv-parse.ts', 'baby-tracker.test.ts', 'notes.txt']) expect(EXPORT_NAME.test(n), n).toBe(false);
  });

  test('P-09.S23 git itself ignores each of those names, at the root and under tests/fixtures', () => {
    const paths = BACKUP_NAMES.flatMap((n) => [n, `tests/fixtures/exports/${n}`]);
    // --no-index: answer from the ignore rules alone. Exit status 1 (nothing ignored) is an answer, not an error.
    const run = spawnSync('git', ['check-ignore', '--no-index', '-z', '--stdin'], { cwd: ROOT, encoding: 'utf8', input: paths.join('\0') });
    expect([0, 1]).toContain(run.status);
    const ignored = run.stdout.split('\0').filter(Boolean);
    expect(paths.filter((p) => !ignored.includes(p))).toEqual([]);
  });
});
