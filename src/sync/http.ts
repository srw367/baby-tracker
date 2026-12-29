// The one function through which the page reaches the network (sync-and-server.md section 1). Tests replace it with
// their own `Send`. Home build only.

export interface WireRequest {
  call: 'pair' | 'sync';
  body: string; // JSON
  token?: string; // sent as `Authorization: Bearer <token>`, never in the address or the body
  keepalive?: boolean;
}

export interface WireReply {
  status: number;
  body: unknown; // the parsed JSON; null when there is none
}

/** Rejects when there is no answer. */
export type Send = (request: WireRequest) => Promise<WireReply>;

/**
 * POSTs to `api/<call>` under the app's own path (no host: the home server serves the app). Gives up after 30 s, with a
 * setTimeout and an AbortController. An error says nothing of what was sent.
 */
export const sendHome: Send = async ({ call, body, token, keepalive }) => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}api/${call}`, {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      keepalive: keepalive === true,
      cache: 'no-store',
      redirect: 'error',
      signal: abort.signal,
    });
    const text = await response.text();
    return { status: response.status, body: parse(text) };
  } catch {
    // The cause may quote the request, so it is dropped (P-09).
    throw new Error('no answer');
  } finally {
    clearTimeout(timer);
  }
};

const TIMEOUT_MS = 30_000;

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
