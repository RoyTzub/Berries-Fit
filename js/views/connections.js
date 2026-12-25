import { h, button, field, input, toast, guard } from '../ui.js';
import { googleReady } from '../sheets.js';
import { checkKey } from '../gemini.js';

/** חיבור ל-Gemini. המפתח נשמר רק בטלפון: לא בגיליון, לא בקובץ הגיבוי ולא בקוד. */
export function geminiCard({ store, local, rerender }) {
  const key = input({ type: 'password', placeholder: local.geminiKey ? 'מפתח חדש במקום הקיים' : 'הדבקת המפתח' });
  const save = h('button', { class: 'btn primary' }, 'בדיקה ושמירה');
  const keep = async (value) => { await store.db.setLocal('geminiKey', value); local.geminiKey = value; rerender(); };
  const submit = guard(async (e) => {
    e.preventDefault();
    const value = key.value.trim();
    if (!value) return toast('צריך להדביק מפתח');
    save.disabled = true;
    try { await checkKey(value); await keep(value); toast('Gemini מחובר'); } finally { save.disabled = false; }
  });
  return h('section', { class: 'card' }, h('h2', null, 'צילום ארוחות עם Gemini'),
    h('p', null, h('b', null, local.geminiKey ? 'מחובר. ' : 'לא מחובר. '), 'המפתח נשמר רק בטלפון הזה, ונשלח רק לגוגל.'),
    h('form', { onsubmit: submit }, field('מפתח Gemini', key), h('div', { class: 'row' }, save,
      h('a', { class: 'btn quiet', href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'יצירת מפתח חינמי'),
      local.geminiKey && button('ניתוק', guard(async () => { await keep(undefined); toast('המפתח נמחק מהטלפון'); }), { kind: 'quiet danger-text' }))),
    h('p', { class: 'muted' }, 'במסלול החינמי גוגל רשאית להשתמש בתמונות ובתיאורים לשיפור המוצרים שלה, לכן כדאי לצלם רק את הצלחת.'));
}

export function sheetsCard({ profile, local, runSync }) {
  return (
    h('section', { class: 'card' }, h('h2', null, 'גיבוי בגוגל שיטס'),
      googleReady() ? [
        h('p', null, profile.email ? `מחובר לחשבון ${profile.email}.` : 'הנתונים יישמרו בגיליון חדש בחשבון הגוגל שלך. לאפליקציה אין גישה לקבצים אחרים.',
          local.lastSync && ` גיבוי אחרון: ${new Date(local.lastSync).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}.`),
        h('div', { class: 'row' }, button(profile.email ? 'גיבוי עכשיו' : 'חיבור לגוגל', runSync, { kind: 'primary', ico: 'sync' }),
          profile.sheetId && h('a', { class: 'btn quiet', href: `https://docs.google.com/spreadsheets/d/${encodeURIComponent(profile.sheetId)}`, target: '_blank', rel: 'noopener' }, 'פתיחת הגיליון')),
      ] : h('p', { class: 'muted' }, 'החיבור לגוגל עוד לא הוגדר באפליקציה. בינתיים הנתונים נשמרים בטלפון, וכדאי להוריד קובץ גיבוי.'))
  );
}
