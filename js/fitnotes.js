// קריאת גיבוי של FitNotes (קובץ SQLite). הקריאה נעשית כולה בטלפון.
// חותמת זמן ישנה וקבועה: כל עריכה באפליקציה תמיד גוברת על ייבוא חוזר.
export const IMPORT_STAMP = '2000-01-01T00:00:00.000Z';
const LB = 0.45359237;

export async function loadSql() {
  if (!globalThis.initSqlJs) {
    await new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'vendor/sql-wasm.js'; s.onload = ok; s.onerror = () => no(new Error('טעינת רכיב הייבוא נכשלה'));
      document.head.append(s);
    });
  }
  return globalThis.initSqlJs({ locateFile: (f) => `vendor/${f}` });
}

export function readFitNotes(SQL, bytes) {
  let db;
  try {
    db = new SQL.Database(bytes);
    db.exec('select 1 from training_log limit 1');
  } catch { throw new Error('זה לא נראה כמו קובץ גיבוי של FitNotes'); }
  const tables = new Set(db.exec("select name from sqlite_master where type='table'")[0].values.map((v) => v[0]));
  const rows = (table) => {
    if (!tables.has(table)) return [];
    const r = db.exec(`select * from "${table}" order by _id`)[0];
    return r ? r.values.map((v) => Object.fromEntries(r.columns.map((c, i) => [c, v[i]]))) : [];
  };
  const stamp = { updatedAt: IMPORT_STAMP };
  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));

  const cats = new Map(rows('Category').map((c) => [c._id, c.name]));
  const exercise = rows('exercise').map((e) => clean({
    id: `fn-ex-${e._id}`, name: e.name, category: cats.get(e.category_id), cardio: e.exercise_type_id === 1 ? 1 : null, note: e.notes, ...stamp }));

  const notes = new Map();
  for (const c of rows('Comment')) if (c.owner_type_id === 1) notes.set(c.owner_id, [notes.get(c.owner_id), c.comment].filter(Boolean).join(' · '));
  const set = rows('training_log').map((t) => clean({
    id: `fn-set-${t._id}`, exerciseId: `fn-ex-${t.exercise_id}`, date: t.date, weight: t.metric_weight || null, reps: t.reps || null,
    distance: t.distance || null, seconds: t.duration_seconds || null, order: t._id, note: notes.get(t._id), ...stamp }));

  const units = new Map(rows('MeasurementUnit').map((u) => [u._id, u.short_name]));
  const kinds = new Map(rows('Measurement').map((m) => [m._id, { name: m.name, unit: units.get(m.unit_id) ?? '' }]));
  const weight = [], measure = [], stamps = new Set();
  for (const m of rows('MeasurementRecord')) {
    const kind = kinds.get(m.measurement_id) ?? { name: `מדידה ${m.measurement_id}`, unit: '' };
    const base = { id: `fn-m-${m._id}`, date: m.date, time: m.time?.slice(0, 5), note: m.comment, ...stamp };
    if (kind.name === 'Bodyweight') {
      weight.push(clean({ ...base, value: kind.unit === 'lbs' ? Math.round(m.value * LB * 10) / 10 : m.value }));
      stamps.add(`${m.date} ${m.time}`);
    } else measure.push(clean({ ...base, kind: kind.name, unit: kind.unit, value: m.value }));
  }
  // טבלת משקל ישנה של FitNotes. רוב השורות כבר הועתקו לטבלה החדשה.
  for (const b of rows('BodyWeight')) {
    if (stamps.has(b.date)) continue;
    const base = { date: b.date.slice(0, 10), time: b.date.slice(11, 16), note: b.comments, ...stamp };
    weight.push(clean({ ...base, id: `fn-bw-${b._id}`, value: b.body_weight_metric }));
    if (b.body_fat) measure.push(clean({ ...base, id: `fn-bf-${b._id}`, kind: 'Body Fat', unit: '%', value: b.body_fat }));
  }
  const goalWeight = rows('settings')[0]?.body_weight_goal_weight || null;
  db.close();
  return { exercise, set, weight, measure, goalWeight };
}

/** מוסיף רק מה שעוד לא קיים, כך שאפשר לייבא שוב גיבוי חדש יותר. */
export async function importFitNotes(store, data) {
  const added = {};
  for (const type of ['exercise', 'set', 'weight', 'measure']) {
    const fresh = data[type].filter((r) => !store.raw(type).has(r.id));
    await store.commit(type, fresh, 'import');
    added[type] = fresh.length;
  }
  if (data.goalWeight && !store.setting('goalWeight')) await store.setSetting('goalWeight', data.goalWeight);
  return added;
}
