import { h, button, toast, guard, num, sheet } from '../ui.js';
import { loadSql, readFitNotes, importFitNotes } from '../fitnotes.js';

export const filePick = (label, accept, fn, kind = 'quiet') => {
  const f = h('input', { type: 'file', accept, hidden: true, onchange: guard(async () => { const x = f.files[0]; f.value = ''; if (x) await fn(x); }) });
  return h('span', { class: 'pick' }, f, button(label, () => f.click(), { kind }));
};

// כדי להוסיף אפליקציה: שורה כאן, ופונקציית run שקוראת את הקובץ,
// שומרת את הרשומות ומחזירה כמה נוספו מכל סוג.
const SOURCES = [
  {
    name: 'FitNotes', hint: 'קובץ גיבוי: בהגדרות של FitNotes, גיבוי',
    accept: '', // Android לא מזהה את הסיומת fitnotes, ולכן אין סינון
    async run(store, file) {
      const [SQL, buf] = await Promise.all([loadSql(), file.arrayBuffer()]);
      return importFitNotes(store, readFitNotes(SQL, new Uint8Array(buf)));
    },
  },
];

export function importCard({ store }) {
  const pick = (src) => filePick('ייבוא', src.accept, async (file) => {
    toast('מייבא…');
    const a = await src.run(store, file);
    document.querySelector('.toast')?.remove();
    const total = a.set + a.weight + a.exercise + a.measure;
    sheet(total ? 'הייבוא הושלם' : 'הכול כבר מעודכן', h('p', null, total
      ? `נוספו ${num(a.set, 0)} סטים, ${num(a.weight, 0)} שקילות, ${num(a.exercise, 0)} תרגילים ו-${num(a.measure, 0)} מדידות גוף.` : 'אין בקובץ נתונים חדשים.'));
  }, 'quiet small');
  return h('section', { class: 'card' }, h('h2', null, 'ייבוא מאפליקציה אחרת'),
    SOURCES.map((src) => h('div', { class: 'source' }, h('span', { class: 'grow' }, h('b', null, src.name), h('small', null, src.hint)), pick(src))),
    h('p', { class: 'muted' }, 'אפשר לייבא שוב בכל פעם, ורק מה שחדש יתווסף. אפליקציות נוספות יתווספו בהמשך.'));
}
