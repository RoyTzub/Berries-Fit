import { h, button, field, input, numInput, select, readNum, toast, guard, num, sheet } from '../ui.js';
import { ACTIVITY, PACE, dailyTarget, goalTooLow, weekAverage } from '../calc.js';
import { today, fmtFull, toISO } from '../dates.js';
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
  const { store, profile, local, runSync, switchProfile } = ctx, p = store.profile();
  const sex = select([{ value: '', label: 'בחירה' }, { value: 'f', label: 'נקבה' }, { value: 'm', label: 'זכר' }], p.sex ?? '');
  const birthYear = numInput(p.birthYear, { inputMode: 'numeric' }), height = numInput(p.height), goal = numInput(p.goalWeight), manual = numInput(p.kcalOverride, { inputMode: 'numeric' });
  const activity = select(ACTIVITY, p.activity ?? 1.375), pace = select(PACE, p.pace ?? 0.5), rest = numInput(store.setting('restSeconds', 60), { inputMode: 'numeric' });
  const w = weekAverage(store.list('weight'), today()) ?? store.list('weight').at(-1)?.value, t = dailyTarget(p, w);

  const saveProfile = guard(async (e) => {
    e.preventDefault();
    const year = new Date().getFullYear(), v = { birthYear: readNum(birthYear), height: readNum(height), goalWeight: readNum(goal), kcalOverride: readNum(manual), restSeconds: readNum(rest) };
    const bad = (x, lo, hi) => x !== undefined && !(x >= lo && x <= hi);
    if (bad(v.birthYear, year - 100, year - 18)) return toast('שנת הלידה לא תקינה. חישוב היעד מיועד לגיל 18 ומעלה');
    if (bad(v.height, 120, 230)) return toast('הגובה צריך להיות בסנטימטרים, בין 120 ל-230');
    if (bad(v.goalWeight, 30, 300)) return toast('משקל היעד לא תקין');
    if (bad(v.kcalOverride, 1200, 6000)) return toast('יעד ידני צריך להיות בין 1,200 ל-6,000 קלוריות');
    if (bad(v.restSeconds, 0, 900)) return toast('זמן המנוחה צריך להיות עד 900 שניות');
    if (goalTooLow(v.goalWeight, v.height)) return toast('משקל היעד נמוך מהטווח הבריא לגובה הזה');
    const next = { ...v, sex: sex.value || undefined, activity: Number(activity.value), pace: Number(pace.value) };
    for (const [k, x] of Object.entries(next)) if (store.setting(k) !== x) await store.setSetting(k, x);
    toast('הפרטים נשמרו');
  });

  const key = input({ type: 'password', value: local.geminiKey ?? '', placeholder: 'המפתח', ariaLabel: 'מפתח Gemini' });
  const others = profiles.list().filter((x) => x.id !== profile.id);
  return [h('h1', null, 'הגדרות'),
    h('section', { class: 'card' }, h('h2', null, 'יעד יומי'),
      t && h('p', null, t.manual ? `יעד ידני: ${num(t.kcal, 0)} קלוריות ביום.` : `${num(t.kcal, 0)} קלוריות ביום. ההוצאה היומית המשוערת היא ${num(t.tdee, 0)}.`,
        t.protein && ` חלבון: ${t.protein} ג ביום, כדי לשמור על השריר.`, t.floored && ' הקצב שנבחר מהיר מדי, לכן היעד נעצר ברצפה המומלצת.'),
      h('form', { onsubmit: saveProfile }, h('div', { class: 'grid2' }, field('מין', sex, 'לנוסחת הקלוריות'), field('שנת לידה', birthYear), field('גובה (ס"מ)', height), field('משקל יעד (ק"ג)', goal)),
        field('רמת פעילות', activity), field('קצב ירידה', pace), h('div', { class: 'grid2' }, field('יעד קלוריות ידני', manual, 'לא חובה, מחליף את החישוב'), field('מנוחה בין סטים (שניות)', rest)),
        h('button', { class: 'btn primary' }, 'שמירת פרטים')),
      h('p', { class: 'muted' }, 'החישוב הוא הערכה כללית ואינו ייעוץ רפואי.')),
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
    h('section', { class: 'card' }, h('h2', null, 'קובץ גיבוי'), h('p', { class: 'muted' }, 'כולל את כל הנתונים חוץ מהתמונות.'),
      h('div', { class: 'row' }, button('הורדת גיבוי', () => backup(store, profile), { kind: 'quiet' }), filePick('שחזור מגיבוי', '.json,application/json', (f) => restore(store, f)))),
    h('section', { class: 'card' }, h('h2', null, 'פרופילים בטלפון הזה'), h('p', null, `הפרופיל הפעיל: ${profile.name}. לכל פרופיל נתונים וחשבון גוגל משלו.`),
      h('div', { class: 'row' }, others.map((o) => button(`מעבר אל ${o.name}`, () => switchProfile(o.id), { kind: 'quiet' })), button('פרופיל נוסף', () => switchProfile(null), { kind: 'quiet', ico: 'plus' })))];
}
