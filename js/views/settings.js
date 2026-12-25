import { h, button, field, input, numInput, readNum, toast, guard, num, sheet } from '../ui.js';
import { toISO } from '../dates.js';
import { TYPES } from '../schema.js';
import { profiles } from '../db.js';
import { loadSql, readFitNotes, importFitNotes } from '../fitnotes.js';
import { googleReady } from '../sheets.js';

const filePick = (label, accept, fn, kind = 'quiet') => {
  const f = h('input', { type: 'file', accept, hidden: true, onchange: guard(async () => { const x = f.files[0]; f.value = ''; if (x) await fn(x); }) });
  return h('span', { class: 'pick' }, f, button(label, () => f.click(), { kind }));
};

/** Android לא מזהה את הסיומת fitnotes, ולכן אין סינון לפי סוג קובץ. */
export const importButton = ({ store }, kind) => filePick('בחירת קובץ גיבוי', '', async (file) => {
  toast('מייבא…');
  const [SQL, buf] = await Promise.all([loadSql(), file.arrayBuffer()]);
  const a = await importFitNotes(store, readFitNotes(SQL, new Uint8Array(buf)));
  document.querySelector('.toast')?.remove();
  const total = a.set + a.weight + a.exercise + a.measure;
  sheet(total ? 'הייבוא הושלם' : 'הכול כבר מעודכן', h('p', null, total
    ? `נוספו ${num(a.set, 0)} סטים, ${num(a.weight, 0)} שקילות, ${num(a.exercise, 0)} תרגילים ו-${num(a.measure, 0)} מדידות גוף.` : 'אין בקובץ נתונים חדשים.'));
}, kind);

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
  const { store, profile, local, runSync, switchProfile } = ctx;
  const rest = numInput(store.setting('restSeconds', 60), { inputMode: 'numeric' });
  const saveRest = guard(async (e) => {
    e.preventDefault();
    const v = readNum(rest) ?? 0;
    if (!(v >= 0 && v <= 900)) return toast('זמן המנוחה צריך להיות עד 900 שניות');
    await store.setSetting('restSeconds', v); toast('נשמר');
  });
  const key = input({ type: 'password', value: local.geminiKey ?? '', placeholder: 'המפתח', ariaLabel: 'מפתח Gemini' });
  const others = profiles.list().filter((x) => x.id !== profile.id);
  return [h('h1', null, 'הגדרות'),
    h('section', { class: 'card' }, h('h2', null, 'גיבוי בגוגל שיטס'),
      googleReady() ? [
        h('p', null, profile.email ? `מחובר לחשבון ${profile.email}.` : 'הנתונים יישמרו בגיליון חדש בחשבון הגוגל שלך. לאפליקציה אין גישה לקבצים אחרים.',
          local.lastSync && ` סונכרן לאחרונה: ${new Date(local.lastSync).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}.`),
        h('div', { class: 'row' }, button(profile.email ? 'סנכרון עכשיו' : 'חיבור לגוגל', runSync, { kind: 'primary', ico: 'sync' }),
          profile.sheetId && h('a', { class: 'btn quiet', href: `https://docs.google.com/spreadsheets/d/${encodeURIComponent(profile.sheetId)}`, target: '_blank', rel: 'noopener' }, 'פתיחת הגיליון')),
      ] : h('p', { class: 'muted' }, 'החיבור לגוגל עוד לא הוגדר באפליקציה. בינתיים הנתונים נשמרים בטלפון, וכדאי להוריד קובץ גיבוי.')),
    h('section', { class: 'card' }, h('h2', null, 'הערכת קלוריות מתמונה'),
      h('p', null, 'צריך מפתח חינמי של Gemini. ', h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'יצירת מפתח'), '. המפתח נשמר רק בטלפון הזה.'),
      h('p', { class: 'muted' }, 'במסלול החינמי גוגל רשאית להשתמש בתמונות ובתיאורים לשיפור המוצרים שלה.'),
      h('form', { class: 'row', onsubmit: guard(async (e) => { e.preventDefault(); await store.db.setLocal('geminiKey', key.value.trim() || undefined); local.geminiKey = key.value.trim(); toast(key.value.trim() ? 'המפתח נשמר' : 'המפתח הוסר'); }) }, key, h('button', { class: 'btn quiet' }, 'שמירה'))),
    h('section', { class: 'card' }, h('h2', null, 'ייבוא מ-FitNotes'), h('p', null, 'ב-FitNotes: הגדרות, גיבוי, ואז שמירת הקובץ בטלפון. אפשר לייבא שוב בכל פעם, ורק מה שחדש יתווסף.'), importButton(ctx)),
    h('section', { class: 'card' }, h('h2', null, 'מנוחה בין סטים'), h('form', { class: 'row', onsubmit: saveRest }, field('שניות', rest, '0 מבטל את הטיימר'), h('button', { class: 'btn quiet' }, 'שמירה'))),
    h('section', { class: 'card' }, h('h2', null, 'קובץ גיבוי'), h('p', { class: 'muted' }, 'כולל את כל הנתונים חוץ מהתמונות.'),
      h('div', { class: 'row' }, button('הורדת גיבוי', () => backup(store, profile), { kind: 'quiet' }), filePick('שחזור מגיבוי', '.json,application/json', (f) => restore(store, f)))),
    h('section', { class: 'card' }, h('h2', null, 'פרופילים בטלפון הזה'), h('p', null, `הפרופיל הפעיל: ${profile.name}. לכל פרופיל נתונים וחשבון גוגל משלו.`),
      h('div', { class: 'row' }, others.map((o) => button(`מעבר אל ${o.name}`, () => switchProfile(o.id), { kind: 'quiet' })), button('פרופיל נוסף', () => switchProfile(null), { kind: 'quiet', ico: 'plus' })))];
}
