// #6 shared entry form view model (design 3.4, 3.7, 4.3, 4.5): F-16.12, F-16.22 (client half), F-08.2,
// F-06.13, F-03.3, and the #24 blank-looking name rule on the client check.
//
// API ASSUMPTIONS (design 4.5 names the checks and states, not the signatures), src/ui/view/entry-form-vm.ts:
//   type FormState = { time: TimeChoice; location: LocationFieldState; comment: string }   (design 3.4, 4.1)
//   initialFormState(defaultLocation: LocationRef): FormState
//       time { mode: 'now' }, location { choice: { kind: 'saved', placeId, name }, makeDefault: false }, comment ''
//   isDirty(state: FormState, initial: FormState): boolean
//   checkCommon(state: FormState, now: UtcMs): Issue[]            client checks of 4.5 for time, location, comment
//   resolveLocation(choice: LocationChoice, settings: { findOrAddPlace(name) }): Promise<LocationRef>
//   buildDiaperInput(type: 'wet' | 'dirty' | 'both', state: FormState, location: LocationRef): NewEntryInput
import { describe, expect, test, vi } from 'vitest';
import { COMMENT_MAX, PLACE_NAME_MAX } from '../../../src/domain/limits';
import type { LocationRef } from '../../../src/domain/types';
import { validateEntry } from '../../../src/domain/validate';
import { ValidationError } from '../../../src/repo/errors';
import {
  buildDiaperInput,
  checkCommon,
  initialFormState,
  isDirty,
  resolveLocation,
} from '../../../src/ui/view/entry-form-vm';
import { chooseOffset } from '../../../src/ui/view/time-vm';
import { HOME_LOCATION, MIN, NOW, NY, PLACE_ID } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

const HOME: LocationRef = { ...HOME_LOCATION };
const PARK: LocationRef = { placeId: PLACE_ID, name: 'Park' };
const cp = (...codes: number[]) => String.fromCodePoint(...codes);
const ZW = cp(0x200b);
const newPlace = (name: string) => ({
  ...initialFormState(HOME),
  location: { choice: { kind: 'new' as const, name }, makeDefault: false },
});

describe('F-16.12 the form carries the default location and resolves the choice', () => {
  test('F-16.12 an untouched form carries the default location that is shown (Home)', () => {
    const s = initialFormState(HOME);
    expect(s.location.choice).toEqual({ kind: 'saved', placeId: 'home', name: 'Home' });
    expect(s.location.makeDefault).toBe(false);
    expect(s.time).toEqual({ mode: 'now' });
    expect(s.comment).toBe('');
  });
  test('F-16.12 with a temporary default, the form starts on that place', () => {
    expect(initialFormState(PARK).location.choice).toEqual({ kind: 'saved', placeId: PLACE_ID, name: 'Park' });
  });
  test('F-16.12 saved: the ref is returned and findOrAddPlace is not called', async () => {
    const findOrAddPlace = vi.fn();
    const out = await resolveLocation({ kind: 'saved', placeId: PLACE_ID, name: 'Park' }, { findOrAddPlace } as never);
    expect(out).toEqual(PARK);
    expect(findOrAddPlace).not.toHaveBeenCalled();
  });
  test('F-16.12 new: findOrAddPlace is called exactly once with the typed name and its place is used', async () => {
    const findOrAddPlace = vi.fn(async (_n: string) => ({ place: { id: PLACE_ID, name: 'Park' }, created: true }));
    const out = await resolveLocation({ kind: 'new', name: 'Park' }, { findOrAddPlace } as never);
    expect(findOrAddPlace).toHaveBeenCalledTimes(1);
    expect(findOrAddPlace).toHaveBeenCalledWith('Park');
    expect(out).toEqual({ placeId: PLACE_ID, name: 'Park' });
  });
  test('F-16.12 new with a case variant of a saved place uses the saved place (real repository: no second place)', async () => {
    const h = await openHarness();
    const park = await h.settings.addPlace('Park');
    const out = await resolveLocation({ kind: 'new', name: '  pARK ' }, h.settings);
    expect(out).toEqual({ placeId: park.id, name: 'Park' });
    expect((await h.settings.listPlaces()).map((p) => p.name)).toEqual(['Home', 'Park']);
  });
  test('F-16.12 snapshot: the stored ref comes back unchanged (a null id too) and nothing is written', async () => {
    const findOrAddPlace = vi.fn();
    const ref = { placeId: null, name: 'Old spot' } as const;
    expect(await resolveLocation({ kind: 'snapshot', ref }, { findOrAddPlace } as never)).toEqual(ref);
    expect(findOrAddPlace).not.toHaveBeenCalled();
  });
});

describe('F-16.22 client check agrees with the repository on the same new-place name', () => {
  const visible = (n: number) => 'a'.repeat(n);
  const inputs: Array<[string, string, boolean]> = [
    ['80 visible chars', visible(PLACE_NAME_MAX), true],
    ['80 visible chars plus 10 zero-width chars', visible(PLACE_NAME_MAX) + ZW.repeat(10), true],
    ['81 visible chars', visible(PLACE_NAME_MAX + 1), false],
    ['81 visible chars among zero-width chars', ZW + visible(PLACE_NAME_MAX + 1) + ZW, false],
    ['empty', '', false],
    ['spaces only', '    ', false],
    ['zero-width only', ZW.repeat(5), false],
    ['hangul filler U+3164 only (#24)', cp(0x3164), false],
    ['hangul choseong filler U+115F only (#24)', cp(0x115f), false],
    ['blank braille U+2800 only (#24)', cp(0x2800), false],
    ['a name with a line break is cleaned, not rejected', 'Park\nB', true],
  ];
  test.each(inputs)('F-16.22 %s: client check and findOrAddPlace accept or reject together', async (_label, name, ok) => {
    const clientOk = checkCommon(newPlace(name), NOW).filter((i: { field: string }) => i.field === 'location').length === 0;
    const h = await openHarness();
    let repoOk = true;
    try {
      await h.settings.findOrAddPlace(name);
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      repoOk = false;
    }
    expect(clientOk).toBe(ok);
    expect(repoOk).toBe(ok);
  });
  test('F-16.22 issue codes: too long and empty are location/length, no visible char is location/no-visible', () => {
    expect(checkCommon(newPlace('a'.repeat(81)), NOW)).toContainEqual({ field: 'location', code: 'length' });
    expect(checkCommon(newPlace(''), NOW)).toContainEqual({ field: 'location', code: 'length' });
    expect(checkCommon(newPlace(cp(0x3164)), NOW)).toContainEqual({ field: 'location', code: 'no-visible' });
    expect(checkCommon(newPlace(ZW.repeat(3)), NOW)).toContainEqual({ field: 'location', code: 'no-visible' });
  });
});

describe('F-08.2 comment state', () => {
  const withComment = (comment: string) => ({ ...initialFormState(HOME), comment });
  test('F-08.2 whitespace only becomes an empty comment in the entry input', () => {
    expect(buildDiaperInput('wet', withComment('  \n\t '), HOME).comment).toBe('');
  });
  test('F-08.2 the comment is trimmed and CRLF becomes LF', () => {
    expect(buildDiaperInput('wet', withComment('  a\r\nb  '), HOME).comment).toBe('a\nb');
  });
  test('F-08.2 1000 characters pass; 1001 give comment/too-long', () => {
    expect(checkCommon(withComment('x'.repeat(COMMENT_MAX)), NOW)).toEqual([]);
    expect(checkCommon(withComment('x'.repeat(COMMENT_MAX + 1)), NOW)).toEqual([{ field: 'comment', code: 'too-long' }]);
  });
  test('F-08.2 the cap is measured after normalising: 1000 chars plus 20 NULs pass, 1001 plus 20 do not', () => {
    const nul = cp(0);
    expect(checkCommon(withComment('x'.repeat(COMMENT_MAX) + nul.repeat(20)), NOW)).toEqual([]);
    expect(checkCommon(withComment('x'.repeat(COMMENT_MAX + 1) + nul.repeat(20)), NOW)).toEqual([
      { field: 'comment', code: 'too-long' },
    ]);
  });
  test('F-08.2 1500 spaces are fine (empty after normalising)', () => {
    expect(checkCommon(withComment(' '.repeat(1500)), NOW)).toEqual([]);
  });
});

describe('F-06.13 isDirty', () => {
  const init = initialFormState(HOME);
  test('F-06.13 an untouched form is not dirty', () => {
    expect(isDirty(initialFormState(HOME), init)).toBe(false);
  });
  test('F-06.13 a time chip makes it dirty', () => {
    expect(isDirty({ ...init, time: chooseOffset(15, NOW) }, init)).toBe(true);
  });
  test('F-06.13 a different place, a new place, or the "until I clear it" box makes it dirty', () => {
    const park = { choice: { kind: 'saved' as const, placeId: PLACE_ID, name: 'Park' }, makeDefault: false };
    expect(isDirty({ ...init, location: park }, init)).toBe(true);
    expect(isDirty(newPlace('Zoo'), init)).toBe(true);
    expect(isDirty({ ...init, location: { ...init.location, makeDefault: true } }, init)).toBe(true);
  });
  test('F-06.13 a comment makes it dirty', () => {
    expect(isDirty({ ...init, comment: 'x' }, init)).toBe(true);
  });
  test('F-06.13 going back to the initial values is clean again', () => {
    const dirty = { ...init, comment: 'x', time: chooseOffset(5, NOW) };
    expect(isDirty(dirty, init)).toBe(true);
    expect(isDirty({ ...dirty, comment: '', time: { mode: 'now' as const } }, init)).toBe(false);
  });
});

describe('F-03.3 diaper input', () => {
  test.each(['wet', 'dirty', 'both'] as const)('F-03.3 %s builds { kind: diaper, details: { type } } with the common fields', (type) => {
    const input = buildDiaperInput(type, { ...initialFormState(HOME), comment: 'note' }, PARK);
    expect(input).toMatchObject({ kind: 'diaper', details: { type }, location: PARK, comment: 'note' });
  });
  test('F-03.3 time now omits start (the repository stamps now())', () => {
    expect(buildDiaperInput('wet', initialFormState(HOME), HOME).start).toBeUndefined();
  });
  test('F-03.3 a 15 min chip tapped at NOW sets start = NOW - 15 min', () => {
    const s = { ...initialFormState(HOME), time: chooseOffset(15, NOW) };
    expect(buildDiaperInput('both', s, HOME).start).toBe(NOW - 15 * MIN);
  });
  test('F-03.3 the built input is a valid diaper once the repository stamps it (user mode)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(buildDiaperInput('dirty', initialFormState(HOME), HOME));
    expect(validateEntry(entry, { now: NOW, mode: 'user' })).toEqual([]);
    expect(entry.start).toBe(NOW);
    expect(entry.startZone).toBe(NY);
  });
  test('F-06.7 a future time on the form is a start/future issue', () => {
    const s = { ...initialFormState(HOME), time: { mode: 'at' as const, at: NOW + 10 * MIN, via: 'picker' as const } };
    expect(checkCommon(s, NOW)).toEqual([{ field: 'start', code: 'future' }]);
  });
});
