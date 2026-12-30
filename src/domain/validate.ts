// Pure validation (design 5.1, 2.4, 2.4.1). No db, no clock: `now` comes in.
// The input is `unknown`-shaped on purpose: imports and edits can hand us
// anything, and validation must report issues rather than throw.
import { isNamedZone, isValidZone } from '../time/zones';
import { isBaby } from './baby';
import { isHeight, isWeight } from './growth';
import {
  BOTTLE_MAX,
  BOTTLE_MIN,
  COMMENT_MAX,
  EARLIEST_TIME_MS,
  FOOD_NAME_MAX,
  FUTURE_TOLERANCE_MS,
  LATEST_TIME_MS,
  MAX_INTERVAL_MS,
  PLACE_NAME_MAX,
  SCALE_MAX,
  SCALE_MIN,
  SEGMENTS_MAX,
  SETTLE_MAX_MINUTES,
  SOLIDS_VOLUME_MAX,
  SOLIDS_VOLUME_MIN,
} from './limits';
import { SCHEMA_VERSION } from './schema-version';
import { MEDICINE_PRODUCT_PREFIX } from './medicine-label';
import { parseTempLocation } from './temp-location';
import { hasVisibleChar, normalizeComment, normalizePlaceName } from './text';
import type { Entry, PlaceRecord, SharedSettingRecord, UtcMs } from './types';
import { ENTRY_KINDS, TEMPERATURE_METHODS } from './types';

export interface Issue {
  field: string;
  code: string;
}

export interface ValidationContext {
  now: UtcMs;
  /** 'import' (and later remote records) skips the "not in the future" checks. */
  mode: 'user' | 'import';
  /** The stored entry this write replaces: a time it already holds passes the "not in the future" check (#230). */
  before?: Entry;
}

function holdsTime(e: Entry, v: UtcMs): boolean {
  const segments: unknown = (e.details as { segments?: unknown } | null | undefined)?.segments;
  return e.start === v || e.end === v || (Array.isArray(segments) && segments.some((s) => s?.start === v || s?.end === v));
}

export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_V4.test(v);
const isFlag = (v: unknown): v is 0 | 1 => v === 0 || v === 1;

/** A UTC ms value: safe integer, from 2020 to LATEST_TIME_MS in every mode, and (user mode) not in the future. */
function checkTime(issues: Issue[], field: string, v: unknown, ctx: ValidationContext): v is number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) {
    issues.push({ field, code: 'not-integer' });
    return false;
  }
  if (v < EARLIEST_TIME_MS) {
    issues.push({ field, code: 'too-early' });
    return false;
  }
  if (v > LATEST_TIME_MS) {
    issues.push({ field, code: 'too-late' });
    return false;
  }
  if (ctx.mode === 'user' && v > ctx.now + FUTURE_TOLERANCE_MS && !(ctx.before && holdsTime(ctx.before, v))) {
    issues.push({ field, code: 'future' });
    return false;
  }
  return true;
}

function checkZone(issues: Issue[], field: string, v: unknown): void {
  if (typeof v !== 'string' || !isValidZone(v)) issues.push({ field, code: 'bad-zone' });
}

/** A normalised place name (design 3.2): normalised, 1..max chars, one visible character. */
function checkName(issues: Issue[], field: string, v: unknown, max: number): void {
  if (typeof v !== 'string') {
    issues.push({ field, code: 'not-string' });
  } else if (v !== normalizePlaceName(v)) {
    issues.push({ field, code: 'not-normalized' });
  } else if (v.length < 1 || v.length > max) {
    issues.push({ field, code: 'length' });
  } else if (!hasVisibleChar(v)) {
    issues.push({ field, code: 'no-visible' });
  }
}

export function validateEntry(entry: Entry, ctx: ValidationContext): Issue[] {
  const e = entry as unknown as Rec;
  const issues: Issue[] = [];
  if (!isRec(e)) return [{ field: 'entry', code: 'not-object' }];

  if (!isUuid(e.id)) issues.push({ field: 'id', code: 'bad-uuid' });
  if (!ENTRY_KINDS.some((kind) => kind === e.kind)) {
    issues.push({ field: 'kind', code: 'unknown-kind' });
  }
  if (e.schemaVersion !== SCHEMA_VERSION) issues.push({ field: 'schemaVersion', code: 'mismatch' });
  if (!isUuid(e.createdBy)) issues.push({ field: 'createdBy', code: 'bad-uuid' });

  const createdOk = isStoredTime(issues, 'createdAt', e.createdAt);
  const updatedOk = isStoredTime(issues, 'updatedAt', e.updatedAt);
  if (createdOk && updatedOk && (e.updatedAt as number) < (e.createdAt as number)) {
    issues.push({ field: 'updatedAt', code: 'before-created' });
  }

  checkRev(issues, e.rev);
  if (!isFlag(e.deleted)) issues.push({ field: 'deleted', code: 'not-flag' });
  if (!isFlag(e.running)) issues.push({ field: 'running', code: 'not-flag' });

  // Times of the entry itself.
  const startOk = checkTime(issues, 'start', e.start, ctx);
  if (e.kind === 'medicine' || e.kind === 'temperature') {
    if (typeof e.startZone !== 'string' || !isNamedZone(e.startZone)) issues.push({ field: 'startZone', code: 'bad-zone' });
  } else checkZone(issues, 'startZone', e.startZone);
  if (e.end === null) {
    if (e.endZone !== null) issues.push({ field: 'endZone', code: 'zone-without-end' });
  } else {
    const endOk = checkTime(issues, 'end', e.end, ctx);
    if (startOk && endOk) {
      if ((e.end as number) < (e.start as number)) {
        issues.push({ field: 'end', code: 'before-start' });
      } else if ((e.end as number) - (e.start as number) > MAX_INTERVAL_MS) {
        issues.push({ field: 'end', code: 'too-long' });
      }
    }
    if (e.endZone === null) issues.push({ field: 'endZone', code: 'missing' });
    else checkZone(issues, 'endZone', e.endZone);
  }

  // Location and comment.
  if (!isRec(e.location)) {
    issues.push({ field: 'location', code: 'not-object' });
  } else {
    checkName(issues, 'location', e.location.name, PLACE_NAME_MAX);
    const p = e.location.placeId;
    if (!(p === null || p === 'home' || isUuid(p))) issues.push({ field: 'location', code: 'bad-place-id' });
  }
  if (typeof e.comment !== 'string') {
    issues.push({ field: 'comment', code: 'not-string' });
  } else if (e.comment !== normalizeComment(e.comment)) {
    issues.push({ field: 'comment', code: 'not-normalized' });
  } else if (e.comment.length > COMMENT_MAX) {
    issues.push({ field: 'comment', code: 'too-long' });
  }

  // Per kind.
  const details = e.details;
  switch (e.kind) {
    case 'diaper': {
      if (!isRec(details) || !(details.type === 'wet' || details.type === 'dirty' || details.type === 'both')) {
        issues.push({ field: 'details.type', code: 'bad-value' });
      }
      if (e.end !== null) issues.push({ field: 'end', code: 'must-be-null' });
      if (e.running !== 0) issues.push({ field: 'running', code: 'not-a-timer' });
      break;
    }
    case 'sleep': {
      validateSleep(issues, details);
      validateTimerEnd(issues, e);
      break;
    }
    case 'feed': {
      if (!isRec(details) || (details.method !== 'breast' && details.method !== 'bottle')) {
        issues.push({ field: 'details.method', code: 'bad-value' });
      } else if (details.method === 'bottle') {
        validateBottle(issues, details);
        if (e.running !== 0) issues.push({ field: 'running', code: 'not-a-timer' });
      } else {
        validateBreast(issues, e, details, ctx);
        validateTimerEnd(issues, e);
      }
      break;
    }
    case 'solids': {
      validateSolids(issues, details);
      if (e.end !== null) issues.push({ field: 'end', code: 'must-be-null' });
      if (e.running !== 0) issues.push({ field: 'running', code: 'not-a-timer' });
      break;
    }
    case 'medicine':
    case 'temperature': {
      if (!isRec(details)) issues.push({ field: 'details', code: 'not-object' });
      else if (e.kind === 'medicine') {
        checkName(issues, 'details.medicineName', details.medicineName, PLACE_NAME_MAX);
        if (details.medicineProductId !== null && !isUuid(details.medicineProductId)) issues.push({ field: 'details.medicineProductId', code: 'bad-uuid' });
        if (details.temperatureEntryId !== null && !isUuid(details.temperatureEntryId)) issues.push({ field: 'details.temperatureEntryId', code: 'bad-uuid' });
        const dose = details.dose;
        if (!isRec(dose) || (dose.unit !== 'ml' && dose.unit !== 'mg') || typeof dose.value !== 'number' || !Number.isFinite(dose.value) || dose.value <= 0) {
          issues.push({ field: 'details.dose', code: 'bad-value' });
        }
      } else {
        const reading = details.reading;
        if (!isRec(reading) || typeof reading.value !== 'number' || !Number.isFinite(reading.value) ||
          (reading.unit !== 'c' && reading.unit !== 'f') || !Number.isFinite(reading.unit === 'c' ? reading.value * 1.8 + 32 : (reading.value - 32) / 1.8)) {
          issues.push({ field: 'details.reading', code: 'bad-value' });
        }
        if (details.method !== null && !TEMPERATURE_METHODS.some((method) => method === details.method)) issues.push({ field: 'details.method', code: 'bad-value' });
      }
      if (e.end !== null) issues.push({ field: 'end', code: 'must-be-null' });
      if (e.running !== 0) issues.push({ field: 'running', code: 'not-a-timer' });
      break;
    }
    case 'growth': {
      validateGrowth(issues, details);
      if (e.end !== null) issues.push({ field: 'end', code: 'must-be-null' });
      if (e.running !== 0) issues.push({ field: 'running', code: 'not-a-timer' });
      break;
    }
    case 'outing': {
      if (!isRec(details) || (details.type !== 'outing' && details.type !== 'walk')) {
        issues.push({ field: 'details.type', code: 'bad-value' });
      }
      validateTimerEnd(issues, e);
      break;
    }
    default:
      break;
  }

  return issues;
}

/** Weight and height (design outings-and-growth.md 2). The form's limits are not applied here: a stored or imported value
 *  outside them stays readable (F-10.5). */
function validateGrowth(issues: Issue[], details: unknown): void {
  if (!isRec(details)) {
    issues.push({ field: 'details', code: 'not-object' });
    return;
  }
  const { weight, height } = details;
  if (weight === null && height === null) {
    issues.push({ field: 'details', code: 'required' });
    return;
  }
  if (weight !== null && !isWeight(weight)) issues.push({ field: 'details.weight', code: 'bad-value' });
  if (height !== null && !isHeight(height)) issues.push({ field: 'details.height', code: 'bad-value' });
}

/** A stored stamp (createdAt, updatedAt): same bounds as checkTime, no "future" rule (design 5.5). */
function isStoredTime(issues: Issue[], field: string, v: unknown): boolean {
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) {
    issues.push({ field, code: 'not-integer' });
    return false;
  }
  if (v < EARLIEST_TIME_MS) {
    issues.push({ field, code: 'too-early' });
    return false;
  }
  if (v > LATEST_TIME_MS) {
    issues.push({ field, code: 'too-late' });
    return false;
  }
  return true;
}

/** rev is null or a positive safe integer (design 5.5). */
function checkRev(issues: Issue[], rev: unknown): void {
  if (rev !== null && !(typeof rev === 'number' && Number.isSafeInteger(rev) && rev > 0)) {
    issues.push({ field: 'rev', code: 'bad-rev' });
  }
}

/** Timer kinds: running needs end null; not running needs an end. */
function validateTimerEnd(issues: Issue[], e: Rec): void {
  if (e.running === 1) {
    if (e.end !== null) issues.push({ field: 'end', code: 'running-with-end' });
  } else if (e.running === 0 && e.end === null) {
    issues.push({ field: 'end', code: 'required' });
  }
}

function validateSleep(issues: Issue[], details: unknown): void {
  if (!isRec(details)) {
    issues.push({ field: 'details', code: 'not-object' });
    return;
  }
  if (details.type !== 'nap' && details.type !== 'night') issues.push({ field: 'details.type', code: 'bad-value' });
  const r = details.rating;
  if (r !== null && !(typeof r === 'number' && Number.isInteger(r) && r >= 1 && r <= 5)) {
    issues.push({ field: 'details.rating', code: 'bad-value' });
  }
  const m = details.settleMinutes;
  if (m !== null && !(typeof m === 'number' && Number.isInteger(m) && m >= 0 && m <= SETTLE_MAX_MINUTES)) {
    issues.push({ field: 'details.settleMinutes', code: 'bad-value' });
  }
}

function validateBottle(issues: Issue[], details: Rec): void {
  if (details.milk !== 'breast_milk' && details.milk !== 'formula') {
    issues.push({ field: 'details.milk', code: 'bad-value' });
  }
  const amount = details.amount;
  if (!isRec(amount)) {
    issues.push({ field: 'details.amount', code: 'required' });
    return;
  }
  const unit = amount.unit;
  if (unit !== 'oz' && unit !== 'ml') {
    issues.push({ field: 'details.amount.unit', code: 'bad-value' });
    return;
  }
  const v = amount.value;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < BOTTLE_MIN[unit] || v > BOTTLE_MAX[unit]) {
    issues.push({ field: 'details.amount.value', code: 'out-of-range' });
  } else if (Math.abs(v * 100 - Math.round(v * 100)) > 1e-7) {
    issues.push({ field: 'details.amount.value', code: 'too-many-decimals' });
  }
}

/** The issues of a solids `details` value alone (the pure view helpers use it; solids.md 7.2). */
export function solidsDetailsIssues(details: unknown): Issue[] {
  const issues: Issue[] = [];
  validateSolids(issues, details);
  return issues;
}

/** Solids details (solids.md 4). The rules hold in both modes; none depends on the clock. */
function validateSolids(issues: Issue[], details: unknown): void {
  if (!isRec(details)) {
    issues.push({ field: 'details', code: 'not-object' });
    return;
  }
  checkName(issues, 'details.food', details.food, FOOD_NAME_MAX);
  const l = details.liking;
  if (l !== null && !(typeof l === 'number' && Number.isInteger(l) && l >= SCALE_MIN && l <= SCALE_MAX)) {
    issues.push({ field: 'details.liking', code: 'bad-value' });
  }
  const r = details.reaction;
  if (r !== 'none' && r !== 's' && r !== 'm' && r !== 'l') issues.push({ field: 'details.reaction', code: 'bad-value' });
  const m = details.mixedWith;
  if (m !== null && m !== 'nothing' && m !== 'formula' && m !== 'breast_milk' && m !== 'other') {
    issues.push({ field: 'details.mixedWith', code: 'bad-value' });
  }
  const a = details.amount;
  if (a === null) return;
  if (!isRec(a)) {
    issues.push({ field: 'details.amount', code: 'bad-value' });
    return;
  }
  const v = a.value;
  if (a.unit === 'scale') {
    if (!(typeof v === 'number' && Number.isInteger(v) && v >= SCALE_MIN && v <= SCALE_MAX)) {
      issues.push({ field: 'details.amount.value', code: 'out-of-range' });
    }
  } else if (a.unit === 'oz' || a.unit === 'ml') {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < SOLIDS_VOLUME_MIN[a.unit] || v > SOLIDS_VOLUME_MAX[a.unit]) {
      issues.push({ field: 'details.amount.value', code: 'out-of-range' });
    } else if (Math.abs(v * 100 - Math.round(v * 100)) > 1e-7) {
      issues.push({ field: 'details.amount.value', code: 'too-many-decimals' });
    }
  } else {
    issues.push({ field: 'details.amount.unit', code: 'bad-value' });
  }
}

function validateBreast(issues: Issue[], e: Rec, details: Rec, ctx: ValidationContext): void {
  const segs = details.segments;
  if (!Array.isArray(segs) || segs.length < 1 || segs.length > SEGMENTS_MAX) {
    issues.push({ field: 'details.segments', code: 'count' });
    return;
  }

  let prevEnd: number | null = null; // end of the previous segment, when it is closed and valid
  segs.forEach((raw: unknown, i: number) => {
    const f = `details.segments[${i}]`;
    if (!isRec(raw)) {
      issues.push({ field: f, code: 'not-object' });
      prevEnd = null;
      return;
    }
    const isLast = i === segs.length - 1;
    if (raw.side !== 'left' && raw.side !== 'right') issues.push({ field: `${f}.side`, code: 'bad-value' });

    const startOk = checkTime(issues, `${f}.start`, raw.start, ctx);
    checkZone(issues, `${f}.startZone`, raw.startZone);
    let endOk = false;
    if (raw.end === null) {
      if (raw.endZone !== null) issues.push({ field: `${f}.endZone`, code: 'zone-without-end' });
      if (!isLast) issues.push({ field: `${f}.end`, code: 'open-not-last' });
    } else {
      endOk = checkTime(issues, `${f}.end`, raw.end, ctx);
      if (startOk && endOk && (raw.end as number) < (raw.start as number)) {
        issues.push({ field: `${f}.end`, code: 'before-start' });
      }
      if (raw.endZone === null) issues.push({ field: `${f}.endZone`, code: 'missing' });
      else checkZone(issues, `${f}.endZone`, raw.endZone);
    }

    // Order and overlap against the previous segment.
    if (startOk && prevEnd !== null && (raw.start as number) < prevEnd) {
      issues.push({ field: `${f}.start`, code: 'overlap' });
    }
    prevEnd = endOk ? (raw.end as number) : null;
  });

  const first = segs[0] as unknown;
  const last = segs[segs.length - 1] as unknown;
  if (!isRec(first) || !isRec(last)) return;

  // Running <=> the last segment is open.
  if (e.running === 1 && last.end !== null) issues.push({ field: 'details.segments', code: 'running-but-closed' });
  if (e.running === 0 && last.end === null) issues.push({ field: 'details.segments', code: 'open-but-stopped' });

  // The entry mirrors the first and last segment (2.4.1 rule 6).
  if (e.start !== first.start) issues.push({ field: 'start', code: 'mirror-mismatch' });
  if (e.startZone !== first.startZone) issues.push({ field: 'startZone', code: 'mirror-mismatch' });
  if (e.end !== last.end) issues.push({ field: 'end', code: 'mirror-mismatch' });
  if (e.endZone !== last.endZone) issues.push({ field: 'endZone', code: 'mirror-mismatch' });
}

export function validatePlace(place: PlaceRecord | Omit<PlaceRecord, 'dirty' | 'localSeq'>, ctx: ValidationContext): Issue[] {
  void ctx; // places have no "future" rule; the fixed bounds apply in every mode
  const p = place as unknown as Rec;
  const issues: Issue[] = [];
  if (!isRec(p)) return [{ field: 'place', code: 'not-object' }];
  if (!(p.id === 'home' || isUuid(p.id))) issues.push({ field: 'id', code: 'bad-id' });
  checkName(issues, 'name', p.name, PLACE_NAME_MAX);
  if (p.schemaVersion !== SCHEMA_VERSION) issues.push({ field: 'schemaVersion', code: 'mismatch' });
  if (!isUuid(p.createdBy)) issues.push({ field: 'createdBy', code: 'bad-uuid' });
  const createdOk = isStoredTime(issues, 'createdAt', p.createdAt);
  const updatedOk = isStoredTime(issues, 'updatedAt', p.updatedAt);
  if (createdOk && updatedOk && (p.updatedAt as number) < (p.createdAt as number)) {
    issues.push({ field: 'updatedAt', code: 'before-created' });
  }
  checkRev(issues, p.rev);
  if (!isFlag(p.deleted)) issues.push({ field: 'deleted', code: 'not-flag' });
  // Home is permanent: the repository never writes it deleted, so a file or a store must not hold one (design 5.5).
  else if (p.id === 'home' && p.deleted === 1) issues.push({ field: 'deleted', code: 'home-permanent' });
  return issues;
}

const PARENT_KEY = /^parentName:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Keys of the answers about two look-alike entries (D-12, same-event.md 6.1). Nothing writes them yet. */
export const PAIR_PREFIX = 'pair:';

/**
 * The `pair:` record that answers a "different versions" question on both phones (sync-and-server.md 4.5): the entry's id
 * with its last 12 digits replaced by the replaced version's `rev`. It names no entry, and passes for a `pair:gone` one.
 */
export const conflictKey = (entryId: string, rev: number): string =>
  `${PAIR_PREFIX}gone:${entryId.slice(0, 24)}${rev.toString(16).padStart(12, '0')}`;

function isPairKey(key: string): boolean {
  const [, kind, a, b, ...rest] = key.split(':');
  if (rest.length > 0 || !isUuid(a)) return false;
  if (kind === 'gone') return b === undefined;
  if (!isUuid(b) || a === b) return false;
  return kind === 'one' || kind === 'back' || (kind === 'two' && a < b);
}

/** A shared setting (design 5.5). Only the keys this app writes are known; keys are compared with ===, never used as property names. */
export function validateSharedSetting(
  setting: SharedSettingRecord | Omit<SharedSettingRecord, 'dirty' | 'localSeq'> | Record<string, unknown>,
  ctx: ValidationContext,
): Issue[] {
  void ctx;
  const s = setting as unknown as Rec;
  if (!isRec(s)) return [{ field: 'setting', code: 'not-object' }];
  const issues: Issue[] = [];
  const key = s.key;
  if (key === 'homeZone') {
    if (typeof s.value !== 'string' || !isValidZone(s.value)) issues.push({ field: 'value', code: 'bad-zone' });
  } else if (key === 'tempLocation') {
    if (s.value !== null && parseTempLocation(s.value) === null) issues.push({ field: 'value', code: 'bad-value' });
  } else if (key === 'baby') {
    if (s.value !== null && !isBaby(s.value)) issues.push({ field: 'value', code: 'bad-value' });
  } else if (typeof key === 'string' && PARENT_KEY.test(key)) {
    // null = the name was cleared (#11, F-09.10): a normal synced write, accepted for parentName:* keys only.
    if (s.value !== null) checkName(issues, 'value', s.value, PLACE_NAME_MAX);
  } else if (typeof key === 'string' && key.startsWith(MEDICINE_PRODUCT_PREFIX) && isUuid(key.slice(MEDICINE_PRODUCT_PREFIX.length))) {
    checkName(issues, 'value', s.value, PLACE_NAME_MAX);
  } else if (typeof key === 'string' && key.startsWith(PAIR_PREFIX) && isPairKey(key)) {
    // null = taken back by an Undo
    if (s.value !== true && s.value !== null) issues.push({ field: 'value', code: 'bad-value' });
  } else {
    issues.push({ field: 'key', code: 'unknown-key' });
  }
  if (s.schemaVersion !== SCHEMA_VERSION) issues.push({ field: 'schemaVersion', code: 'mismatch' });
  isStoredTime(issues, 'updatedAt', s.updatedAt);
  checkRev(issues, s.rev);
  return issues;
}
