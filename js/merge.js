// מיזוג דו-כיווני בין הטלפון לגיליון. פונקציות טהורות, בלי רשת.
import { TYPES, META } from './schema.js';

const SERIAL_EPOCH = Date.UTC(1899, 11, 30);
export const headerOf = (type) => [...TYPES[type].cols.map((c) => c[1]), ...META.map((m) => m[1])];

export function toRow(type, rec, names) {
  const cells = TYPES[type].cols.map(([key]) => (key === '_name' ? names?.get(rec.exerciseId) ?? '' : rec[key] ?? ''));
  return [...cells, rec.id, rec.updatedAt, rec.deleted ? 1 : ''];
}

function readCell(kind, v) {
  if (v === '' || v == null) return undefined;
  if (kind === 'n') { const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : undefined; }
  if (kind === 'd') {
    if (typeof v === 'number') return new Date(SERIAL_EPOCH + Math.floor(v) * 864e5).toISOString().slice(0, 10);
    const s = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : undefined;
  }
  return String(v);
}

export function fromRow(type, row, idByName) {
  const cols = TYPES[type].cols, rec = {};
  cols.forEach(([key, , kind], i) => {
    if (key === '_name') return;
    const v = readCell(kind, row[i]);
    if (v !== undefined) rec[key] = v;
  });
  const n = cols.length;
  rec.id = row[n] ? String(row[n]) : '';
  rec.updatedAt = row[n + 1] ? String(row[n + 1]) : '';
  if (row[n + 2] === 1 || row[n + 2] === '1') rec.deleted = true;
  if (type === 'set' && !rec.exerciseId) rec.exerciseId = idByName?.get(String(row[1] ?? '').trim());
  return rec;
}

const content = (type, r) => JSON.stringify([
  ...TYPES[type].cols.filter(([k]) => k !== '_name').map(([k]) => (r[k] === undefined || r[k] === '' ? null : r[k])), !!r.deleted,
]);
const valid = (type, r) => r.deleted || TYPES[type].need.every((k) => r[k] !== undefined && r[k] !== '');

/**
 * local: Map id -> רשומה. rows: שורות הגיליון בלי הכותרת.
 * מחזיר save (רשומות לעדכון בטלפון) ו-writes (שורות לכתיבה, index מתחיל ב-0).
 * העדכון המאוחר מנצח. שורה שנערכה ידנית בגיליון (אותו updatedAt, תוכן שונה) מנצחת.
 */
export function mergeType(type, local, rows, { now, newId, names, idByName }) {
  const save = [], writes = [], seen = new Map();
  rows.forEach((row, index) => {
    if (!row || row.every((c) => c === '' || c == null)) return;
    let r = fromRow(type, row, idByName);
    const dup = r.id && seen.get(r.id);
    if (dup && content(type, dup) === content(type, r)) return;
    if (!r.id || dup) {
      if (!valid(type, r) || r.deleted) return;
      r = { ...r, id: newId(), updatedAt: now };
      seen.set(r.id, r); save.push(r);
      writes.push({ index, row: toRow(type, r, names) });
      return;
    }
    seen.set(r.id, r);
    const mine = local.get(r.id);
    if (!valid(type, r)) {
      if (mine) writes.push({ index, row: toRow(type, mine, names) });
      return;
    }
    if (!mine) {
      if (!r.updatedAt) { r.updatedAt = now; writes.push({ index, row: toRow(type, r, names) }); }
      save.push(r);
      return;
    }
    if (content(type, mine) === content(type, r)) {
      if (mine.updatedAt > r.updatedAt) writes.push({ index, row: toRow(type, mine, names) });
      else if (mine.updatedAt < r.updatedAt) save.push(r);
      return;
    }
    if (mine.updatedAt > r.updatedAt && r.updatedAt) writes.push({ index, row: toRow(type, mine, names) });
    else {
      if (mine.updatedAt === r.updatedAt || !r.updatedAt) { r.updatedAt = now; writes.push({ index, row: toRow(type, r, names) }); }
      save.push(r);
    }
  });
  let next = rows.length;
  for (const rec of local.values()) if (!seen.has(rec.id)) writes.push({ index: next++, row: toRow(type, rec, names) });
  return { save, writes, total: next };
}

/** מאחד שורות צמודות לטווחי כתיבה, כדי לצמצם את גודל הבקשה. */
export function toRanges(type, writes) {
  const out = [];
  for (const w of [...writes].sort((a, b) => a.index - b.index)) {
    const last = out.at(-1);
    if (last && last.start + last.values.length === w.index) last.values.push(w.row);
    else out.push({ start: w.index, values: [w.row] });
  }
  return out.map(({ start, values }) => ({ range: `'${TYPES[type].tab}'!A${start + 2}`, values }));
}
