import { h, button, num, signed, icon } from '../ui.js';
import { addDays } from '../dates.js';
import { weekAverage, dailyTarget, sumMeals } from '../calc.js';
import { weekStrip, weightSheet, meter } from './shared.js';
import { photoPicker, writeButton } from './food.js';

export function homeView(ctx) {
  const { store, day, go } = ctx;
  const weights = store.list('weight'), rec = store.on('weight', day).at(-1);
  const avg = weekAverage(weights, day), before = weekAverage(weights, addDays(day, -7));
  const target = dailyTarget(store.profile(), avg ?? weights.filter((w) => w.date <= day).at(-1)?.value);
  const sum = sumMeals(store.on('meal', day)), sets = store.on('set', day);
  const goal = store.setting('goalWeight');
  const names = [...new Set(sets.map((s) => s.exerciseId))].map((id) => store.get('exercise', id)?.name ?? 'תרגיל שנמחק');

  const weightCard = h('section', { class: 'card side', ariaLabel: 'משקל' },
    rec ? h('button', { type: 'button', class: 'big', ariaLabel: `משקל ${num(rec.value)}, עריכה`, onclick: () => weightSheet(ctx, day, rec) }, h('b', null, num(rec.value)), h('span', null, 'ק"ג'), icon('pen'))
      : button('רישום משקל', () => weightSheet(ctx, day), { kind: 'primary small', ico: 'plus' }),
    avg !== null && h('p', { class: 'muted grow' }, `ממוצע שבועי ${num(avg)}`, before !== null && ` (${signed(avg - before)})`,
      goal && avg > goal && h('span', { class: 'block' }, `עוד ${num(avg - goal)} ק"ג ליעד ${num(goal)}`)));

  const left = target && target.kcal - sum.kcal;
  const foodCard = h('section', { class: 'card', ariaLabel: 'אוכל' },
    target ? [
      h('p', { class: 'big' }, h('b', null, num(Math.abs(left), 0)), h('span', null, left >= 0 ? 'קלוריות נשארו' : 'קלוריות מעל היעד')),
      h('div', { class: 'grid2' }, meter('קלוריות', sum.kcal, target.kcal), target.protein && meter('חלבון (ג)', sum.protein, target.protein)),
      h('p', { class: 'muted' }, `שומן ${num(sum.fat, 0)} ג, פחמימות ${num(sum.carbs, 0)} ג, סיבים ${num(sum.fiber, 0)} ג`),
    ] : [h('p', null, sum.kcal ? `נרשמו ${num(sum.kcal, 0)} קלוריות.` : 'כדי לחשב יעד קלוריות יומי חסרים גובה, שנת לידה ומין.'),
      button('מילוי הפרופיל', () => go('profile'), { kind: 'quiet' })],
    h('div', { class: 'row' }, photoPicker(ctx, 'צילום ארוחה', true, 'primary'), writeButton(ctx)));

  const trainCard = h('section', { class: 'card side', ariaLabel: 'אימון' },
    h('p', { class: names.length ? 'grow clamp' : 'grow muted', dir: 'auto' }, names.length ? names.join(', ') : 'עוד לא נרשם אימון'),
    button(names.length ? 'המשך' : 'התחלת אימון', () => go('train'), { kind: `${names.length ? 'quiet' : 'primary'} small`, ico: 'train' }));

  return [weekStrip(ctx), weightCard, foodCard, trainCard];
}
