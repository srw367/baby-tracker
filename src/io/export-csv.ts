// buildCsv: the spreadsheet export (design export-import 3). Live entries only; places, settings and tombstones are
// not in it. UTF-8 with a byte-order mark, CRLF row ends, every cell quoted, and every cell that could start a
// spreadsheet formula is neutralised (P-09.S18). Pure; never throws: a row that cannot be written is skipped.
import type { Entry, IanaZone, UtcMs } from '../domain/types';
import { dayKeyOf } from '../time/days';
import { toLocalParts } from '../time/zones';
import type { ExportCounts, Snapshot } from './envelope';
import { countsOf, splitSnapshot } from './export-json';

const COLUMNS = [
  'id', 'kind', 'subtype', 'running', 'day_home', 'start_home', 'end_home', 'home_zone',
  'start_utc', 'start_zone', 'start_local', 'end_utc', 'end_zone', 'end_local', 'duration_min',
  'location_name', 'location_place_id', 'comment', 'milk', 'amount_value', 'amount_unit',
  'left_min', 'right_min', 'feeding_min', 'segments', 'rating', 'settle_min',
  'food', 'liking', 'reaction', 'mixed_with', 'created_by', 'created_by_name', 'created_at_utc', 'updated_at_utc',
  'medicine_name', 'dose_value', 'dose_unit', 'temperature_entry_id', 'temperature_value', 'temperature_unit', 'temperature_method',
  'weight_value', 'weight_unit', 'height_value', 'height_unit',
] as const;
type Column = (typeof COLUMNS)[number];

/** First characters a spreadsheet may read as a formula (ASCII and the full-width / small forms of = + - @). */
const TRIGGERS = new Set(['=', '+', '-', '@', '\t', '\n', '\r', '\uFF1D', '\uFF0B', '\uFF0D', '\uFF20', '\uFE66', '\uFE62', '\uFE63']);

/** One quoted cell: a leading apostrophe on a trigger start, inner quotes doubled. */
export function csvCell(value: string): string {
  const v = value.length > 0 && TRIGGERS.has(value[0]!) ? `'${value}` : value;
  return `"${v.replace(/"/g, '""')}"`;
}

/** The token is derived from a validated number, never from user-provided text. */
function temperatureCell(value: number): string {
  if (!Number.isFinite(value)) throw new RangeError('Invalid temperature value');
  const token = String(value);
  if (!/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/u.test(token)) throw new RangeError('Invalid numeric token');
  return `"${token}"`;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const local = (t: UtcMs, zone: IanaZone): string => {
  const p = toLocalParts(t, zone);
  return `${String(p.year).padStart(4, '0')}-${pad2(p.month)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}`;
};
const iso = (t: UtcMs): string => new Date(t).toISOString();
/** Minutes with at most 2 decimals and no trailing zeros. */
const mins = (ms: number): string => String(Math.round((ms / 60000) * 100) / 100);

function row(e: Entry, homeZone: IanaZone, names: Map<string, string>): Record<Column, string> {
  const r = Object.fromEntries(COLUMNS.map((c) => [c, ''])) as Record<Column, string>;
  const ended = e.end !== null && e.running === 0;
  r.id = e.id;
  r.kind = e.kind;
  r.running = e.running === 1 ? 'true' : 'false';
  r.day_home = dayKeyOf(e.start, homeZone);
  r.start_home = local(e.start, homeZone);
  r.home_zone = homeZone;
  r.start_utc = iso(e.start);
  r.start_zone = e.startZone;
  r.start_local = local(e.start, e.startZone);
  if (e.end !== null && e.endZone !== null) {
    r.end_home = local(e.end, homeZone);
    r.end_utc = iso(e.end);
    r.end_zone = e.endZone;
    r.end_local = local(e.end, e.endZone);
  }
  r.location_name = e.location.name;
  r.location_place_id = e.location.placeId ?? '';
  r.comment = e.comment ?? '';
  r.created_by = e.createdBy;
  r.created_by_name = names.get(e.createdBy) ?? '';
  r.created_at_utc = iso(e.createdAt);
  r.updated_at_utc = iso(e.updatedAt);

  const d = e.details as unknown as Record<string, unknown>;
  if (e.kind === 'diaper') {
    r.subtype = String(d.type);
  } else if (e.kind === 'sleep') {
    r.subtype = String(d.type);
    if (ended) r.duration_min = mins(e.end! - e.start);
    if (typeof d.rating === 'number') r.rating = String(d.rating);
    if (typeof d.settleMinutes === 'number') r.settle_min = String(d.settleMinutes);
  } else if (e.kind === 'solids') {
    const a = d.amount as { value: number; unit: string } | null;
    r.food = String(d.food);
    if (typeof d.liking === 'number') r.liking = String(d.liking);
    r.reaction = String(d.reaction);
    if (a !== null && typeof a === 'object') {
      r.amount_value = String(a.value);
      r.amount_unit = a.unit;
    }
    if (typeof d.mixedWith === 'string') r.mixed_with = d.mixedWith;
  } else if (e.kind === 'medicine') {
    r.medicine_name = e.details.medicineName;
    r.dose_value = String(e.details.dose.value);
    r.dose_unit = e.details.dose.unit === 'ml' ? 'mL' : 'mg';
    r.temperature_entry_id = e.details.temperatureEntryId ?? '';
  } else if (e.kind === 'temperature') {
    r.temperature_unit = e.details.reading.unit === 'c' ? '°C' : '°F';
    r.temperature_method = e.details.method ?? '';
  } else if (e.kind === 'growth') {
    const { weight, height } = e.details;
    if (weight !== null) {
      r.weight_value = String(weight.value);
      r.weight_unit = weight.unit;
    }
    if (height !== null) {
      r.height_value = String(height.value);
      r.height_unit = height.unit;
    }
  } else if (e.kind === 'outing') {
    r.subtype = e.details.type;
    if (ended) r.duration_min = mins(e.end! - e.start);
  } else if (d.method === 'bottle') {
    const a = d.amount as { value: number; unit: string };
    r.subtype = 'bottle';
    r.milk = String(d.milk);
    r.amount_value = String(a.value);
    r.amount_unit = a.unit;
  } else if (d.method === 'breast') {
    const segs = d.segments as Array<{ side: string; start: number; startZone: string; end: number | null; endZone: string | null }>;
    r.subtype = 'breast';
    r.segments = segs
      .map((s) => `${s.side} ${iso(s.start)} ${s.startZone} ${s.end === null ? '-' : iso(s.end)} ${s.endZone ?? '-'}`)
      .join('; ');
    if (ended) {
      let left = 0;
      let right = 0;
      for (const s of segs) {
        if (s.end === null) continue;
        if (s.side === 'left') left += s.end - s.start;
        else right += s.end - s.start;
      }
      r.left_min = mins(left);
      r.right_min = mins(right);
      r.feeding_min = mins(left + right);
      r.duration_min = mins(e.end! - e.start);
    }
  }
  return r;
}

export function buildCsv(
  snapshot: Snapshot,
  opts: { homeZone: IanaZone; now: UtcMs },
): { text: string; counts: ExportCounts } {
  const split = splitSnapshot(snapshot, opts.now);
  const counts = countsOf(split);
  const names = new Map<string, string>();
  for (const s of split.sharedSettings) {
    if (typeof s.key === 'string' && s.key.startsWith('parentName:') && typeof s.value === 'string') {
      names.set(s.key.slice('parentName:'.length), s.value);
    }
  }
  const lines: string[] = [COLUMNS.map(csvCell).join(',')];
  for (const e of split.entries) {
    if (e.deleted === 1) continue;
    try {
      const r = row(e, opts.homeZone, names);
      lines.push(COLUMNS.map((c) => c === 'temperature_value' && e.kind === 'temperature'
        ? temperatureCell(e.details.reading.value)
        : csvCell(r[c])).join(','));
    } catch {
      // a row that cannot be written is left out, never an exception
    }
  }
  return { text: `\uFEFF${lines.join('\r\n')}\r\n`, counts };
}
