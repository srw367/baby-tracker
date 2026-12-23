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
