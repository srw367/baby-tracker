// Piece 6 below the screens: the token after a 401 and after disconnecting, what a reply may say, the request itself, and
// taking over the old id ("same phone", sync-and-server.md section 9). New: SyncEngine.disconnect() and
// SyncRepository.takeDeviceId(id). The server's answers are written by hand. Made-up data only.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createSyncEngine } from '../../../src/sync/engine';
import { sendHome, type Send, type WireReply, type WireRequest } from '../../../src/sync/http';
import { checkSyncReply, type SyncReply, type SyncRequest } from '../../../src/sync/protocol';
import { NOW, OTHER_DEVICE_ID } from '../../fixtures/builders';
import { eid, fDiaper } from '../../fixtures/export-builders';
import {
  APP, R, SERVER, TOKEN, connectedPhone, dump, openPhone, prepare, put, putSynced, reply, restart, result, stored, type Phone,
} from '../../fixtures/sync';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Answer = (body: SyncRequest) => WireReply | Promise<WireReply>;
const ok: Answer = (body) => ({ status: 200, body: reply({ token: TOKEN, request: body }) });
const unauthorised: Answer = () => ({ status: 401, body: { code: 'not-connected' } });
const paired: Answer = () => ({ status: 200, body: { token: 'a-second-made-up-token', server: SERVER, deviceId: OTHER_DEVICE_ID } });

function rig(h: Phone, first: Answer = ok) {
  const seen: WireRequest[] = [];
  const state = { answer: first };
  const timers: (() => void)[] = [];
  const send: Send = async (wire) => {
    seen.push(wire);
    if (wire.call === 'pair') return paired(undefined as never);
    return state.answer(JSON.parse(wire.body) as SyncRequest);
  };
  const engine = createSyncEngine({
    repo: h.sync,
    send,
    now: () => h.clock.t,
    after: (_ms, run) => {
      timers.push(run);
      return () => void timers.splice(timers.indexOf(run), 1);
    },
    appVersion: APP,
    deviceId: h.deviceId,
  });
  return { engine, seen, state, timers };
}
const everythingStored = async (h: Phone) => JSON.stringify(await dump(h));
const entries = async (h: Phone) => (await dump(h)).entries;

async function twoRows(h: Phone) {
  await putSynced(h, fDiaper(1), R(1));
  await put(h, fDiaper(2));
}

describe('P-05 a phone that is cut off', () => {
  test('P-05 D-07 a 401 removes the token and keeps every entry and unsent change', async () => {
    const h = await connectedPhone();
    await twoRows(h);
    const before = await entries(h);
    const r = rig(h, unauthorised);
    await r.engine.syncNow();
    expect(await everythingStored(h)).not.toContain(TOKEN);
    expect(await entries(h)).toEqual(before);
    expect(await r.engine.status()).toMatchObject({ connected: false, problem: 'not-connected', waiting: 1 });
    const again = await restart(h);
    expect(await rig(again).engine.status()).toMatchObject({ connected: false, problem: 'not-connected' });
    expect(await again.sync.prepare({ appVersion: APP })).toBeNull();
  });
});

describe('D-06 P-05 disconnecting', () => {
  test('D-06 P-05 disconnect removes the token and keeps every entry; nothing more is sent, also after a restart', async () => {
    let h = await connectedPhone();
    await twoRows(h);
    const before = await entries(h);
    const r = rig(h);
    await r.engine.disconnect();
    expect(await everythingStored(h)).not.toContain(TOKEN);
    expect(await entries(h)).toEqual(before);
    expect(await r.engine.status()).toMatchObject({ connected: false, problem: null, waiting: 1 });
    r.engine.open();
    r.engine.saved();
    r.engine.resume();
    r.engine.hide();
    for (const run of r.timers.splice(0)) run();
    await r.engine.syncNow();
    await r.engine.settled();
    expect(r.seen).toEqual([]);
    h = await restart(h);
    const after = rig(h);
    after.engine.open();
    await after.engine.settled();
    expect(after.seen).toEqual([]);
  });

  test('D-04 D-06 a reply that arrives after disconnecting changes nothing and brings no token back', async () => {
    const h = await connectedPhone();
    await twoRows(h);
    const sent = await prepare(h);
    const r = rig(h);
    await r.engine.disconnect();
    const before = await dump(h);
    expect(await h.sync.apply(sent, reply(sent))).toBeNull();
    expect(await dump(h)).toEqual(before);
  });

  test('D-06 connecting again to the same server keeps since and seen, and sends what waited', async () => {
    const h = await connectedPhone();
    await twoRows(h);
    const state = await stored(h);
    await h.db.deviceMeta.put({ key: 'sync', value: { ...state, since: R(7), seen: R(8) } });
    const r = rig(h);
    await r.engine.disconnect();
    expect(await r.engine.connect('ABCDEFGH23')).toEqual({ result: 'connected' });
    await r.engine.settled();
    const sent = JSON.parse(r.seen.find((w) => w.call === 'sync')!.body) as SyncRequest;
    expect(sent).toMatchObject({ since: R(7), seen: R(8) });
    expect(sent.push.map((i) => i.record.id)).toEqual([eid(2)]);
  });
});

describe('P-09 what a reply may say', () => {
  const KNOWN = ['bad-record', 'too-big', 'full', 'newer-stored'];

  test.each(['Robin had 4 oz at 3 AM', '<b>full</b>', 'x'.repeat(5000)])('P-09 a refusal code that is not a known word is not kept: %s', async (code) => {
    const h = await connectedPhone();
    await put(h, fDiaper(1));
    const r = rig(h, (body) => ({
      status: 200,
      body: reply({ token: TOKEN, request: body }, { results: body.push.map((i, n) => result(i, n, { outcome: 'refused', rev: null, code })) }),
    }));
    await r.engine.syncNow();
    const s = await r.engine.status();
    expect(s.refused.filter((x) => !KNOWN.includes(x.code))).toEqual([]);
    expect(JSON.stringify(s)).not.toContain(code);
    expect(await everythingStored(h)).not.toContain(code);
  });

  const request = { server: SERVER, since: 0, push: [] } as unknown as SyncRequest;
  const body = (backupAt: unknown): SyncReply => ({ ...reply({ token: TOKEN, request }), backupAt: backupAt as number });

  test.each([null, Date.parse('2020-01-01T00:00:00Z'), NOW, Date.parse('2100-01-01T00:00:00Z')])('P-06 backupAt %s is accepted', (at) => {
    expect(checkSyncReply(body(at), request)).not.toBeNull();
  });

  test.each([0, 1, Date.parse('2019-12-31T23:59:59.999Z'), Date.parse('2100-01-01T00:00:00.001Z'), Number.MAX_SAFE_INTEGER])(
    'P-06 backupAt %s is outside 2020 to 2100: the reply is applied and the time counts as unknown',
    (at) => {
      expect(checkSyncReply(body(at), request)).toMatchObject({ backupAt: null });
    },
  );

  test('P-06 D-07 a backupAt out of bounds does not stop syncing', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1));
    const r = rig(h, (sent) => ({ status: 200, body: reply({ token: TOKEN, request: sent }, { backupAt: 5 }) }));
    await r.engine.syncNow();
    expect(await r.engine.status()).toMatchObject({ problem: null, waiting: 0, backupAt: null });
  });
});

describe('P-05 P-09 the request', () => {
  test.each(['pair', 'sync'] as const)("P-09 P-05 %s is sent with credentials 'omit'", async (call) => {
    const fetched = vi.fn<typeof fetch>(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetched);
    await sendHome({ call, body: '{}', token: call === 'sync' ? TOKEN : undefined });
    expect(fetched.mock.calls[0]![1]).toMatchObject({ credentials: 'omit' });
  });
});

describe('F-09 D-09 "same phone": the old id is taken over', () => {
  test('F-09 D-09 the phone is then that id, for new entries, after a restart and when it connects', async () => {
    let h = await openPhone();
    await h.sync.takeDeviceId(OTHER_DEVICE_ID);
    expect(h.deps.deviceId).toBe(OTHER_DEVICE_ID);
    h = await restart(h);
    expect(h.deviceId).toBe(OTHER_DEVICE_ID);
    const r = rig(h);
    await r.engine.connect('ABCDEFGH23');
    expect(JSON.parse(r.seen[0]!.body)).toMatchObject({ deviceId: OTHER_DEVICE_ID });
    await r.engine.settled();
  });

  test('F-09 refused on a connected phone', async () => {
    const h = await connectedPhone();
    await expect(h.sync.takeDeviceId(OTHER_DEVICE_ID)).rejects.toThrow();
    expect(await everythingStored(h)).not.toContain(OTHER_DEVICE_ID);
  });

  test('F-09 refused once the phone has an entry of its own', async () => {
    const h = await openPhone();
    await put(h, fDiaper(1, { createdBy: h.deviceId }));
    const before = await dump(h);
    await expect(h.sync.takeDeviceId(OTHER_DEVICE_ID)).rejects.toThrow();
    expect(await dump(h)).toEqual(before);
  });
});
