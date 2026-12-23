// #133 Settings home time zone (D-11): the zone list and its plain words. Pure; no host zone is read.
import { describe, expect, test } from 'vitest';
import { otherZones, US_ZONES, zoneChoices, zoneName, zoneNowText } from '../../../src/ui/view/zone-vm';

const at = (iso: string): number => Date.parse(iso);
const known = () => ['Africa/Abidjan', 'America/Chicago', 'America/Detroit', 'America/New_York', 'Asia/Kolkata', 'Pacific/Honolulu'];
const US_IDS = US_ZONES.map((z) => z.zone);

describe('D-11 the zones offered in Settings', () => {
  test('D-11.8 US zones come in plain names and this order', () => {
    expect(US_ZONES).toEqual([
      { zone: 'America/New_York', name: 'Eastern' },
      { zone: 'America/Chicago', name: 'Central' },
      { zone: 'America/Denver', name: 'Mountain' },
      { zone: 'America/Phoenix', name: 'Arizona' },
      { zone: 'America/Los_Angeles', name: 'Pacific' },
      { zone: 'America/Anchorage', name: 'Alaska' },
      { zone: 'Pacific/Honolulu', name: 'Hawaii' },
    ]);
  });
  test('D-11.8 the other zones are every zone the phone knows except the seven US ones', () => {
    expect(otherZones(known, 'America/New_York')).toEqual(['Africa/Abidjan', 'America/Detroit', 'Asia/Kolkata']);
  });
  test('D-11.8 this runtime offers its whole built-in list', () => {
    const all = otherZones(Intl.supportedValuesOf && (() => Intl.supportedValuesOf('timeZone')), 'America/New_York');
    expect(all.length).toBeGreaterThan(300);
    expect(all).toContain('Europe/London');
    for (const id of US_IDS) expect(all).not.toContain(id);
  });
  test.each([
    ['missing', undefined],
    ['throwing', () => { throw new RangeError('no list'); }],
    ['empty', () => []],
  ])('D-11.8 with the built-in list %s, a short list of world zones and the phone zone is offered', (_n, supported) => {
    const all = otherZones(supported as (() => string[]) | undefined, 'Asia/Kathmandu');
    expect(all).toContain('Europe/London');
    expect(all).toContain('Asia/Tokyo');
    expect(all).toContain('Asia/Kathmandu');
    for (const id of US_IDS) expect(all).not.toContain(id);
    expect(new Set(all).size).toBe(all.length);
  });
  test('D-11.9 a stored zone that is not in the list (from an import) is offered first among the others', () => {
    for (const odd of ['US/Pacific', '+05:30']) {
      const c = zoneChoices(odd, otherZones(known, 'America/New_York'));
      expect(c.other[0]).toEqual({ zone: odd, name: odd });
      expect(c.us).toEqual(US_ZONES);
    }
  });
  test('D-11.9 a listed stored zone is not offered twice', () => {
    for (const z of ['America/Chicago', 'Asia/Kolkata']) {
      const c = zoneChoices(z, otherZones(known, 'America/New_York'));
      expect([...c.us, ...c.other].filter((o) => o.zone === z)).toHaveLength(1);
    }
  });
  test('D-11.8 plain words: the US name, or the zone id without underscores', () => {
    expect(zoneName('America/Phoenix')).toBe('Arizona');
    expect(zoneName('America/Argentina/Buenos_Aires')).toBe('America/Argentina/Buenos Aires');
  });
  test('D-11.10 the current zone line has the zone and its time now, across daylight saving', () => {
    expect(zoneNowText('America/New_York', at('2027-01-16T04:05:00Z'))).toBe('Eastern · 11:05 PM');
    expect(zoneNowText('America/New_York', at('2027-07-16T03:05:00Z'))).toBe('Eastern · 11:05 PM');
    expect(zoneNowText('America/Phoenix', at('2027-07-16T03:05:00Z'))).toBe('Arizona · 8:05 PM');
    expect(zoneNowText('Asia/Kolkata', at('2027-01-16T03:00:00Z'))).toBe('Asia/Kolkata · 8:30 AM');
    expect(zoneNowText('+05:30', at('2027-01-16T03:00:00Z'))).toBe('+05:30 · 8:30 AM');
  });
});
