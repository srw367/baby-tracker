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

  test('P-09 the deploy job permissions are exactly contents: read, pages: write, id-token: write', () => {
    const deploy = block(/^  deploy:\s*$/, 2);
    const i = deploy.findIndex((l) => l === 'permissions:');
    expect(i).toBeGreaterThanOrEqual(0);
    const perms: string[] = [];
    for (let j = i + 1; j < deploy.length && /^[\w-]+:\s*\w+$/.test((deploy[j] ?? '')) && !/^(concurrency|environment|steps):/.test((deploy[j] ?? '')); j++) perms.push((deploy[j] ?? ''));
    expect(perms.sort()).toEqual(['contents: read', 'id-token: write', 'pages: write']);
  });
});

describe('#144 pages deploy order', () => {
  const deploy = block(/^  deploy:\s*$/, 2).filter((l) => !l.startsWith('#'));
  const steps: string[][] = [];
  for (const l of deploy.slice(deploy.indexOf('steps:') + 1)) {
    if (l.startsWith('- ')) steps.push([l]);
    else steps.at(-1)?.push(l);
  }
  const head = steps.findIndex((s) => s[0] === '- id: head');
  const publish = steps.findIndex((s) => s.some((l) => l.includes('actions/deploy-pages@')));

  test('#144 deploys queue one behind another and none is cancelled', () => {
    const i = deploy.indexOf('concurrency:');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(deploy.slice(i + 1, deploy.indexOf('environment:'))).toEqual([
      'group: pages',
      'cancel-in-progress: false',
      'queue: max',
    ]);
  });

  test('#144 the head step runs the check and fails unless it answered true or false', () => {
    expect(steps[head]).toEqual([
      '- id: head',
      `run: node scripts/check-deploy-head.mjs && grep -qxE 'current=(true|false)' "$GITHUB_OUTPUT"`,
    ]);
  });

  test('#144 the publish step comes after the head step and runs only when it said true', () => {
    expect(head).toBeGreaterThanOrEqual(0);
    expect(publish).toBeGreaterThan(head);
    expect(steps[publish]).toContain("if: steps.head.outputs.current == 'true'");
    expect(steps.filter((s) => s.some((l) => l.includes('actions/deploy-pages@')))).toHaveLength(1);
  });
});

describe('#175 browser tests in parallel jobs', () => {
  const job = (name: string) => block(new RegExp(`^  ${name}:\\s*$`), 2).filter((l) => !l.startsWith('#'));
  const unit = job('test');
  const e2e = job('e2e');
  const deploy = job('deploy');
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

  test('#175 deploy needs the unit job and every shard, and no condition lets it run without them', () => {
    expect(deploy).toContain('needs: [test, e2e]');
    // Without a status function GitHub adds success(), so a failed, cancelled or skipped need skips the job.
    expect(deploy.slice(0, deploy.indexOf('steps:')).filter((l) => l.startsWith('if:'))).toEqual([
      "if: github.event_name == 'push' && github.ref == 'refs/heads/main'",
    ]);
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
      'npm run build:old',
      'node scripts/check-bundle.mjs dist-old',
    ]);
    // Only the Pages upload is conditional.
    expect(unit.filter((l) => /^(- )?if:/.test(l))).toHaveLength(1);
  });

  test('#175 #275 each upload directly follows the check of the folder it takes, so nothing can change it in between', () => {
    const tail = unit.slice(unit.indexOf('- run: npm run check:bundle')).map((l) => l.replace(/@[0-9a-f]{40}.*/, '@SHA'));
    expect(tail).toEqual([
      '- run: npm run check:bundle',
      '- uses: actions/upload-artifact@SHA',
      'with:',
      'name: dist',
      'path: dist',
      'if-no-files-found: error',
      'retention-days: 1',
      '- run: npm run build:old',
      '- run: node scripts/check-bundle.mjs dist-old',
      "- if: github.event_name == 'push' && github.ref == 'refs/heads/main'",
      'uses: actions/upload-pages-artifact@SHA',
      'with:',
      'path: dist-old',
    ]);
  });

  test('#175 the workflow sets no env, so CI stays set and a shard never rebuilds', () => {
    // playwright.config.ts builds unless CI is set.
    expect(text).not.toMatch(/\benv["']?\s*:/);
  });

  test('#175 only deploy has its own permissions, and nothing runs on pull_request_target', () => {
    // The two are the top level one and deploy's, both pinned by the P-09 tests.
    expect(lines.filter((l) => /\bpermissions["']?\s*:/.test(l))).toHaveLength(2);
    expect(deploy).toContain('permissions:');
    expect(text).not.toContain('pull_request_target');
  });

  test('#175 Pages publishes the default artifact, with no other name given', () => {
    expect(text).not.toContain('artifact_name');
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

describe('D-07 #275 Pages gets the old copy', () => {
  const root = resolve(__dirname, '../../..');
  const read = (file: string) => readFileSync(resolve(root, file), 'utf8').replace(/\r\n/g, '\n');

  test('D-07 P-01 #275 the only Pages artifact is dist-old, and the browser jobs never see it', () => {
    expect(lines.filter((l) => l.includes('actions/upload-pages-artifact@'))).toHaveLength(1);
    const i = lines.findIndex((l) => l.includes('actions/upload-pages-artifact@'));
    expect(lines.slice(i + 1, i + 3).map((l) => l.trim())).toEqual(['with:', 'path: dist-old']);
    expect(block(/^  e2e:\s*$/, 2).join('\n')).not.toMatch(/dist-old|build:old/);
    expect(block(/^  deploy:\s*$/, 2)).toContain('needs: [test, e2e]');
    expect(block(/^  deploy:\s*$/, 2).join('\n')).not.toMatch(/build:old|npm /);
  });

  test('D-07 #275 build:old builds the app and its worker, test:e2e:old runs its browser tests, and dist-old is git-ignored', () => {
    const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    expect(scripts['build:old']).toBe('vite build -c vite.old.config.ts && vite build -c vite.old.sw.config.ts');
    expect(scripts['test:e2e:old']).toBe('playwright test -c playwright.old.config.ts');
    expect(read('.gitignore')).toMatch(/^dist-old\/$/m);
  });
});
