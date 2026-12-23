import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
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

describe('#144 deploy only the head of main', () => {
  it('#144 publishes the commit that is the head of main', () => {
    const r = run(newer, () => listing);
    expect(r.status).toBe(0);
    expect(r.output).toBe('current=true\n');
    expect(r.summary).toContain(`Publishing ${newer}`);
    expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining('::warning::'));
  });
  it('#144 skips an older commit and says so, ending green', () => {
    const r = run(older, () => listing);
    expect(r.status).toBe(0);
    expect(r.output).toBe('current=false\n');
    expect(r.summary).toContain(`${older} is no longer the head of main (${newer})`);
    expect(console.log).toHaveBeenCalledWith(
      `::warning::Nothing published: ${older} is no longer the head of main (${newer}).`,
    );
  });
  it('#144 takes only refs/heads/main, not a longer name ending the same', () => {
    const r = run(older, () => `${older}\trefs/heads/x/refs/heads/main\n${listing}`);
    expect(r.output).toBe('current=false\n');
  });
  it('#144 reads SHA-1 ids too', () => {
    const sha1 = 'c'.repeat(40);
    expect(run(sha1, () => `${sha1}\trefs/heads/main\n`).output).toBe('current=true\n');
  });
  it.each([
    ['ls-remote fails', () => { throw new Error('offline'); }],
    ['there is no main', () => ''],
    ['the answer is not a commit id', () => 'oops\trefs/heads/main\n'],
  ])('#144 fails and publishes nothing when %s', (_name, lsRemote) => {
    const r = run(newer, lsRemote);
    expect(r.status).toBe(1);
    expect(r.output).toBe('');
    expect(r.summary).toContain('could not read the head of main');
  });
});

describe('#144 the script run as a process, against a local origin', () => {
  const script = resolve(__dirname, '../../../scripts/check-deploy-head.mjs');

  it('#144 publishes the current commit, skips an older one, fails with no origin', () => {
    // No user or system git config, and no repository inherited from the caller.
    const env: NodeJS.ProcessEnv = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' };
    delete env.GIT_DIR;
    delete env.GIT_WORK_TREE;
    writeFileSync(join(dir, 'gitconfig'), '');
    const origin = join(dir, 'origin.git');
    const work = join(dir, 'work');
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], {
        cwd: work,
        env,
        encoding: 'utf8',
      }).trim();
    execFileSync('git', ['init', '--bare', origin], { env, stdio: 'ignore' });
    execFileSync('git', ['init', work], { env, stdio: 'ignore' });
    git('symbolic-ref', 'HEAD', 'refs/heads/main');
    git('remote', 'add', 'origin', origin);
    const commit = (message: string) => {
      git('commit', '--allow-empty', '-m', message);
      return git('rev-parse', 'HEAD');
    };
    const first = commit('first');
    const second = commit('second');
    git('push', 'origin', 'main');

    let n = 0;
    const spawn = (sha: string) => {
      const output = join(dir, `output${++n}`);
      const r = spawnSync(process.execPath, [script], {
        cwd: work,
        env: { ...env, GITHUB_SHA: sha, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: join(dir, `summary${n}`) },
        encoding: 'utf8',
      });
      return { status: r.status, stdout: r.stdout, output: existsSync(output) ? readFileSync(output, 'utf8') : '' };
    };

    expect(spawn(second)).toMatchObject({ status: 0, output: 'current=true\n' });
    const skipped = spawn(first);
    expect(skipped).toMatchObject({ status: 0, output: 'current=false\n' });
    expect(skipped.stdout).toContain(`::warning::Nothing published: ${first} is no longer`);
    git('remote', 'remove', 'origin');
    expect(spawn(second)).toMatchObject({ status: 1, output: '' });
  }, 30_000);
});
