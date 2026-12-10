// #12 (docs/design/export-import.md 5.5 "Repository change"): setParentName must normalise like a place name so that
// every parent name the app stores passes the import rule (validateSharedSetting). Part of D-09.29.
// No UI writes parent names yet (F-09's display is #11); this is the storage rule.
import { describe, expect, test } from 'vitest';
import { validateSharedSetting } from '../../../src/domain/validate';
import { ValidationError } from '../../../src/repo/errors';
import { NOW } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

async function stored(name: string) {
  const h = await openHarness({ now: NOW });
  await h.settings.setParentName(h.deviceId, name);
  const rec = await h.db.sharedSettings.get(`parentName:${h.deviceId}`);
  return { h, rec: rec as unknown as Record<string, unknown> };
}

describe('D-09.29 setParentName stores normalizePlaceName of its input', () => {
  test.each([
    ['trims and keeps a plain name', '  Mom  ', 'Mom'],
    ['composes to NFC (e + combining acute becomes the one character)', 'Cafe\u0301', 'Caf\u00E9'],
    ['turns a control character into a space and collapses runs of space', 'Mo\u0000   m', 'Mo m'],
    ['drops a bidirectional control character', 'Mo\u202Em', 'Mom'],
    ['drops a zero-width space', 'a\u200Bb', 'ab'],
    ['replaces a line break with a space', 'Mom\nand\nDad', 'Mom and Dad'],
  ])('D-09.29 %s', async (_n, input, expected) => {
    const { rec } = await stored(input);
    expect(rec.value).toBe(expected);
  });

  test('D-09.29 a name the repository stores passes the import rule (validateSharedSetting) in import mode', async () => {
    for (const input of ['  Mom  ', 'Cafe\u0301', 'Mo\u202Em', 'x'.repeat(80)]) {
      const { rec } = await stored(input);
      const { dirty: _d, localSeq: _l, ...synced } = rec;
      expect(validateSharedSetting(synced as never, { now: NOW, mode: 'import' })).toEqual([]);
    }
  });

  test('D-09.29 a name with no visible character is refused (ValidationError) and nothing is stored', async () => {
    const h = await openHarness({ now: NOW });
    for (const blank of ['\u3164', '\u2800', '   ', '\u200B\u200B']) {
      await expect(h.settings.setParentName(h.deviceId, blank)).rejects.toBeInstanceOf(ValidationError);
    }
    expect(await h.db.sharedSettings.get(`parentName:${h.deviceId}`)).toBeUndefined();
  });

  test('D-09.29 a name longer than 80 characters after normalising is refused; exactly 80 is stored', async () => {
    const h = await openHarness({ now: NOW });
    await expect(h.settings.setParentName(h.deviceId, 'x'.repeat(81))).rejects.toBeInstanceOf(ValidationError);
    await h.settings.setParentName(h.deviceId, 'x'.repeat(80));
    expect(await h.settings.getParentName(h.deviceId)).toBe('x'.repeat(80));
  });

  test('D-09.29 the refusal never echoes the name (P-09.S12)', async () => {
    const h = await openHarness({ now: NOW });
    const err = await h.settings.setParentName(h.deviceId, '\u3164ZZSENTINEL'.repeat(20)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(String((err as Error).message)).not.toContain('ZZSENTINEL');
    expect(JSON.stringify((err as ValidationError).issues)).not.toContain('ZZSENTINEL');
  });

  test('D-09.29 getParentName returns the stored normalised value; a second write replaces it and bumps localSeq', async () => {
    const h = await openHarness({ now: NOW });
    await h.settings.setParentName(h.deviceId, ' Mom ');
    await h.settings.setParentName(h.deviceId, 'Mama');
    expect(await h.settings.getParentName(h.deviceId)).toBe('Mama');
    expect(((await h.db.sharedSettings.get(`parentName:${h.deviceId}`)) as unknown as { localSeq: number }).localSeq).toBe(2);
  });
});
