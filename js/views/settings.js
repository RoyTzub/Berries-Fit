import { h, button, field, input, numInput, readNum, toast, guard, num } from '../ui.js';
import { toISO } from '../dates.js';
import { TYPES } from '../schema.js';
import { profiles } from '../db.js';
import { filePick } from './import.js';

function backup(store, profile) {
  const data = Object.fromEntries(Object.keys(TYPES).map((t) => [t, [...store.raw(t).values()]]));
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'berries-fit', version: 1, profile: profile.name, data })], { type: 'application/json' }));
  h('a', { href: url, download: `berries-backup-${toISO(new Date())}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60e3);
}

async function restore(store, file) {
  let j;
  try { j = JSON.parse(await file.text()); } catch { /* מטופל בשורה הבאה */ }
  if (j?.app !== 'berries-fit' || !j.data) throw new Error('זה לא קובץ גיבוי של Berries Fit');
  let n = 0;
  for (const t of Object.keys(TYPES)) {
    const newer = (j.data[t] ?? []).filter((r) => r?.id && r.updatedAt > (store.raw(t).get(r.id)?.updatedAt ?? ''));
    await store.commit(t, newer, 'import'); n += newer.length;
  }
  toast(n ? `שוחזרו ${num(n, 0)} רשומות` : 'אין בקובץ נתונים חדשים');
}

export function settingsView(ctx) {
  const { store, profile, switchProfile } = ctx;
  const rest = numInput(store.setting('restSeconds', 60), { inputMode: 'numeric' });
  const saveRest = guard(async (e) => {
    e.preventDefault();
    const v = readNum(rest) ?? 0;
    if (!(v >= 0 && v <= 900)) return toast('זמן המנוחה צריך להיות עד 900 שניות');
    await store.setSetting('restSeconds', v); toast('נשמר');
  });
  const others = profiles.list().filter((x) => x.id !== profile.id);
  return [h('h1', null, 'הגדרות'),
    h('section', { class: 'card' }, h('h2', null, 'מנוחה בין סטים'), h('form', { class: 'row', onsubmit: saveRest }, field('שניות', rest, '0 מבטל את הטיימר'), h('button', { class: 'btn quiet' }, 'שמירה'))),
    h('section', { class: 'card' }, h('h2', null, 'קובץ גיבוי'), h('p', { class: 'muted' }, 'כולל את כל הנתונים חוץ מהתמונות.'),
      h('div', { class: 'row' }, button('הורדת גיבוי', () => backup(store, profile), { kind: 'quiet' }), filePick('שחזור מגיבוי', '.json,application/json', (f) => restore(store, f)))),
    h('section', { class: 'card' }, h('h2', null, 'פרופילים בטלפון הזה'), h('p', null, `הפרופיל הפעיל: ${profile.name}. לכל פרופיל נתונים וחשבון גוגל משלו.`),
      h('div', { class: 'row' }, others.map((o) => button(`מעבר אל ${o.name}`, () => switchProfile(o.id), { kind: 'quiet' })), button('פרופיל נוסף', () => switchProfile(null), { kind: 'quiet', ico: 'plus' })))];
}
