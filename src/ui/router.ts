// Hash routing (ADR 0012). parseRoute/formatRoute are pure.
import type { DayKey, EntryKind, Uuid } from '../domain/types';
import type { Route } from './context';

const KINDS: readonly EntryKind[] = ['diaper', 'feed', 'sleep'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HOME: Route = { name: 'home' };

function validDay(s: string): s is DayKey {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function parseRoute(hash: string): Route {
  if (!hash.startsWith('#/')) return HOME;
  const parts = hash.slice(2).split('/');
  const [head, a, b] = parts;
  if (head === 'timeline') {
    if (parts.length === 1) return { name: 'timeline' };
    if (parts.length === 2 && a !== undefined && validDay(a)) return { name: 'timeline', day: a };
    return HOME;
  }
  if (head === 'settings' && parts.length === 1) return { name: 'settings' };
  if (head === 'log' && a !== undefined && (KINDS as readonly string[]).includes(a)) {
    const kind = a as EntryKind;
    if (parts.length === 2) return { name: 'log', kind };
    if (parts.length === 3 && b !== undefined && UUID.test(b)) return { name: 'log', kind, id: b as Uuid };
  }
  return HOME;
}

export function formatRoute(r: Route): string {
  switch (r.name) {
    case 'home':
      return '#/';
    case 'timeline':
      return r.day ? `#/timeline/${r.day}` : '#/timeline';
    case 'log':
      return r.id ? `#/log/${r.kind}/${r.id}` : `#/log/${r.kind}`;
    case 'settings':
      return '#/settings';
  }
}
