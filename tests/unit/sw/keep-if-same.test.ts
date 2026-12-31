// #325, design pwa-shell.md 14.5: the worker puts a missing file back only if its bytes are its own version's.
// Made-up data only.
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as routing from '../../../src/sw/routing';

type Keep = (cache: Pick<Cache, 'put'>, url: string, copy: Response, sha256: string) => Promise<boolean>;
const keepIfSame = (routing as unknown as { keepIfSame: Keep }).keepIfSame;

const URL_A = 'https://example.test/baby-tracker/assets/a.js';
const BODY = 'console.log(1)';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const CSP = "default-src 'self'";

/** A reply as fetch gives it for our own server; node's own Response has type "default" and cannot be a redirect. */
function reply(body: BodyInit | null = BODY, status = 200, over: { type?: string; redirected?: boolean } = {}): Response {
  const res = new Response(body, {
    status,
    headers: { 'content-type': 'text/javascript', 'content-encoding': 'gzip', 'content-length': '999', 'content-security-policy': CSP },
  });
  return dress(res, { type: 'basic', redirected: false, ...over });
}
function dress(res: Response, props: { type?: string; redirected?: boolean }): Response {
  for (const [k, v] of Object.entries(props)) Object.defineProperty(res, k, { value: v });
  const clone = res.clone.bind(res);
  res.clone = () => dress(clone(), props);
  return res;
}
const cache = () => ({ put: vi.fn(async (_url: unknown, _res: Response) => {}) });

afterEach(() => vi.restoreAllMocks());

describe('keepIfSame', () => {
  it('N-04.23 stores a good reply with the right bytes, once, under the given URL', async () => {
    const c = cache();
    await expect(keepIfSame(c as never, URL_A, reply(), sha(BODY))).resolves.toBe(true);
    expect(c.put).toHaveBeenCalledTimes(1);
    const [url, res] = c.put.mock.calls[0]!;
    expect(url).toBe(URL_A);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(BODY);
  });

  it('N-04.23 the stored reply drops content-encoding and content-length and keeps the other headers, CSP included', async () => {
    const c = cache();
    await keepIfSame(c as never, URL_A, reply(), sha(BODY));
    const res = c.put.mock.calls[0]![1];
    expect(res.headers.get('content-encoding')).toBeNull();
    expect(res.headers.get('content-length')).toBeNull();
    expect(res.headers.get('content-type')).toBe('text/javascript');
    expect(res.headers.get('content-security-policy')).toBe(CSP);
  });

  it.each([
    ['other bytes', () => reply('console.log(2)')],
    ['a 206', () => reply(BODY, 206)],
    ['a 404', () => reply(BODY, 404)],
    ['a 503', () => reply(BODY, 503)],
    ['a redirected reply', () => reply(BODY, 200, { redirected: true })],
    ['an opaque type', () => reply(BODY, 200, { type: 'opaque' })],
    ['a cors type', () => reply(BODY, 200, { type: 'cors' })],
    ['a default type', () => reply(BODY, 200, { type: 'default' })],
  ])('N-04.24 stores nothing for %s', async (_name, make) => {
    const c = cache();
    await expect(keepIfSame(c as never, URL_A, make(), sha(BODY))).resolves.toBe(false);
    expect(c.put).not.toHaveBeenCalled();
  });

  it('N-04.24 a put that fails gives false and does not throw', async () => {
    const c = { put: vi.fn(async () => Promise.reject(new Error('quota'))) };
    await expect(keepIfSame(c as never, URL_A, reply(), sha(BODY))).resolves.toBe(false);
    expect(c.put).toHaveBeenCalledTimes(1);
  });

  it('N-04.24 a hash that fails gives false, stores nothing and does not throw', async () => {
    vi.spyOn(crypto.subtle, 'digest').mockRejectedValue(new Error('no digest'));
    const c = cache();
    await expect(keepIfSame(c as never, URL_A, reply(), sha(BODY))).resolves.toBe(false);
    expect(c.put).not.toHaveBeenCalled();
  });

  it('N-04.24 a body that breaks off gives false, stores nothing and does not throw', async () => {
    const broken = new ReadableStream({ start: (s) => s.error(new Error('broken off')) });
    const c = cache();
    await expect(keepIfSame(c as never, URL_A, reply(broken), sha(BODY))).resolves.toBe(false);
    expect(c.put).not.toHaveBeenCalled();
  });
});
