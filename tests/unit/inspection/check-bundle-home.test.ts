// P-01, P-09, N-04: the two bundle checks. The home build's check is `node scripts/check-bundle.mjs <dir> --home`: the
// page may fetch, and the limit is 200 kB (PO decisions 395 and 411). Without the flag: the same 200 kB (decision 437), no fetch in the page.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const script = resolve(__dirname, '../../../scripts/check-bundle.mjs');
const read = (path: string) => readFileSync(resolve(__dirname, '../../..', path), 'utf8');

function run(app: string, ...flags: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'bt-bundle-'));
  try {
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<html></html>');
    writeFileSync(join(dir, 'assets', 'app.js'), app);
    return spawnSync(process.execPath, [script, dir, ...flags], { encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
// base64 of random bytes: the gzip size is close to the number of bytes asked for.
const blob = (bytes: number) => randomBytes(bytes).toString('base64');

describe('N-04 the home build has a limit of 200 kB', () => {
  test('N-04 195 kB passes and over 200 kB fails as the Pages build too', () => {
    expect(run(blob(195_000)).status).toBe(0);
    const r = run(blob(202_000));
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/200 kB/);
  });
  test('N-04 195 kB passes as the home build', () => {
    expect(run(blob(195_000), '--home').status).toBe(0);
  });
  test('N-04 over 200 kB fails as the home build', () => {
    const r = run(blob(202_000), '--home');
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/200 kB/);
  });
});

describe('P-09 the home bundle check', () => {
  test('P-09 D-02 the page may fetch in the home build only', () => {
    expect(run("fetch('api/sync')", '--home').status).toBe(0);
    expect(run("fetch('api/sync')").status).toBe(1);
  });
  test('P-09 P-01 an outside address still fails the home build', () => {
    const r = run("fetch('https://api.example.com/x')", '--home');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('example.com');
  });
});

describe('P-01 both bundle checks run', () => {
  test('P-01 package.json has one script per build', () => {
    const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;
    expect(scripts['check:bundle']).toBe('node scripts/check-bundle.mjs dist');
    expect(scripts['check:bundle:home']).toContain('check-bundle.mjs dist-home --home');
  });
  test('P-01 CI checks the home bundle and runs the browser tests against the home server', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toContain('npm run check:bundle:home');
    expect(ci).toContain('npm run test:home');
  });
});
