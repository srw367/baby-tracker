// #12 (docs/design/export-import.md 8.4): the import screen's route. Part of D-09.34 (the screen exists and is reachable).
import { describe, expect, test } from 'vitest';
import { formatRoute, parseRoute } from '../../../src/ui/router';

describe('D-09.34 routing for the import screen', () => {
  test('D-09.34 parseRoute("#/settings/import") is { name: "import" }', () => {
    expect(parseRoute('#/settings/import')).toEqual({ name: 'import' });
  });

  test('D-09.34 formatRoute({ name: "import" }) is "#/settings/import" and the two round-trip', () => {
    expect(formatRoute({ name: 'import' } as never)).toBe('#/settings/import');
    expect(parseRoute(formatRoute({ name: 'import' } as never))).toEqual({ name: 'import' });
  });

  test('D-09.34 #/settings is still the settings route, and other paths under settings are home', () => {
    expect(parseRoute('#/settings')).toEqual({ name: 'settings' });
    for (const h of ['#/settings/other', '#/settings/import/extra', '#/settings/import/', '#/settings/IMPORT', '#/import']) {
      expect(parseRoute(h), h).toEqual({ name: 'home' });
    }
  });
});
