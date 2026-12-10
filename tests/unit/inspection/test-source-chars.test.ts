// #30 item 4 (security review of #7, Sev 3): test files must not contain literal invisible, blank-looking or
// bidirectional characters. A reader (or a reviewer's diff view) cannot see them, and a bidi control in source can
// make code read differently from how it runs ("Trojan Source"). Write them as \u escapes in the test instead.
//
// What counts: any format character (\p{Cf}: zero-width space and joiners, BOM, soft hyphen, bidi controls U+200E, U+200F,
// U+202A-U+202E, U+2066-U+2069, tag characters), any control character except tab, LF and CR, any space separator
// except the plain space (so NBSP U+00A0 and narrow NBSP U+202F count), U+2028, U+2029, the blank-looking letters
// (U+115F, U+1160, U+3164, U+FFA0, U+2800) and combining marks U+0300-U+036F (which are invisible on their own).
// Visible non-ASCII text (a middle dot, a minus sign, an emoji written as \u{...} or as itself) is fine.
// This file is written with escapes only, so it passes its own scan.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, test } from 'vitest';

const TESTS = join(__dirname, '..', '..');

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

const INVISIBLE = /[\p{Cf}\p{Cc}\p{Zs}\u2028\u2029\u115f\u1160\u3164\uffa0\u2800\u0300-\u036f]/gu;
const ALLOWED = new Set([' ', '\t', '\n', '\r']);
const files = listFiles(TESTS).filter((f) => /\.(ts|json|mjs)$/.test(f));

function offences(text: string): string[] {
  const out: string[] = [];
  text.split('\n').forEach((line, i) => {
    for (const m of line.matchAll(INVISIBLE)) {
      if (ALLOWED.has(m[0])) continue;
      out.push(`line ${i + 1}: U+${m[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`);
    }
  });
  return out;
}

describe('P-09.S13 test files contain no literal invisible or bidirectional characters (#30.4)', () => {
  test('P-09.S13 the scan finds the test files', () => {
    expect(files.length).toBeGreaterThan(40);
    expect(files.some((f) => f.split(sep).join('/').endsWith('tests/unit/domain/text.test.ts'))).toBe(true);
  });

  test('P-09.S13 the scan itself catches each kind (zero-width, bidi, NBSP, narrow NBSP, line separator, combining mark)', () => {
    for (const c of ['\u200b', '\u202e', '\u2066', '\u00a0', '\u202f', '\u2028', '\u0301', '\ufeff', '\u00ad', '\u3164']) {
      expect(offences(`a${c}b`), `U+${c.codePointAt(0)!.toString(16)}`).toHaveLength(1);
    }
    expect(offences('plain text, a middle dot \u00b7 and a minus \u2212, tab\tand CR\r')).toEqual([]);
  });

  test.each(files.map((f) => [f.slice(TESTS.length + 1).split(sep).join('/'), f]))(
    'P-09.S13 tests/%s has no literal invisible characters',
    (_name, file) => {
      expect(offences(readFileSync(file as string, 'utf8'))).toEqual([]);
    },
  );
});
