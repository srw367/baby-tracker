// sync-and-server.md sections 3.2 (what is sent), 3.3 (request ids, phone number, connecting) and 5.1 (defaults).
import { describe, expect, test, vi } from 'vitest';
import { NOW, MIN, OTHER_DEVICE_ID } from '../../fixtures/builders';
import {
  CHI, PLACE_ID, eid, fDiaper, fHomeZone, fPlace, fSetting, tomb, type Rec,
} from '../../fixtures/export-builders';
import { UUID_V4 } from '../../fixtures/harness';
import {
  APP, OTHER_SERVER, R, SERVER, TOKEN, connectedPhone, dump, failWrite, ids, item, itemId, openPhone, prepare, put, putSynced, reply,
  restart, row, setState, stored, type Phone,
} from '../../fixtures/sync';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const pairKey = (kind: string, a: string, b?: string) => `pair:${kind}:${a}${b ? `:${b}` : ''}`;

async function manyEntries(h: Phone, n: number, over: Rec = {}): Promise<string[]> {
  const rows: Rec[] = Array.from({ length: n }, (_, i) => ({ ...fDiaper(i + 1, over), dirty: 1, localSeq: 1 }));
  await h.db.entries.bulkPut(rows as never[]);
  return rows.map((r) => r.id as string);
}

/** Sends and stores batches until nothing is unsent; returns the push of each request. */
async function drain(h: Phone) {
  const batches = [];
  for (let turn = 0; turn < 20; turn++) {
    const sent = await prepare(h);
    if (sent.request.push.length === 0) return batches;
    batches.push(sent.request.push);
    await h.sync.apply(sent, reply(sent));
  }
  throw new Error('never drained');
}

describe('D-02 nothing is asked for before the phone is connected', () => {
  test('D-02 P-01 prepare gives no request and writes nothing', async () => {
    const h = await openPhone();
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    const before = await dump(h);
    expect(await h.sync.prepare({ appVersion: APP })).toBeNull();
    expect(await dump(h)).toEqual(before);
    expect(await h.sync.state()).toBeNull();
  });
});

describe('D-04 what a request holds', () => {
  test('D-04 the frame: protocol 1, data version 4, app version, server, phone number, since, seen, pull', async () => {
    const h = await connectedPhone();
    const sent = await prepare(h);
    expect(sent.token).toBe(TOKEN);
    expect(sent.request).toMatchObject({ protocol: 1, schemaVersion: 4, appVersion: APP, server: SERVER, since: 0, seen: 0, pull: true, push: [] });
    expect(sent.request.phoneNo).toMatch(UUID_V4);
  });

  test('D-04 an item: the table, the row rev as base, localSeq as seq, the record without rev, dirty, localSeq', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1, { rev: R(4) }), { localSeq: 6, doseHistoryConfirmed: 1 });
    const { rev: _rev, ...record } = fDiaper(1);
    expect((await prepare(h)).request.push).toEqual([{ table: 'entries', base: R(4), seq: 6, record }]);
  });

  test('D-04 a new record has base null, and a deletion is sent like any change', async () => {
    const h = await connectedPhone();
    await put(h, tomb(fDiaper(1)), { localSeq: 2 });
    expect(item(await prepare(h), eid(1))).toMatchObject({ base: null, seq: 2, record: { deleted: 1 } });
  });

  test('D-04 a sent row is not sent again', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(1));
    expect((await prepare(h)).request.push).toEqual([]);
  });

  test('D-02 settings go first, then places, then entries', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1));
    await put(h, fPlace(PLACE_ID, 'Park'), {}, 'places');
    await put(h, fSetting(`parentName:${OTHER_DEVICE_ID}`, 'Robin'), {}, 'sharedSettings');
    expect((await prepare(h)).request.push.map((i) => i.table)).toEqual(['sharedSettings', 'places', 'entries']);
  });

  test('D-11 untouched defaults are not sent and do not count as waiting', async () => {
    const h = await connectedPhone();
    expect((await prepare(h)).request.push).toEqual([]);
    expect((await h.sync.counts()).waiting).toBe(0);
  });

  test('D-11 a default that was changed is sent and counts', async () => {
    const h = await connectedPhone();
    await h.settings.setHomeZone(CHI);
    expect(ids(await prepare(h))).toEqual(['homeZone']);
    expect((await h.sync.counts()).waiting).toBe(1);
  });

  test('D-07 SYNC-05 rows logged before connecting, and before a restart, are all sent', async () => {
    let h = await openPhone();
    for (let i = 0; i < 3; i++) await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    h = await restart(h);
    await h.sync.connect({ token: TOKEN, deviceId: h.deviceId, server: SERVER });
    expect((await prepare(h)).request.push).toHaveLength(3);
    expect((await h.sync.counts()).waiting).toBe(3);
  });

  test('D-07 the request is read in one go: it names the localSeq it read, not a later one', async () => {
    const h = await connectedPhone();
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    const [sent] = await Promise.all([prepare(h), h.entries.update(entry.id, { comment: 'at the same moment' })]);
    const i = item(sent, entry.id)!;
    expect([i.seq, i.record.comment]).toEqual(i.seq === 1 ? [1, ''] : [2, 'at the same moment']);
  });
});

describe('D-02 batches', () => {
  test('D-02 450 unsent entries go as 200, 200 and 50, each once', async () => {
    const h = await connectedPhone();
    const all = await manyEntries(h, 450);
    const batches = await drain(h);
    expect(batches.map((b) => b.length)).toEqual([200, 200, 50]);
    expect(batches.flat().map(itemId).sort()).toEqual([...all].sort());
  });

  test('D-02 a smaller limit is kept (after a 413)', async () => {
    const h = await connectedPhone();
    await manyEntries(h, 120);
    expect((await prepare(h, { limit: 50 })).request.push).toHaveLength(50);
  });

  test('D-02 a byte limit is kept, counted as UTF-8', async () => {
    const h = await connectedPhone();
    await manyEntries(h, 100, { comment: '\u4e00'.repeat(1000) }); // 3 bytes each
    const sent = await prepare(h, { maxBytes: 60_000 });
    expect(sent.request.push.length).toBeGreaterThan(0);
    expect(new TextEncoder().encode(JSON.stringify(sent.request)).length).toBeLessThanOrEqual(60_000);
  });

  test('D-07 a skipped (refused) record does not stop the others', async () => {
    const h = await connectedPhone();
    await manyEntries(h, 3);
    const sent = await prepare(h, { skip: [{ table: 'entries', id: eid(2) }] });
    expect(ids(sent).sort()).toEqual([eid(1), eid(3)]);
  });

  test('D-12 a pair record goes in one request with the unsent entry it names', async () => {
    const h = await connectedPhone();
    await manyEntries(h, 10);
    await put(h, fSetting(pairKey('gone', eid(7)), true), {}, 'sharedSettings');
    const first = await prepare(h, { limit: 2 });
    expect(ids(first).sort()).toEqual([pairKey('gone', eid(7)), eid(7)].sort());
  });

  test('D-12 both entries of one answer go with its pair record', async () => {
    const h = await connectedPhone();
    await manyEntries(h, 10);
    await put(h, fSetting(pairKey('back', eid(9), eid(4)), true), {}, 'sharedSettings');
    const first = await prepare(h, { limit: 3 });
    expect(ids(first).sort()).toEqual([pairKey('back', eid(9), eid(4)), eid(4), eid(9)].sort());
  });

  test('D-12 150 pair records and their 150 entries: never over 200, never a record without its entry', async () => {
    const h = await connectedPhone();
    const all = await manyEntries(h, 150);
    for (const id of all) await put(h, fSetting(pairKey('gone', id), true), {}, 'sharedSettings');
    const batches = await drain(h);
    for (const batch of batches) {
      expect(batch.length).toBeLessThanOrEqual(200);
      const inBatch = new Set(batch.map(itemId));
      for (const key of [...inBatch].filter((k) => k.startsWith('pair:'))) expect(inBatch.has(key.split(':')[2]!), key).toBe(true);
    }
    expect(batches.flat()).toHaveLength(300);
  });
});

describe('D-04 request ids (3.3)', () => {
  const last = (s: { request: { requestIds: string[] } }) => s.request.requestIds.at(-1)!;

  test('D-04 the id is saved before the request leaves, at the end of the list', async () => {
    const h = await connectedPhone();
    const sent = await prepare(h);
    expect(last(sent)).toMatch(UUID_V4);
    expect((await stored(h)).requestIds).toEqual(sent.request.requestIds);
  });

  test('D-04 unanswered requests stay in the list, also over a restart', async () => {
    let h = await connectedPhone();
    const a = await prepare(h);
    const b = await prepare(h);
    h = await restart(h);
    const c = await prepare(h);
    expect(c.request.requestIds).toEqual([last(a), last(b), last(c)]);
    expect(new Set(c.request.requestIds).size).toBe(3);
  });

  test('D-04 an applied reply drops the ids before the answered one, and keeps that one and the later', async () => {
    const h = await connectedPhone();
    const a = await prepare(h);
    const b = await prepare(h);
    const c = await prepare(h);
    await h.sync.apply(b, reply(b));
    expect((await stored(h)).requestIds).toEqual([last(b), last(c)]);
    expect(last(a)).not.toBe(last(b));
  });

  test('D-04 the answered id is no longer in the list: nothing is dropped', async () => {
    const h = await connectedPhone();
    const a = await prepare(h);
    const b = await prepare(h);
    await h.sync.apply(b, reply(b));
    const c = await prepare(h);
    await h.sync.apply(a, reply(a));
    expect((await stored(h)).requestIds).toEqual([last(b), last(c)]);
  });

  test('D-04 a lost-changes reply also drops the earlier ids', async () => {
    const h = await connectedPhone();
    await prepare(h);
    const b = await prepare(h);
    await h.sync.apply(b, reply(b, { stop: 'lost-changes', results: [] }));
    expect((await stored(h)).requestIds).toEqual([last(b)]);
  });

  test('D-04 499 ids: one more is added and the phone number stays', async () => {
    const h = await connectedPhone();
    const no = (await stored(h)).phoneNo;
    await setState(h, { requestIds: Array.from({ length: 499 }, (_, i) => uuid(1000 + i)) });
    const sent = await prepare(h);
    expect(sent.request.requestIds).toHaveLength(500);
    expect(sent.request.phoneNo).toBe(no);
  });

  test('D-04 500 ids: the phone takes a new number and starts the list again before the request', async () => {
    const h = await connectedPhone();
    const no = (await stored(h)).phoneNo;
    await setState(h, { requestIds: Array.from({ length: 500 }, (_, i) => uuid(1000 + i)), since: R(3), seen: R(4) });
    const sent = await prepare(h);
    expect(sent.request.requestIds).toHaveLength(1);
    expect(sent.request.phoneNo).not.toBe(no);
    expect(await stored(h)).toMatchObject({ phoneNo: sent.request.phoneNo, since: R(3), seen: R(4) });
  });

  test('D-04 new-number: a new phone number and an empty list; rows, since, seen and offerFrom stay', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1, { rev: R(2) }), { localSeq: 4 });
    await setState(h, { since: R(3), seen: R(4) });
    const sent = await prepare(h);
    const before = await row(h, eid(1));
    await h.sync.newNumber(sent);
    expect(await row(h, eid(1))).toEqual(before);
    const state = await stored(h);
    expect(state).toMatchObject({ requestIds: [], since: R(3), seen: R(4), token: TOKEN });
    expect(state.phoneNo).not.toBe(sent.request.phoneNo);
    expect(item(await prepare(h), eid(1))).toMatchObject({ base: R(2), seq: 4 });
  });

  test('D-04 new-number for a request made under an older number changes nothing', async () => {
    const h = await connectedPhone();
    const sent = await prepare(h);
    await h.sync.newNumber(sent);
    const once = await stored(h);
    await h.sync.newNumber(sent);
    expect(await stored(h)).toEqual(once);
  });
});

describe('D-04 new-number counts only as the answer to the newest request (3.3)', () => {
  test('D-04 N-09 a request that a later one overtook: the number and the list stay, and the phone sends again', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1));
    const first = await prepare(h);
    const second = await prepare(h);
    const before = await stored(h);
    await h.sync.newNumber(first);
    expect(await stored(h)).toEqual(before);
    const again = await prepare(h);
    expect(again.request.phoneNo).toBe(second.request.phoneNo);
    expect(ids(again)).toEqual([eid(1)]);
  });

  test('D-04 a refused request whose id a later answered one has already dropped changes nothing', async () => {
    const h = await connectedPhone();
    const first = await prepare(h);
    const second = await prepare(h);
    await h.sync.apply(second, reply(second));
    const before = await stored(h);
    await h.sync.newNumber(first);
    expect(await stored(h)).toEqual(before);
  });
});

// 1,500,000,000,000: below every number a server gives out (section 5.3, last paragraph).
const SHIFT = 1_500_000_000_000;

describe('D-04 D-09 joining another server moves the phone\'s revs apart (5.3)', () => {
  const join = (h: Phone, server = OTHER_SERVER) =>
    h.sync.connect({ token: TOKEN, deviceId: h.deviceId, server }, { joinOther: true });
  const THIRD_SERVER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  async function phoneWithRows() {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(1)); // sent
    await put(h, fDiaper(2, { rev: R(2), comment: 'unsent' }), { localSeq: 5 });
    await put(h, fDiaper(3)); // never synced
    await putSynced(h, { ...fDiaper(4), details: null }, R(4)); // damaged
    await putSynced(h, fPlace(PLACE_ID, 'Park'), R(5), {}, 'places');
    await putSynced(h, fHomeZone(CHI), R(6), {}, 'sharedSettings');
    return h;
  }
  const all = async (h: Phone) => [
    await row(h, eid(1)), await row(h, eid(2)), await row(h, eid(3)), await row(h, eid(4)),
    await row(h, PLACE_ID, 'places'), await row(h, 'homeZone', 'sharedSettings'),
  ];

  test('D-04 every row with a rev gets 1,500,000,000,000 taken off, also a damaged one; dirty and localSeq stay', async () => {
    const h = await phoneWithRows();
    const before = await all(h);
    await join(h);
    const revs = [R(1) - SHIFT, R(2) - SHIFT, null, R(4) - SHIFT, R(5) - SHIFT, R(6) - SHIFT];
    expect(await all(h)).toEqual(before.map((r, i) => ({ ...r, rev: revs[i] })));
  });

  test('D-04 a row that is moved already is not moved again', async () => {
    const h = await phoneWithRows();
    await join(h);
    const once = await all(h);
    await join(h, THIRD_SERVER);
    expect(await all(h)).toEqual(once);
  });

  test('D-04 connecting again to the same server, or not joining, moves nothing', async () => {
    const h = await phoneWithRows();
    const before = await all(h);
    await h.sync.connect({ token: TOKEN, deviceId: h.deviceId, server: SERVER });
    expect(await h.sync.connect({ token: TOKEN, deviceId: h.deviceId, server: OTHER_SERVER })).toBe('other-server');
    expect(await all(h)).toEqual(before);
  });

  test('D-04 D-07 the revs move in the transaction that saves the new server: a write that fails changes nothing', async () => {
    for (let n = 1; n <= 8; n++) {
      const h = await phoneWithRows();
      const before = await dump(h);
      failWrite(n);
      await expect(join(h)).rejects.toThrow();
      vi.restoreAllMocks();
      expect(await dump(h), `write ${n}`).toEqual(before);
    }
  });

  test('D-04 an unsent change sends the moved number as base; an offer adds the number again', async () => {
    const h = await phoneWithRows();
    await join(h);
    const unsent = await prepare(h);
    expect(item(unsent, eid(2))).toMatchObject({ base: R(2) - SHIFT });
    expect(item(unsent, eid(2))!.offer).toBeUndefined();
    await h.sync.apply(unsent, reply(unsent));
    const offers = await prepare(h);
    // eid(2) and eid(3) have the new server's rev by now, which is offered as it is; the damaged eid(4) is not offered.
    const given = (id: string) => R(1000 + ids(unsent).indexOf(id));
    expect(offers.request.push.map((i) => [itemId(i), i.offer, i.base])).toEqual([
      ['homeZone', true, R(6)],
      [PLACE_ID, true, R(5)],
      [eid(1), true, R(1)],
      [eid(2), true, given(eid(2))],
      [eid(3), true, given(eid(3))],
    ]);
  });

  test('D-05 the deletion of a row this app cannot read is still sent with base 1 after joining', async () => {
    const h = await connectedPhone();
    await put(h, { ...tomb(fDiaper(1, { rev: R(1) })), details: null }, { localSeq: 2 });
    await join(h);
    expect((await row(h, eid(1))).rev).toBe(R(1) - SHIFT);
    expect(item(await prepare(h), eid(1))).toMatchObject({ offer: true, base: 1, record: { deleted: 1 } });
  });
});

describe('P-05 connecting (3.3, 5.2, 6)', () => {
  const pair = (deviceId: string, server = SERVER, token = TOKEN) => ({ token, server, deviceId });

  test('P-05 the first connection stores token, server, a phone number, and starts from 0', async () => {
    const h = await openPhone();
    expect(await h.sync.connect(pair(h.deviceId))).toBe('connected');
    expect(await stored(h)).toMatchObject({ token: TOKEN, server: SERVER, requestIds: [], since: 0, seen: 0, offerFrom: null });
    expect((await stored(h)).phoneNo).toMatch(UUID_V4);
  });

  test('F-09 a reinstalled phone takes over the device id the server has for its name', async () => {
    const h = await openPhone();
    await h.sync.connect(pair(OTHER_DEVICE_ID));
    expect((await h.db.deviceMeta.get('deviceId'))?.value).toBe(OTHER_DEVICE_ID);
  });

  test('D-04 connecting again: new number and empty list; since, seen, offerFrom and the rows stay', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1));
    await prepare(h);
    await setState(h, { since: R(3), seen: R(4) });
    const no = (await stored(h)).phoneNo;
    const before = (await dump(h)).entries;
    await h.sync.connect(pair(h.deviceId, SERVER, 'made-up-second-token'));
    const state = await stored(h);
    expect(state).toMatchObject({ token: 'made-up-second-token', requestIds: [], since: R(3), seen: R(4) });
    expect(state.phoneNo).not.toBe(no);
    expect((await dump(h)).entries).toEqual(before);
  });

  test.each(['not-connected', 'other-server'] as const)('P-05 after %s nothing is prepared until the phone is connected again', async (reason) => {
    let h = await connectedPhone();
    await put(h, fDiaper(1));
    await h.sync.halt(await prepare(h), reason);
    h = await restart(h);
    expect(await h.sync.prepare({ appVersion: APP })).toBeNull();
    expect((await h.sync.counts()).waiting).toBe(1);
    await h.sync.connect(pair(h.deviceId));
    expect(ids(await prepare(h))).toEqual([eid(1)]);
  });

  test('D-08 another server: nothing is stored until the parent chooses to join', async () => {
    const h = await connectedPhone();
    const before = await dump(h);
    expect(await h.sync.connect(pair(h.deviceId, OTHER_SERVER))).toBe('other-server');
    expect(await dump(h)).toEqual(before);
  });

  test('D-08 joining another server starts as after lost-changes, with a new number', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(2));
    await put(h, fDiaper(2));
    await setState(h, { since: R(3), seen: R(4) });
    const no = (await stored(h)).phoneNo;
    expect(await h.sync.connect(pair(h.deviceId, OTHER_SERVER), { joinOther: true })).toBe('connected');
    const state = await stored(h);
    expect(state).toMatchObject({ server: OTHER_SERVER, since: 0, seen: 0, requestIds: [] });
    expect(state.offerFrom).not.toBeNull();
    expect(state.phoneNo).not.toBe(no);
    const sent = await prepare(h);
    expect(sent.request).toMatchObject({ pull: false, server: OTHER_SERVER });
    expect(ids(sent)).toEqual([eid(2)]); // unsent first, offers after
  });
});

describe('D-07 SYNC-07 lastSyncAt and the backup time', () => {
  test('D-07 an applied reply stores when it was, by this phone clock, and the server backup time', async () => {
    const h = await connectedPhone();
    h.clock.advance(5 * MIN);
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, { backupAt: NOW - MIN }));
    expect(await stored(h)).toMatchObject({ lastSyncAt: NOW + 5 * MIN, backupAt: NOW - MIN });
  });
});
