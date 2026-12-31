// D-12.47 (docs/design/same-event.md 4.1) and the routes of 4. The medicine texts state what was logged and nothing
// else. The files are read as text, so the words of every branch are checked, not only those a browser test shows.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildTwiceVm } from '../../../src/ui/view/twice-vm';
import { A, B, MIN, NOW, NY, T0, asEntry, breast, shown } from '../../fixtures/twice';
import type { Route } from '../../../src/ui/context';
import { formatRoute, parseRoute } from '../../../src/ui/router';

const UI = join(__dirname, '..', '..', '..', 'src', 'ui');
const FILES = [join(UI, 'screens', 'twice.ts'), join(UI, 'view', 'twice-vm.ts')];
/** The source without its comments. */
const code = () =>
  FILES.map((f) => (existsSync(f) ? readFileSync(f, 'utf8') : ''))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$|\s\/\/ .*$/gm, '');

describe('D-12.47 F-21 the words of the screen', () => {
  test('D-12.47 the screen and its view model exist and ask "one dose or two?"', () => {
    expect(code()).toMatch(/one dose or two/i);
  });
  test('D-12.47 F-21 no text says duplicate, too much, too soon, safe or overdose', () => {
    expect(code().length).toBeGreaterThan(0);
    expect(code()).not.toMatch(/duplicate|too much|too soon|\bsafe\b|overdose/i);
  });
});

describe('D-12.44 the routes of the screen', () => {
  const ID = '00000001-0000-4000-8000-000000000001';
  test('D-12.44 #/twice goes through all questions', () => {
    expect(parseRoute('#/twice')).toEqual({ name: 'twice' });
    expect(formatRoute({ name: 'twice' } as unknown as Route)).toBe('#/twice');
  });
  test('D-12.44 #/twice/<id> shows the one with that entry', () => {
    expect(parseRoute(`#/twice/${ID}`)).toEqual({ name: 'twice', id: ID });
    expect(formatRoute({ name: 'twice', id: ID } as unknown as Route)).toBe(`#/twice/${ID}`);
  });
  // Passes before the feature exists.
  test('D-12.44 anything else under it goes Home', () => {
    expect(parseRoute('#/twice/nonsense')).toEqual({ name: 'home' });
    expect(parseRoute(`#/twice/${ID}/more`)).toEqual({ name: 'home' });
  });
});

describe('D-12 F-07 the "Logged twice?" cards of feeds with no length logged (#318)', () => {
  test('D-12 F-07 each card is titled as in the Timeline', () => {
    const x = breast(1, A, T0, T0, 'left');
    const y = breast(2, B, T0 + 3 * MIN, T0 + 3 * MIN, 'right');
    const vm = buildTwiceVm({
      question: { ask: 'twice', a: shown(x), b: shown(y), nearby: [asEntry(breast(3, A, T0 + 20 * MIN, T0 + 20 * MIN))] },
      homeZone: NY, now: NOW, deviceId: A, names: new Map(), units: 'us',
    });
    expect(vm.cards.map((c) => c.title)).toEqual([['Breast, left, no length logged'], ['Breast, right, no length logged']]);
    expect(vm.beside[0]!.items[0]!.slice(1)).toEqual(['Breast, left, no length logged']);
  });
});
