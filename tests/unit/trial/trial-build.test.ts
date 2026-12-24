// The parents' trial build (decision 318, scripts/trial). Its parts must not reach the real app, and its made-up data must
// be data the app accepts.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error: a plain script without types
import { applyPatch, COMMON, TEST_APP_NAME, TEST_DB_NAME } from '../../../scripts/trial/patches.mjs';
import { makeTestData, SIZES, TEST_DB_NAME as SEED_DB_NAME, V3_STORES } from '../../../scripts/trial/app/seed';
import type { Result } from '../../../scripts/trial/app/trial'; // so that the typecheck covers the test tools
import { migrateRecord } from '../../../src/db/migrations';
import { validateEntry, validatePlace, validateSharedSetting } from '../../../src/domain/validate';
import { V3_STORES as FROZEN_V3 } from '../../fixtures/schema/v3';

const repo = resolve(__dirname, '../../..');
/** Strings that only a TEST build may hold: the database name, the seeding, the mark and the test tools. */
const MARKERS = [TEST_DB_NAME, TEST_APP_NAME, 'made-up', 'bt-trial', 'bt-test', 'baby-tracker-TEST', 'baby-tracker-test', 'Pretend medicine', 'Test tools'];

function filesUnder(path: string): string[] {
  return statSync(path).isDirectory() ? readdirSync(path).flatMap((name) => filesUnder(join(path, name))) : [path];
}
const found = (files: string[]) =>
  files.flatMap((file) => {
    const text = readFileSync(file, 'utf8');
    return MARKERS.filter((marker) => text.includes(marker)).map((marker) => `${file}: ${marker}`);
  });

describe('the TEST parts cannot ship by accident', () => {
  let out: string;
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), 'bt-prod-'));
    // The app build of `npm run build`, into a folder of its own.
    execFileSync(process.execPath, [join(repo, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out, '--emptyOutDir'], {
      cwd: repo,
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: 'ignore',
    });
  }, 120_000);
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it('N-07.25 the production bundle has no test database name, seeding or TEST mark', () => {
    const files = filesUnder(out);
    expect(files.some((f) => f.endsWith('.js'))).toBe(true);
    expect(found(files)).toEqual([]);
  });

  it('N-07.25 nothing the production build reads holds them (the service worker included)', () => {
    const inputs = ['src', 'public', 'index.html', 'vite.config.ts', 'vite.sw.config.ts'].flatMap((p) => filesUnder(join(repo, p)));
    expect(found(inputs)).toEqual([]);
  });

  it('N-07.25 every edit of a TEST build still matches the app exactly once', () => {
    const texts = new Map<string, string>();
    for (const [file, find, replace] of COMMON as [string, string, string][]) {
      const text = texts.get(file) ?? readFileSync(join(repo, file), 'utf8').replaceAll('\r\n', '\n');
      texts.set(file, applyPatch(text, find, replace, file));
    }
    expect(texts.get('src/db/open.ts')).toContain(`?? '${TEST_DB_NAME}'`);
    expect(SEED_DB_NAME).toBe(TEST_DB_NAME);
  });
});

describe('made-up data for the trial', () => {
  const now = Date.UTC(2027, 0, 15, 12);
  const uuid = () => crypto.randomUUID();
  const ctx = { now, mode: 'user' } as const;

  it('N-07.25 the version 3 stores are those of a real version 3 database', () => {
    expect(V3_STORES).toEqual(FROZEN_V3);
  });

  it.each(SIZES)('N-07.25 %i records: every one is valid after the upgrade', (size) => {
    const data = makeTestData(size, now, uuid);
    expect(data.entries.length + data.places.length + data.sharedSettings.length).toBe(size);
    const bad: unknown[] = [];
    const checkAll = (table: 'entries' | 'places' | 'sharedSettings', check: (record: never) => unknown[]) => {
      for (const record of data[table]) {
        expect.soft(record.schemaVersion).toBe(3);
        const issues = check(migrateRecord(record, table, 3) as never);
        if (issues.length && bad.length < 5) bad.push({ record, issues });
      }
    };
    checkAll('entries', (r) => validateEntry(r, ctx));
    checkAll('places', (r) => validatePlace(r, ctx));
    checkAll('sharedSettings', (r) => validateSharedSetting(r, ctx));
    expect(bad).toEqual([]);
  });

  it('N-07.26 has one running timer, deleted records, medicine and temperature', () => {
    const { entries } = makeTestData(300, now, uuid);
    expect(entries.filter((e) => e.running === 1)).toHaveLength(1);
    expect(entries.some((e) => e.deleted === 1)).toBe(true);
    expect(new Set(entries.map((e) => e.kind))).toEqual(new Set(['diaper', 'feed', 'sleep', 'solids', 'medicine', 'temperature']));
    const result: Pick<Result, 'starts'> = { starts: 1 };
    expect(result.starts).toBe(1);
  });
});
