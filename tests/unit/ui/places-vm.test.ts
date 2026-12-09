// #5 locations: places-vm (chip order, matching, bad records) and the banner view model.
// API ASSUMPTIONS (design 3.4 and 3.6 name the behaviour but not the signatures); the implementer
// may adapt these tests if the PM agrees:
//   buildPlaceChips({ places: unknown[], selected: LocationRef, defaultLocation: LocationRef }): Chip[]
//     Chip = { placeId: 'home' | Uuid | null; name: string; selected: boolean }
//   matchPlace(places: unknown[], name: string): PlaceRecord | undefined   (tie-break of design 3.3)
//   buildTempBannerVm(temp: LocationRef | null): { hidden: boolean; text: string }
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { buildPlaceChips, buildTempBannerVm, matchPlace } from '../../../src/ui/view/places-vm';
import { DAY, DEVICE_ID, HOME_LOCATION, NOW } from '../../fixtures/builders';

const ID_A = 'aaaaaaaa-1111-4111-8111-111111111111';
const ID_B = 'bbbbbbbb-2222-4222-8222-222222222222';
const ID_C = 'cccccccc-3333-4333-8333-333333333333';

const rec = (id: string, name: unknown, over: Record<string, unknown> = {}) => ({
  id,
  name,
  schemaVersion: SCHEMA_VERSION,
  createdBy: DEVICE_ID,
  createdAt: NOW - DAY,
  updatedAt: NOW - DAY,
  rev: null,
  deleted: 0,
  dirty: 0,
  localSeq: 1,
  ...over,
});

const HOME = rec('home', 'Home');
const loc = (placeId: string | null, name: string) => ({ placeId, name }) as never;
const names = (chips: ReadonlyArray<{ name: string }>) => chips.map((c) => c.name);

describe('F-16.11 places-vm chip order', () => {
  // Keys: daycare, grandma, park, zoo. Hand-ordered: selected, default, Home, then by key.
  const places = [rec(ID_C, 'Zoo'), rec(ID_A, 'Park'), HOME, rec(ID_B, 'Grandma'), rec('dddddddd-4444-4444-8444-444444444444', 'Daycare')];

  test('F-16.11 selected first, then the default, then Home, then the rest by key', () => {
    const chips = buildPlaceChips({ places, selected: loc(ID_C, 'Zoo'), defaultLocation: loc(ID_B, 'Grandma') });
    expect(names(chips)).toEqual(['Zoo', 'Grandma', 'Home', 'Daycare', 'Park']);
    expect(chips.map((c: { selected: boolean }) => c.selected)).toEqual([true, false, false, false, false]);
  });

  test('F-16.11 when the selection is the default, Home follows it, then the rest by key', () => {
    const chips = buildPlaceChips({ places, selected: loc(ID_B, 'Grandma'), defaultLocation: loc(ID_B, 'Grandma') });
    expect(names(chips)).toEqual(['Grandma', 'Home', 'Daycare', 'Park', 'Zoo']);
  });

  test('F-16.11 default Home and selected Home: Home first, rest by key', () => {
    const chips = buildPlaceChips({ places, selected: { ...HOME_LOCATION }, defaultLocation: { ...HOME_LOCATION } });
    expect(names(chips)).toEqual(['Home', 'Daycare', 'Grandma', 'Park', 'Zoo']);
    expect(chips[0]?.selected).toBe(true);
  });

  test('F-16.11 every usable place is listed once, a removed place is not', () => {
    const chips = buildPlaceChips({
      places: [...places, rec('eeeeeeee-5555-4555-8555-555555555555', 'Gone', { deleted: 1 })],
      selected: { ...HOME_LOCATION },
      defaultLocation: { ...HOME_LOCATION },
    });
    expect(chips).toHaveLength(5);
    expect(names(chips)).not.toContain('Gone');
  });

  test('F-16.11 a snapshot location not in the list appears as the selected chip, first', () => {
    const chips = buildPlaceChips({ places, selected: loc(null, 'Beach'), defaultLocation: { ...HOME_LOCATION } });
    expect(chips[0]).toMatchObject({ placeId: null, name: 'Beach', selected: true });
    expect(chips.filter((c: { selected: boolean }) => c.selected)).toHaveLength(1);
    expect(names(chips)).toEqual(['Beach', 'Home', 'Daycare', 'Grandma', 'Park', 'Zoo']);
  });
});

describe('F-16.16 places-vm skips bad records', () => {
  const bad: unknown[] = [
    rec(ID_A, 42),
    rec(ID_B, ''),
    rec(ID_C, 'A\nB'),
    rec('not-a-uuid', 'Bad id'),
    (() => {
      const r = rec('eeeeeeee-5555-4555-8555-555555555555', 'No flag');
      delete (r as Record<string, unknown>).deleted;
      return r;
    })(),
    null,
    'junk',
  ];

  test('F-16.16 buildPlaceChips does not throw and lists only the usable places', () => {
    const input = [...bad, HOME, rec('ffffffff-6666-4666-8666-666666666666', 'Park')];
    const copy = structuredClone(input);
    const chips = buildPlaceChips({ places: input, selected: { ...HOME_LOCATION }, defaultLocation: { ...HOME_LOCATION } });
    expect(names(chips)).toEqual(['Home', 'Park']);
    expect(input).toEqual(copy);
  });

  test('F-16.16 matchPlace does not throw on bad records and never matches them', () => {
    expect(matchPlace(bad, 'No flag')).toBeUndefined();
    expect(matchPlace(bad, 'Bad id')).toBeUndefined();
    expect(matchPlace([...bad, HOME], 'home')?.id).toBe('home');
  });
});

describe('F-16.18 places-vm matching uses the tie-break', () => {
  test('F-16.18 home first', () => {
    const places = [rec(ID_A, 'Home', { createdAt: NOW - 9 * DAY }), rec('home', 'Home')];
    expect(matchPlace(places, 'HOME')?.id).toBe('home');
  });

  test('F-16.18 then the oldest createdAt', () => {
    const places = [rec(ID_A, 'Park', { createdAt: NOW - DAY }), rec(ID_B, 'park', { createdAt: NOW - 2 * DAY })];
    expect(matchPlace(places, 'PARK')?.id).toBe(ID_B);
  });

  test('F-16.18 then the smallest id', () => {
    const places = [rec(ID_B, 'Park'), rec(ID_A, 'park')];
    expect(matchPlace(places, 'Park')?.id).toBe(ID_A);
  });

  test('F-16.18 the chip row still lists every usable place sharing a key', () => {
    const places = [HOME, rec(ID_A, 'Park'), rec(ID_B, 'park')];
    const chips = buildPlaceChips({ places, selected: { ...HOME_LOCATION }, defaultLocation: { ...HOME_LOCATION } });
    expect(chips).toHaveLength(3);
  });
});

describe('F-19.7 temporary-default banner view model', () => {
  test('F-19.7 set: visible with "At: X — default for new entries until cleared"', () => {
    const vm = buildTempBannerVm(loc(ID_A, "Grandma's house"));
    expect(vm.hidden).toBe(false);
    expect(vm.text).toBe("At: Grandma's house — default for new entries until cleared");
  });

  test('F-19.7 null: hidden', () => {
    expect(buildTempBannerVm(null).hidden).toBe(true);
  });
});
