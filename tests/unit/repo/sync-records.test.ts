// sync-and-server.md section 3.2, steps 3 and 4: fetched records (first match wins), since and seen, records stored as
// they came, and records of other app versions. Hand-made revisions: R(n) = 1,800,000,000,000 + n.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { openDb } from '../../../src/db/open';
import { IDBKeyRange } from 'fake-indexeddb';
import { MIN, NOW } from '../../fixtures/builders';
import {
  CHI, PLACE_ID, eid, fDiaper, fHome, fHomeZone, fPlace, fSleep, tomb, type Rec,
} from '../../fixtures/export-builders';
import { rawDump } from '../../fixtures/backup-harness';
import { oldDatabase } from '../../fixtures/old-database';
import { product } from '../../fixtures/phase-1b';
import {
  R, connectedPhone, fetched, item, noticesOf, prepare, pull, put, putSynced, reply, result, row, stored,
} from '../../fixtures/sync';

afterEach(() => vi.restoreAllMocks());

const ID = eid(1);
const theirs = (over: Rec = {}) => fDiaper(1, { comment: 'theirs', ...over });
/** A record this app can't read: the details of a diaper are missing. */
const unreadable = (over: Rec = {}) => ({ ...fDiaper(1, over), details: null });

describe('D-04 a fetched record, row by row', () => {
  test('D-04 none here: added, sent, localSeq 1, with the rev of the reply', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: theirs() }]);
    expect(await row(h, ID)).toEqual({ ...theirs(), rev: R(1), dirty: 0, localSeq: 1 });
  });

  test('D-05 none here and deleted: stored as a tombstone', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: tomb(theirs()) }]);
    expect(await row(h, ID)).toMatchObject({ deleted: 1, dirty: 0 });
    expect(await h.entries.get(ID)).toBeUndefined();
  });

  test('D-07 a damaged row is replaced', async () => {
    const h = await connectedPhone();
    await putSynced(h, unreadable(), R(1));
    await pull(h, [{ rev: R(1), record: theirs() }]); // even at the same rev: damaged comes before "same or higher"
    expect(await row(h, ID)).toMatchObject({ comment: 'theirs', details: { type: 'wet' }, dirty: 0, localSeq: 3 });
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-05 a damaged row that was deleted stays deleted, and that is unsent', async () => {
    const h = await connectedPhone();
    await putSynced(h, unreadable({ deleted: 1 }), R(1));
    await pull(h, [{ rev: R(2), record: theirs() }]);
    expect(await row(h, ID)).toMatchObject({ deleted: 1, comment: 'theirs', rev: R(2), dirty: 1 });
  });

  test('D-07 a damaged row with an unsent change is replaced and listed as repaired', async () => {
    const h = await connectedPhone();
    await put(h, unreadable({ rev: R(1) }), { localSeq: 2 });
    await pull(h, [{ rev: R(2), record: theirs() }]);
    expect(await row(h, ID)).toMatchObject({ comment: 'theirs', dirty: 0 });
    expect((await noticesOf(h, 'repaired')).map((n) => n.id)).toEqual([ID]);
  });

  test('D-11 an untouched Home is replaced although it is marked unsent: sent, localSeq + 1', async () => {
    const h = await connectedPhone();
    await pull(h, [{ table: 'places', rev: R(1), record: fHome({ name: 'Apartment' }) }]);
    expect(await row(h, 'home', 'places')).toMatchObject({ name: 'Apartment', rev: R(1), dirty: 0, localSeq: 2 });
  });

  test('D-11 SYNC-16 an untouched home time zone takes the one chosen on the other phone', async () => {
    const h = await connectedPhone();
    await pull(h, [{ table: 'sharedSettings', rev: R(1), record: fHomeZone(CHI) }]);
    expect(await h.settings.getHomeZone()).toBe(CHI);
    expect(await row(h, 'homeZone', 'sharedSettings')).toMatchObject({ dirty: 0, localSeq: 2 });
  });

  test('D-11 a home time zone chosen here is not an untouched default: it is skipped and sent', async () => {
    const h = await connectedPhone();
    const sent = await prepare(h);
    await h.settings.setHomeZone('America/Denver'); // unsent when the reply arrives
    const before = await row(h, 'homeZone', 'sharedSettings');
    await h.sync.apply(sent, fetched(sent, [{ table: 'sharedSettings', rev: R(1), record: fHomeZone(CHI) }]));
    expect(await row(h, 'homeZone', 'sharedSettings')).toEqual(before);
  });

  test('D-07 an unsent change is skipped, also by a higher rev', async () => {
    const h = await connectedPhone();
    const sent = await prepare(h);
    await put(h, fDiaper(1, { rev: R(1), comment: 'mine' }), { localSeq: 2 }); // unsent when the reply arrives
    const before = await row(h, ID);
    await h.sync.apply(sent, fetched(sent, [{ rev: R(50), record: theirs() }]));
    expect(await row(h, ID)).toEqual(before);
  });

  test.each([R(10), R(9)])('D-04 rev %s is the same as or older than the row: skipped', async (rev) => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1, { comment: 'mine' }), R(10));
    const before = await row(h, ID);
    await pull(h, [{ rev, record: theirs() }]);
    expect(await row(h, ID)).toEqual(before);
  });

  test('D-04 an equal record with a higher rev: only rev is set, localSeq stays', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(10), { localSeq: 4 });
    const before = await row(h, ID);
    await pull(h, [{ rev: R(11), record: fDiaper(1) }]);
    expect(await row(h, ID)).toEqual({ ...before, rev: R(11) });
  });

  test('D-04 any other record replaces the row and raises localSeq', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(10), { localSeq: 4 });
    await pull(h, [{ rev: R(11), record: theirs() }]);
    expect(await row(h, ID)).toMatchObject({ comment: 'theirs', rev: R(11), dirty: 0, localSeq: 5 });
  });

  test('D-04 SYNC-06 the order comes from rev alone: an older updatedAt with a higher rev replaces the row', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1, { updatedAt: NOW + 10 * MIN }), R(10));
    await pull(h, [{ rev: R(11), record: theirs({ updatedAt: NOW - 10 * MIN }) }]);
    expect(await row(h, ID)).toMatchObject({ comment: 'theirs', updatedAt: NOW - 10 * MIN });
  });

  test('D-07 a stored localSeq that is not a whole number restarts at 1 when the row is replaced', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(10), { localSeq: '3' });
    await pull(h, [{ rev: R(11), record: theirs() }]);
    expect((await row(h, ID)).localSeq).toBe(1);
  });

  test('SYNC-02 the same record fetched in two rounds is one row', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: theirs() }]);
    await pull(h, [{ rev: R(1), record: theirs() }]);
    expect(await h.db.entries.count()).toBe(1);
  });

  test('D-05 records are ignored when the request did not pull', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(2), R(5)); // something to offer, so this request has pull: false
    const first = await prepare(h);
    await h.sync.apply(first, reply(first, { stop: 'lost-changes', results: [] }));
    const offers = await prepare(h);
    expect(offers.request.pull).toBe(false);
    await h.sync.apply(offers, reply(offers, { records: [{ table: 'entries', rev: R(40), record: theirs() }], since: R(40) }));
    expect(await row(h, ID)).toBeUndefined();
    expect((await stored(h)).since).toBe(0);
  });

  test('F-21 a fetched medicine entry never arrives with a confirmed dose', async () => {
    const h = await connectedPhone();
    const record = { ...fDiaper(1), kind: 'medicine', details: { medicineName: 'Sample', medicineProductId: eid(5), dose: { value: 2, unit: 'ml' }, temperatureEntryId: null }, doseHistoryConfirmed: 1 };
    await pull(h, [{ table: 'sharedSettings', rev: R(1), record: product(eid(5), 'Sample') }, { rev: R(2), record }]);
    expect((await row(h, ID)).doseHistoryConfirmed).toBeUndefined();
  });
});

describe('D-04 since and seen', () => {
  test('D-04 since takes the reply value and seen the highest rev of the records', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(3), record: fDiaper(1) }, { rev: R(7), record: fDiaper(2) }]);
    expect(await stored(h)).toMatchObject({ since: R(7), seen: R(7) });
  });

  test('D-04 seen also takes the rev of a result, and since does not', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1));
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, { rev: R(90) })] }));
    expect(await stored(h)).toMatchObject({ since: 0, seen: R(90) });
  });

  test('D-04 seen never goes down', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(9), record: fDiaper(1) }]);
    await put(h, fDiaper(2));
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, { rev: R(2) })] }));
    expect((await stored(h)).seen).toBe(R(9));
  });

  test('D-04 the next request asks from the new since and names the highest rev seen', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(3), record: fDiaper(1) }]);
    expect((await prepare(h)).request).toMatchObject({ since: R(3), seen: R(3), pull: true });
  });
});

describe('D-07 a record this app cannot read is stored as it came', () => {
  const came = () => ({ ...unreadable(), note: 'a field this app does not know', rev: 5, dirty: 1, localSeq: 99, doseHistoryConfirmed: 1 });
  const kept = () => ({ ...unreadable(), note: 'a field this app does not know' });

  test('D-07 its own rev, dirty, localSeq and dose confirmation are dropped: only the reply rev counts', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: came() }]);
    expect(await row(h, ID)).toEqual({ ...kept(), rev: R(1), dirty: 0, localSeq: 1 });
  });

  test('D-07 replacing a row: localSeq is the row number plus 1, not the record value', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(1), { localSeq: 4 });
    await pull(h, [{ rev: R(2), record: came() }]);
    expect(await row(h, ID)).toMatchObject({ rev: R(2), dirty: 0, localSeq: 5 });
  });

  test('D-07 the same holds for a record that comes back in a result', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1), { localSeq: 3 });
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, { outcome: 'kept', rev: R(2), record: came() })] }));
    expect(await row(h, ID)).toEqual({ ...kept(), rev: R(2), dirty: 0, localSeq: 4 });
  });

  test('D-05 the Timeline lists it as a record that cannot be read', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: came() }]);
    const day = await h.entries.listTimelineDay('2027-01-15', 'America/New_York');
    expect(day.damaged.map((d) => d.id)).toEqual([ID]);
  });

  test('D-07 it is never sent and is counted as damaged', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: came() }]);
    expect((await prepare(h)).request.push).toEqual([]);
    expect((await h.sync.counts()).damaged).toBe(1);
  });

  test('D-07 a damaged row that is marked unsent is not sent either', async () => {
    const h = await connectedPhone();
    await put(h, unreadable());
    await put(h, fDiaper(2));
    expect((await prepare(h)).request.push.map((i) => i.record.id)).toEqual([eid(2)]);
  });

  test('N-07 D-07 it survives a data upgrade: still there, same content, still sent, same rev and localSeq', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: came() }]);
    const before = await row(h, ID);
    const old = await oldDatabase(3, { entries: [before] });
    const db = await openDb({ name: old.name, indexedDB: old.factory, IDBKeyRange });
    db.close();
    const after = (await rawDump(old.factory, old.name)).entries.find((r) => r.id === ID);
    expect(after).toEqual({ ...before, schemaVersion: SCHEMA_VERSION });
  });
});

describe('N-07 records of another app version', () => {
  test.each([1, 2, 3])('N-07 a version %s record is migrated on arrival', async (version) => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: { ...fSleep(1), schemaVersion: version } }]);
    expect(await row(h, ID)).toEqual({ ...fSleep(1), schemaVersion: SCHEMA_VERSION, rev: R(1), dirty: 0, localSeq: 1 });
  });

  test('N-07 an older record equal to the row after migration only sets rev', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(1), { localSeq: 4 });
    await pull(h, [{ rev: R(2), record: { ...fDiaper(1), schemaVersion: 2 } }]);
    expect(await row(h, ID)).toMatchObject({ rev: R(2), localSeq: 4, schemaVersion: SCHEMA_VERSION });
  });

  test('N-07 a newer record is not stored, and since does not pass it', async () => {
    const h = await connectedPhone();
    const sent = await prepare(h);
    const newer = { ...fDiaper(2), schemaVersion: SCHEMA_VERSION + 1 };
    const applied = await h.sync.apply(sent, fetched(sent, [{ rev: R(1), record: fDiaper(1) }, { rev: R(2), record: newer }]));
    expect(applied?.stop).toBe('update-app');
    expect(await row(h, eid(2))).toBeUndefined();
    expect(await row(h, ID)).toBeDefined();
    expect((await stored(h)).since).toBeLessThan(R(2));
  });

  test('N-07 a newer record in a result is not applied: the row stays unsent and the version not taken is listed', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1, { comment: 'mine' }), { localSeq: 3 });
    const sent = await prepare(h);
    const before = await row(h, ID);
    await h.sync.apply(sent, reply(sent, {
      results: [result(item(sent, ID)!, 0, { outcome: 'kept', rev: R(2), record: { ...theirs(), schemaVersion: SCHEMA_VERSION + 1 }, lost: item(sent, ID)!.record })],
    }));
    expect(await row(h, ID)).toEqual(before);
    expect((await noticesOf(h, 'changed')).map((n) => n.other?.comment)).toEqual(['mine']);
  });

  test('N-07 stop update-app: what came before it is applied and the reply says stop', async () => {
    const h = await connectedPhone();
    await put(h, fPlace(PLACE_ID, 'Park'), {}, 'places');
    const sent = await prepare(h);
    const applied = await h.sync.apply(sent, fetched(sent, [{ rev: R(1), record: fDiaper(1) }], { stop: 'update-app' }));
    expect(applied).toMatchObject({ stop: 'update-app', more: false });
    expect((await row(h, PLACE_ID, 'places')).dirty).toBe(0);
    expect((await stored(h)).since).toBe(R(1));
  });
});
