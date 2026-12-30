// The one function that reaches the network, and the checks of a reply (sync-and-server.md sections 1, 2 and 10).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { sendHome } from '../../../src/sync/http';
import { checkSyncReply } from '../../../src/sync/protocol';
import type { SyncReply, SyncRequest } from '../../../src/sync/protocol';
import { NOW } from '../../fixtures/builders';
import { eid, fDiaper } from '../../fixtures/export-builders';
import { APP, OTHER_SERVER, R, SERVER, TOKEN, ZERO_TOTALS } from '../../fixtures/sync';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type Init = RequestInit & { signal: AbortSignal };
function stubNetwork(answer: (url: string, init: Init) => Promise<Response>) {
  const calls: { url: string; init: Init }[] = [];
  vi.stubGlobal('fetch', (url: unknown, init: Init) => {
    calls.push({ url: String(url), init });
    return answer(String(url), init);
  });
  return calls;
}
const json = (status: number, body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('P-01 P-09 sendHome', () => {
  test.each(['sync', 'pair'] as const)('P-01 %s is a POST to api/<call> with no host: the app server only', async (call) => {
    const calls = stubNetwork(json(200, {}));
    await sendHome({ call, body: '{"a":1}' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toMatch(new RegExp(`(^|/)api/${call}$`));
    expect(calls[0]!.url).not.toMatch(/^[a-z]+:|^\/\//i);
    expect(calls[0]!.init).toMatchObject({ method: 'POST', body: '{"a":1}' });
  });

  test('P-09 the token is only in the Authorization header', async () => {
    const calls = stubNetwork(json(200, {}));
    await sendHome({ call: 'sync', body: '{}', token: TOKEN });
    expect(new Headers(calls[0]!.init.headers).get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(calls[0]!.url).not.toContain(TOKEN);
  });

  test('P-05 without a token there is no Authorization header', async () => {
    const calls = stubNetwork(json(200, {}));
    await sendHome({ call: 'pair', body: '{}' });
    expect(new Headers(calls[0]!.init.headers).has('authorization')).toBe(false);
  });

  test('D-02 keepalive is passed on', async () => {
    const calls = stubNetwork(json(200, {}));
    await sendHome({ call: 'sync', body: '{}', keepalive: true });
    expect(calls[0]!.init.keepalive).toBe(true);
  });

  test('D-07 the reply is its status and its JSON', async () => {
    stubNetwork(json(409, { code: 'new-number' }));
    expect(await sendHome({ call: 'sync', body: '{}' })).toEqual({ status: 409, body: { code: 'new-number' } });
  });

  test('D-07 a body that is not JSON gives null', async () => {
    stubNetwork(() => Promise.resolve(new Response('Service Unavailable', { status: 503 })));
    expect(await sendHome({ call: 'sync', body: '{}' })).toEqual({ status: 503, body: null });
  });

  test('P-09 a network error rejects with nothing of the request in it', async () => {
    stubNetwork(() => Promise.reject(new TypeError(`failed: ${TOKEN} {"comment":"made-up secret"}`)));
    const failure = await sendHome({ call: 'sync', body: '{"comment":"made-up secret"}', token: TOKEN }).then(
      () => null,
      (e: unknown) => String((e as Error).message) + String((e as Error).stack),
    );
    expect(failure).not.toBeNull();
    expect(failure).not.toContain('not implemented');
    expect(failure).not.toContain(TOKEN);
    expect(failure).not.toContain('made-up secret');
  });

  test('D-07 it gives up after 30 s, not sooner', async () => {
    vi.useFakeTimers();
    stubNetwork((_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))));
    let ended = false;
    void sendHome({ call: 'sync', body: '{}' }).catch(() => (ended = true));
    await vi.advanceTimersByTimeAsync(29_999);
    expect(ended).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(ended).toBe(true);
  });
});

describe('P-09 checkSyncReply: a reply is applied only if it has the right shape', () => {
  const record = fDiaper(1);
  const request: SyncRequest = {
    protocol: 1, schemaVersion: 4, appVersion: APP, server: SERVER, phoneNo: eid(900), requestIds: [eid(901)], since: 0,
    seen: 0, pull: true, push: [{ table: 'entries', base: null, seq: 1, record }],
  };
  const good = (): SyncReply => ({
    server: SERVER, now: NOW, appVersion: APP, backupAt: null,
    results: [{ table: 'entries', id: eid(1), outcome: 'stored', rev: R(1), seq: 1 }],
    beaten: [], records: [{ table: 'entries', rev: R(1), record }], since: R(1), more: false, totals: ZERO_TOTALS,
  });

  test('D-07 a good reply is taken, with fields it does not know', () => {
    expect(checkSyncReply({ ...good(), extra: 1 }, request)).toMatchObject(good());
  });

  test('BKP-02 lost-changes comes with empty lists although something was sent', () => {
    const body = { ...good(), results: [], records: [], since: 0, stop: 'lost-changes' };
    expect(checkSyncReply(body, request)).not.toBeNull();
  });

  const first = () => good().results[0]!;
  test.each([
    ['not an object', () => 'ok'],
    ['null', () => null],
    ['another server', () => ({ ...good(), server: OTHER_SERVER })],
    ['no results', () => ({ ...good(), results: undefined })],
    ['fewer results than items', () => ({ ...good(), results: [] })],
    ['a result for another id', () => ({ ...good(), results: [{ ...first(), id: eid(2) }] })],
    ['a result for another table', () => ({ ...good(), results: [{ ...first(), table: 'places' }] })],
    ['an unknown outcome', () => ({ ...good(), results: [{ ...first(), outcome: 'lost' }] })],
    ['a rev that is text', () => ({ ...good(), results: [{ ...first(), rev: '1' }] })],
    ['stored without a rev', () => ({ ...good(), results: [{ ...first(), rev: null }] })],
    ['merged without a record', () => ({ ...good(), results: [{ ...first(), outcome: 'merged' }] })],
    ['a seq that is not a whole number', () => ({ ...good(), results: [{ ...first(), seq: 1.5 }] })],
    ['records that are no list', () => ({ ...good(), records: {} })],
    ['a record that is no object', () => ({ ...good(), records: [{ table: 'entries', rev: R(1), record: 7 }] })],
    ['a record of an unknown table', () => ({ ...good(), records: [{ table: 'deviceMeta', rev: R(1), record }] })],
    ['a record without an id', () => ({ ...good(), records: [{ table: 'entries', rev: R(1), record: {} }] })],
    ['a since that is no number', () => ({ ...good(), since: null })],
    ['a more that is no flag', () => ({ ...good(), more: 'no' })],
    ['beaten that is no list', () => ({ ...good(), beaten: null })],
  ])('D-07 %s is refused', (_name, body) => {
    expect(checkSyncReply(body(), request)).toBeNull();
  });
});

describe('P-09 limits on a reply', () => {
  const record = fDiaper(1);
  const request: SyncRequest = {
    protocol: 1, schemaVersion: 4, appVersion: APP, server: SERVER, phoneNo: eid(900), requestIds: [eid(901)], since: 0,
    seen: 0, pull: true, push: [{ table: 'entries', base: null, seq: 1, record }],
  };
  const good = (): SyncReply => ({
    server: SERVER, now: NOW, appVersion: APP, backupAt: null,
    results: [{ table: 'entries', id: eid(1), outcome: 'stored', rev: R(1), seq: 1 }],
    beaten: [], records: [], since: 0, more: false, totals: ZERO_TOTALS,
  });
  const late = Date.UTC(2100, 0, 1) + 1;
  /** A record whose compact JSON is `bytes` long as UTF-8. */
  const sized = (bytes: number) => {
    const rest = new TextEncoder().encode(JSON.stringify({ ...record, comment: '' })).length;
    return { ...record, comment: 'x'.repeat(bytes - rest) };
  };
  const fetchedOf = (n: number, r: object = record) => ({ ...good(), records: Array.from({ length: n }, () => ({ table: 'entries', rev: R(1), record: r })) });
  const first = () => good().results[0]!;

  test('P-09 500 records of 16,000 bytes are taken', () => {
    expect(checkSyncReply(fetchedOf(500, sized(16_000)), request)).not.toBeNull();
  });

  test.each([
    ['501 records', () => fetchedOf(501)],
    ['a fetched record of 16,001 bytes', () => fetchedOf(1, sized(16_001))],
    ['a beaten record of 16,001 bytes', () => ({ ...good(), beaten: [{ table: 'entries', id: eid(1), rev: R(1), record: sized(16_001) }] })],
    ['a result record of 16,001 bytes', () => ({ ...good(), results: [{ ...first(), record: sized(16_001) }] })],
    ['a lost record of 16,001 bytes', () => ({ ...good(), results: [{ ...first(), lost: sized(16_001) }] })],
    ['a result rev after 2100', () => ({ ...good(), results: [{ ...first(), rev: late }] })],
    ['a result seq after 2100', () => ({ ...good(), results: [{ ...first(), seq: late }] })],
    ['a record rev after 2100', () => ({ ...good(), records: [{ table: 'entries', rev: late, record }] })],
    ['a beaten rev after 2100', () => ({ ...good(), beaten: [{ table: 'entries', id: eid(1), rev: late, record }] })],
    ['a since after 2100', () => ({ ...good(), since: late })],
  ])('P-09 %s is refused', (_name, body) => {
    expect(checkSyncReply(body(), request)).toBeNull();
  });

  test('P-09 a body over the cap is dropped while it is read, not to the end', async () => {
    let sent = 0;
    let cancelled = false;
    const chunk = new Uint8Array(1_000_000).fill(32);
    stubNetwork(() =>
      Promise.resolve(new Response(new ReadableStream({
        pull(c) {
          if (sent++ < 100) c.enqueue(chunk);
          else c.close();
        },
        cancel() {
          cancelled = true;
        },
      }))));
    expect(await sendHome({ call: 'sync', body: '{}' })).toEqual({ status: 200, body: null });
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(30);
  });
});
