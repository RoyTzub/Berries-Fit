import { h, button, num, signed, icon } from '../ui.js';
import { addDays } from '../dates.js';
import { weekAverage, dailyTarget, sumMeals } from '../calc.js';
import { weekStrip, weightSheet, meter } from './shared.js';
import { photoPicker } from './food.js';

export function homeView(ctx) {
  const { store, day, go } = ctx;
  const weights = store.list('weight'), rec = store.on('weight', day).at(-1);
  const avg = weekAverage(weights, day), before = weekAverage(weights, addDays(day, -7));
  const target = dailyTarget(store.profile(), avg ?? weights.filter((w) => w.date <= day).at(-1)?.value);
  const sum = sumMeals(store.on('meal', day)), sets = store.on('set', day);
  const goal = store.setting('goalWeight');
  const names = [...new Set(sets.map((s) => s.exerciseId))].map((id) => store.get('exercise', id)?.name ?? 'תרגיל שנמחק');

  const weightCard = h('section', { class: 'card weight' }, h('h2', null, 'משקל'),
    rec ? h('button', { type: 'button', class: 'big', onclick: () => weightSheet(ctx, day, rec) }, h('b', null, num(rec.value)), h('span', null, 'ק"ג'), icon('pen'))
      : button('רישום משקל', () => weightSheet(ctx, day), { kind: 'primary', ico: 'plus' }),
    avg !== null && h('p', null, `ממוצע 7 ימים: ${num(avg)} ק"ג`, before !== null && `, ${signed(avg - before)} לעומת השבוע שלפניו`),
    goal && avg !== null && avg > goal && h('p', { class: 'muted' }, `נשארו ${num(avg - goal)} ק"ג עד היעד, ${num(goal)} ק"ג`));

  const left = target && target.kcal - sum.kcal;
  const foodCard = h('section', { class: 'card' }, h('h2', null, 'אוכל'),
    target ? [
      h('p', { class: 'big' }, h('b', null, num(Math.abs(left), 0)), h('span', null, left >= 0 ? 'קלוריות נשארו' : 'קלוריות מעל היעד')),
      meter('קלוריות', sum.kcal, target.kcal, 'קק"ל'), target.protein && meter('חלבון', sum.protein, target.protein, 'ג'),
    ] : [h('p', null, sum.kcal ? `נרשמו ${num(sum.kcal, 0)} קלוריות.` : 'כדי לחשב יעד קלוריות יומי חסרים גובה, שנת לידה ומין.'),
      button('מילוי הפרופיל', () => go('profile'), { kind: 'quiet' })],
    h('div', { class: 'row' }, photoPicker(ctx, 'צילום ארוחה', true, 'primary'), button('כל הארוחות', () => go('food'), { kind: 'quiet' })));

  const trainCard = h('section', { class: 'card' }, h('h2', null, 'אימון'),
    names.length ? h('ul', { class: 'plain' }, names.map((n) => h('li', { dir: 'auto' }, n))) : h('p', { class: 'muted' }, 'עוד לא נרשם אימון ביום הזה.'),
    button(names.length ? 'המשך האימון' : 'התחלת אימון', () => go('train'), { kind: names.length ? 'quiet' : 'primary', ico: 'train' }));

  return [weekStrip(ctx), weightCard, foodCard, trainCard];
}
