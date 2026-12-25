import test from 'node:test';
import assert from 'node:assert/strict';
import { browserGlobals, fakeGoogle, memoryStore } from './helpers.js';
import { profiles } from '../js/db.js';
import { signIn, sync } from '../js/sheets.js';
import { headerOf } from '../js/merge.js';

const later = () => new Promise((r) => setTimeout(r, 3));
async function device(name = 'א') { const p = profiles.add(name), store = memoryStore(); await signIn(p); return { store, p, sync: async () => { await signIn(p); await sync(store, p); } }; }
/** מכשיר שני של אותו אדם: מאגר נפרד לגמרי, אותו חשבון. */
async function secondDevice() { browserGlobals(); return device('א'); }
test.beforeEach(browserGlobals);

test('שני מכשירים מגיעים לאותם נתונים, והעריכה המאוחרת מנצחת', async () => {
  const g = fakeGoogle(), a = await device();
  const w = await a.store.save('weight', { date: '2026-01-01', value: 80, time: '07:00' });
  await a.sync();
  const b = await secondDevice(); await b.sync();
  assert.equal(b.store.get('weight', w.id).value, 80);
  await later(); await a.store.save('weight', { ...w, value: 79 });
  await later(); await b.store.save('weight', { ...w, value: 78 });
  g.email = 'a@example.com';
  await b.sync(); browserGlobals(); const pa = profiles.add('א'); await signIn(pa); await sync(a.store, pa);
  assert.equal(a.store.get('weight', w.id).value, 78);
  await later(); await a.store.remove('weight', w.id); await sync(a.store, pa);
  const pb = profiles.active(); await sync(b.store, pb);
  assert.equal(b.store.get('weight', w.id), undefined);
});

test('עריכה והוספה ידנית בגיליון נקלטות', async () => {
  const g = fakeGoogle(), a = await device();
  const ex = await a.store.save('exercise', { name: 'Squat', category: 'Legs' });
  const w = await a.store.save('weight', { date: '2026-01-01', value: 80 });
  await a.sync();
  const rows = g.tabs.get('משקל').rows;
  rows[1][1] = 81; rows.push([46024, '79,5'], ['3/1/2026', 77]);
  g.tabs.get('אימונים').rows.push(['2026-01-02', 'Squat', 60, 10]);
  await a.sync();
  assert.equal(a.store.get('weight', w.id).value, 81);
  assert.deepEqual(a.store.list('weight').map((x) => [x.date, x.value]), [['2026-01-01', 81], ['2026-01-02', 79.5], ['2026-01-03', 77]]);
  assert.equal(a.store.list('set')[0].exerciseId, ex.id);
  const n = g.writes; await a.sync();
  assert.equal(g.writes, n, 'סנכרון בלי שינויים לא כותב כלום');
});

test('יותר מ-1000 שורות', async () => {
  const g = fakeGoogle(), a = await device();
  await a.store.commit('weight', Array.from({ length: 2500 }, (_, i) => ({ id: `w${i}`, date: '2026-01-01', value: 70, updatedAt: '2000' })), 'import');
  await a.sync();
  assert.equal(g.tabs.get('משקל').rows.length, 2501);
  const b = await secondDevice(); await b.sync();
  assert.equal(b.store.list('weight').length, 2500);
});

test('כשל בכתיבה לא מאבד שינויים', async () => {
  const g = fakeGoogle(), a = await device();
  await a.store.save('weight', { date: '2026-01-01', value: 80 });
  g.failWrites = true;
  await assert.rejects(a.sync());
  assert.equal(await a.store.db.local('dirty'), true);
  g.failWrites = false; await a.sync();
  assert.equal(g.tabs.get('משקל').rows.length, 2);
});

test('כל פרופיל נשאר בחשבון שלו', async () => {
  const g = fakeGoogle(), a = await device('א'); await a.sync();
  const b = await device('ב');
  await assert.rejects(b.sync(), /כבר מחובר/);
  g.email = 'b@example.com';
  await assert.rejects(a.sync(), /מחובר לחשבון a@example.com/);
});

test('כותרות ששונו עוצרים את הסנכרון לפני כתיבה', async () => {
  const g = fakeGoogle(), a = await device(); await a.sync();
  g.tabs.get('משקל').rows[0].reverse();
  const n = g.writes; await a.store.save('weight', { date: '2026-01-01', value: 80 });
  await assert.rejects(a.sync(), /הכותרות/);
  assert.equal(g.writes, n);
  assert.equal(headerOf('weight')[0], 'תאריך');
});
