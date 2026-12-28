// The oldest phone browser supported is Chrome 92 (ADR 0005). A style rule it cannot read is dropped whole, so what
// the rule hides stays in use there.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const dir = resolve(__dirname, '../../../src/ui/styles');

describe('style sheets and the oldest supported browser (#189)', () => {
  test('F-07.63 F-16.44 no style sheet uses :has(), which needs Chrome 105', () => {
    const files = readdirSync(dir).filter((f) => f.endsWith('.css'));
    expect(files.length).toBeGreaterThan(0);
    const found = files.filter((f) => readFileSync(resolve(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').includes(':has('));
    expect(found).toEqual([]);
  });
});
