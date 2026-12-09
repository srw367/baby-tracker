// #24 security follow-ups on text rules (design 3.2): U+061C and tag characters in comments (item 4),
// blank-looking characters in place names (item 5). Code points only; no invisible literals in the source.
import { describe, expect, test } from 'vitest';
import { hasVisibleChar, normalizeComment, normalizePlaceName } from '../../../src/domain/text';
import { validateEntry, validatePlace } from '../../../src/domain/validate';
import { buildDiaper, NOW } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

const cp = (...codes: number[]) => String.fromCodePoint(...codes);
const ALM = cp(0x061c); // Arabic letter mark, a bidi control
const TAG_A = cp(0xe0041); // tag latin capital letter A (U+E0000 block)
const TAG_CANCEL = cp(0xe007f);

describe('F-08.6 #24 comments lose U+061C and tag characters', () => {
  test('F-08.6 U+061C is removed from a comment', () => {
    expect(normalizeComment(`a${ALM}b`)).toBe('ab');
  });
  test('F-08.6 tag characters (U+E0000 block) are removed from a comment, so they cannot hide text', () => {
    expect(normalizeComment(`hi${TAG_A}${TAG_A}${TAG_CANCEL}`)).toBe('hi');
    expect(normalizeComment(`x${cp(0xe0001)}y${cp(0xe0020)}z`)).toBe('xyz');
  });
  test('F-08.6 a comment of only tag characters becomes empty', () => {
    expect(normalizeComment(`${TAG_A}${TAG_A}`)).toBe('');
  });
  test('F-08.6 ordinary text, line breaks and tabs are unchanged; the other bidi controls still go', () => {
    expect(normalizeComment('a\nb\tc')).toBe('a\nb\tc');
    expect(normalizeComment(`a${cp(0x202e)}b${cp(0x200e)}c`)).toBe('abc');
  });
  test('F-08.6 validateEntry in both modes rejects a stored comment with U+061C or a tag character', () => {
    for (const mode of ['user', 'import'] as const) {
      for (const bad of [`a${ALM}b`, `a${TAG_A}b`]) {
        const issues = validateEntry(buildDiaper({ comment: bad }), { now: NOW, mode });
        expect(issues).toContainEqual({ field: 'comment', code: 'not-normalized' });
      }
    }
  });
  test('F-08.6 the repository cleans a typed comment on create', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, comment: `note${ALM}${TAG_A}` });
    expect(entry.comment).toBe('note');
  });
});

describe('F-16.23 #24 place names: U+061C and tag characters are removed', () => {
  test('F-16.23 normalizePlaceName removes U+061C and tag characters', () => {
    expect(normalizePlaceName(`Pa${ALM}rk${TAG_A}`)).toBe('Park');
  });
});

describe('F-16.24 #24 blank-looking characters are not visible', () => {
  test.each([
    ['U+3164 hangul filler', 0x3164],
    ['U+115F hangul choseong filler', 0x115f],
    ['U+2800 braille pattern blank', 0x2800],
  ])('F-16.24 hasVisibleChar is false for %s alone and in a run', (_n, code) => {
    expect(hasVisibleChar(cp(code))).toBe(false);
    expect(hasVisibleChar(cp(code, code, code))).toBe(false);
    expect(hasVisibleChar(` ${cp(code)} `)).toBe(false);
  });
  test('F-16.24 a mix of the three is still not visible; one real letter makes it visible', () => {
    expect(hasVisibleChar(cp(0x3164, 0x115f, 0x2800))).toBe(false);
    expect(hasVisibleChar(`${cp(0x3164, 0x2800)}A`)).toBe(true);
  });
  test('F-16.24 existing rules still hold: letters and emoji visible; spaces, zero-width and a lone combining mark are not', () => {
    expect(hasVisibleChar('A')).toBe(true);
    expect(hasVisibleChar(cp(0x1f600))).toBe(true);
    expect(hasVisibleChar('   ')).toBe(false);
    expect(hasVisibleChar(cp(0x200b))).toBe(false);
    expect(hasVisibleChar(cp(0x0301))).toBe(false);
  });
  test('F-16.24 validatePlace refuses such a name with no-visible, in both modes', () => {
    for (const mode of ['user', 'import'] as const) {
      for (const code of [0x3164, 0x115f, 0x2800]) {
        const issues = validatePlace(
          { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: cp(code), schemaVersion: 1, createdBy: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', createdAt: NOW, updatedAt: NOW, rev: null, deleted: 0, dirty: 0, localSeq: 1 } as never,
          { now: NOW, mode },
        );
        expect(issues).toContainEqual({ field: 'name', code: 'no-visible' });
      }
    }
  });
  test('F-16.24 findOrAddPlace, addPlace and renamePlace refuse a blank-looking name and write nothing', async () => {
    const h = await openHarness();
    const park = await h.settings.addPlace('Park');
    const before = await h.db.places.count();
    for (const code of [0x3164, 0x115f, 0x2800]) {
      const blank = cp(code, code);
      await expect(h.settings.findOrAddPlace(blank)).rejects.toMatchObject({ issues: [{ field: 'name', code: 'no-visible' }] });
      await expect(h.settings.addPlace(blank)).rejects.toMatchObject({ issues: [{ field: 'name', code: 'no-visible' }] });
      await expect(h.settings.renamePlace(park.id, blank)).rejects.toMatchObject({ issues: [{ field: 'name', code: 'no-visible' }] });
    }
    expect(await h.db.places.count()).toBe(before);
  });
  test('F-16.24 a name that is blank-looking plus a letter is kept as typed', async () => {
    const h = await openHarness();
    const { place } = await h.settings.findOrAddPlace(`${cp(0x2800)}Z`);
    expect(place.name).toBe(`${cp(0x2800)}Z`);
  });
});

// #27 item 2 (security review of #6): two more Hangul fillers render as blanks. Code points only, never literals.
describe('F-16.25 #27 U+FFA0 and U+1160 are not visible', () => {
  test.each([
    ['U+FFA0 halfwidth hangul filler', 0xffa0],
    ['U+1160 hangul jungseong filler', 0x1160],
  ])('F-16.25 hasVisibleChar is false for %s alone, in a run and between spaces', (_n, code) => {
    expect(hasVisibleChar(String.fromCodePoint(code))).toBe(false);
    expect(hasVisibleChar(String.fromCodePoint(code, code, code))).toBe(false);
    expect(hasVisibleChar(` ${String.fromCodePoint(code)} `)).toBe(false);
  });
  test('F-16.25 a mix of all five blank-looking characters is not visible; one real letter makes it visible', () => {
    const blanks = String.fromCodePoint(0x3164, 0x115f, 0x2800, 0xffa0, 0x1160);
    expect(hasVisibleChar(blanks)).toBe(false);
    expect(hasVisibleChar(`${blanks}A`)).toBe(true);
  });
  test('F-16.25 validatePlace refuses such a name with no-visible, in both modes', () => {
    for (const mode of ['user', 'import'] as const) {
      for (const code of [0xffa0, 0x1160]) {
        const issues = validatePlace(
          { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: String.fromCodePoint(code), schemaVersion: 1, createdBy: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', createdAt: NOW, updatedAt: NOW, rev: null, deleted: 0, dirty: 0, localSeq: 1 } as never,
          { now: NOW, mode },
        );
        expect(issues).toContainEqual({ field: 'name', code: 'no-visible' });
      }
    }
  });
  test('F-16.25 findOrAddPlace, addPlace and renamePlace refuse these names and write nothing', async () => {
    const h = await openHarness();
    const park = await h.settings.addPlace('Park');
    const before = await h.db.places.count();
    for (const code of [0xffa0, 0x1160]) {
      const blank = String.fromCodePoint(code, code);
      await expect(h.settings.findOrAddPlace(blank)).rejects.toMatchObject({ issues: [{ field: 'name', code: 'no-visible' }] });
      await expect(h.settings.addPlace(blank)).rejects.toMatchObject({ issues: [{ field: 'name', code: 'no-visible' }] });
      await expect(h.settings.renamePlace(park.id, blank)).rejects.toMatchObject({ issues: [{ field: 'name', code: 'no-visible' }] });
    }
    expect(await h.db.places.count()).toBe(before);
  });
});
