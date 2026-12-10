// #12 (docs/design/export-import.md 5.7, 10, 11): source inspection for export and import.
// P-09.S22 (I): no network and no DOM in src/io/ and src/ui/files.ts. D-09.27 (d): no try/catch inside the write
// transaction callback in src/repo/backup.ts. D-09.34 / D-09.29: the module layout of design 11 exists.
// (The P-09.S2 scan for innerHTML and friends already covers every file under src/, so it covers the new ones.)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, test } from 'vitest';

const ROOT = join(__dirname, '..', '..', '..');
const SRC = join(ROOT, 'src');
const listFiles = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? listFiles(join(dir, n)) : [join(dir, n)])) : [];
const rel = (p: string) => p.slice(SRC.length + 1).split(sep).join('/');
const read = (relPath: string) => readFileSync(join(SRC, relPath), 'utf8');

describe('D-09.34 the module layout of design 11 exists', () => {
  test.each([
    'domain/rebuild.ts',
    'io/envelope.ts',
    'io/limits.ts',
    'io/json-safe.ts',
    'io/export-json.ts',
    'io/export-csv.ts',
    'io/import-check.ts',
    'io/merge.ts',
    'io/file-names.ts',
    'repo/backup.ts',
    'ui/files.ts',
    'ui/view/export-vm.ts',
    'ui/view/import-vm.ts',
    'ui/screens/import.ts',
  ])('D-09.34 src/%s exists', (file) => {
    expect(existsSync(join(SRC, file)), file).toBe(true);
  });
});

// A text with strings and comments blanked out, so a word inside a message or a comment does not count.
function code(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => ' '.repeat(m.length))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length))
    .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\[\s\S])*`/g, (m) => '"' + ' '.repeat(Math.max(0, m.length - 2)) + '"');
}

// What must never appear in the export/import code: network, beacons, URLs, console output (design 10).
const NETWORK = [
  ['fetch', /\bfetch\s*\(/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['sendBeacon', /\bsendBeacon\b/],
  ['EventSource', /\bEventSource\b/],
  ['console.', /\bconsole\s*\./],
] as const;
const URL_LITERAL = /\b(?:https?|wss?|ftp):\/\/|['"`]\/\/[a-z0-9.-]+\//i; // checked on the RAW text: URLs live in strings

const ioFiles = () => listFiles(join(SRC, 'io'));
const scanned = () => [...ioFiles(), join(SRC, 'ui', 'files.ts')].filter(existsSync);

describe('P-09.S22 (I) src/io/ and src/ui/files.ts make no network call, use no URL literal and do not log', () => {
  test('P-09.S22 the scan has files to look at (src/io has the design-11 modules, src/ui/files.ts exists)', () => {
    expect(ioFiles().length).toBeGreaterThanOrEqual(8);
    expect(existsSync(join(SRC, 'ui', 'files.ts'))).toBe(true);
  });

  test.each(NETWORK)('P-09.S22 no file in src/io or src/ui/files.ts uses %s', (_name, re) => {
    const bad = scanned().filter((f) => re.test(code(readFileSync(f, 'utf8')))).map(rel);
    expect(bad).toEqual([]);
  });

  test('P-09.S22 no URL literal (http://, https://, ws://, a protocol-relative //host/ string) in those files', () => {
    const bad = scanned().filter((f) => URL_LITERAL.test(readFileSync(f, 'utf8'))).map(rel);
    expect(bad).toEqual([]);
  });

  test('P-09.S22 the scan itself catches each kind', () => {
    for (const [name, re] of NETWORK) {
      const sample = name === 'console.' ? 'console.log(x)' : name === 'fetch' ? 'await fetch(u)' : `new ${name}(u)`;
      expect(re.test(code(sample)), name).toBe(true);
    }
    expect(URL_LITERAL.test("const u = 'https://example.org/x'")).toBe(true);
    expect(URL_LITERAL.test("const u = '//cdn.example.org/x'")).toBe(true);
    expect(NETWORK[0][1].test(code("// do not call fetch(x)\nconst m = 'fetch(x) is banned';"))).toBe(false);
  });

  test('P-09.S22 src/io/ is pure: it imports no Dexie, no repo, no ui and no db module except the migration runner', () => {
    const imports = (text: string) => [...text.matchAll(/(?:import|export)\s[^;]*?from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!);
    for (const f of ioFiles()) {
      for (const spec of imports(readFileSync(f, 'utf8'))) {
        expect(spec, `${rel(f)} imports ${spec}`).not.toMatch(/^dexie$|\/repo\/|\/ui\/|\/sw\//);
        if (/\/db\//.test(spec)) expect(spec, `${rel(f)} imports ${spec}`).toMatch(/\/db\/migrations(\/index)?$|\/db\/schema$/);
      }
    }
  });

  test('P-09.S22 src/io/ has no DOM: no document, window, navigator, localStorage, indexedDB or HTMLElement', () => {
    const DOM = /\b(?:document|window|navigator|localStorage|sessionStorage|indexedDB|HTMLElement)\b/;
    const bad = ioFiles().filter((f) => DOM.test(code(readFileSync(f, 'utf8')))).map(rel);
    expect(bad).toEqual([]);
  });

  test('P-09.S22 src/io/ does not eval: no eval( and no new Function', () => {
    const bad = ioFiles().filter((f) => /\beval\s*\(|new\s+Function\b/.test(code(readFileSync(f, 'utf8')))).map(rel);
    expect(bad).toEqual([]);
  });
});

/** The text inside each `.transaction(` call's parentheses, found by matching brackets in code-only text. */
function transactionBodies(source: string): string[] {
  const c = code(source);
  const out: string[] = [];
  for (const m of c.matchAll(/\.transaction\s*\(/g)) {
    let depth = 1;
    let i = m.index! + m[0].length;
    const start = i;
    for (; i < c.length && depth > 0; i++) {
      if (c[i] === '(') depth++;
      else if (c[i] === ')') depth--;
    }
    out.push(c.slice(start, i - 1));
  }
  return out;
}
const hasCatch = (body: string) => /\btry\s*\{|\bcatch\b|\.catch\s*\(/.test(body);

describe('D-09.27 (d) no try/catch inside the db.transaction callback in src/repo/backup.ts', () => {
  test('D-09.27 the scanner finds a try, a catch and a .catch() inside a transaction callback, and ignores one outside', () => {
    expect(transactionBodies('await db.transaction("rw", t, async () => { try { await x(); } catch (e) {} });').some(hasCatch)).toBe(true);
    expect(transactionBodies('db.transaction("rw", t, async () => { await a().catch(() => 0); })').some(hasCatch)).toBe(true);
    expect(transactionBodies('try { await db.transaction("rw", t, async () => { await x(); }); } catch (e) {}').some(hasCatch)).toBe(false);
    expect(transactionBodies('db.transaction("rw", t, async () => { if (f(a)) { await g(); } })')).toHaveLength(1);
  });

  test('D-09.27 backup.ts opens a write transaction, and its callback contains no try, catch or .catch()', () => {
    const bodies = transactionBodies(read('repo/backup.ts'));
    expect(bodies.length).toBeGreaterThanOrEqual(1);
    expect(bodies.filter(hasCatch).length).toBe(0);
  });

  test('D-09.27 the errors are mapped outside the transaction: backup.ts has a catch (for write-failed) at all', () => {
    expect(/\bcatch\b/.test(code(read('repo/backup.ts')))).toBe(true);
  });

  test('D-09.27 backup.ts never hard-deletes (D-05.4: no delete, bulkDelete or clear on a table)', () => {
    expect(/\.\s*(delete|bulkDelete|clear)\s*\(/.test(code(read('repo/backup.ts')))).toBe(false);
  });
});
