import { h, field, input, numInput, select, readNum, toast, guard, num } from '../ui.js';
import { ACTIVITY, PACE, dailyTarget, goalTooLow, weekAverage } from '../calc.js';
import { today } from '../dates.js';
import { profiles } from '../db.js';
import { geminiCard, sheetsCard } from './connections.js';
import { importCard } from './import.js';

export function profileView(ctx) {
  const { store, profile, rerender } = ctx;
  const p = store.profile(), year = new Date().getFullYear();
  const name = input({ value: profile.name, required: true, maxLength: 40 });
  const birthYear = numInput(p.birthYear, { inputMode: 'numeric', placeholder: 'למשל 1985' }), height = numInput(p.height, { placeholder: 'למשל 175' });
  const sex = select([{ value: '', label: 'בחירה' }, { value: 'f', label: 'נקבה' }, { value: 'm', label: 'זכר' }], p.sex ?? '');
  const goal = numInput(p.goalWeight), manual = numInput(p.kcalOverride, { inputMode: 'numeric' });
  const activity = select(ACTIVITY, p.activity ?? 1.375), pace = select(PACE, p.pace ?? 0.5);
  const weight = weekAverage(store.list('weight'), today()) ?? store.list('weight').at(-1)?.value, t = dailyTarget(p, weight);
  const missing = [!p.birthYear && 'שנת לידה', !p.height && 'גובה', !p.sex && 'מין', !weight && 'שקילה ראשונה'].filter(Boolean);

  const save = guard(async (e) => {
    e.preventDefault();
    const v = { birthYear: readNum(birthYear), height: readNum(height), goalWeight: readNum(goal), kcalOverride: readNum(manual) };
    const bad = (x, lo, hi) => x !== undefined && !(x >= lo && x <= hi);
    if (!name.value.trim()) return toast('חסר שם');
    if (v.birthYear !== undefined && !Number.isInteger(v.birthYear) || bad(v.birthYear, year - 100, year - 18)) return toast('שנת הלידה לא תקינה. חישוב היעד מיועד לגיל 18 ומעלה');
    if (bad(v.height, 120, 230)) return toast('הגובה צריך להיות בסנטימטרים, בין 120 ל-230');
    if (bad(v.goalWeight, 30, 300)) return toast('משקל היעד לא תקין');
    if (bad(v.kcalOverride, 1200, 6000)) return toast('יעד ידני צריך להיות בין 1,200 ל-6,000 קלוריות');
    if (goalTooLow(v.goalWeight, v.height)) return toast('משקל היעד נמוך מהטווח הבריא לגובה הזה');
    profiles.update(profile.id, { name: name.value.trim() });
    const next = { ...v, sex: sex.value || undefined, activity: Number(activity.value), pace: Number(pace.value) };
    const changed = Object.entries(next).filter(([k, x]) => p[k] !== x);
    for (const [k, x] of changed) await store.setSetting(k, x);
    rerender(); scrollTo(0, 0); toast('הפרופיל נשמר');
  });

  return [h('h1', null, 'הפרופיל שלי'),
    h('section', { class: 'card' }, h('h2', null, 'היעד היומי'),
      t ? [h('p', { class: 'big' }, h('b', null, num(t.kcal, 0)), h('span', null, 'קלוריות ביום')),
        t.protein && h('p', null, `${t.protein} ג חלבון ביום, כדי לשמור על השריר.`),
        !t.manual && h('p', { class: 'muted' }, `לפי גיל ${year - p.birthYear}, גובה ${num(p.height)} ס"מ ומשקל ${num(weight)} ק"ג. ההוצאה היומית המשוערת היא ${num(t.tdee, 0)} קלוריות.`),
        t.floored && h('p', null, 'הקצב שנבחר מהיר מדי, לכן היעד נעצר ברצפה המומלצת.')]
        : h('p', null, `כדי לחשב יעד חסרים: ${missing.join(', ')}.`)),
    h('section', { class: 'card' }, h('h2', null, 'הפרטים שלי'), h('form', { onsubmit: save },
      field('שם', name),
      h('div', { class: 'grid2' }, field('שנת לידה', birthYear, p.birthYear && `גיל ${year - p.birthYear}`), field('גובה (ס"מ)', height)),
      field('מין', sex, 'משפיע על חישוב הקלוריות'),
      field('משקל יעד (ק"ג)', goal), field('רמת פעילות', activity), field('קצב ירידה', pace),
      field('יעד קלוריות ידני', manual, 'לא חובה, מחליף את החישוב'),
      h('button', { class: 'btn primary' }, 'שמירת הפרופיל')),
      h('p', { class: 'muted' }, 'החישוב הוא הערכה כללית ואינו ייעוץ רפואי.')),
    geminiCard(ctx), sheetsCard(ctx), importCard(ctx)];
}
