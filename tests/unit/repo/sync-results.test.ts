// sync-and-server.md section 3.2, steps 1 and 2: every row of the results table, unchanged and changed meanwhile.
// "Unchanged" means that the row's localSeq is still the seq that was sent.
// Hand-made revisions: R(n) = 1,800,000,000,000 + n.
import { describe, expect, test } from 'vitest';
import { NOW, MIN } from '../../fixtures/builders';
import { eid, fDiaper, fHomeZone, fPlace, fRunningSleep, fSetting, CHI, PLACE_ID, tomb, type Rec } from '../../fixtures/export-builders';
import {
  R, connectedPhone, dump, fetched, item, noticesOf, prepare, pull, put, putSynced, reply, restart, result, row, setState, stored,
  type Phone,
} from '../../fixtures/sync';
import { medicine } from '../../fixtures/phase-1b';
import { SCHEMA_VERSION } from '../../../src/db/schema';

const ID = eid(1);

/** A phone with one unsent diaper (localSeq 3, made on rev 10) and the request that carries it. */
async function sentDiaper(over: Rec = {}, local: Rec = {}) {
  const h = await connectedPhone();
  await put(h, fDiaper(1, { rev: R(10), comment: 'mine', ...over }), { localSeq: 3, ...local });
  const sent = await prepare(h);
  return { h, sent };
}
/** The parent changes the entry while the request is under way: localSeq 3 -> 4. */
const editMeanwhile = (h: Phone) => h.entries.update(ID, { comment: 'edited while sending' });
const apply = (h: Phone, sent: Awaited<ReturnType<typeof sentDiaper>>['sent'], over: Parameters<typeof result>[2]) =>
  h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, over)] }));

const THEIRS = () => fDiaper(1, { comment: 'theirs', details: { type: 'dirty' } });

describe('D-04 results for a row that did not change', () => {
  test.each(['stored', 'same'] as const)('D-04 %s: rev is set, the row is sent, content and localSeq stay', async (outcome) => {
    const { h, sent } = await sentDiaper();
    const before = await row(h, ID);
    await apply(h, sent, { outcome, rev: R(20) });
    expect(await row(h, ID)).toEqual({ ...before, rev: R(20), dirty: 0 });
  });

  test.each(['stored', 'same'] as const)('D-05 %s with a record (the entry was deleted): the row is replaced, localSeq + 1', async (outcome) => {
    const { h, sent } = await sentDiaper();
    await apply(h, sent, { outcome, rev: R(20), record: { ...tomb(fDiaper(1, { comment: 'mine' })) } });
    expect(await row(h, ID)).toMatchObject({ deleted: 1, comment: 'mine', rev: R(20), dirty: 0, localSeq: 4 });
  });

  test.each(['merged', 'kept'] as const)('D-04 %s: the row is replaced by the record, rev set, sent, localSeq + 1', async (outcome) => {
    const { h, sent } = await sentDiaper();
    await apply(h, sent, { outcome, rev: R(20), record: THEIRS(), lost: sent.request.push[0]!.record });
    expect(await row(h, ID)).toMatchObject({ comment: 'theirs', details: { type: 'dirty' }, rev: R(20), dirty: 0, localSeq: 4 });
  });

  test.each(['merged', 'kept'] as const)('D-12 %s: the version that was not taken goes on the list', async (outcome) => {
    const { h, sent } = await sentDiaper();
    await apply(h, sent, { outcome, rev: R(20), record: THEIRS(), lost: sent.request.push[0]!.record });
    const list = await noticesOf(h, 'changed');
    expect(list.map((n) => [n.id, n.other?.comment])).toEqual([[ID, 'mine']]);
  });

  test('D-07 refused: the row is left as it is, unsent, and the refusal is reported', async () => {
    const { h, sent } = await sentDiaper();
    const before = await row(h, ID);
    const applied = await apply(h, sent, { outcome: 'refused', rev: null, code: 'too-big', seq: 0 });
    expect(await row(h, ID)).toEqual(before);
    expect(applied?.refused).toEqual([{ table: 'entries', id: ID, code: 'too-big' }]);
  });

  test('D-04 a place is marked sent like an entry', async () => {
    const h = await connectedPhone();
    await put(h, fPlace(PLACE_ID, 'Park'), {}, 'places');
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, { results: [result(item(sent, PLACE_ID)!, 0, { rev: R(21) })] }));
    expect(await row(h, PLACE_ID, 'places')).toMatchObject({ name: 'Park', rev: R(21), dirty: 0, localSeq: 1 });
  });

  test('D-04 a setting is found by its key, and a merged value replaces it', async () => {
    const h = await connectedPhone();
    await put(h, fHomeZone(CHI), { localSeq: 2 }, 'sharedSettings');
    const sent = await prepare(h);
    await h.sync.apply(
      sent,
      reply(sent, { results: [result(item(sent, 'homeZone')!, 0, { outcome: 'kept', rev: R(22), record: fHomeZone(), lost: fHomeZone(CHI) })] }),
    );
    expect(await row(h, 'homeZone', 'sharedSettings')).toMatchObject({ value: 'America/New_York', rev: R(22), dirty: 0, localSeq: 3 });
    expect(await h.sync.notices()).toEqual([]); // what lost is not shown for settings and places
  });
});

describe('D-07 an answer for an entry that was changed while the request was under way', () => {
  test.each(['stored', 'same'] as const)('D-07 %s: rev rises on the unsent row; the edit stays and is still unsent', async (outcome) => {
    const { h, sent } = await sentDiaper();
    await editMeanwhile(h);
    const edited = await row(h, ID);
    await apply(h, sent, { outcome, rev: R(20) });
    expect(await row(h, ID)).toEqual({ ...edited, rev: R(20) });
  });

  test('D-07 the next request sends the edit, based on the rev of the first answer', async () => {
    const { h, sent } = await sentDiaper();
    await editMeanwhile(h);
    await apply(h, sent, { rev: R(20) });
    const next = await prepare(h);
    expect(item(next, ID)).toMatchObject({ base: R(20), seq: 4, record: { comment: 'edited while sending' } });
  });

  test.each([R(10), R(9)])('D-04 stored with rev %s, not higher than the row rev: rev is left', async (rev) => {
    const { h, sent } = await sentDiaper();
    await editMeanwhile(h);
    const edited = await row(h, ID);
    await apply(h, sent, { rev });
    expect(await row(h, ID)).toEqual(edited);
  });

  test('D-04 a row that never had a rev takes the first one', async () => {
    const { h, sent } = await sentDiaper({ rev: null });
    await editMeanwhile(h);
    await apply(h, sent, { rev: R(1) });
    expect(await row(h, ID)).toMatchObject({ rev: R(1), dirty: 1, comment: 'edited while sending' });
  });

  test('D-04 a row that is no longer unsent (another tab settled it) keeps its rev', async () => {
    const { h, sent } = await sentDiaper();
    await putSynced(h, fDiaper(1, { comment: 'settled by the other tab' }), R(30), { localSeq: 5 });
    await apply(h, sent, { rev: R(40) });
    expect(await row(h, ID)).toMatchObject({ comment: 'settled by the other tab', rev: R(30), dirty: 0 });
  });

  test('D-05 stored with a deleted record: the edit is not replaced; rev rises and the edit goes next', async () => {
    const { h, sent } = await sentDiaper();
    await editMeanwhile(h);
    await apply(h, sent, { rev: R(20), record: tomb(fDiaper(1)) });
    expect(await row(h, ID)).toMatchObject({ deleted: 0, comment: 'edited while sending', rev: R(20), dirty: 1, localSeq: 4 });
  });

  test.each(['merged', 'kept'] as const)('D-07 %s: nothing changes, the next round settles it', async (outcome) => {
    const { h, sent } = await sentDiaper();
    await editMeanwhile(h);
    const edited = await row(h, ID);
    await apply(h, sent, { outcome, rev: R(20), record: THEIRS(), lost: sent.request.push[0]!.record });
    expect(await row(h, ID)).toEqual(edited);
  });

  test('D-07 refused: nothing changes', async () => {
    const { h, sent } = await sentDiaper();
    await editMeanwhile(h);
    const edited = await row(h, ID);
    await apply(h, sent, { outcome: 'refused', rev: null, seq: 0, code: 'bad-record' });
    expect(await row(h, ID)).toEqual(edited);
  });

  test('D-05 an entry deleted while it was being sent stays deleted and unsent', async () => {
    const { h, sent } = await sentDiaper();
    await h.entries.softDelete(ID);
    await apply(h, sent, { rev: R(20) });
    expect(await row(h, ID)).toMatchObject({ deleted: 1, rev: R(20), dirty: 1 });
  });

  test('F-04 a timer stopped while its start was being sent stays stopped and is sent', async () => {
    const h = await connectedPhone();
    await put(h, fRunningSleep(1), { localSeq: 1 });
    const sent = await prepare(h);
    await h.entries.stopTimer(ID);
    await h.sync.apply(sent, reply(sent));
    expect(await row(h, ID)).toMatchObject({ running: 0, end: NOW, dirty: 1 });
  });

  test('D-07 changes while sending do not stop the other rows of the same reply from being marked sent', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1));
    await put(h, fDiaper(2));
    const sent = await prepare(h);
    await h.entries.update(ID, { comment: 'later' });
    await h.sync.apply(sent, reply(sent));
    expect([(await row(h, ID)).dirty, (await row(h, eid(2))).dirty]).toEqual([1, 0]);
  });
});

describe('D-04 the edit number follows the server (restored phone)', () => {
  test('D-04 localSeq lower than the result seq: it becomes seq + 1', async () => {
    const { h, sent } = await sentDiaper();
    await apply(h, sent, { rev: R(20), seq: 7 });
    expect(await row(h, ID)).toMatchObject({ localSeq: 8 });
  });

  test('D-04 localSeq equal to the result seq on a row changed meanwhile: it becomes seq + 1', async () => {
    const { h, sent } = await sentDiaper();
    await editMeanwhile(h); // 4
    await apply(h, sent, { rev: R(20), seq: 4 });
    expect(await row(h, ID)).toMatchObject({ localSeq: 5, dirty: 1 });
  });

  test('D-04 localSeq equal to the result seq on an unchanged row stays', async () => {
    const { h, sent } = await sentDiaper();
    await apply(h, sent, { rev: R(20), seq: 3 });
    expect(await row(h, ID)).toMatchObject({ localSeq: 3 });
  });

  test('D-04 a replaced row whose new localSeq is still lower than the result seq gets seq + 1', async () => {
    const { h, sent } = await sentDiaper();
    await apply(h, sent, { outcome: 'kept', rev: R(20), seq: 9, record: THEIRS() });
    expect(await row(h, ID)).toMatchObject({ comment: 'theirs', localSeq: 10, dirty: 0 });
  });
});

describe('F-21 doseHistoryConfirmed is never set by a sync', () => {
  const ID_M = eid(711);
  const setup = async (local: Rec) => {
    const h = await connectedPhone();
    await put(h, medicine(), { localSeq: 2, ...local });
    const sent = await prepare(h);
    return { h, sent };
  };
  const kept = (sent: Awaited<ReturnType<typeof setup>>['sent'], record: Rec) =>
    reply(sent, { results: [result(sent.request.push[0]!, 0, { outcome: 'kept', rev: R(20), record })] });

  test('F-21 it stays when product, name and dose are unchanged', async () => {
    const { h, sent } = await setup({ doseHistoryConfirmed: 1 });
    await h.sync.apply(sent, kept(sent, medicine(711, {}, { comment: 'theirs' })));
    expect(await row(h, ID_M)).toMatchObject({ comment: 'theirs', doseHistoryConfirmed: 1 });
  });

  test.each([
    ['dose', { dose: { value: 2.5, unit: 'ml' } }],
    ['name', { medicineName: 'Sample other' }],
    ['product', { medicineProductId: eid(799) }],
  ] as const)('F-21 it goes when the %s changed', async (_what, details) => {
    const { h, sent } = await setup({ doseHistoryConfirmed: 1 });
    await h.sync.apply(sent, kept(sent, medicine(711, details)));
    expect((await row(h, ID_M)).doseHistoryConfirmed).toBeUndefined();
  });

  test('F-21 a record that claims it does not bring it', async () => {
    const { h, sent } = await setup({});
    await h.sync.apply(sent, kept(sent, { ...medicine(711, {}, { comment: 'theirs' }), doseHistoryConfirmed: 1 }));
    expect((await row(h, ID_M)).doseHistoryConfirmed).toBeUndefined();
  });
});

describe('D-12 beaten versions', () => {
  test('D-12 each beaten version goes on the list, also when nothing was sent', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1, { comment: 'mine' }), R(20));
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, { beaten: [{ table: 'entries', id: ID, rev: R(15), record: THEIRS() }] }));
    expect((await noticesOf(h, 'changed')).map((n) => n.other?.comment)).toEqual(['theirs']);
  });

  test('D-12 a beaten version of a place or a setting is not listed', async () => {
    const h = await connectedPhone();
    await putSynced(h, fPlace(PLACE_ID, 'Park'), R(20), {}, 'places');
    await putSynced(h, fSetting('parentName:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Alex'), R(21), {}, 'sharedSettings');
    const sent = await prepare(h);
    await h.sync.apply(
      sent,
      reply(sent, {
        beaten: [
          { table: 'places', id: PLACE_ID, rev: R(15), record: fPlace(PLACE_ID, 'Garden') },
          { table: 'sharedSettings', id: 'parentName:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', rev: R(16), record: fSetting('parentName:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Robin') },
        ],
      }),
    );
    expect(await h.sync.notices()).toEqual([]);
  });
});

describe('SYNC-07 lost, repeated and late replies', () => {
  test('SYNC-07 a lost reply: the next request repeats the same item with the same base and seq', async () => {
    const { h, sent } = await sentDiaper();
    const again = await prepare(h);
    expect(again.request.push).toEqual(sent.request.push);
  });

  test('SYNC-07 the same reply applied twice changes nothing the second time', async () => {
    const { h, sent } = await sentDiaper();
    const answer = reply(sent, {
      results: [result(sent.request.push[0]!, 0, { outcome: 'kept', rev: R(20), record: THEIRS(), lost: sent.request.push[0]!.record })],
      records: [{ table: 'entries', rev: R(21), record: fDiaper(2) }],
      since: R(21),
    });
    await h.sync.apply(sent, answer);
    const once = await dump(h);
    await h.sync.apply(sent, answer);
    expect(await dump(h)).toEqual(once);
  });

  test('D-04 a late reply to an older request does not undo a newer one: rows, since, seen and the id list', async () => {
    const h = await connectedPhone();
    const first = await prepare(h);
    const second = await prepare(h);
    await h.sync.apply(second, fetched(second, [{ rev: R(30), record: fDiaper(1, { comment: 'newer' }) }]));
    await h.sync.apply(first, fetched(first, [{ rev: R(20), record: fDiaper(1, { comment: 'older' }) }]));
    expect(await row(h, ID)).toMatchObject({ comment: 'newer', rev: R(30) });
    expect(await stored(h)).toMatchObject({ since: R(30), seen: R(30), requestIds: [second.request.requestIds.at(-1)] });
  });

  test('SYNC-07 a reply that arrives after the phone was connected again is thrown away whole', async () => {
    const { h, sent } = await sentDiaper();
    await h.sync.connect({ token: 'made-up-second-token', deviceId: h.deviceId, server: sent.request.server });
    const before = await dump(h);
    const applied = await h.sync.apply(sent, fetched(sent, [{ rev: R(30), record: fDiaper(2) }]));
    expect(applied).toBeNull();
    expect(await dump(h)).toEqual(before);
  });

  test('SYNC-07 the app closed after sending: the reply of the same request can still be applied after the restart', async () => {
    const { h, sent } = await sentDiaper();
    const again = await restart(h);
    await again.sync.apply(sent, reply(sent));
    expect(await row(again, ID)).toMatchObject({ dirty: 0 });
  });

  test('D-10 the stored times are taken as they are: no time of this phone enters a synced record', async () => {
    const h = await connectedPhone();
    h.clock.advance(12 * MIN);
    await put(h, fDiaper(1));
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent));
    expect(await row(h, ID)).toMatchObject({ start: NOW - 10 * MIN, createdAt: NOW - 10 * MIN, updatedAt: NOW - 10 * MIN });
  });
});

describe('D-05 a reply whose request is no longer in the list (a later one has been answered)', () => {
  test('D-05 it is thrown away: a delayed edit, answered by a restored server, brings no deleted entry back', async () => {
    const { h, sent } = await sentDiaper();
    await h.entries.softDelete(ID);
    const later = await prepare(h);
    await h.sync.apply(later, reply(later));
    const before = await dump(h);
    const live = fDiaper(1, { comment: 'mine' });
    expect(await h.sync.apply(sent, reply(sent, {
      results: [result(sent.request.push[0]!, 0, { rev: R(5000) })],
      records: [{ table: 'entries', rev: R(5000), record: live }],
      since: R(5000),
    }))).toBeNull();
    expect(await dump(h)).toEqual(before);
  });
});

describe('D-04 an offer that is refused', () => {
  test('D-04 the row is unsent again, so a fetched record does not replace it', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1, { comment: 'the newer edit' }), R(10));
    await setState(h, { offerFrom: { table: 0, after: null } });
    const sent = await prepare(h);
    expect(item(sent, ID)?.offer).toBe(true);
    await apply(h, sent, { outcome: 'refused', rev: null, code: 'full', seq: 0 });
    expect(await row(h, ID)).toMatchObject({ comment: 'the newer edit', dirty: 1 });
    // The app leaves a refused row out until the next start, so the next request only fetches.
    const next = await prepare(h, { skip: [{ table: 'entries', id: ID }] });
    await h.sync.apply(next, fetched(next, [{ rev: R(20), record: fDiaper(1, { comment: 'older copy' }) }]));
    expect(await row(h, ID)).toMatchObject({ comment: 'the newer edit', dirty: 1 });
  });
});

// #270: two requests carry the same unsent row, as from two tabs. The server answers the second one, is restored from a
// backup, and then gets the first one. The reply made after the restore arrives first, with a higher rev.
describe('D-04.6 D-07 #270 a late reply from before a server restore does not write an old rev', () => {
  const rows = [
    { table: 'entries' as const, id: ID, rec: () => fDiaper(1, { comment: 'mine' }) },
    { table: 'places' as const, id: PLACE_ID, rec: () => fPlace(PLACE_ID, 'Park') },
    { table: 'sharedSettings' as const, id: 'homeZone', rec: () => fHomeZone(CHI) },
  ];
  type Sent = Awaited<ReturnType<typeof prepare>>;
  const answered = (h: Phone, sent: Sent, over: Parameters<typeof result>[2]) =>
    h.sync.apply(sent, reply(sent, { results: sent.request.push.map((i, n) => result(i, n, over)) }));

  /** The row is unsent; both requests are under way. */
  async function twoRequests(table: 'entries' | 'places' | 'sharedSettings', rec: Rec) {
    const h = await connectedPhone();
    await put(h, rec, { localSeq: 2 }, table);
    return { h, first: await prepare(h), second: await prepare(h) };
  }

  test.each(rows)('D-04.6 #270 $table: the late `same` is ignored', async ({ table, id, rec }) => {
    const { h, first, second } = await twoRequests(table, rec());
    await answered(h, first, { outcome: 'stored', rev: R(30) });
    const after = await row(h, id, table);
    expect(await answered(h, second, { outcome: 'same', rev: R(20) })).not.toBeNull(); // accepted, not thrown away
    expect(await row(h, id, table)).toEqual(after);
    expect(after).toMatchObject({ rev: R(30), dirty: 0 });
  });

  test.each(['merged', 'kept'] as const)('D-04.6 #270 a late `%s` with a record does not bring back the old values', async (outcome) => {
    const { h, first, second } = await twoRequests('entries', fDiaper(1, { comment: 'mine' }));
    await answered(h, first, { outcome: 'stored', rev: R(30) });
    const after = await row(h, ID);
    await answered(h, second, { outcome, rev: R(20), record: THEIRS(), lost: second.request.push[0]!.record });
    expect(await row(h, ID)).toEqual(after);
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-04.6 #270 a late reply still lists a `lost` version that the row does not have', async () => {
    const { h, first, second } = await twoRequests('entries', fDiaper(1, { comment: 'mine' }));
    await answered(h, first, { outcome: 'stored', rev: R(30) });
    const after = await row(h, ID);
    await answered(h, second, { outcome: 'kept', rev: R(20), record: THEIRS(), lost: fDiaper(1, { comment: 'not taken' }) });
    expect(await row(h, ID)).toEqual(after);
    expect(await h.sync.notices()).toMatchObject([{ type: 'changed', id: ID, other: { comment: 'not taken' } }]);
  });

  test('D-04.6 #270 a late record of a newer app neither holds the row nor lists the values the row has', async () => {
    const { h, first, second } = await twoRequests('entries', fDiaper(1, { comment: 'mine' }));
    await answered(h, first, { outcome: 'stored', rev: R(30) });
    const after = await row(h, ID);
    const record = { ...THEIRS(), schemaVersion: SCHEMA_VERSION + 1 };
    const applied = await answered(h, second, { outcome: 'kept', rev: R(20), record, lost: second.request.push[0]!.record });
    expect(applied).toMatchObject({ held: [], stop: null });
    expect(await row(h, ID)).toEqual(after);
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-04.6 #270 a late reply still counts the edit number on', async () => {
    const { h, first, second } = await twoRequests('entries', fDiaper(1, { comment: 'mine' }));
    await answered(h, first, { outcome: 'stored', rev: R(30) });
    await answered(h, second, { outcome: 'same', rev: R(20), seq: 7 }); // the server has edit 7; the row is at 2
    expect(await row(h, ID)).toMatchObject({ rev: R(30), dirty: 0, localSeq: 8 });
    await h.entries.update(ID, { comment: 'next edit' });
    expect(item(await prepare(h), ID)!.seq).toBeGreaterThan(7);
  });

  test('D-04.7 #270 a later reply with a higher rev is still taken', async () => {
    const { h, first, second } = await twoRequests('entries', fDiaper(1));
    await answered(h, first, { outcome: 'stored', rev: R(20) });
    await answered(h, second, { outcome: 'same', rev: R(30) });
    expect(await row(h, ID)).toMatchObject({ rev: R(30), dirty: 0, localSeq: 2 });
  });

  test('D-04.7 #270 the same reply applied twice changes nothing', async () => {
    const { h, sent } = await sentDiaper();
    await apply(h, sent, { outcome: 'stored', rev: R(20) });
    const after = await row(h, ID);
    await apply(h, sent, { outcome: 'stored', rev: R(20) });
    expect(await row(h, ID)).toEqual(after);
  });
});
