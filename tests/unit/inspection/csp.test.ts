// #20 item 3 / P-09: Phase 1 CSP forbids page connections. Only the service worker fetches.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

function csp(file: string): string | null {
  const m = readFileSync(file, 'utf8').match(/http-equiv="Content-Security-Policy"\s+content="([^"]*)"/);
  return m?.[1] ?? null;
}
const src = resolve(__dirname, '../../../index.html');
const built = resolve(__dirname, '../../../dist/index.html');

describe('P-09 CSP connect-src (#20)', () => {
  test("P-09 index.html CSP has connect-src 'none'", () => {
    expect(csp(src)).toMatch(/(^|;\s*)connect-src 'none'(;|$)/);
  });
  test.skipIf(!existsSync(built))("P-09 built dist/index.html CSP has connect-src 'none'", () => {
    expect(csp(built)).toMatch(/(^|;\s*)connect-src 'none'(;|$)/);
  });
  // Pending a decision: sw-engineer evaluates iOS WebKit support, PM decides (#20 item 3).
  test.skip("P-09 index.html CSP has require-trusted-types-for 'script' (skipped: pending iOS WebKit evaluation and PM decision)", () => {
    expect(csp(src)).toContain("require-trusted-types-for 'script'");
  });
});
