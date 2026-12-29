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
export const sendHome: Send = () => Promise.reject(new Error('not implemented'));
