// אחסון מקומי. לכל פרופיל מסד נתונים נפרד משלו.
const PROFILES = 'berries.profiles', ACTIVE = 'berries.active';
const wrap = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });

export const profiles = {
  list: () => JSON.parse(localStorage.getItem(PROFILES) ?? '[]'),
  add(name) {
    const p = { id: crypto.randomUUID(), name };
    localStorage.setItem(PROFILES, JSON.stringify([...this.list(), p]));
    this.activate(p.id);
    return p;
  },
  update(id, patch) {
    localStorage.setItem(PROFILES, JSON.stringify(this.list().map((p) => (p.id === id ? { ...p, ...patch } : p))));
  },
  activate: (id) => localStorage.setItem(ACTIVE, id),
  active() { const l = this.list(); return l.find((p) => p.id === localStorage.getItem(ACTIVE)) ?? l[0] ?? null; },
};

export async function openDb(profileId) {
  const req = indexedDB.open(`berries-${profileId}`, 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('records', { keyPath: 'key' });
    req.result.createObjectStore('photos');
    req.result.createObjectStore('local');
  };
  const db = await wrap(req);
  const get = (store, key) => wrap(db.transaction(store).objectStore(store).get(key));
  const put = (store, key, value) => write(store, (s) => s.put(value, key));
  function write(store, fn) {
    return new Promise((ok, no) => {
      const tx = db.transaction(store, 'readwrite');
      fn(tx.objectStore(store));
      tx.oncomplete = () => ok();
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  }
  return {
    all: () => wrap(db.transaction('records').objectStore('records').getAll()),
    putRecords: (recs) => write('records', (s) => recs.forEach((r) => s.put({ key: `${r.type}:${r.id}`, ...r }))),
    photo: (id) => get('photos', id), setPhoto: (id, blob) => put('photos', id, blob),
    dropPhoto: (id) => write('photos', (s) => s.delete(id)),
    local: (key) => get('local', key), setLocal: (key, v) => put('local', key, v),
  };
}
