// The engine: when it syncs (sync-and-server.md section 3.1), each reply of section 2's table, batches and connecting.
// The network is the one `send` function, answered by hand here. Timers are injected and run by `advance`.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createSyncEngine } from '../../../src/sync/engine';
import type { SyncEngine } from '../../../src/sync/engine';
import type { Send, WireReply, WireRequest } from '../../../src/sync/http';
import { checkSyncReply } from '../../../src/sync/protocol';
import type { SyncReply, SyncRequest } from '../../../src/sync/protocol';
import { MIN, NOW, OTHER_DEVICE_ID } from '../../fixtures/builders';
import { eid, fDiaper, fPlace, PLACE_ID, type Rec } from '../../fixtures/export-builders';
import { UUID_V4 } from '../../fixtures/harness';
import {
  APP, OTHER_SERVER, R, SERVER, TOKEN, connectedPhone, dump, failWrite, itemId, openPhone, putSynced, put, reply, restart,
  result, row, stored, type Phone,
} from '../../fixtures/sync';

afterEach(() => vi.restoreAllMocks());

interface Seen {
  wire: WireRequest;
  body: SyncRequest;
  /** ms after NOW. */
  at: number;
}
type Answer = (body: SyncRequest) => WireReply | Promise<WireReply>;

const ok = (over: (body: SyncRequest) => Partial<SyncReply> = () => ({})): Answer => (body) => ({
  status: 200,
  body: reply({ token: TOKEN, request: body }, over(body)),
});
const error = (status: number, code?: string): Answer => () => ({ status, body: code ? { code } : null });
const noAnswer: Answer = () => Promise.reject(new Error(`no answer (${TOKEN})`));
/** An answer that the test gives later. */
function held() {
  let release!: (answer?: Answer) => void;
  const gate = new Promise<Answer>((resolve) => (release = (a = ok()) => resolve(a)));
  return { answer: (async (body) => (await gate)(body)) as Answer, release };
}

function rig(h: Phone) {
  const seen: Seen[] = [];
  const queue: Answer[] = [];
  let fallback: Answer = ok();
  let timers: { at: number; run(): void }[] = [];
  let waiting: (() => void)[] = [];
  const onUpdateNeeded = vi.fn();
  const send: Send = async (wire) => {
    const body = JSON.parse(wire.body) as SyncRequest;
    seen.push({ wire, body, at: h.clock.t - NOW });
    for (const w of waiting.splice(0)) w();
    return (queue.shift() ?? fallback)(body);
  };
  const after = (ms: number, run: () => void) => {
    const timer = { at: h.clock.t + ms, run };
    timers.push(timer);
    return () => void (timers = timers.filter((t) => t !== timer));
  };
  const engine: SyncEngine = createSyncEngine({
    repo: h.sync,
    send,
    now: () => h.clock.t,
    after,
    appVersion: APP,
    deviceId: h.deviceId,
    onUpdateNeeded,
  });
  return {
    engine,
    seen,
    onUpdateNeeded,
    next: (...answers: Answer[]) => void queue.push(...answers),
    always: (answer: Answer) => void (fallback = answer),
    /** Resolves when the `n`th request has arrived. */
    async received(n: number) {
      while (seen.length < n) await new Promise<void>((r) => waiting.push(r));
    },
    /** Moves the clock, running each timer when it is due and waiting for what it started. */
    async advance(ms: number) {
      const end = h.clock.t + ms;
      for (;;) {
        const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        timers = timers.filter((t) => t !== due);
        h.clock.set(due.at);
        due.run();
        await engine.settled();
      }
      h.clock.set(end);
      await engine.settled();
    },
  };
}

async function connected() {
  const h = await connectedPhone();
  return { h, ...rig(h) };
}
const open = async (r: { engine: SyncEngine }) => {
  r.engine.open();
  await r.engine.settled();
};
const pushed = (s: Seen) => s.body.push.map(itemId);
const manyDiapers = (h: Phone, n: number, over: Rec = {}) =>
  h.db.entries.bulkPut(Array.from({ length: n }, (_, i) => ({ ...fDiaper(i + 1, over), dirty: 1, localSeq: 1 })) as never[]);
const dirtyCount = (h: Phone) => h.db.entries.where('dirty').equals(1).count();

describe('D-02 no request before a phone is connected', () => {
  test('D-02 P-01 opening, coming back, saving, leaving, waiting and syncing send nothing', async () => {
    const h = await openPhone();
    const r = rig(h);
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    r.engine.open();
    r.engine.resume();
    r.engine.saved();
    r.engine.hide();
    r.engine.resume();
    await r.advance(10 * MIN);
    await r.engine.syncNow();
    expect(r.seen).toEqual([]);
    expect((await r.engine.status()).connected).toBe(false);
  });
});

describe('D-02 when the phone syncs (3.1)', () => {
  test('D-02 SYNC-01 when the app is usable after opening', async () => {
    const r = await connected();
    await open(r);
    expect(r.seen.map((s) => s.at)).toEqual([0]);
    expect(r.seen[0]!.wire).toMatchObject({ call: 'sync', token: TOKEN });
    expect(r.seen[0]!.wire.keepalive).not.toBe(true);
  });

  test('D-02 when the app comes back to the front or online', async () => {
    const r = await connected();
    await open(r);
    await r.advance(30_000);
    r.engine.resume();
    await r.engine.settled();
    expect(r.seen.map((s) => s.at)).toEqual([0, 30_000]);
  });

  test('D-02 SYNC-01 one second after a saved change, not sooner', async () => {
    const r = await connected();
    await open(r);
    const { entry } = await r.h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    r.engine.saved();
    await r.advance(999);
    expect(r.seen).toHaveLength(1);
    await r.advance(1);
    expect(r.seen.map((s) => s.at)).toEqual([0, 1000]);
    expect(pushed(r.seen[1]!)).toEqual([entry.id]);
  });

  test('D-02 several saves within a second make one request', async () => {
    const r = await connected();
    await open(r);
    for (let i = 0; i < 3; i++) {
      await r.h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
      r.engine.saved();
      await r.advance(100);
    }
    await r.advance(5_000);
    expect(r.seen).toHaveLength(2);
    expect(r.seen[1]!.body.push).toHaveLength(3);
  });

  test('D-02 SYNC-01 every 2 minutes while on screen', async () => {
    const r = await connected();
    await open(r);
    await r.advance(119_999);
    expect(r.seen).toHaveLength(1);
    await r.advance(1);
    await r.advance(120_000);
    expect(r.seen.map((s) => s.at)).toEqual([0, 120_000, 240_000]);
  });

  test('D-02 after failures: 5 s, 15 s, 60 s, then every 2 minutes', async () => {
    const r = await connected();
    r.always(noAnswer);
    await open(r);
    await r.advance(320_000);
    expect(r.seen.map((s) => s.at)).toEqual([0, 5_000, 20_000, 80_000, 200_000, 320_000]);
  });

  test('D-02 a success starts the delays again at 5 s', async () => {
    const r = await connected();
    r.next(noAnswer, noAnswer, ok());
    await open(r);
    await r.advance(20_000);
    expect(r.seen).toHaveLength(3);
    r.next(noAnswer);
    r.engine.resume();
    await r.engine.settled();
    await r.advance(5_000);
    expect(r.seen.map((s) => s.at)).toEqual([0, 5_000, 20_000, 20_000, 25_000]);
  });

  test('D-02 stop cancels every timer', async () => {
    const r = await connected();
    await open(r);
    r.engine.stop();
    await r.advance(10 * MIN);
    expect(r.seen).toHaveLength(1);
  });

  test('D-07 SYNC-07 a change saved while a request is under way follows it without another trigger', async () => {
    const r = await connected();
    const gate = held();
    r.next(gate.answer);
    r.engine.open();
    await r.received(1);
    const { entry } = await r.h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    r.engine.saved();
    gate.release();
    await r.engine.settled();
    await r.advance(1_000);
    expect(pushed(r.seen[1]!)).toEqual([entry.id]);
    expect(await dirtyCount(r.h)).toBe(0);
  });
});

describe('D-02 leaving the app with something unsent', () => {
  test('D-02 it is sent at once with keepalive', async () => {
    const r = await connected();
    await open(r);
    const { entry } = await r.h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    r.engine.saved();
    r.engine.hide();
    await r.engine.settled();
    expect(r.seen.map((s) => [s.at, s.wire.keepalive === true])).toEqual([[0, false], [0, true]]);
    expect(pushed(r.seen[1]!)).toEqual([entry.id]);
  });

  test('D-02 also while another request is under way', async () => {
    const r = await connected();
    const gate = held();
    r.next(gate.answer);
    r.engine.open();
    await r.received(1);
    await r.h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    r.engine.hide();
    await r.received(2);
    expect(r.seen[1]!.wire.keepalive).toBe(true);
    gate.release();
    await r.engine.settled();
  });

  test('D-02 the keepalive body stays within 60,000 bytes', async () => {
    const r = await connected();
    await manyDiapers(r.h, 200, { comment: '\u4e00'.repeat(1000) });
    r.engine.hide();
    await r.engine.settled();
    expect(r.seen[0]!.wire.keepalive).toBe(true);
    expect(r.seen[0]!.body.push.length).toBeGreaterThan(0);
    expect(new TextEncoder().encode(r.seen[0]!.wire.body).length).toBeLessThanOrEqual(60_000);
  });

  test('D-02 nothing unsent: nothing is sent, and the 2 minute timer stops', async () => {
    const r = await connected();
    await open(r);
    r.engine.hide();
    await r.engine.settled();
    await r.advance(10 * MIN);
    expect(r.seen).toHaveLength(1);
  });

  test('D-07 SYNC-07 its reply is lost: the next start sends the same again, and nothing is lost', async () => {
    let h = await connectedPhone();
    const first = rig(h);
    await put(h, fDiaper(1));
    first.next(noAnswer);
    first.engine.hide();
    await first.engine.settled();
    first.engine.stop();
    h = await restart(h);
    const second = rig(h);
    await open(second);
    expect(second.seen[0]!.body.push).toEqual(first.seen[0]!.body.push);
    expect(second.seen[0]!.body.requestIds).toHaveLength(2);
    expect(second.seen[0]!.body.requestIds[0]).toBe(first.seen[0]!.body.requestIds[0]);
  });
});

describe('D-02 one round after another (3.2)', () => {
  test('D-02 more pages are fetched at once, from the last rev', async () => {
    const r = await connected();
    r.next(ok(() => ({ records: [{ table: 'entries', rev: R(1), record: fDiaper(1) }], since: R(1), more: true })));
    await r.engine.syncNow();
    expect(r.seen.map((s) => s.body.since)).toEqual([0, R(1)]);
  });

  test('D-02 450 unsent entries are all sent in one go', async () => {
    const r = await connected();
    await manyDiapers(r.h, 450);
    await r.engine.syncNow();
    expect(r.seen.map((s) => s.body.push.length)).toEqual([200, 200, 50]);
    expect(await dirtyCount(r.h)).toBe(0);
  });
});

describe('D-07 each reply of section 2', () => {
  test.each([
    ['no answer or 30 s', noAnswer, 'offline'],
    ['500 server-error', error(500, 'server-error'), 'offline'],
    ['503 unavailable', error(503, 'unavailable'), 'offline'],
    ['503 without a body', error(503), 'offline'],
    ['401 not-connected', error(401, 'not-connected'), 'not-connected'],
    ['409 server-older', error(409, 'server-older'), 'server-older'],
    ['409 app-older', error(409, 'app-older'), 'app-older'],
    ['409 other-server', error(409, 'other-server'), 'other-server'],
    ['400 bad-request', error(400, 'bad-request'), 'bad-request'],
    ['404 not-found', error(404, 'not-found'), 'not-found'],
    ['405 bad-request', error(405, 'bad-request'), 'bad-request'],
    ['200 that is not a reply', (() => ({ status: 200, body: '<html>' })) as Answer, 'bad-reply'],
    ['200 from another server', ok(() => ({ server: OTHER_SERVER })), 'bad-reply'],
  ] as const)('D-07 %s: the status says so, rows and the id list are kept, nothing is resent at once', async (_name, answer, problem) => {
    const r = await connected();
    await put(r.h, fDiaper(1));
    const before = (await dump(r.h)).entries;
    r.always(answer);
    await r.engine.syncNow();
    expect((await r.engine.status()).problem).toBe(problem);
    expect((await r.engine.status()).waiting).toBe(1);
    expect((await dump(r.h)).entries).toEqual(before);
    expect(r.seen).toHaveLength(1);
    expect((await stored(r.h)).requestIds).toEqual(r.seen[0]!.body.requestIds);
  });

  test('D-07 a success clears the problem and keeps the time of the last one until then', async () => {
    const r = await connected();
    r.h.clock.advance(MIN);
    await r.engine.syncNow();
    r.h.clock.advance(MIN);
    r.next(noAnswer);
    await r.engine.syncNow();
    expect(await r.engine.status()).toMatchObject({ problem: 'offline', lastSyncAt: NOW + MIN });
    await r.engine.syncNow();
    expect(await r.engine.status()).toMatchObject({ problem: null, lastSyncAt: NOW + 2 * MIN, waiting: 0 });
  });

  test.each([
    ['offline', noAnswer],
    ['server-older', error(409, 'server-older')],
  ])('D-07 %s: it tries again later and the entry then arrives', async (_name, answer) => {
    const r = await connected();
    await put(r.h, fDiaper(1));
    r.next(answer);
    await open(r);
    await r.advance(2 * MIN);
    expect(pushed(r.seen[1]!)).toEqual([eid(1)]);
    expect(await dirtyCount(r.h)).toBe(0);
  });

  test.each(['not-connected', 'other-server'])('P-05 %s stops everything, also after a restart', async (code) => {
    let h = await connectedPhone();
    const r = rig(h);
    r.always(error(code === 'not-connected' ? 401 : 409, code));
    await open(r);
    await put(h, fDiaper(1));
    r.engine.saved();
    r.engine.resume();
    r.engine.hide();
    r.engine.resume();
    await r.advance(10 * MIN);
    expect(r.seen).toHaveLength(1);
    h = await restart(h);
    const again = rig(h);
    await open(again);
    await again.engine.syncNow();
    expect(again.seen).toEqual([]);
    expect((await again.engine.status()).waiting).toBe(1);
  });

  test('N-07 app-older looks for the app update', async () => {
    const r = await connected();
    r.always(error(409, 'app-older'));
    await r.engine.syncNow();
    expect(r.onUpdateNeeded).toHaveBeenCalled();
  });

  test('N-07 stop update-app: what was sent is taken, it stops, says so and looks for the update', async () => {
    const r = await connected();
    await put(r.h, fDiaper(1));
    r.always(ok(() => ({ stop: 'update-app' })));
    await r.engine.syncNow();
    expect(r.seen).toHaveLength(1);
    expect(await dirtyCount(r.h)).toBe(0);
    expect((await r.engine.status()).problem).toBe('update-app');
    expect(r.onUpdateNeeded).toHaveBeenCalled();
  });

  test('D-04 409 new-number: a new phone number, and the unsent rows are sent again at once', async () => {
    const r = await connected();
    await put(r.h, fDiaper(1));
    r.next(error(409, 'new-number'));
    await r.engine.syncNow();
    expect(r.seen).toHaveLength(2);
    expect(r.seen[1]!.body.phoneNo).not.toBe(r.seen[0]!.body.phoneNo);
    expect(r.seen[1]!.body.requestIds).toHaveLength(1);
    expect(r.seen[1]!.body.push).toEqual(r.seen[0]!.body.push);
    expect((await r.engine.status()).problem).toBeNull();
  });

  test('BKP-02 stop lost-changes: it goes on at once with offers, without pulling first', async () => {
    const r = await connected();
    await putSynced(r.h, fDiaper(1), R(1));
    r.next(ok(() => ({ stop: 'lost-changes', results: [] })));
    await r.engine.syncNow();
    expect(r.seen[1]!.body.pull).toBe(false);
    expect(r.seen[1]!.body.push.map((i) => [itemId(i), i.offer])).toEqual([[eid(1), true]]);
    expect(r.seen.at(-1)!.body).toMatchObject({ pull: true, since: 0 });
  });

  test('D-02 413 halves the batch until it is taken, and everything arrives', async () => {
    const r = await connected();
    await manyDiapers(r.h, 200);
    r.always((body) => (body.push.length > 60 ? error(413, 'too-big')(body) : ok()(body)));
    await r.engine.syncNow();
    expect(r.seen.slice(0, 3).map((s) => s.body.push.length)).toEqual([200, 100, 50]);
    expect(await dirtyCount(r.h)).toBe(0);
  });

  test('D-02 413 for a single record ends the round with the problem, without looping', async () => {
    const r = await connected();
    await put(r.h, fDiaper(1));
    r.always(error(413, 'too-big'));
    await r.engine.syncNow();
    expect(r.seen.length).toBeLessThanOrEqual(2);
    expect((await r.engine.status()).problem).toBe('too-big');
    expect(await dirtyCount(r.h)).toBe(1);
  });

  const refuseSecond: Answer = ok((body) => ({
    results: body.push.map((i, n) => (itemId(i) === eid(2) ? result(i, n, { outcome: 'refused', rev: null, seq: 0, code: 'too-big' }) : result(i, n))),
  }));

  test('D-07 a refused record does not stop the others, and is named in the status', async () => {
    const r = await connected();
    await manyDiapers(r.h, 250);
    r.always(refuseSecond);
    await r.engine.syncNow();
    expect(r.seen.length).toBeLessThanOrEqual(3);
    expect(await dirtyCount(r.h)).toBe(1);
    expect((await r.engine.status()).refused).toEqual([{ table: 'entries', id: eid(2), code: 'too-big' }]);
  });

  test('D-07 a refused record is not sent again until the next start', async () => {
    let h = await connectedPhone();
    const r = rig(h);
    await manyDiapers(h, 2);
    r.always(refuseSecond);
    await open(r);
    await r.advance(4 * MIN);
    expect(r.seen.filter((s) => pushed(s).includes(eid(2)))).toHaveLength(1);
    h = await restart(h);
    const again = rig(h);
    await open(again);
    expect(pushed(again.seen[0]!)).toEqual([eid(2)]);
  });

  test('D-07 an id that cannot be saved: nothing is sent, and it does not fail loudly', async () => {
    const r = await connected();
    failWrite(1);
    await expect(r.engine.syncNow()).resolves.toBeUndefined();
    expect(r.seen).toEqual([]);
  });

  test('D-07 SYNC-07 a reply that cannot be stored leaves the rows unsent; the next round repeats them', async () => {
    const r = await connected();
    await put(r.h, fDiaper(1));
    await put(r.h, fPlace(PLACE_ID, 'Park'), {}, 'places');
    r.next((body) => {
      failWrite(2);
      return ok()(body);
    });
    await r.engine.syncNow();
    vi.restoreAllMocks();
    expect([(await row(r.h, eid(1))).dirty, (await row(r.h, PLACE_ID, 'places')).dirty]).toEqual([1, 1]);
    await r.engine.syncNow();
    expect(r.seen.at(-1)!.body.push).toEqual(r.seen[0]!.body.push);
    expect(await dirtyCount(r.h)).toBe(0);
  });
});

describe('D-06 what the status holds for piece 6', () => {
  test.each([
    ['12 min fast', 12 * MIN, 12 * MIN],
    ['12 min slow', -12 * MIN, -12 * MIN],
    ['just over 5 min fast', 5 * MIN + 1, 5 * MIN + 1],
    ['exactly 5 min fast', 5 * MIN, null],
  ])('D-04 SYNC-06 a clock %s', async (_name, ahead, clockFastMs) => {
    const r = await connected();
    r.always(ok(() => ({ now: r.h.clock.t - ahead })));
    await r.engine.syncNow();
    expect((await r.engine.status()).clockFastMs).toBe(clockFastMs);
  });

  test('D-06 the last backup', async () => {
    const r = await connected();
    r.always(ok(() => ({ backupAt: NOW - MIN })));
    await r.engine.syncNow();
    expect((await r.engine.status()).backupAt).toBe(NOW - MIN);
  });

  test('D-07 damaged rows are counted', async () => {
    const r = await connected();
    await putSynced(r.h, { ...fDiaper(1), details: null }, R(1));
    expect((await r.engine.status()).damaged).toBe(1);
  });
});

describe('P-05 connecting with a setup code', () => {
  const paired = (server = SERVER, deviceId?: string): Answer => (body) => ({
    status: 200,
    body: { token: TOKEN, server, deviceId: deviceId ?? (body as unknown as { deviceId: string }).deviceId },
  });

  test('P-05 one pair call: protocol, code and device id, no token; then the phone syncs with the token', async () => {
    const h = await openPhone();
    const r = rig(h);
    r.next(paired());
    expect(await r.engine.connect('ABCDEFGHJK')).toEqual({ result: 'connected' });
    await r.engine.settled();
    expect(r.seen[0]!.wire.call).toBe('pair');
    expect(r.seen[0]!.wire.token).toBeUndefined();
    expect(r.seen[0]!.body).toEqual({ protocol: 1, code: 'ABCDEFGHJK', deviceId: h.deviceId });
    await r.engine.syncNow();
    expect(r.seen.at(-1)!.wire).toMatchObject({ call: 'sync', token: TOKEN });
    expect(r.seen.at(-1)!.body.phoneNo).toMatch(UUID_V4);
  });

  test('F-09 the device id of the reply is taken over', async () => {
    const h = await openPhone();
    const r = rig(h);
    r.next(paired(SERVER, OTHER_DEVICE_ID));
    await r.engine.connect('ABCDEFGHJK');
    expect((await h.db.deviceMeta.get('deviceId'))?.value).toBe(OTHER_DEVICE_ID);
  });

  test.each([
    ['a wrong code', error(403, 'bad-code'), 'bad-code'],
    ['a device id in use', error(409, 'device-in-use'), 'device-in-use'],
    ['no answer', noAnswer, 'offline'],
    ['a reply without a token', (() => ({ status: 200, body: { server: SERVER } })) as Answer, 'failed'],
  ] as const)('P-05 %s: the phone stays unconnected', async (_name, answer, outcome) => {
    const h = await openPhone();
    const r = rig(h);
    const before = await dump(h);
    r.next(answer);
    expect(await r.engine.connect('ABCDEFGHJK')).toEqual({ result: outcome });
    expect(await dump(h)).toEqual(before);
  });

  test('D-08 another server: nothing changes until join is chosen', async () => {
    const r = await connected();
    const before = await dump(r.h);
    r.next(paired(OTHER_SERVER));
    const answer = await r.engine.connect('ABCDEFGHJK');
    expect(answer.result).toBe('other-server');
    expect(await dump(r.h)).toEqual(before);
    if (answer.result === 'other-server') await answer.join();
    await r.engine.settled();
    expect((await stored(r.h)).server).toBe(OTHER_SERVER);
  });

  test('P-05 connecting again after 401 lets the phone sync again, unsent rows included', async () => {
    const r = await connected();
    await put(r.h, fDiaper(1));
    r.next(error(401, 'not-connected'), paired());
    await r.engine.syncNow();
    await r.engine.connect('ABCDEFGHJK');
    await r.engine.settled();
    await r.engine.syncNow();
    expect(await dirtyCount(r.h)).toBe(0);
    expect((await r.engine.status()).problem).toBeNull();
  });
});

describe('P-09 the token stays in the header', () => {
  test('P-09 it is in no log, status, problem or request body, whatever happens', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const r = await connected();
    await put(r.h, fDiaper(1));
    const statuses: unknown[] = [];
    for (const answer of [noAnswer, error(500, 'server-error'), error(400, 'bad-request'), ok(), error(401, 'not-connected')]) {
      r.next(answer);
      await r.engine.syncNow();
      statuses.push(await r.engine.status());
    }
    expect(r.seen.length).toBeGreaterThanOrEqual(5);
    for (const s of r.seen) expect(s.wire.body).not.toContain(TOKEN);
    expect(JSON.stringify(statuses)).not.toContain(TOKEN);
    for (const log of logs) expect(log.mock.calls.map((c) => c.map(String).join(' ')).join('\n')).not.toContain(TOKEN);
  });
});

describe('D-07 a `merged` reply without a record', () => {
  const answer = (deleted: 0 | 1, outcome: 'merged' | 'kept') => {
    const record = fDiaper(1, { deleted });
    const request = { server: SERVER, since: 0, push: [{ table: 'entries', base: null, seq: 1, record }] } as unknown as SyncRequest;
    const results = [{ table: 'entries' as const, id: eid(1), outcome, rev: 5, seq: 1 }];
    return checkSyncReply(reply({ token: TOKEN, request }, { results }), request);
  };
  test('D-07 D-05 is read for a deletion, and refused for a record that was not one or for `kept`', () => {
    expect(answer(1, 'merged')).not.toBeNull();
    expect(answer(0, 'merged')).toBeNull();
    expect(answer(1, 'kept')).toBeNull();
  });
});

describe('D-13 a sync that a pull asks for (3.1)', () => {
  const times = (seen: Seen[]) => seen.map((s) => s.at);

  test('D-13.40 failed pulls do not delay the automatic retries', async () => {
    const r = await connected();
    r.always(noAnswer);
    await open(r);
    await r.advance(1_000);
    for (let i = 0; i < 4; i++) await r.engine.pull();
    await r.advance(5_000 - 1_000 + 15_000 + 60_000);
    expect(times(r.seen)).toEqual([0, 1_000, 1_000, 1_000, 1_000, 5_000, 20_000, 80_000]);
  });

  test('D-13.41 a failed pull just before the 2 minute sync leaves it where it was', async () => {
    const r = await connected();
    await open(r);
    await r.advance(119_000);
    r.always(noAnswer);
    await r.engine.pull();
    await r.advance(6_000);
    expect(times(r.seen)).toEqual([0, 119_000, 120_000, 125_000]);
  });

  test('D-13.42 a successful pull starts the delays again, as any success does', async () => {
    const r = await connected();
    r.always(noAnswer);
    await open(r);
    await r.advance(20_000); // failed at 0, 5 s and 20 s: the next is due at 80 s
    r.next(ok());
    await r.engine.pull();
    await r.advance(120_000 + 5_000);
    expect(times(r.seen)).toEqual([0, 5_000, 20_000, 20_000, 140_000, 145_000]);
  });

  test('D-13.43 a pull during an automatic sync: never two at once, and the retries stay those of the automatic one', async () => {
    const r = await connected();
    r.always(noAnswer);
    const first = held();
    r.next(first.answer);
    r.engine.open();
    await r.received(1);
    const pulled = r.engine.pull();
    await new Promise((done) => setTimeout(done, 20));
    expect(r.seen).toHaveLength(1);
    first.release(noAnswer);
    await expect(pulled).resolves.toBe(false);
    expect(times(r.seen)).toEqual([0, 0]);
    await r.advance(5_000 + 15_000);
    expect(times(r.seen)).toEqual([0, 0, 5_000, 20_000]);
  });

  test('D-13.44 an automatic trigger during a pull counts as ever', async () => {
    const r = await connected();
    await open(r);
    await r.advance(10_000);
    r.always(noAnswer);
    const first = held();
    r.next(first.answer);
    const pulled = r.engine.pull();
    await r.received(2);
    r.engine.resume();
    first.release(noAnswer);
    await pulled;
    await r.advance(5_000);
    expect(times(r.seen)).toEqual([0, 10_000, 10_000, 15_000]);
  });

  test('D-13.45 a pull says whether the sync happened', async () => {
    const r = await connected();
    await expect(r.engine.pull()).resolves.toBe(true);
    r.next(noAnswer);
    await expect(r.engine.pull()).resolves.toBe(false);
    await expect(r.engine.pull()).resolves.toBe(true);
    const before = r.seen.length;
    failWrite(1); // the phone's storage refuses the request id: nothing is sent, and no reply names a problem
    await expect(r.engine.pull()).resolves.toBe(false);
    expect(r.seen).toHaveLength(before);
    expect((await r.engine.status()).problem).toBeNull();
    await expect(rig(await openPhone()).engine.pull()).resolves.toBe(false);
  });
});
