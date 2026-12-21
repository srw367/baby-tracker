import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// #68 inspection tests of the style sheets (docs/design/shell-layout-and-polish.md 2, 3, 9; ADR 0045).
// They read the CSS text: no browser, no pixel values beyond the tokens the design fixes.
const STYLES = join(__dirname, '../../../src/ui/styles');
const read = (f: string) => readFileSync(join(STYLES, f), 'utf8');
const all = () => ['tokens.css', 'base.css', 'components.css'].map(read).join('\n');

/** The declaration text of every rule whose selector list is exactly `selector` (any nesting), joined. */
function rulesFor(css: string, selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&');
  const out: string[] = [];
  for (const m of css.matchAll(new RegExp(`(?:^|[\\s}{,])${esc}\\s*\\{([^}]*)\\}`, 'g'))) out.push(m[1]!);
  return out.join('\n');
}
const prop = (decls: string, name: string) => [...decls.matchAll(new RegExp(`(?:^|[;\\s])${name}\\s*:\\s*([^;]+)`, 'g'))].map((m) => m[1]!.trim());

describe('N-01.14 the nav is fixed, clears the home indicator, and everything else makes room for it', () => {
  it('N-01.14 .nav is position: fixed at the bottom with env(safe-area-inset-bottom) in its height and padding', () => {
    const nav = rulesFor(all(), '.nav');
    expect(prop(nav, 'position')).toContain('fixed');
    expect(prop(nav, 'bottom')[0]).toMatch(/^0/);
    expect(prop(nav, 'height').join(' ')).toMatch(/var\(--nav-h\)/);
    expect(prop(nav, 'height').join(' ')).toMatch(/env\(safe-area-inset-bottom\)/);
    expect(prop(nav, 'padding').join(' ')).toMatch(/env\(safe-area-inset-bottom\)/);
  });

  it('N-01.14 #app padding-bottom holds var(--nav-h) and env(safe-area-inset-bottom)', () => {
    const app = rulesFor(all(), '#app');
    const pad = [...prop(app, 'padding'), ...prop(app, 'padding-bottom')].join(' ');
    expect(pad).toMatch(/var\(--nav-h\)/);
    expect(pad).toMatch(/env\(safe-area-inset-bottom\)/);
  });

  it('N-01.14 .toast bottom holds var(--nav-h) and env(safe-area-inset-bottom) and it sits above the nav (z-index 20 over 10)', () => {
    const toast = rulesFor(all(), '.toast');
    const bottom = prop(toast, 'bottom').join(' ');
    expect(bottom).toMatch(/var\(--nav-h\)/);
    expect(bottom).toMatch(/env\(safe-area-inset-bottom\)/);
    const z = (d: string) => Number(prop(d, 'z-index').pop());
    expect(z(toast)).toBeGreaterThan(z(rulesFor(all(), '.nav')));
  });

  it('N-01.14 --nav-h is 52px, and 48px under a max-height: 700px media query', () => {
    const tokens = read('tokens.css');
    expect(tokens).toMatch(/--nav-h:\s*52px/);
    const media = /@media\s*\(max-height:\s*700px\)\s*\{([\s\S]*?\})\s*\}/.exec(tokens)?.[1] ?? '';
    expect(media).toMatch(/--nav-h:\s*48px/);
  });
});

describe('N-01.21 spacing tokens', () => {
  it('N-01.21 tokens.css defines --sp-1..4 as 4, 8, 12, 16 px and --nav-h', () => {
    const t = read('tokens.css');
    for (const [n, v] of [[1, 4], [2, 8], [3, 12], [4, 16]] as const) expect(t, `--sp-${n}`).toMatch(new RegExp(`--sp-${n}:\\s*${v}px`));
    expect(t).toMatch(/--nav-h:/);
  });
});
