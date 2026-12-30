// sync-and-server.md section 4.3: what a parent is told, as data. No screen here.
import { describe, expect, test } from 'vitest';
import { NOW, MIN } from '../../fixtures/builders';
import { eid, fDiaper, fRunningSleep, fSleep, tomb, type Rec } from '../../fixtures/export-builders';
import { medicine } from '../../fixtures/phase-1b';
import {
  R, connectedPhone, noticesOf, prepare, pull, put, putSynced, reply, restart, result, row, type Phone,
} from '../../fixtures/sync';

const ID = eid(1);
const MED = eid(711);

/** A beaten version of an entry arrives (this phone's edit replaced it). */
async function beaten(h: Phone, record: Rec, rev: number): Promise<void> {
  const sent = await prepare(h);
  await h.sync.apply(sent, reply(sent, { beaten: [{ table: 'entries', id: record.id as string, rev, record }] }));
}

describe('F-21 D-12 Deleted: a sync deletes a medicine entry that was live here', () => {
  test('F-21 by a fetched record: listed with the values it had here', async () => {
    const h = await connectedPhone();
    await putSynced(h, medicine(), R(1));
    await pull(h, [{ rev: R(2), record: tomb(medicine()) }]);
    const [n, ...more] = await noticesOf(h, 'deleted');
    expect(more).toEqual([]);
    expect(n).toMatchObject({ id: MED, medicine: true, other: { deleted: 0, details: { dose: { value: 1.375, unit: 'ml' } } } });
    expect(n!.answers).toEqual(['ok', 'bring-back']);
  });

  test('F-21 by a result: an edit sent here meets a deletion', async () => {
    const h = await connectedPhone();
    await put(h, medicine(711, {}, { comment: 'mine' }), { localSeq: 3 });
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, { record: tomb(medicine(711, {}, { comment: 'mine' })) })] }));
    expect((await noticesOf(h, 'deleted')).map((n) => n.id)).toEqual([MED]);
  });

  test('F-21 OK takes it off the list and changes no entry', async () => {
    const h = await connectedPhone();
    await putSynced(h, medicine(), R(1));
    await pull(h, [{ rev: R(2), record: tomb(medicine()) }]);
    const before = await row(h, MED);
    await h.sync.answer((await h.sync.notices())[0]!.key, 'ok');
    expect(await h.sync.notices()).toEqual([]);
    expect(await row(h, MED)).toEqual(before);
    expect(await h.db.entries.count()).toBe(1);
  });

  test.each([
    ['a diaper', async (h: Phone) => { await putSynced(h, fDiaper(1), R(1)); return tomb(fDiaper(1)); }],
    ['a medicine entry that was already deleted here', async (h: Phone) => { await putSynced(h, tomb(medicine()), R(1)); return tomb(medicine(711, {}, { comment: 'x' })); }],
    ['a medicine entry this phone never had', async () => tomb(medicine())],
  ])('F-21 %s is not listed', async (_name, arrange) => {
    const h = await connectedPhone();
    const record = await arrange(h);
    await pull(h, [{ rev: R(2), record }]);
    expect(await noticesOf(h, 'deleted')).toEqual([]);
  });

  test('F-21 a deletion made on this phone is not listed when it comes back from the server', async () => {
    const h = await connectedPhone();
    await put(h, tomb(medicine()), { localSeq: 2 });
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent));
    expect(await h.sync.notices()).toEqual([]);
  });

  test('F-21 N-09 Bring back makes a live copy with a new id and its pair:back; the deletion stays', async () => {
    const h = await connectedPhone();
    await putSynced(h, medicine(), R(1), { doseHistoryConfirmed: 1 });
    await pull(h, [{ rev: R(2), record: tomb(medicine()) }]);
    const [n] = await noticesOf(h, 'deleted');
    await h.sync.answer(n!.key, 'bring-back');
    const all = await h.db.entries.toArray();
    const copy = all.find((e) => e.id !== MED)!;
    const { id: _a, rev: _b, dirty: _c, localSeq: _d, ...values } = copy as unknown as Rec;
    const { id: _e, rev: _f, ...original } = medicine();
    expect(values).toEqual(original); // no doseHistoryConfirmed either
    expect(copy).toMatchObject({ rev: null, dirty: 1, deleted: 0 });
    expect(await row(h, MED)).toMatchObject({ deleted: 1 });
    expect(await row(h, `pair:back:${MED}:${copy.id}`, 'sharedSettings')).toMatchObject({ value: true, dirty: 1 });
    expect(await h.sync.notices()).toEqual([]);
  });
});

describe('D-12 Changed on both', () => {
  test('D-12 a version with the same values as the entry is not listed', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(5));
    await beaten(h, tomb(fDiaper(1, { updatedAt: NOW - 5 * MIN })), R(3)); // only updatedAt and deleted differ
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-12 a beaten version that comes again makes one notice', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(5));
    await beaten(h, fDiaper(1, { comment: 'theirs' }), R(3));
    await beaten(h, fDiaper(1, { comment: 'theirs' }), R(3));
    expect(await noticesOf(h, 'changed')).toHaveLength(1);
  });

  test('D-12 an answered beaten version is not listed again, also after a restart', async () => {
    let h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(5));
    await beaten(h, fDiaper(1, { comment: 'theirs' }), R(3));
    await h.sync.answer((await h.sync.notices())[0]!.key, 'keep');
    h = await restart(h);
    await beaten(h, fDiaper(1, { comment: 'theirs' }), R(3));
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-12 a lost version equal to one already listed for the entry is not listed again', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(5));
    await beaten(h, fDiaper(1, { comment: 'other' }), R(3));
    await put(h, fDiaper(1, { comment: 'other', rev: R(5) }), { localSeq: 3 });
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, { outcome: 'kept', record: fDiaper(1), lost: sent.request.push[0]!.record })] }));
    expect(await noticesOf(h, 'changed')).toHaveLength(1);
  });

  test('D-07 the list survives a restart', async () => {
    let h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(5));
    await beaten(h, fDiaper(1, { comment: 'theirs' }), R(3));
    h = await restart(h);
    expect(await noticesOf(h, 'changed')).toHaveLength(1);
  });

  test('D-12 Keep as it is changes no entry', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(5));
    await beaten(h, fDiaper(1, { comment: 'theirs' }), R(3));
    const before = await row(h, ID);
    await h.sync.answer((await h.sync.notices())[0]!.key, 'keep');
    expect(await row(h, ID)).toEqual(before);
  });

  test('D-12 D-04 Use the other version is an ordinary edit: its values, rev kept, unsent, localSeq + 1', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(5), { localSeq: 2 });
    await beaten(h, fDiaper(1, { comment: 'theirs', details: { type: 'both' } }), R(3));
    const [n] = await h.sync.notices();
    expect(n!.answers).toEqual(['keep', 'use-other']);
    await h.sync.answer(n!.key, 'use-other');
    expect(await row(h, ID)).toMatchObject({ comment: 'theirs', details: { type: 'both' }, rev: R(5), dirty: 1, localSeq: 3 });
    expect(await h.sync.notices()).toEqual([]);
  });

  test('F-04 a running copy of a stopped timer is not offered', async () => {
    const h = await connectedPhone();
    await putSynced(h, fSleep(1), R(5));
    await beaten(h, fRunningSleep(1), R(3));
    expect((await h.sync.notices())[0]!.answers).toEqual(['keep']);
  });

  test('N-09 D-05 on a deleted entry the answer is Bring back, with the values of the other version', async () => {
    const h = await connectedPhone();
    await putSynced(h, tomb(fDiaper(1)), R(5));
    await beaten(h, fDiaper(1, { comment: 'theirs' }), R(3));
    const [n] = await h.sync.notices();
    expect(n!.answers).toEqual(['keep', 'bring-back']);
    await h.sync.answer(n!.key, 'bring-back');
    const copy = (await h.db.entries.toArray()).find((e) => e.id !== ID)!;
    expect(copy).toMatchObject({ comment: 'theirs', deleted: 0, rev: null });
    expect(await row(h, ID)).toMatchObject({ deleted: 1 });
  });
});

describe('D-12 the list', () => {
  const addMedicine = async (h: Phone) => {
    await putSynced(h, medicine(), R(1));
    await pull(h, [{ rev: R(2), record: tomb(medicine()) }]);
  };
  async function manyChanged(h: Phone, n: number, from = 1): Promise<void> {
    const list = Array.from({ length: n }, (_, i) => fDiaper(from + i, { comment: 'theirs' }));
    for (let i = 0; i < n; i++) await putSynced(h, fDiaper(from + i), R(100 + from + i));
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, {
      beaten: list.map((record, i) => ({ table: 'entries' as const, id: record.id as string, rev: R(from + i + 3), record })),
    }));
  }

  test('F-21 medicine comes first', async () => {
    const h = await connectedPhone();
    await manyChanged(h, 2);
    await addMedicine(h);
    expect((await h.sync.notices()).map((n) => n.medicine)).toEqual([true, false, false]);
  });

  test('D-12 at most 50: the oldest goes', async () => {
    const h = await connectedPhone();
    await manyChanged(h, 50);
    await manyChanged(h, 1, 51);
    const listed = (await h.sync.notices()).map((n) => n.id);
    expect(listed).toHaveLength(50);
    expect(listed).not.toContain(eid(1));
    expect(listed).toContain(eid(51));
  });

  test('F-21 when the list is full, a medicine notice is never the one that goes', async () => {
    const h = await connectedPhone();
    await addMedicine(h);
    await manyChanged(h, 50);
    const listed = (await h.sync.notices()).map((n) => n.id);
    expect(listed).toHaveLength(50);
    expect(listed).toContain(MED);
    expect(listed).not.toContain(eid(1));
  });
});

describe('D-12 F-21 a full list: medicine is never dropped', () => {
  /** `count` medicine entries deleted by one sync, numbered from 701. */
  async function medicineDeleted(h: Phone, count: number): Promise<void> {
    const list = Array.from({ length: count }, (_, i) => medicine(701 + i));
    for (const [i, m] of list.entries()) await putSynced(h, m, R(1 + i));
    await pull(h, list.map((m, i) => ({ rev: R(200 + i), record: tomb(m) })));
  }
  async function changed(h: Phone, n: number): Promise<void> {
    await putSynced(h, fDiaper(n), R(400 + n));
    await beaten(h, fDiaper(n, { comment: 'theirs' }), R(300 + n));
  }
  const ids = async (h: Phone) => (await h.sync.notices()).map((n) => n.id);

  test('F-21 more than 50 medicine notices are all kept', async () => {
    const h = await connectedPhone();
    await medicineDeleted(h, 51);
    expect(await ids(h)).toHaveLength(51);
  });

  test('F-21 D-12 with 50 medicine notices a new one that is not medicine is left out', async () => {
    const h = await connectedPhone();
    await medicineDeleted(h, 50);
    await changed(h, 1);
    expect(await ids(h)).toHaveLength(50);
    expect(await ids(h)).not.toContain(ID);
  });

  test('D-12 a new notice pushes out the oldest that is not medicine, also when that is the only one', async () => {
    const h = await connectedPhone();
    await changed(h, 1);
    await medicineDeleted(h, 49);
    await changed(h, 2);
    expect(await ids(h)).toHaveLength(50);
    expect(await ids(h)).toContain(eid(2));
    expect(await ids(h)).not.toContain(ID);
  });
});

describe('D-12 a full list: a lost version is never dropped', () => {
  /** `count` entries at once, each with another version the server never stores (`kept`), numbered from 1. */
  async function lost(h: Phone, count: number): Promise<void> {
    for (let n = 1; n <= count; n++) await put(h, fDiaper(n, { comment: 'mine' }));
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, {
      results: sent.request.push.map((i, n) =>
        result(i, n, { outcome: 'kept', record: { ...i.record, comment: 'theirs' }, lost: i.record })),
    }));
  }

  test('D-12 a first sync with 60 differing shared entries lists all 60', async () => {
    const h = await connectedPhone();
    await lost(h, 60);
    expect(await h.sync.notices()).toHaveLength(60);
  });

  test('D-12 a beaten version that is then lost too is kept from then on', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(99), R(900));
    await pull(h, []);
    const first = await prepare(h);
    const version = fDiaper(99, { comment: 'theirs' });
    await h.sync.apply(first, reply(first, { beaten: [{ table: 'entries', id: eid(99), rev: R(1), record: version }] }));
    await h.entries.update(eid(99), { comment: 'mine' });
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, {
      results: [result(sent.request.push[0]!, 0, { outcome: 'kept', record: fDiaper(99), lost: version })],
    }));
    await lost(h, 50);
    expect((await h.sync.notices()).map((n) => n.id)).toContain(eid(99));
  });
});

describe('D-12 N-07 a lost version when the server\'s record is one this app can\'t use (4.3)', () => {
  async function kept(h: Phone, record: (sent: Rec) => Rec): Promise<void> {
    await put(h, fDiaper(1, { comment: 'mine' }), { localSeq: 3 });
    const sent = await prepare(h);
    const item = sent.request.push[0]!;
    await h.sync.apply(sent, reply(sent, {
      results: [result(item, 0, { outcome: 'kept', record: record(item.record), lost: item.record })],
    }));
  }

  test('D-12 the values of a newer version\'s record: not listed', async () => {
    const h = await connectedPhone();
    await kept(h, (sent) => ({ ...sent, schemaVersion: 99 }));
    expect(await h.sync.notices()).toEqual([]);
  });

  test('D-12 a newer version\'s record with other values: listed', async () => {
    const h = await connectedPhone();
    await kept(h, (sent) => ({ ...sent, schemaVersion: 99, comment: 'theirs' }));
    expect(await noticesOf(h, 'changed')).toHaveLength(1);
  });

  test('D-07 D-12 a record that can\'t be read, so nothing to compare with: listed', async () => {
    const h = await connectedPhone();
    await kept(h, (sent) => ({ ...sent, details: null }));
    expect(await noticesOf(h, 'changed')).toHaveLength(1);
  });
});
