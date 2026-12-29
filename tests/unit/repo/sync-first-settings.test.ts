// sync-and-server.md section 5.1: settings that change on a phone in its first sync are listed when that sync ends.
// Here as notice data only (the import's SettingChange shapes); the texts are piece 6. Made-up data only.
import { describe, expect, test } from 'vitest';
import { OTHER_DEVICE_ID } from '../../fixtures/builders';
import { CHI, NY, PLACE_ID, eid, fDiaper, fHome, fHomeZone, fPlace, fSetting } from '../../fixtures/export-builders';
import { BABY, fBaby } from '../../fixtures/growth-outing';
import {
  OTHER_SERVER, R, SERVER, TOKEN, fetched, item, noticesOf, openPhone, prepare, reply, restart, result, row,
  type Phone,
} from '../../fixtures/sync';

/** A phone that has just been connected and never synced. */
async function joining(): Promise<Phone> {
  const h = await openPhone();
  await h.sync.connect({ token: TOKEN, deviceId: h.deviceId, server: SERVER });
  return h;
}
type Records = Parameters<typeof fetched>[1];
async function round(h: Phone, records: Records, over: Parameters<typeof fetched>[2] = {}) {
  const sent = await prepare(h);
  return h.sync.apply(sent, fetched(sent, records, over));
}
const changes = async (h: Phone) => (await noticesOf(h, 'setting')).map((n) => n.change);
const zone = (rev: number, value = CHI) => ({ table: 'sharedSettings' as const, rev, record: fHomeZone(value) });
const parent = `parentName:${OTHER_DEVICE_ID}`;

describe('D-11 settings changed by the first sync are listed when it ends (5.1)', () => {
  test('D-11 the home time zone chosen on the other phone', async () => {
    const h = await joining();
    await round(h, [zone(R(1))]);
    const list = await noticesOf(h, 'setting');
    expect(list).toMatchObject([{ change: { what: 'homeZone', to: CHI }, medicine: false, other: null, answers: ['ok'] }]);
  });

  test('F-16 F-19 F-09 D-12 home name, temporary place, baby, parent names and pair answers, as the import lists them', async () => {
    const h = await joining();
    await round(h, [
      { table: 'places', rev: R(1), record: fHome({ name: 'Apartment' }) },
      { table: 'sharedSettings', rev: R(2), record: fSetting('tempLocation', { placeId: null, name: 'Grandma' }) },
      { table: 'sharedSettings', rev: R(3), record: fBaby() },
      { table: 'sharedSettings', rev: R(4), record: fSetting(parent, 'Robin') },
      { table: 'sharedSettings', rev: R(5), record: fSetting(`pair:gone:${eid(1)}`, true) },
    ]);
    expect(await changes(h)).toEqual([
      { what: 'homeName', to: 'Apartment' },
      { what: 'tempLocation', to: 'Grandma' },
      { what: 'baby', to: BABY },
      { what: 'parentNames', count: 1 },
      { what: 'pairAnswers', count: 1 },
    ]);
  });

  test('D-09 settings equal to this phone\'s, other places and entries give nothing', async () => {
    const h = await joining();
    await round(h, [
      zone(R(1), NY),
      { table: 'places', rev: R(2), record: fHome() },
      { table: 'places', rev: R(3), record: fPlace(PLACE_ID, 'Park') },
      { table: 'sharedSettings', rev: R(4), record: fSetting('tempLocation', null) },
      { rev: R(5), record: fDiaper(1) },
    ]);
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-11 D-07 nothing is listed while pages are left; the list comes with the last one, also after a restart', async () => {
    let h = await joining();
    await round(h, [zone(R(1))], { more: true });
    expect(await changes(h)).toEqual([]);
    h = await restart(h);
    await round(h, [{ rev: R(2), record: fDiaper(1) }]);
    expect(await changes(h)).toEqual([{ what: 'homeZone', to: CHI }]);
  });

  test('D-11 a setting of this phone that the server does not take is listed with the server\'s value', async () => {
    const h = await joining();
    await h.settings.setHomeZone(CHI);
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, {
      results: [result(item(sent, 'homeZone')!, 0, { outcome: 'kept', rev: R(1), record: fHomeZone(NY), lost: fHomeZone(CHI) })],
    }));
    expect(await row(h, 'homeZone', 'sharedSettings')).toMatchObject({ value: NY });
    expect(await changes(h)).toEqual([{ what: 'homeZone', to: NY }]);
  });

  test('D-11 a phone whose own settings are stored is told nothing', async () => {
    const h = await joining();
    await h.settings.setHomeZone(CHI);
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent));
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-11 D-02 a later sync lists no setting', async () => {
    const h = await joining();
    await round(h, []);
    await round(h, [zone(R(1))]);
    expect(await h.settings.getHomeZone()).toBe(CHI);
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-11 D-12 OK takes it off the list and leaves the setting', async () => {
    const h = await joining();
    await round(h, [zone(R(1))]);
    await h.sync.answer((await h.sync.notices())[0]!.key, 'ok');
    expect(await h.sync.notices()).toEqual([]);
    expect(await h.settings.getHomeZone()).toBe(CHI);
  });

  test('D-08 D-11 joining another server is a first sync with it', async () => {
    const h = await joining();
    await round(h, []);
    await h.sync.connect({ token: TOKEN, deviceId: h.deviceId, server: OTHER_SERVER }, { joinOther: true });
    await round(h, [zone(R(1))]);
    expect(await changes(h)).toEqual([{ what: 'homeZone', to: CHI }]);
  });
});
