import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error untyped .mjs script
import { checkDeployHead } from '../../../scripts/check-deploy-head.mjs';

const check = checkDeployHead as (env: Record<string, string>, lsRemote: () => string) => number;
const older = 'a'.repeat(64);
const newer = 'b'.repeat(64);
const listing = `${newer}\trefs/heads/main\n`;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'bt-head-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

function run(sha: string, lsRemote: () => string) {
  const output = join(dir, 'output');
  const summary = join(dir, 'summary');
  const status = check({ GITHUB_SHA: sha, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary }, lsRemote);
  const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
  return { status, output: read(output), summary: read(summary) };
}

describe('N-07 deploy only the head of main (#144)', () => {
  it('N-07 publishes the commit that is the head of main', () => {
    const r = run(newer, () => listing);
    expect(r.status).toBe(0);
    expect(r.output).toBe('current=true\n');
    expect(r.summary).toContain(`Publishing ${newer}`);
  });
  it('N-07 skips an older commit and says so, ending green', () => {
    const r = run(older, () => listing);
    expect(r.status).toBe(0);
    expect(r.output).toBe('current=false\n');
    expect(r.summary).toContain(`${older} is no longer the head of main (${newer})`);
  });
  it('N-07 takes only refs/heads/main, not a longer name ending the same', () => {
    const r = run(older, () => `${older}\trefs/heads/x/refs/heads/main\n${listing}`);
    expect(r.output).toBe('current=false\n');
  });
  it('N-07 reads SHA-1 ids too', () => {
    const sha1 = 'c'.repeat(40);
    expect(run(sha1, () => `${sha1}\trefs/heads/main\n`).output).toBe('current=true\n');
  });
  it.each([
    ['ls-remote fails', () => { throw new Error('offline'); }],
    ['there is no main', () => ''],
    ['the answer is not a commit id', () => 'oops\trefs/heads/main\n'],
  ])('N-07 fails and publishes nothing when %s', (_name, lsRemote) => {
    const r = run(newer, lsRemote);
    expect(r.status).toBe(1);
    expect(r.output).toBe('');
    expect(r.summary).toContain('could not read the head of main');
  });
});
