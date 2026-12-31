// sync-and-server.md sections 5.3 (the server lost changes: offers) and 3.4 (the check that nothing is missing).
// The sums are worked out by hand: 1,800,000,000,000 mod 2^31 = 408,702,976
// (838 x 2,147,483,648 = 1,799,591,297,024, and the rest is 408,702,976).
import { describe, expect, test } from 'vitest';
import { HOUR, NOW } from '../../fixtures/builders';
import { PLACE_ID, eid, fDiaper, fHome, fPlace, tomb } from '../../fixtures/export-builders';
import {
  R, ZERO_TOTALS, connectedPhone, ids, item, itemId, noticesOf, prepare, put, putSynced, reply, restart, result, row,
  setState, stored, type Phone,
} from '../../fixtures/sync';

const MOD = 408_702_976; // of R(0)

async function lostChanges(h: Phone): Promise<void> {
  const sent = await prepare(h);
  await h.sync.apply(sent, reply(sent, { stop: 'lost-changes', results: [] }));
}
/** A phone with `n` synced diapers (rev R(1..n)) that has just been told `lost-changes`. */
async function restored(n: number): Promise<Phone> {
  const h = await connectedPhone();
  await h.db.entries.bulkPut(Array.from({ length: n }, (_, i) => ({ ...fDiaper(i + 1), rev: R(i + 1), dirty: 0, localSeq: 2 })) as never[]);
  await setState(h, { since: R(n), seen: R(n) });
  await lostChanges(h);
  return h;
}

describe('BKP-02 D-04 after lost-changes', () => {
  test('BKP-02 since and seen become 0, offers start, and no row changes', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(1));
    await put(h, fDiaper(2), { localSeq: 3 });
    await setState(h, { since: R(1), seen: R(1) });
    const before = [await row(h, eid(1)), await row(h, eid(2))];
    await lostChanges(h);
    expect([await row(h, eid(1)), await row(h, eid(2))]).toEqual(before);
    const state = await stored(h);
    expect(state).toMatchObject({ since: 0, seen: 0 });
    expect(state.offerFrom).not.toBeNull();
  });

  test('BKP-02 what is unsent goes first, without offers in between, and with pull false', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(1));
    await put(h, fDiaper(2));
    await lostChanges(h);
    const sent = await prepare(h);
    expect(sent.request.pull).toBe(false);
    expect(ids(sent)).toEqual([eid(2)]);
    expect(sent.request.push[0]!.offer).toBeUndefined();
  });

  test('BKP-02 then every clean row is offered, with its rev as base: entries, deleted ones, places', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(1), { localSeq: 5 });
    await putSynced(h, tomb(fDiaper(2)), R(2));
    await putSynced(h, fPlace(PLACE_ID, 'Park'), R(3), {}, 'places');
    await lostChanges(h);
    const sent = await prepare(h);
    expect(ids(sent).sort()).toEqual([PLACE_ID, eid(1), eid(2)].sort());
    expect(sent.request.push.every((i) => i.offer === true)).toBe(true);
    expect(item(sent, eid(1))).toMatchObject({ base: R(1), seq: 5 });
    expect(sent.request.pull).toBe(false);
  });

  test('BKP-02 damaged rows and untouched defaults are not offered', async () => {
    const h = await connectedPhone();
    await putSynced(h, { ...fDiaper(1), details: null }, R(1));
    await putSynced(h, fDiaper(2), R(2));
    await lostChanges(h);
    expect(ids(await prepare(h))).toEqual([eid(2)]);
  });

  test('BKP-02 450 rows are offered once each, in three requests, then the phone pulls from 0', async () => {
    const h = await restored(450);
    const offered: string[] = [];
    const sizes: number[] = [];
    let sent = await prepare(h);
    while (!sent.request.pull && sizes.length < 10) {
      offered.push(...sent.request.push.map(itemId));
      sizes.push(sent.request.push.length);
      await h.sync.apply(sent, reply(sent, { results: sent.request.push.map((i, n) => result(i, n, { outcome: 'same', rev: i.base })) }));
      sent = await prepare(h);
    }
    expect(sizes).toEqual([200, 200, 50]);
    expect(new Set(offered).size).toBe(450);
    expect(sent.request).toMatchObject({ pull: true, since: 0, push: [] });
    expect((await stored(h)).offerFrom).toBeNull();
  });

  test('SYNC-07 a lost reply to an offer: the same rows are offered again, also after a restart', async () => {
    let h = await restored(250);
    const first = await prepare(h);
    h = await restart(h);
    expect((await prepare(h)).request.push).toEqual(first.request.push);
  });

  test('D-07 something logged during the offers is sent before the next offers', async () => {
    const h = await restored(250);
    const first = await prepare(h);
    await h.sync.apply(first, reply(first));
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'dirty' } });
    const sent = await prepare(h);
    expect(ids(sent)).toEqual([entry.id]);
    expect(sent.request.pull).toBe(false);
    await h.sync.apply(sent, reply(sent));
    expect((await prepare(h)).request.push.every((i) => i.offer === true)).toBe(true);
  });

  test('D-07 an offered row edited while the offer was under way is sent as a change', async () => {
    const h = await restored(1);
    const offer = await prepare(h);
    await h.entries.update(eid(1), { comment: 'edited while offering' });
    await h.sync.apply(offer, reply(offer));
    const sent = await prepare(h);
    expect(item(sent, eid(1))).toMatchObject({ record: { comment: 'edited while offering' } });
    expect(sent.request.push[0]!.offer).toBeUndefined();
  });

  test('D-04 seen rises again with the results of the offers, so a second restore is noticed', async () => {
    const h = await restored(2);
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, { results: sent.request.push.map((i, n) => result(i, n, { rev: R(500 + n) })) }));
    expect((await stored(h)).seen).toBe(R(501));
  });

  test('BKP-02 D-12 an offered copy that the server does not take is replaced and listed', async () => {
    const h = await restored(1);
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, {
      results: [result(sent.request.push[0]!, 0, { outcome: 'kept', rev: R(600), record: fDiaper(1, { comment: 'server' }), lost: sent.request.push[0]!.record })],
    }));
    expect(await row(h, eid(1))).toMatchObject({ comment: 'server', rev: R(600), dirty: 0 });
    expect(await noticesOf(h, 'changed')).toHaveLength(1);
  });

  test('BKP-02 a second lost-changes during the offers starts them again', async () => {
    const h = await restored(250);
    const first = await prepare(h);
    await h.sync.apply(first, reply(first));
    await lostChanges(h);
    const again = await prepare(h);
    expect(again.request.push.map(itemId)).toEqual(first.request.push.map(itemId));
  });
});

describe('D-07 the check that nothing is missing (3.4)', () => {
  /** Two entries (one deleted), a place and the two defaults: only the first three count. */
  async function due(): Promise<Phone> {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(1));
    await putSynced(h, tomb(fDiaper(2)), R(2));
    await putSynced(h, fPlace(PLACE_ID, 'Park'), R(3), {}, 'places');
    await setState(h, { since: R(3), seen: R(3), lastSyncAt: null, checkedAt: null });
    return h;
  }
  const RIGHT = {
    entries: { count: 2, sum: 2 * MOD + 3 },
    places: { count: 1, sum: MOD + 3 },
    sharedSettings: { count: 0, sum: 0 },
  };
  const ONE_MORE = { ...RIGHT, entries: { count: 3, sum: 3 * MOD + 7 } };

  async function round(h: Phone, totals = RIGHT, over: Parameters<typeof reply>[1] = {}) {
    const sent = await prepare(h);
    const applied = await h.sync.apply(sent, reply(sent, {
      totals,
      results: sent.request.push.map((i, n) => result(i, n, { outcome: 'same', rev: i.base })),
      ...over,
    }));
    return { sent, applied };
  }

  test('D-07 SYNC-14 equal counts and sums: no full round, and the time of the check is stored', async () => {
    const h = await due();
    const { applied } = await round(h);
    expect(applied?.mismatch).toBeNull();
    expect(await stored(h)).toMatchObject({ since: R(3), offerFrom: null, checkedAt: NOW });
  });

  test('D-07 SYNC-14 a count that differs starts one full round: since 0, offers, seen stays', async () => {
    const h = await due();
    await round(h, ONE_MORE);
    const state = await stored(h);
    expect(state).toMatchObject({ since: 0, seen: R(3) });
    expect(state.offerFrom).not.toBeNull();
    expect((await prepare(h)).request.push.every((i) => i.offer === true)).toBe(true);
  });

  test('D-07 SYNC-14 the same count with another sum starts a full round too', async () => {
    const h = await due();
    await round(h, { ...RIGHT, places: { count: 1, sum: MOD + 4 } });
    expect((await stored(h)).since).toBe(0);
  });

  test('D-07 a damaged row with a rev starts a full round although the totals agree', async () => {
    const h = await due();
    await putSynced(h, { ...fDiaper(1), details: null }, R(1));
    await round(h);
    expect((await stored(h)).since).toBe(0);
  });

  test('D-07 SYNC-14 still different after the full round: reported, no second round, no data changed', async () => {
    const h = await due();
    await round(h, ONE_MORE);
    await round(h, ONE_MORE); // the offers
    const before = [await row(h, eid(1)), await row(h, eid(2))];
    const { applied } = await round(h, ONE_MORE); // the pull from 0
    expect(applied?.mismatch).toEqual([{ table: 'entries', here: 2, server: 3 }]);
    expect((await stored(h)).offerFrom).toBeNull();
    expect([await row(h, eid(1)), await row(h, eid(2))]).toEqual(before);
  });

  test('D-07 no check while something is unsent', async () => {
    const h = await due();
    const sent = await prepare(h);
    await put(h, fDiaper(4)); // logged while the request is under way
    await h.sync.apply(sent, reply(sent, { totals: ONE_MORE }));
    expect(await stored(h)).toMatchObject({ since: R(3), checkedAt: null });
  });

  test('D-07 no check while there are more pages', async () => {
    const h = await due();
    await round(h, ONE_MORE, { more: true });
    expect(await stored(h)).toMatchObject({ since: R(3), checkedAt: null });
  });

  test.each([
    ['one hour', HOUR, R(3)],
    ['25 hours', 25 * HOUR, 0],
  ])('D-07 the check is made once a day: %s after the last one', async (_name, later, since) => {
    const h = await due();
    await round(h);
    h.clock.advance(later);
    await round(h, ONE_MORE);
    expect((await stored(h)).since).toBe(since);
  });

  test('D-07 BKP-02 it is made after the offers of a restore, although the last check was just now', async () => {
    const h = await connectedPhone(); // checked at NOW
    await putSynced(h, fDiaper(1), R(1));
    await setState(h, { since: R(1), seen: R(1) });
    await lostChanges(h);
    await round(h, ZERO_TOTALS); // the offer: nothing is fetched yet, so nothing is compared
    expect((await stored(h)).offerFrom).not.toBeNull();
    await round(h, ZERO_TOTALS); // the pull from 0: the server says it has nothing
    expect((await stored(h)).offerFrom).not.toBeNull();
    expect((await prepare(h)).request.push.map((i) => [itemId(i), i.offer])).toEqual([[eid(1), true]]);
  });

  test('D-11 an untouched Home does not count, a fetched one does', async () => {
    const h = await due();
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, {
      records: [{ table: 'places', rev: R(5), record: fHome() }],
      since: R(5),
      totals: { ...RIGHT, places: { count: 2, sum: 2 * MOD + 8 } },
    }));
    expect((await stored(h)).since).toBe(R(5));
  });
});

// #270: here the lower rev is the right one. A server restored twice can hold the very record this phone has, under an
// older rev: it was offered back under R(100) after one restore, and the copy put back by the next still has it at R(10).
// The server answers the offer `same` with its own rev (row 2 of section 4.1).
describe('D-04.8 D-07 #270 after a server restore an older rev can be the right one', () => {
  const ID = eid(1);
  async function offering(): Promise<Phone> {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(100));
    await setState(h, { since: R(100), seen: R(100) });
    await lostChanges(h);
    return h;
  }
  type Sent = Awaited<ReturnType<typeof prepare>>;
  const answered = (h: Phone, sent: Sent, outcome: 'same' | 'stored', rev: number) =>
    h.sync.apply(sent, reply(sent, { results: sent.request.push.map((i, n) => result(i, n, { outcome, rev })) }));

  test('D-04.8 #270 an offer answered `same` with a lower rev takes it', async () => {
    const h = await offering();
    const sent = await prepare(h);
    expect(sent.request.push).toMatchObject([{ offer: true, base: R(100) }]);
    await answered(h, sent, 'same', R(10));
    expect(await row(h, ID)).toMatchObject({ rev: R(10), dirty: 0 });
  });

  test('D-04.8 #270 then the fetch and the check: the phone agrees with the server, no mismatch is left', async () => {
    const h = await offering();
    // Everything the restored server has: entry 1 under R(10).
    const totals = { ...ZERO_TOTALS, entries: { count: 1, sum: MOD + 10 } };
    // As the engine does: one request after another until nothing is left to send or fetch.
    for (let i = 0; i < 8; i++) {
      const sent = await prepare(h);
      const { pull, since } = sent.request;
      const records = pull && since < R(10) ? [{ table: 'entries' as const, rev: R(10), record: fDiaper(1) }] : [];
      const applied = await h.sync.apply(sent, reply(sent, {
        results: sent.request.push.map((item, n) => result(item, n, { outcome: 'same', rev: R(10) })),
        records,
        since: records.length ? R(10) : since,
        totals,
      }));
      if (!applied!.more && !applied!.unsent) break;
    }
    // In one, so that a failure shows both: the old rev kept, and the mismatch that the daily check can't repair.
    expect({ row: await row(h, ID), state: await stored(h) }).toMatchObject({
      row: { rev: R(10), dirty: 0 },
      state: { checkedAt: NOW, mismatch: null },
    });
  });

  test('D-04.8 #270 a late offer reply does not lower a rev that has risen since the offer was sent', async () => {
    const h = await offering();
    const first = await prepare(h);
    const second = await prepare(h); // the same offer; answered before a restore, its reply arrives last
    await answered(h, first, 'stored', R(120));
    await answered(h, second, 'same', R(100));
    expect(await row(h, ID)).toMatchObject({ rev: R(120), dirty: 0 });
  });

  test('D-04.8 #270 a refused offer of a row with a rev still marks it unsent', async () => {
    const h = await offering();
    const sent = await prepare(h);
    await h.sync.apply(sent, reply(sent, {
      results: [result(sent.request.push[0]!, 0, { outcome: 'refused', rev: null, code: 'full', seq: 0 })],
    }));
    expect(await row(h, ID)).toMatchObject({ rev: R(100), dirty: 1 });
  });

  test('D-04.8 #270 a late refused offer of a row whose rev has risen meanwhile still marks it unsent', async () => {
    const h = await offering();
    const first = await prepare(h);
    const second = await prepare(h); // the same offer; refused by the server after it was restored, this reply arrives last
    await answered(h, first, 'stored', R(120));
    await h.sync.apply(second, reply(second, {
      results: [result(second.request.push[0]!, 0, { outcome: 'refused', rev: null, code: 'full', seq: 0 })],
    }));
    expect(await row(h, ID)).toMatchObject({ rev: R(120), dirty: 1 });
  });
});
