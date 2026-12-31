// #20 items 1-2 / P-09: the CI workflow gives untrusted dev dependencies no write token
// and pins every action to a commit SHA. Plain text parse, no YAML dependency.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const text = readFileSync(resolve(__dirname, '../../../.github/workflows/ci.yml'), 'utf8').replace(/\r\n/g, '\n');
const lines = text.split('\n');

function block(start: RegExp, indent: number): string[] {
  const i = lines.findIndex((l) => start.test(l));
  if (i < 0) return [];
  const out: string[] = [];
  for (let j = i + 1; j < lines.length; j++) {
    const l = lines[j] ?? '';
    if (l.trim() === '') continue;
    if (l.length - l.trimStart().length <= indent) break;
    out.push(l.trim());
  }
  return out;
}

describe('P-09 CI workflow hardening (#20)', () => {
  test('P-09 top level permissions is contents: read only', () => {
    expect(block(/^permissions:\s*$/, 0)).toEqual(['contents: read']);
  });

  test('P-09 every actions/checkout step sets persist-credentials: false', () => {
    const idx = lines.map((l, i) => (/uses:\s*actions\/checkout@/.test(l) ? i : -1)).filter((i) => i >= 0);
    expect(idx.length).toBeGreaterThan(0);
    for (const i of idx) {
      // The step's `with:` block follows its uses: line, up to the next step.
      let end = i + 1;
      while (end < lines.length && !/^\s*-\s/.test(lines[end] ?? '') && (lines[end] ?? '').trim() !== '') end++;
      expect(lines.slice(i, end).join('\n')).toMatch(/persist-credentials:\s*false/);
    }
  });

  test('P-09 every uses: is pinned to a 40-character hex commit SHA', () => {
    const uses = lines.filter((l) => /^\s*(-\s*)?uses:/.test(l));
    expect(uses.length).toBeGreaterThan(0);
    for (const l of uses) expect(l).toMatch(/uses:\s*[\w.-]+\/[\w./-]+@[0-9a-f]{40}(\s|$)/);
  });

  test('P-09 #275 the only permission in the workflow is contents: read, and no job sets its own', () => {
    expect(lines.filter((l) => /\bpermissions["']?\s*:/.test(l))).toEqual(['permissions:']);
    expect(text).not.toMatch(/\b(pages|id-token)["']?\s*:\s*["']?write|write-all/);
  });
});

describe('P-01 #275 main no longer deploys to Pages', () => {
  test('P-01 #275 the jobs are test, e2e, server and sync: none deploys', () => {
    const all = lines.slice(lines.indexOf('jobs:') + 1);
    expect(all.flatMap((l) => /^  ([\w-]+):/.exec(l)?.[1] ?? [])).toEqual(['test', 'e2e', 'server', 'sync']);
    expect(text).not.toMatch(/deploy-pages|configure-pages|github-pages|gh-pages|environment:/);
  });

  test('P-01 #275 no step uploads a Pages artifact or builds the old copy', () => {
    expect(text).not.toMatch(/upload-pages-artifact|build:old|dist-old/);
  });
});

describe('#175 browser tests in parallel jobs', () => {
  const job = (name: string) => block(new RegExp(`^  ${name}:\\s*$`), 2).filter((l) => !l.startsWith('#'));
  const unit = job('test');
  const e2e = job('e2e');
  const runs = (j: string[]) => j.flatMap((l) => /^(?:- )?run: (.*)$/.exec(l)?.[1] ?? []);
  // The lines of the one step that uses the action, from its uses: line to the next step.
  const step = (j: string[], action: string) => {
    const i = j.findIndex((l) => l.includes(`uses: ${action}@`));
    if (i < 0) return [];
    const end = j.findIndex((l, k) => k > i && l.startsWith('- '));
    return j.slice(i, end < 0 ? j.length : end);
  };
  const shardRun = 'npm run test:e2e -- --shard=${{ matrix.shard }}/';
  const distCheck =
    "test -s dist/index.html && test -s dist/sw.js || { echo '::error::dist from the test job is missing or empty'; exit 1; }";

  test('#175 the shard numbers cover 1 to the total with no gap', () => {
    const list = e2e.flatMap((l) => /^shard: \[([\d, ]+)\]$/.exec(l)?.[1] ?? []);
    expect(list).toHaveLength(1);
    const shards = (list[0] ?? '').split(',').map(Number);
    const commands = runs(e2e).filter((r) => r.startsWith(shardRun));
    expect(commands).toHaveLength(1);
    const total = Number((commands[0] ?? '').slice(shardRun.length));
    expect(total).toBe(8);
    expect(shards).toEqual(Array.from({ length: total }, (_, i) => i + 1));
    // Nothing else may add or drop matrix jobs.
    const matrix = e2e.slice(e2e.indexOf('matrix:') + 1, e2e.indexOf('steps:'));
    expect(matrix).toEqual([`shard: [${list[0]}]`]);
  });

  test('#175 the browser tests run only in the shards, once, and one failed shard does not cancel the rest', () => {
    expect(lines.filter((l) => /test:e2e|playwright test/.test(l))).toHaveLength(1);
    expect(e2e).toContain('needs: test');
    expect(e2e).toContain('fail-fast: false');
    expect(e2e.filter((l) => /^(- )?if:/.test(l))).toEqual([]);
  });

  test('#175 a shard never builds: it checks the downloaded dist and tests that', () => {
    expect(runs(e2e)).toEqual(['npm ci', distCheck, `${shardRun}8`]);
  });

  test('#175 the shards download the dist that check:bundle scanned', () => {
    const upload = step(unit, 'actions/upload-artifact');
    expect(upload.slice(1)).toEqual(['with:', 'name: dist', 'path: dist', 'if-no-files-found: error', 'retention-days: 1']);
    expect(step(e2e, 'actions/download-artifact').slice(1)).toEqual([
      'with:',
      'name: dist',
      'path: dist',
      'digest-mismatch: error',
    ]);
    const at = (part: string) => unit.findIndex((l) => l.includes(part));
    expect(at('run: npm run check:bundle')).toBeGreaterThan(at('run: npm run build'));
    expect(at('actions/upload-artifact@')).toBeGreaterThan(at('run: npm run check:bundle'));
    expect(lines.filter((l) => /npm run build(\s|$)/.test(l))).toHaveLength(1);
  });

  test('#175 no condition lets a job run after one it needs has failed', () => {
    expect(text).not.toMatch(/\b(always|failure|cancelled)\s*\(|continue-on-error/);
  });

  test('#175 the test job runs every check, in order', () => {
    expect(runs(unit)).toEqual([
      'npm ci',
      'npm run typecheck',
      'npm test',
      'npm run test:tz -- UTC',
      'npm run test:tz -- Asia/Kolkata',
      'npm run test:tz -- Pacific/Kiritimati',
      'npm run build',
      'npm run check:bundle',
    ]);
    expect(unit.filter((l) => /^(- )?if:/.test(l))).toEqual([]);
  });

  test('#175 the upload directly follows check:bundle, so nothing can change it in between', () => {
    const tail = unit.slice(unit.indexOf('- run: npm run check:bundle')).map((l) => l.replace(/@[0-9a-f]{40}.*/, '@SHA'));
    expect(tail).toEqual([
      '- run: npm run check:bundle',
      '- uses: actions/upload-artifact@SHA',
      'with:',
      'name: dist',
      'path: dist',
      'if-no-files-found: error',
      'retention-days: 1',
    ]);
  });

  test('#175 the workflow sets no env, so CI stays set and a shard never rebuilds', () => {
    // playwright.config.ts builds unless CI is set.
    expect(text).not.toMatch(/\benv["']?\s*:/);
  });

  test('#175 nothing runs on pull_request_target', () => {
    expect(text).not.toContain('pull_request_target');
  });
});

describe('#180 the browser jobs have a time limit', () => {
  test('#180 #271 a shard is stopped after 15 minutes', () => {
    const e2e = block(/^  e2e:\s*$/, 2);
    expect(e2e.filter((l) => l.startsWith('timeout-minutes:'))).toEqual(['timeout-minutes: 15']);
  });
});

describe('#271 each commit is tested once', () => {
  test('#271 push runs only on main, and every pull request runs', () => {
    expect(block(/^on:\s*$/, 0)).toEqual(['push:', 'branches: [main]', 'pull_request:']);
  });

  test('#271 #144 a newer commit cancels only the older run of the same pull request, never a run on main', () => {
    // A push has no pull request number, so each run on main is alone in its group: neither cancelled nor replaced while pending.
    expect(block(/^concurrency:\s*$/, 0)).toEqual([
      'group: ci-${{ github.event.pull_request.number || github.run_id }}',
      "cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
    ]);
  });
});

describe('#271 the browser shards run in the Playwright image', () => {
  const job = (name: string) => block(new RegExp(`^  ${name}:\\s*$`), 2).filter((l) => !l.startsWith('#'));
  const lock = JSON.parse(readFileSync(resolve(__dirname, '../../../package-lock.json'), 'utf8')) as {
    packages: Record<string, { version: string }>;
  };
  const version = lock.packages['node_modules/@playwright/test']?.version ?? 'missing';

  test('#271 P-09 e2e uses the image of the locked @playwright/test version, pinned by digest', () => {
    const images = job('e2e').filter((l) => l.startsWith('image:'));
    expect(images).toHaveLength(1);
    const found = /^image: mcr\.microsoft\.com\/playwright:v([\d.]+)-noble@sha256:[0-9a-f]{64}$/.exec(images[0] ?? '');
    expect(found?.[1]).toBe(version);
  });

  test('#271 no other job has a container', () => {
    // The sync job cannot use it: setup-python's Python has no ssl module in that image.
    expect(lines.filter((l) => l.trim() === 'container:')).toHaveLength(1);
    expect(lines.filter((l) => l.trim().startsWith('image:'))).toHaveLength(1);
  });

  test('#271 e2e runs in bash as the runner user, with node from setup-node', () => {
    const j = job('e2e');
    // User 1001 owns the workspace and HOME (/github/home); as root the browsers refuse that HOME.
    expect(j).toContain('options: --user 1001 --ipc=host');
    expect(j).toContain('shell: bash');
    expect(j).toContain('node-version: 26');
  });

  test('#271 e2e installs no browsers or system packages: the image has them', () => {
    expect(job('e2e').filter((l) => /playwright install|apt-get|apt /.test(l))).toEqual([]);
  });
});

describe('D-07 #275 the old copy stays buildable', () => {
  const root = resolve(__dirname, '../../..');
  const read = (file: string) => readFileSync(resolve(root, file), 'utf8').replace(/\r\n/g, '\n');

  test('D-07 #275 build:old builds the app and its worker, test:e2e:old runs its browser tests, and dist-old is git-ignored', () => {
    const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    expect(scripts['build:old']).toBe('vite build -c vite.old.config.ts && vite build -c vite.old.sw.config.ts');
    expect(scripts['test:e2e:old']).toBe('playwright test -c playwright.old.config.ts');
    expect(read('.gitignore')).toMatch(/^dist-old\/$/m);
  });
});
