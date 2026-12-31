// sync-and-server.md section 4.5 (ADR 0077): both phones ask about a conflict, and the first answer settles it. The
// server's answers are written by hand. Made-up data only.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { findQuestions } from '../../../src/domain/same-event';
import type { Shown } from '../../../src/domain/same-event';
import { conflictKey, validateSharedSetting } from '../../../src/domain/validate';
import type { SyncNotice } from '../../../src/repo/sync';
import type { SyncReply } from '../../../src/sync/protocol';
import { watch } from '../../../src/ui/live';
import { NOW } from '../../fixtures/builders';
import { eid, fDiaper, tomb, type Rec } from '../../fixtures/export-builders';
import { medicine } from '../../fixtures/phase-1b';
import {
  OTHER_SERVER, R, SERVER, TOKEN, connectedPhone, dump, failWrite, fetched, noticesOf, prepare, put, putSynced, reply, restart, result, row, setState,
  stored, type Phone,
} from '../../fixtures/sync';

afterEach(() => void vi.restoreAllMocks());

const ID = eid(1);
const LOOK_AGAIN = { reason: 'entry-changed', message: 'These entries changed. Look again.' };

const mine = () => fDiaper(1, { comment: 'mine' });
const theirs = (n = 1, over: Rec = {}) => fDiaper(n, { comment: 'theirs', ...over });
const beat = (record: Rec, rev: number, table = 'entries') =>
  ({ table: table as 'entries', id: String(table === 'sharedSettings' ? record.key : record.id), rev, record });
/** The answer about one conflict, as the other phone's `pair:` record. */
const answerRecord = (id: string, rev: number, value: true | null = true): Rec => ({
  key: conflictKey(id, rev), value, schemaVersion: SCHEMA_VERSION, updatedAt: NOW,
});

/** One round: what the server says, and nothing of this phone's is changed by it. */
async function round(h: Phone, over: Partial<SyncReply> = {}, records: { rev: number; record: Rec; table?: 'sharedSettings' }[] = []): Promise<void> {
  const sent = await prepare(h);
  await h.sync.apply(sent, records.length ? fetched(sent, records, over) : reply(sent, over));
}

/** A phone whose entry 1 won: the server tells it the version that was replaced. */
async function asking(local: Rec = mine(), other: Rec = theirs()): Promise<Phone> {
  const h = await connectedPhone();
  await putSynced(h, local, R(5));
  await round(h, { beaten: [beat(other, R(3))] });
  return h;
}

const settingsOf = async (h: Phone) => (await h.db.sharedSettings.where('key').startsWith('pair:').toArray()) as unknown as Rec[];
const listed = async (h: Phone) => (((await h.db.deviceMeta.get('syncNotices'))?.value as { list: Rec[] } | undefined)?.list ?? []);
const only = async (h: Phone) => {
  const list = await h.sync.notices();
  expect(list).toHaveLength(1);
  return list[0]!;
};

describe('D-12.75 the name of a question: conflictKey', () => {
  const E = '3f0c1a52-7b1e-4c7a-9d35-0a1b2c3d4e5f';
  // The server's pattern for this key (server/baby_server/decide.py).
  const SERVER_KEY = /^pair:gone:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  test('D-12.75 the entry id with its last 12 digits replaced by the rev', () => {
    expect(conflictKey(E, 1_798_000_000_000)).toBe('pair:gone:3f0c1a52-7b1e-4c7a-9d35-01a2a126bc00');
    expect(conflictKey(E, 1_798_000_000_001)).not.toBe(conflictKey(E, 1_798_000_000_000));
    expect(conflictKey(eid(2), R(3))).not.toBe(conflictKey(eid(1), R(3)));
  });

  test.each([1, 4_102_444_800_000])('D-12.75 valid on the phone and for the server with rev %i', (rev) => {
    const key = conflictKey(E, rev);
    expect(key).toMatch(SERVER_KEY);
    for (const value of [true, null]) {
      const record = { key, value, schemaVersion: SCHEMA_VERSION, updatedAt: NOW, rev: null };
      expect(validateSharedSetting(record, { now: NOW, mode: 'import' })).toEqual([]);
    }
  });

  test('D-12.75 D-12 asks the same with and without such records', () => {
    const shown = (e: Rec): Shown => ({ entry: { ...e, rev: null } as unknown as Shown['entry'], localSeq: 1 });
    const other = { createdBy: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' };
    const entries = [fDiaper(1), fDiaper(2, other), tomb(fDiaper(3)), fDiaper(4, other)].map(shown);
    const answers = new Set([ID, eid(2), eid(3), eid(4)].map((id) => conflictKey(id, R(3))));
    const plain = findQuestions(entries, new Set());
    expect(plain.length).toBeGreaterThan(0);
    expect(findQuestions(entries, answers)).toEqual(plain);
  });
});

describe('D-12.76 D-07 each answer writes the answer for the other phone', () => {
  const KEY = conflictKey(ID, R(3));

  test('D-12.76 Keep as it is: the pair record, unsent, and the entry byte for byte as it was', async () => {
    const h = await asking();
    const before = await row(h, ID);
    await h.sync.answer((await only(h)).key, 'keep');
    expect(await row(h, ID)).toEqual(before);
    expect(await settingsOf(h)).toMatchObject([{ key: KEY, value: true, rev: null, dirty: 1, localSeq: 1, schemaVersion: SCHEMA_VERSION, updatedAt: NOW }]);
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-12.76 D-04 Use the other version: the pair record and the edit on the row\'s rev', async () => {
    const h = await asking();
    await h.sync.answer((await only(h)).key, 'use-other');
    expect(await row(h, ID)).toMatchObject({ comment: 'theirs', rev: R(5), dirty: 1 });
    expect(await settingsOf(h)).toMatchObject([{ key: KEY, value: true, dirty: 1 }]);
  });

  test('D-12.76 D-05 Bring back: the pair record, the copy and its pair:back', async () => {
    const h = await asking(tomb(fDiaper(1)));
    await h.sync.answer((await only(h)).key, 'bring-back');
    const keys = (await settingsOf(h)).map((s) => String(s.key));
    expect(keys.filter((k) => k.startsWith('pair:back:'))).toHaveLength(1);
    expect(keys).toContain(KEY);
  });

  test('D-12.76 D-12 two versions of the same JSON: one notice, one record for each, and one of them hides it', async () => {
    const h = await asking();
    await round(h, { beaten: [beat(theirs(), R(4))] });
    await h.sync.answer((await only(h)).key, 'keep');
    expect((await settingsOf(h)).map((s) => s.key).sort()).toEqual([KEY, conflictKey(ID, R(4))].sort());

    const other = await asking();
    await round(other, { beaten: [beat(theirs(), R(4))] });
    await round(other, {}, [{ rev: R(20), table: 'sharedSettings', record: answerRecord(ID, R(4)) }]);
    expect(await other.sync.notices()).toEqual([]);
  });

  test.each([
    ['keep', mine()],
    ['use-other', mine()],
    ['bring-back', tomb(fDiaper(1))],
  ] as const)('D-12.76 D-07 %s: a failure at any write changes nothing', async (answer, local) => {
    const count = await asking(local);
    const key = (await only(count)).key;
    const seen = failWrite(0);
    await count.sync.answer(key, answer);
    const writes = seen.writes;
    vi.restoreAllMocks();
    for (let n = 1; n <= writes; n++) {
      const h = await asking(local);
      const notice = (await only(h)).key;
      const before = await dump(h);
      failWrite(n);
      await expect(h.sync.answer(notice, answer)).rejects.toThrow();
      vi.restoreAllMocks();
      expect(await dump(h), `write ${n}`).toEqual(before);
    }
  });

  test.each([
    ['keep', mine()],
    ['use-other', mine()],
    ['bring-back', tomb(fDiaper(1))],
  ] as const)('N-09.40 D-12.76 Undo of %s sets the pair record back to null, unsent, and the question is back', async (answer, local) => {
    const h = await asking(local);
    const shown = await only(h);
    const undo = await h.sync.answer(shown.key, answer);
    await undo!();
    expect((await settingsOf(h)).find((s) => s.key === KEY)).toMatchObject({ value: null, dirty: 1, localSeq: 2 });
    expect(await only(h)).toMatchObject({ key: shown.key, other: shown.other });
  });

  test('D-12.76 an answer to a Deleted notice writes no conflict record', async () => {
    const h = await connectedPhone();
    await putSynced(h, medicine(), R(1));
    await round(h, {}, [{ rev: R(2), record: tomb(medicine()) }]);
    await h.sync.answer((await only(h)).key, 'ok');
    expect(await settingsOf(h)).toEqual([]);
  });
});

describe('D-12.82 settled by a sync while it is on the screen', () => {
  test.each(['keep', 'use-other'] as const)('D-12.82 answered on the other phone: %s writes nothing', async (answer) => {
    const h = await asking();
    const shown = await only(h);
    await round(h, {}, [{ rev: R(20), table: 'sharedSettings', record: answerRecord(ID, R(3)) }]);
    expect(await h.sync.notices()).toEqual([]);
    const before = await dump(h);
    await expect(h.sync.answer(shown.key, answer, shown.version)).rejects.toMatchObject(LOOK_AGAIN);
    expect(await dump(h)).toEqual(before);
  });

  test('D-12.82 the entry has the other version\'s values by now: nothing is written', async () => {
    const h = await asking();
    const shown = await only(h);
    await round(h, {}, [{ rev: R(20), record: theirs() }]);
    await expect(h.sync.answer(shown.key, 'keep', shown.version)).rejects.toMatchObject(LOOK_AGAIN);
    expect(await settingsOf(h)).toEqual([]);
  });

  test('D-12.82 an answer taken back (null) does not hide the question', async () => {
    const h = await asking();
    await round(h, {}, [{ rev: R(20), table: 'sharedSettings', record: answerRecord(ID, R(3), null) }]);
    expect(await h.sync.notices()).toHaveLength(1);
  });
});

describe('D-12.83 D-07 a question is not shown before the phone has all that could settle it', () => {
  // As after browser storage restored to an older day: connected and synced before, no `first`.
  test('D-12.83 hidden between two pages of a fetch, and no tap is taken', async () => {
    const h = await connectedPhone();
    await putSynced(h, mine(), R(5));
    await round(h, { beaten: [beat(theirs(), R(3))], more: true });
    expect(await h.sync.notices()).toEqual([]);
    const key = String((await listed(h))[0]!.key);
    await expect(h.sync.answer(key, 'keep')).rejects.toMatchObject(LOOK_AGAIN);
    await round(h);
    expect(await h.sync.notices()).toHaveLength(1);
    expect(await stored(h)).not.toHaveProperty('paging');
  });

  test('D-12.83 settled by the second page: never shown', async () => {
    const h = await connectedPhone();
    await putSynced(h, mine(), R(5));
    await round(h, { beaten: [beat(theirs(), R(3))], more: true });
    await round(h, {}, [{ rev: R(20), table: 'sharedSettings', record: answerRecord(ID, R(3)) }]);
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-12.83 the flag survives a restart and a reply that only takes offers', async () => {
    let h = await connectedPhone();
    await putSynced(h, mine(), R(5));
    await round(h, { beaten: [beat(theirs(), R(3))], more: true });
    h = await restart(h);
    await setState(h, { offerFrom: { table: 2, after: null } }); // the entry is offered: no fetch yet
    await round(h);
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-12.83 an app too old for a record: the question shows, it is not hidden until the update', async () => {
    const h = await connectedPhone();
    await putSynced(h, mine(), R(5));
    await round(h, { beaten: [beat(theirs(), R(3))], more: true });
    await round(h, { stop: 'update-app' });
    expect(await h.sync.notices()).toHaveLength(1);
  });

  test('D-12.83 a refused record does not keep the question hidden', async () => {
    const h = await connectedPhone();
    await putSynced(h, mine(), R(5));
    await put(h, fDiaper(2));
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, {
      results: [result(sent.request.push[0]!, 0, { outcome: 'refused', rev: null, code: 'bad-record' })],
      beaten: [beat(theirs(), R(3))],
    }));
    expect(await h.sync.notices()).toHaveLength(1);
  });

  test('D-12.83 hidden until the first sync is finished', async () => {
    const h = await connectedPhone();
    await setState(h, { lastSyncAt: null });
    await putSynced(h, mine(), R(5));
    await round(h, { beaten: [beat(theirs(), R(3))], more: true });
    expect(await h.sync.notices()).toEqual([]);
    await round(h);
    expect(await noticesOf(h, 'changed')).toHaveLength(1);
  });

  test('D-12.83 hidden while the entry is not on this phone yet', async () => {
    const h = await connectedPhone();
    await round(h, { beaten: [beat(theirs(), R(3))] });
    expect(await h.sync.notices()).toEqual([]);
    expect(await listed(h)).toHaveLength(1);
    await round(h, {}, [{ rev: R(20), record: mine() }]);
    expect(await h.sync.notices()).toHaveLength(1);
  });
});

describe('D-12.83 D-07 a phone that has stopped syncing shows its questions', () => {
  // Nothing more is fetched, so waiting for the rest would hide them for good.
  const stops = {
    disconnected: async (h: Phone) => h.sync.disconnect(),
    'token revoked': async (h: Phone) => h.sync.halt(await prepare(h), 'not-connected'),
    'another server': async (h: Phone) => h.sync.halt(await prepare(h), 'other-server'),
  };

  test.each(Object.keys(stops) as (keyof typeof stops)[])('D-12.83 between two pages of a fetch, then %s: shown and answered', async (why) => {
    const h = await connectedPhone();
    await putSynced(h, mine(), R(5));
    await round(h, { beaten: [beat(theirs(), R(3))], more: true });
    await stops[why](h);
    await h.sync.answer((await only(h)).key, 'keep');
    expect(await settingsOf(h)).toMatchObject([{ key: conflictKey(ID, R(3)), value: true, dirty: 1 }]);
  });

  test('D-12.83 disconnected during the first sync: shown', async () => {
    const h = await connectedPhone();
    await setState(h, { lastSyncAt: null });
    await putSynced(h, mine(), R(5));
    await round(h, { beaten: [beat(theirs(), R(3))], more: true });
    await h.sync.disconnect();
    expect(await h.sync.notices()).toHaveLength(1);
  });

  test('D-12.83 connected again: hidden until the rest of the fetch is here', async () => {
    const h = await connectedPhone();
    await putSynced(h, mine(), R(5));
    await round(h, { beaten: [beat(theirs(), R(3))], more: true });
    await h.sync.disconnect();
    await h.sync.connect({ token: TOKEN, deviceId: h.deviceId, server: SERVER });
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-12.83 the first sync alone hides: offers still under way after joining another server, no page to come', async () => {
    const h = await connectedPhone();
    await putSynced(h, mine(), R(5));
    await h.sync.connect({ token: TOKEN, deviceId: h.deviceId, server: OTHER_SERVER }, { joinOther: true });
    await round(h, { beaten: [beat(theirs(), R(3))] }); // the entry is offered: nothing is fetched yet
    const state = await stored(h);
    expect(state).toHaveProperty('first');
    expect(state).not.toHaveProperty('paging');
    expect(await h.sync.notices()).toEqual([]);
    expect(await listed(h)).toHaveLength(1);
  });
});

describe('D-12.84 every replaced version is listed, and the list is cut when a fetch has finished', () => {
  /** Entries `from` to `from + n - 1` on the phone, and the replaced version of each. */
  async function conflicts(h: Phone, from: number, n: number): Promise<ReturnType<typeof beat>[]> {
    for (let i = from; i < from + n; i++) await putSynced(h, fDiaper(i), R(100 + i));
    return Array.from({ length: n }, (_, i) => beat(theirs(from + i), R(from + i)));
  }
  const answers = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) => ({ rev: R(1000 + i), table: 'sharedSettings' as const, record: answerRecord(eid(from + i), R(from + i)) }));

  test('D-12.84 60 settled questions and one older open one, over several pages: the open one is there', async () => {
    const h = await connectedPhone();
    await round(h, { beaten: await conflicts(h, 1, 61), more: true });
    expect(await listed(h)).toHaveLength(61); // nothing is cut yet: the answers come later
    await round(h, { more: true }, answers(2, 30));
    await round(h, {}, answers(32, 30));
    expect(await listed(h)).toHaveLength(50);
    expect((await h.sync.notices()).map((n) => n.id)).toEqual([ID]);
  });

  test.each([
    ['a reply that stops at a newer record', { stop: 'update-app' as const }],
    ['a page with more to come', { more: true }],
  ])('D-12.84 not cut after %s', async (_name, over) => {
    const h = await connectedPhone();
    await round(h, { beaten: await conflicts(h, 1, 55), ...over });
    expect(await listed(h)).toHaveLength(55);
  });

  test('D-12.84 not cut after a reply that only takes offers', async () => {
    const h = await connectedPhone();
    const beaten = await conflicts(h, 1, 55);
    await setState(h, { offerFrom: { table: 2, after: eid(50) } }); // some are still to be offered: no fetch yet
    await round(h, { beaten });
    expect(await listed(h)).toHaveLength(55);
  });

  test('D-12.84 answered ones go first, not those hidden for equal values or a missing entry', async () => {
    const h = await connectedPhone();
    await putSynced(h, theirs(1), R(101)); // hidden: the entry has the other version's values
    const missing = beat(theirs(2), R(2)); // hidden: the entry is not here
    await round(h, { beaten: [beat(theirs(1), R(1)), missing, ...(await conflicts(h, 3, 48))] });
    expect(await listed(h)).toHaveLength(50);
    await round(h, {}, answers(10, 1));
    await round(h, { beaten: await conflicts(h, 51, 1) });
    const left = (await listed(h)).map((n) => n.id);
    expect(left).toHaveLength(50);
    expect(left).not.toContain(eid(10));
    expect(left).toContain(ID);
    expect(left).toContain(eid(2));
  });

  test('D-12.84 answered medicine questions go too, so a new question is listed', async () => {
    const h = await connectedPhone();
    const meds = Array.from({ length: 50 }, (_, i) => 800 + i);
    const beaten = [];
    for (const n of meds) {
      await putSynced(h, medicine(n), R(n));
      beaten.push(beat(medicine(n, {}, { comment: 'theirs' }), R(n - 700)));
    }
    await round(h, { beaten });
    expect(await listed(h)).toHaveLength(50);
    const settled = meds.map((n, i) => ({
      rev: R(2000 + i), table: 'sharedSettings' as const, record: answerRecord(String(medicine(n).id), R(n - 700)),
    }));
    await round(h, {}, settled);
    await round(h, { beaten: await conflicts(h, 1, 1) });
    expect(await listed(h)).toHaveLength(50);
    expect((await h.sync.notices()).map((n) => n.id)).toEqual([ID]);
  });

  test('D-12.84 unanswered medicine questions never go: the list grows with them', async () => {
    const h = await connectedPhone();
    const beaten = [];
    for (let n = 800; n < 855; n++) {
      await putSynced(h, medicine(n), R(n));
      beaten.push(beat(medicine(n, {}, { comment: 'theirs' }), R(n - 700)));
    }
    await round(h, { beaten });
    expect(await h.sync.notices()).toHaveLength(55);
  });

  test('D-12.84 the replaced phone gets the conflict on one page and the entry on the next: it asks', async () => {
    const h = await connectedPhone();
    await putSynced(h, theirs(), R(5)); // this phone's version, which was replaced
    await round(h, { beaten: [beat(theirs(), R(5))], more: true });
    await round(h, {}, [{ rev: R(20), record: mine() }]);
    expect(await only(h)).toMatchObject({ id: ID, other: { comment: 'theirs' }, answers: ['keep', 'use-other'] });
  });

  test('D-12.84 values made equal by hand: hidden, and back when they differ again', async () => {
    const h = await asking();
    await h.entries.update(ID, { comment: 'theirs' });
    expect(await h.sync.notices()).toEqual([]);
    await h.entries.update(ID, { comment: 'a third' });
    expect(await h.sync.notices()).toHaveLength(1);
  });

  test('D-12.84 a version this phone\'s change lost is shown, also once the entry has those values', async () => {
    const h = await connectedPhone();
    await put(h, mine(), { localSeq: 3 });
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, {
      results: [result(sent.request.push[0]!, 0, { outcome: 'kept', record: fDiaper(1), lost: sent.request.push[0]!.record })],
    }));
    await h.entries.update(ID, { comment: 'mine' });
    expect(await h.sync.notices()).toHaveLength(1);
  });
});

describe('D-12.84 a version that was replaced and also lost', () => {
  test('D-12.84 stays, although the entry has its values', async () => {
    const h = await connectedPhone();
    await put(h, mine(), { localSeq: 3 });
    const sent = await prepare(h);
    const lost = sent.request.push[0]!.record;
    await h.sync.apply(sent, reply(sent, {
      results: [result(sent.request.push[0]!, 0, { outcome: 'kept', record: fDiaper(1), lost })],
      beaten: [beat(mine(), R(3))],
    }));
    expect(await listed(h)).toHaveLength(1); // one notice for both
    await h.entries.update(ID, { comment: 'mine' });
    expect(await h.sync.notices()).toHaveLength(1);
  });
});

describe('N-09.40 Undo of an answer after the entry changed again', () => {
  test('N-09.40 Use the other version, a third edit, Undo: the answer is null and the question is back', async () => {
    const h = await asking();
    const shown = await only(h);
    const undo = await h.sync.answer(shown.key, 'use-other');
    await h.entries.update(ID, { comment: 'a third' });
    await expect(undo!()).rejects.toMatchObject({ reason: 'undo-changed' });
    expect(await settingsOf(h)).toMatchObject([{ key: conflictKey(ID, R(3)), value: null, dirty: 1 }]);
    expect((await h.sync.notices()).map((n) => n.key)).toContain(shown.key);
    expect((await row(h, ID)).comment).toBe('a third');
  });
});

describe('D-12.86 N-07 a list and `answered` written by the app before this change', () => {
  test('D-12.86 N-07 the listed question is shown and answered; the answered one stays answered', async () => {
    const h = await connectedPhone();
    await putSynced(h, mine(), R(5));
    const key = `beaten:${ID}:${R(3)}`;
    const answered = `beaten:${ID}:${R(2)}`;
    const other = theirs();
    await h.db.deviceMeta.put({
      key: 'syncNotices',
      value: {
        list: [{ key, keys: [key], type: 'changed', table: 'entries', id: ID, medicine: false, other, same: JSON.stringify(other) }],
        answered: [answered],
      },
    });
    await round(h, { beaten: [beat(theirs(1, { comment: 'older' }), R(2))] });
    const shown = await only(h);
    expect(shown.key).toBe(key);
    await h.sync.answer(shown.key, 'keep', shown.version);
    expect((await settingsOf(h)).map((s) => s.key)).toEqual([conflictKey(ID, R(3))]);
    expect(await h.sync.notices()).toEqual([]);
  });
});

describe('D-12.87 N-10 with 5,000 pair records the answer counts on this phone only', () => {
  test.each(['keep', 'use-other'] as const)('D-12.87 N-10 %s works, and its Undo', async (answer) => {
    const h = await asking();
    await h.db.sharedSettings.bulkPut(Array.from({ length: 5_000 }, (_, i) => ({
      key: `pair:gone:${eid(10_000 + i)}`, value: true, schemaVersion: SCHEMA_VERSION, updatedAt: NOW, rev: R(i), dirty: 0 as const, localSeq: 1,
    })));
    const undo = await h.sync.answer((await only(h)).key, answer);
    expect(await h.db.sharedSettings.get(conflictKey(ID, R(3)))).toBeUndefined();
    expect(await h.sync.notices()).toEqual([]);
    await undo!();
    expect(await h.sync.notices()).toHaveLength(1);
    expect((await row(h, ID)).comment).toBe('mine');
  });
});

describe('D-12.88 F-21 a medicine conflict', () => {
  test('D-12.88 F-21 asks on both phones as medicine, and one answer takes it from both', async () => {
    const a1 = medicine(711, {}, { comment: 'from Alex' });
    const b1 = medicine(711, {}, { comment: 'from Robin' });
    const a = await connectedPhone();
    const b = await connectedPhone();
    await putSynced(a, a1, R(5));
    await putSynced(b, b1, R(3));
    await round(a, { beaten: [beat(b1, R(3))] });
    await round(b, { beaten: [beat(b1, R(3))] }, [{ rev: R(5), record: a1 }]);
    for (const h of [a, b]) expect(await h.sync.notices()).toMatchObject([{ medicine: true, other: { comment: 'from Robin' } }]);
    await a.sync.answer((await only(a)).key, 'keep');
    const sent = await prepare(a);
    expect(sent.request.push.map((i) => i.record.key)).toEqual([conflictKey(String(a1.id), R(3))]);
    await round(b, {}, [{ rev: R(20), table: 'sharedSettings', record: sent.request.push[0]!.record as Rec }]);
    expect(await b.sync.notices()).toEqual([]);
  });
});

describe('D-12.89 places and settings', () => {
  test('D-12.89 a conflict on one lists nothing', async () => {
    const h = await connectedPhone();
    const place = { id: eid(9), name: 'Park', schemaVersion: SCHEMA_VERSION, createdAt: NOW, updatedAt: NOW, deleted: 0 };
    const setting = { key: 'homeZone', value: 'America/Chicago', schemaVersion: SCHEMA_VERSION, updatedAt: NOW };
    await round(h, { beaten: [beat(place, R(3), 'places'), beat(setting, R(4), 'sharedSettings')] });
    expect(await listed(h)).toEqual([]);
  });
});

describe('D-12.92 D-07 the answer travels with its entry', () => {
  // The conflict entry sorts after all the others, so only its pair record brings it into the first request.
  const LAST = 'ffffffff-ffff-4fff-bfff-ffffffffffff';
  const local = (over: Rec = {}) => fDiaper(1, { id: LAST, comment: 'mine', ...over });
  const other = () => local({ comment: 'theirs' });

  async function busy(entry: Rec = local()): Promise<Phone> {
    const h = await asking(entry, other());
    for (let n = 2; n < 260; n++) await put(h, fDiaper(n));
    return h;
  }
  const pushed = async (h: Phone) => {
    const sent = await prepare(h);
    return sent.request.push.map((i) => String(i.table === 'sharedSettings' ? i.record.key : i.record.id));
  };

  test('D-12.92 Use the other version, and its Undo: one request with the entry edit', async () => {
    const h = await busy();
    const undo = await h.sync.answer((await only(h)).key, 'use-other');
    let ids = await pushed(h);
    expect(ids).toHaveLength(200);
    expect(ids).toContain(conflictKey(LAST, R(3)));
    expect(ids.filter((id) => id === LAST)).toHaveLength(1);
    await undo!();
    ids = await pushed(h);
    expect(ids).toContain(conflictKey(LAST, R(3)));
    expect(ids.filter((id) => id === LAST)).toHaveLength(1);
  });

  test('D-12.92 Bring back, and its Undo: the record, the entry and the copy', async () => {
    const h = await busy(tomb(local()));
    await put(h, tomb(local()), { dirty: 1, localSeq: 3, rev: R(5) }); // the deletion still waits
    const undo = await h.sync.answer((await only(h)).key, 'bring-back');
    const copy = (await h.db.entries.where('dirty').equals(1).toArray()).find((e) => e.id !== LAST && e.comment === 'theirs')!.id;
    let ids = await pushed(h);
    for (const id of [conflictKey(LAST, R(3)), LAST, copy, `pair:back:${LAST}:${copy}`]) expect(ids).toContain(id);
    await undo!();
    ids = await pushed(h);
    for (const id of [conflictKey(LAST, R(3)), LAST, copy]) expect(ids).toContain(id);
  });

  test('D-12.92 two questions on one entry answered: the entry goes once, with the first', async () => {
    const h = await busy();
    await round(h, { beaten: [beat(local({ comment: 'another' }), R(4))] });
    for (const n of await h.sync.notices()) {
      const again = (await h.sync.notices()).find((x) => x.key === n.key)!;
      await h.sync.answer(again.key, again.other?.comment === 'another' ? 'use-other' : 'keep');
    }
    const ids = await pushed(h);
    for (const id of [conflictKey(LAST, R(3)), conflictKey(LAST, R(4)), LAST]) expect(ids.filter((x) => x === id)).toHaveLength(1);
  });

  test('D-12.92 a request with room for one item still takes both', async () => {
    const h = await asking(local(), other());
    await h.sync.answer((await only(h)).key, 'use-other');
    const sent = await prepare(h, { limit: 1 });
    expect(sent.request.push.map((i) => i.table)).toEqual(['sharedSettings', 'entries']);
  });
});

// Home asks inside a live query, where Dexie loses a transaction that it keeps elsewhere.
describe('D-12.93 D-07 F-21 the question as Home reads it, in a live query', () => {
  /** What the live query has said, in order. A failed read is in the list, not thrown away. */
  function live(h: Phone) {
    const seen: (SyncNotice[] | string)[] = [];
    const stop = watch(
      () => h.sync.notices(),
      (v) => void seen.push(v),
      (e) => void seen.push(String(e)),
    );
    const counts = () => seen.map((v) => (typeof v === 'string' ? v : v.length));
    return { seen, counts, stop };
  }

  test.each([
    ['a diaper', () => asking()],
    ['a medicine', () => asking(medicine(1, {}, { comment: 'mine' }), medicine(1, {}, { comment: 'theirs' }))],
  ])('D-12.93 %s: the list is read, not an error', async (_what, phone) => {
    const h = await phone();
    const q = live(h);
    await vi.waitFor(() => expect(q.seen.length).toBeGreaterThan(0));
    q.stop();
    expect(q.seen[0]).toEqual(await h.sync.notices());
    expect(q.counts()).toEqual([1]);
  });

  test('D-12.93 an answer that a sync brings, with no entry changed, takes the question from the list', async () => {
    const h = await asking();
    const q = live(h);
    await vi.waitFor(() => expect(q.counts()).toEqual([1]));
    const before = await row(h, ID);
    await round(h, {}, [{ rev: R(9), record: answerRecord(ID, R(3)), table: 'sharedSettings' }]);
    await vi.waitFor(() => expect(q.counts().at(-1)).toBe(0));
    q.stop();
    expect(await row(h, ID)).toEqual(before);
    expect(q.counts().filter((c) => typeof c === 'string')).toEqual([]);
  });
});

// #270: a first sync that stops with `update-app` can't finish before the app is updated. Its question stays hidden until
// then (4.5, accepted): a phone on the old version can't fetch an answer given after the newer record.
describe('D-12.94 #270 a first sync stopped by update-app keeps its question until it is finished', () => {
  const conflict = () => [beat(theirs(), R(3))];
  const questions = async (h: Phone) => (await h.sync.notices()).filter((n) => n.id === ID);

  async function firstSync(): Promise<Phone> {
    const h = await connectedPhone();
    await setState(h, { lastSyncAt: null, checkedAt: null });
    await putSynced(h, mine(), R(5));
    return h;
  }

  test('D-12.94 #270 stopped by update-app: the question is stored and hidden, and shows once the app is updated and the first sync is finished', async () => {
    let h = await firstSync();
    await round(h, { beaten: conflict(), stop: 'update-app' });
    expect(await listed(h)).toMatchObject([{ id: ID }]);
    expect(await questions(h)).toEqual([]);
    h = await restart(h); // the updated app, whose first round ends the first sync
    await round(h);
    expect(await stored(h)).not.toHaveProperty('first');
    expect(await questions(h)).toHaveLength(1);
  });

  test('D-12.94 #270 a first sync merely under way stays hidden after a restart, until it is finished', async () => {
    let h = await firstSync();
    await round(h, { beaten: conflict(), more: true });
    h = await restart(h);
    expect(await questions(h)).toEqual([]);
    await round(h);
    expect(await questions(h)).toHaveLength(1);
  });
});

// ADR 0086: two replaced versions can be the same JSON (a phone's clock ran ahead when the entry was logged, so every
// edit got the entry's createdAt). They share one question, which has a name for each of their revs.
describe('D-12.95 D-04 #297 a question for several replaced versions is settled by the answer about the newest', () => {
  const [OLDER, NEWER] = [R(3), R(7)];
  const same = () => beat(theirs(), OLDER);
  const again = () => beat(theirs(), NEWER);
  const later = () => fDiaper(1, { comment: 'later' });
  /** What the questions about replaced versions say (a first sync also lists the settings it changed). */
  const about = async (h: Phone) => (await h.sync.notices()).filter((n) => n.type === 'changed').map((n) => (n.other as unknown as Rec).comment);
  const answerFrom = (rev: number, at: number, value: true | null = true) =>
    ({ rev: at, table: 'sharedSettings' as const, record: answerRecord(ID, rev, value) });
  const wordOf = async (h: Phone, rev: number) => (await h.db.sharedSettings.get(conflictKey(ID, rev)))?.value;

  test.each(['the other phone', 'this phone'] as const)('D-12.95 D-04 #297 the same JSON replaced again after an answer on %s: asked', async (who) => {
    const h = await asking();
    if (who === 'this phone') await h.sync.answer((await only(h)).key, 'keep');
    // The other phone's "Use the other version": its answer, and the entry with those values again.
    else await round(h, {}, [answerFrom(OLDER, R(6)), { rev: NEWER, record: theirs() }]);
    expect(await h.sync.notices()).toEqual([]);
    // An edit that had not seen them replaces them once more: the same JSON, and no parent has seen this conflict.
    await round(h, { beaten: [again()] }, [{ rev: R(8), record: later() }]);
    expect((await row(h, ID))!.comment).toBe('later');
    expect(await about(h)).toEqual(['theirs']);
  });

  test('D-12.96 D-04 #297 a new phone told of both versions at once, only the older answered: it asks, and one tap settles both', async () => {
    const h = await connectedPhone();
    await setState(h, { lastSyncAt: null, checkedAt: null });
    await round(h, { beaten: [same(), again()] }, [answerFrom(OLDER, R(6)), { rev: R(8), record: later() }]);
    expect(await about(h)).toEqual(['theirs']);
    const question = (await h.sync.notices()).find((n) => n.type === 'changed')!;
    await h.sync.answer(question.key, 'keep');
    expect([await wordOf(h, OLDER), await wordOf(h, NEWER)]).toEqual([true, true]);
    expect(await about(h)).toEqual([]);
  });

  test.each([
    ['the newest answered, the older not', 'oldest first', 0],
    ['the newest answered, the older not', 'newest first', 0],
    ['the older answered, the newest not', 'oldest first', 1],
    ['the older answered, the newest not', 'newest first', 1],
    ['the older answered, the newest taken back', 'oldest first', 1],
    ['the older answered, the newest taken back', 'newest first', 1],
  ] as const)('D-12.97 D-04 #297 %s, heard %s: %i questions shown', async (words, order, shown) => {
    const h = await connectedPhone();
    await putSynced(h, mine(), R(5));
    for (const version of order === 'oldest first' ? [same(), again()] : [again(), same()]) await round(h, { beaten: [version] });
    const records = words === 'the newest answered, the older not'
      ? [answerFrom(NEWER, R(9))]
      : words === 'the older answered, the newest not'
        ? [answerFrom(OLDER, R(9))]
        : [answerFrom(OLDER, R(9)), answerFrom(NEWER, R(10), null)];
    await round(h, {}, records);
    expect(await listed(h)).toHaveLength(1);
    expect(await h.sync.notices()).toHaveLength(shown);
  });

  test.each(['no version answered before', 'the older version answered before'] as const)(
    'D-12.98 D-04 N-09 #297 %s: an answer, then Undo, and the question is back on this phone and on the other',
    async (before) => {
      const two = async (): Promise<Phone> => {
        const h = await asking();
        if (before === 'the older version answered before') await round(h, {}, [answerFrom(OLDER, R(6))]);
        await round(h, { beaten: [again()] });
        return h;
      };
      const h = await two();
      const other = await two();
      /** What this phone has unsent, fetched by the other one. */
      const reaches = async (from: number) => {
        const sent = await prepare(h);
        await round(other, {}, sent.request.push.map((item, i) => ({ rev: R(from + i), table: 'sharedSettings' as const, record: item.record as Rec })));
      };
      expect(await about(h)).toEqual(['theirs']);
      expect(await about(other)).toEqual(['theirs']);

      const shown = await only(h);
      const undo = await h.sync.answer(shown.key, 'keep');
      expect(await h.sync.notices()).toEqual([]);
      await reaches(20);
      expect(await other.sync.notices()).toEqual([]);

      await undo!();
      expect(await only(h)).toMatchObject({ key: shown.key, other: shown.other });
      await reaches(30);
      expect(await about(other)).toEqual(['theirs']);
    },
  );

  /** A full list, the oldest question for two versions, `R(first)` heard before `R(last)`, one of the two answered. */
  async function cutsFullList(first: number, last: number, rev: number, kept: boolean): Promise<void> {
    const h = await connectedPhone();
    for (let i = 1; i <= 61; i++) await putSynced(h, fDiaper(i), R(100 + i));
    const others = Array.from({ length: 60 }, (_, i) => beat(theirs(2 + i), R(2 + i)));
    // Entry 1's question is the oldest of the list. Its two versions are the same JSON.
    await round(h, { beaten: [beat(theirs(), R(first)), ...others, beat(theirs(), R(last))], more: true });
    expect(await listed(h)).toHaveLength(61);
    // 60 answered, and one version of entry 1's two: 11 must go.
    await round(h, {}, [
      answerFrom(rev === OLDER ? R(1) : R(200), R(1000)),
      ...others.map((o, i) => ({ rev: R(1001 + i), table: 'sharedSettings' as const, record: answerRecord(o.id, R(2 + i)) })),
    ]);
    const ids = (await listed(h)).map((n) => n.id);
    expect(ids).toHaveLength(50);
    expect(ids.includes(ID)).toBe(kept);
    expect((await h.sync.notices()).map((n) => n.id)).toEqual(kept ? [ID] : []);
  }

  test.each([
    ['the older', 'stays', OLDER, true],
    ['the newest', 'goes first', NEWER, false],
  ] as const)('D-12.99 D-12.84 D-04 #297 a full list is cut: the oldest question, with only %s version answered, %s', (_which, _what, rev, kept) =>
    cutsFullList(1, 200, rev, kept));

  test.each([
    ['the older', 'stays', OLDER, true],
    ['the newest', 'goes first', NEWER, false],
  ] as const)('D-12.103 D-04 #297 a full list is cut, the newest version heard first: with only %s version answered, the question %s', (_which, _what, rev, kept) =>
    cutsFullList(200, 1, rev, kept));

  test('D-12.102 D-04 #297 a question that stands for 200,000 versions is read, and the answer about the newest settles it', async () => {
    const h = await asking();
    const saved = (await h.db.deviceMeta.get('syncNotices'))!;
    const data = saved.value as { list: { keys: string[] }[] };
    // More names than one call takes as arguments. The newest is in the middle.
    for (let i = 0; i < 200_000; i++) data.list[0]!.keys.push(`beaten:${ID}:${R(100 + i)}`);
    data.list[0]!.keys.push(`beaten:${ID}:${R(50)}`);
    await h.db.deviceMeta.put(saved);
    // The database looks up only the newest name, or 200,000 lookups would take most of a minute.
    const newest = conflictKey(ID, R(100 + 199_999));
    const table = Object.getPrototypeOf(h.db.sharedSettings) as typeof h.db.sharedSettings;
    const bulkGet = table.bulkGet;
    vi.spyOn(table, 'bulkGet').mockImplementation(function (this: typeof table, keys: readonly unknown[]) {
      if (this.name !== 'sharedSettings') return bulkGet.call(this, keys as never);
      return bulkGet.call(this, [newest] as never).then(([found]) => keys.map((k) => (k === newest ? found : undefined)));
    } as never);
    expect(await h.sync.notices()).toHaveLength(1);
    await putSynced(h, answerRecord(ID, R(100 + 199_999)), R(300_000), {}, 'sharedSettings');
    expect(await h.sync.notices()).toEqual([]);
  });
});
