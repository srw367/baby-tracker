// A small RFC 4180 reader for the #12 CSV tests (design 3.1): quoted cells, doubled quotes, line breaks inside quotes,
// CRLF or LF row ends. Written separately from the code under test so a quoting bug there cannot hide here.
import { SCHEMA_VERSION } from '../../src/domain/schema-version';

export interface Cell {
  value: string;
  quoted: boolean;
}

/** Parses CSV text (a leading U+FEFF is stripped) into rows of cells. A trailing empty line is not a row. */
export function parseCsv(input: string): Cell[][] {
  const s = input.startsWith('\uFEFF') ? input.slice(1) : input;
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let i = 0;
  const n = s.length;
  const endRow = () => {
    rows.push(row);
    row = [];
  };
  while (i < n) {
    let value = '';
    let quoted = false;
    if (s[i] === '"') {
      quoted = true;
      i++;
      for (;;) {
        if (i >= n) throw new Error('unterminated quote');
        const c = s[i]!;
        if (c === '"') {
          if (s[i + 1] === '"') {
            value += '"';
            i += 2;
          } else {
            i++;
            break;
          }
        } else {
          value += c;
          i++;
        }
      }
    } else {
      while (i < n && s[i] !== ',' && s[i] !== '\r' && s[i] !== '\n') value += s[i++];
    }
    row.push({ value, quoted });
    if (i >= n) break;
    if (s[i] === ',') {
      i++;
      if (i >= n) row.push({ value: '', quoted: false });
    } else if (s[i] === '\r' || s[i] === '\n') {
      if (s[i] === '\r' && s[i + 1] === '\n') i += 2;
      else i++;
      endRow();
    } else {
      throw new Error(`unexpected character after a cell at ${i}`);
    }
  }
  if (row.length > 0) endRow();
  return rows;
}

/** Rows as objects keyed by the header row's names. */
export function csvRecords(input: string): { header: string[]; rows: Record<string, string>[]; cells: Cell[][] } {
  const [head, ...body] = parseCsv(input);
  const header = (head ?? []).map((c) => c.value);
  return {
    header,
    rows: body.map((r) => Object.fromEntries(header.map((h, k) => [h, r[k]?.value ?? '']))),
    cells: body,
  };
}

/** The 35 columns of design 3.2, in order. */
export const LEGACY_CSV_COLUMNS = [
  'id', 'kind', 'subtype', 'running', 'day_home', 'start_home', 'end_home', 'home_zone',
  'start_utc', 'start_zone', 'start_local', 'end_utc', 'end_zone', 'end_local', 'duration_min',
  'location_name', 'location_place_id', 'comment', 'milk', 'amount_value', 'amount_unit',
  'left_min', 'right_min', 'feeding_min', 'segments', 'rating', 'settle_min',
  'food', 'liking', 'reaction', 'mixed_with', 'created_by', 'created_by_name',
  'created_at_utc', 'updated_at_utc',
] as const;

/** ADR 0037 extends the fixed legacy header. */
export const PHASE_1B_CSV_COLUMNS = [
  'medicine_name', 'dose_value', 'dose_unit', 'temperature_entry_id',
  'temperature_value', 'temperature_unit', 'temperature_method',
] as const;
/** Version 4 appends weight and height (outings-and-growth.md 7.3). */
export const VERSION_4_CSV_COLUMNS = ['weight_value', 'weight_unit', 'height_value', 'height_unit'] as const;
export const CSV_COLUMNS = [
  ...LEGACY_CSV_COLUMNS,
  ...(SCHEMA_VERSION >= 3 ? PHASE_1B_CSV_COLUMNS : []),
  ...(SCHEMA_VERSION >= 4 ? VERSION_4_CSV_COLUMNS : []),
];
