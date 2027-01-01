// Hash routing (ADR 0012). parseRoute/formatRoute are pure.
import { ENTRY_KINDS } from '../domain/types';
import type { DayKey, EntryKind, Uuid } from '../domain/types';
import type { LogVariant, Route } from './context';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HOME: Route = { name: 'home' };
/** The only variant routes (design 8.1). */
const VARIANTS: Partial<Record<EntryKind, readonly LogVariant[]>> = { feed: ['bottle', 'past'], sleep: ['past'], outing: ['past'] };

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
  if (head === 'stats') {
    // An unknown tab or range is the overview (S-01.11).
    if (a === 'overview' || a === 'sleep' || a === 'feeds' || a === 'diapers') {
      if (parts.length === 2) return { name: 'stats', tab: a };
      if (parts.length === 3 && b === '30') return { name: 'stats', tab: a, days: 30 };
    }
    return { name: 'stats' };
  }
  if (head === 'settings' && parts.length === 1) return { name: 'settings' };
  if (head === 'catch-up' && parts.length === 1) return { name: 'catch-up' };
  if (head === 'twice') {
    if (parts.length === 1) return { name: 'twice' };
    if (parts.length === 2 && a !== undefined && UUID.test(a)) return { name: 'twice', id: a as Uuid };
  }
  if (head === 'settings' && parts.length === 2 && a === 'import') return { name: 'import' };
  if (head === 'log' && a !== undefined && (ENTRY_KINDS as readonly string[]).includes(a)) {
    const kind = a as EntryKind;
    if (parts.length === 2) return { name: 'log', kind };
    if (parts.length === 3 && b !== undefined) {
      if (UUID.test(b)) return { name: 'log', kind, id: b as Uuid };
      if (VARIANTS[kind]?.includes(b as LogVariant)) return { name: 'log', kind, variant: b as LogVariant };
    }
  }
  return HOME;
}

export function formatRoute(r: Route): string {
  switch (r.name) {
    case 'home':
      return '#/';
    case 'timeline':
      return r.day ? `#/timeline/${r.day}` : '#/timeline';
    case 'stats':
      if (!r.tab) return '#/stats';
      return r.days ? `#/stats/${r.tab}/${r.days}` : `#/stats/${r.tab}`;
    case 'log':
      if (r.id) return `#/log/${r.kind}/${r.id}`;
      return r.variant ? `#/log/${r.kind}/${r.variant}` : `#/log/${r.kind}`;
    case 'settings':
      return '#/settings';
    case 'import':
      return '#/settings/import';
    case 'catch-up':
      return '#/catch-up';
    case 'twice':
      return r.id ? `#/twice/${r.id}` : '#/twice';
  }
}
