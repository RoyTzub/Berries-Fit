import { TYPES } from './schema.js';

/** כל הנתונים בזיכרון, עם שמירה לאחסון המקומי בכל שינוי. */
export function createStore(db) {
  const maps = Object.fromEntries(Object.keys(TYPES).map((t) => [t, new Map()]));
  const listeners = new Set();
  let version = 0, cache = new Map();
  const emit = (origin) => { version++; cache = new Map(); listeners.forEach((f) => f(origin)); };
  const cached = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

  // קודם נשמר בדיסק ורק אז מתעדכן המסך, כך שמה שרואים באמת נשמר.
  async function commit(type, recs, origin) {
    if (!recs.length) return;
    await db.putRecords(recs.map((r) => ({ ...r, type })));
    recs.forEach((r) => maps[type].set(r.id, r));
    emit(origin);
  }
  const store = {
    db,
    async load() {
      for (const { key, type, ...r } of await db.all()) maps[type]?.set(r.id, r);
      emit('load');
    },
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
    raw: (type) => maps[type],
    get: (type, id) => { const r = maps[type].get(id); return r && !r.deleted ? r : undefined; },
    list: (type) => cached(type, () => [...maps[type].values()].filter((r) => !r.deleted)
      .sort((a, b) => cmp(a.date, b.date) || (a.order ?? 0) - (b.order ?? 0) || cmp(a.time, b.time))),
    on: (type, date) => cached(`${type}@${date}`, () => store.list(type).filter((r) => r.date === date)),
    setsOf: (exerciseId) => cached(`ex:${exerciseId}`, () => store.list('set').filter((s) => s.exerciseId === exerciseId)),
    async save(type, rec) {
      const full = { ...rec, id: rec.id ?? crypto.randomUUID(), updatedAt: new Date().toISOString() };
      await commit(type, [full], 'user');
      return full;
    },
    /** שומר כמה רשומות יחד: או שכולן נשמרות או שאף אחת. */
    async saveAll(type, recs) {
      const updatedAt = new Date().toISOString(), full = recs.map((r) => ({ ...r, id: r.id ?? crypto.randomUUID(), updatedAt }));
      await commit(type, full, 'user');
      return full;
    },
    async removeAll(type, ids) {
      const updatedAt = new Date().toISOString();
      await commit(type, ids.map((id) => maps[type].get(id)).filter(Boolean).map((r) => ({ ...r, deleted: true, updatedAt })), 'user');
    },
    async remove(type, id) {
      const r = maps[type].get(id);
      if (r) await commit(type, [{ ...r, deleted: true, updatedAt: new Date().toISOString() }], 'user');
    },
    commit,
    setting: (id, fallback) => {
      const v = store.get('setting', id)?.value;
      if (v === undefined || v === '') return fallback;
      try { return JSON.parse(v); } catch { return fallback; } // ערך שנערך ידנית בגיליון ואינו תקין
    },
    setSetting: (id, value) => store.save('setting', { id, value: value === undefined ? '' : JSON.stringify(value) }),
    profile: () => Object.fromEntries(['sex', 'birthYear', 'height', 'activity', 'pace', 'goalWeight', 'kcalOverride'].map((k) => [k, store.setting(k)])),
    get version() { return version; },
  };
  return store;
}
const cmp = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0);
