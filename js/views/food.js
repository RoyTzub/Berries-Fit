import { h, button, iconButton, sheet, field, input, numInput, readNum, toast, guard, num, icon } from '../ui.js';
import { nowTime, today } from '../dates.js';
import { dailyTarget, sumMeals, weekAverage } from '../calc.js';
import { estimateMeal, shrink } from '../gemini.js';
import { weekStrip, meter } from './shared.js';

const MACROS = [['kcal', 'קלוריות'], ['protein', 'חלבון (ג)'], ['carbs', 'פחמימות (ג)'], ['fat', 'שומן (ג)']];

export function photoPicker(ctx, label, camera, kind = 'quiet') {
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: guard(async () => {
    const f = file.files[0];
    file.value = '';
    if (f) mealSheet(ctx, { photo: await shrink(f) });
  }) });
  if (camera) file.setAttribute('capture', 'environment');
  return h('span', { class: 'pick' }, file, button(label, () => file.click(), { kind, ico: camera ? 'camera' : 'image' }));
}

export async function mealSheet({ store, day, go }, { rec, photo, preset }) {
  const src = rec ?? preset ?? {};
  const [key, saved] = await Promise.all([store.db.local('geminiKey'), rec && store.db.photo(rec.id)]);
  const pic = photo ?? saved;
  let items = [];
  const name = input({ value: src.name ?? '', placeholder: 'למשל: חזה עוף עם אורז', required: true });
  const time = input({ type: 'time', value: rec?.time ?? nowTime() });
  const note = h('textarea', { rows: 2, value: src.note ?? '' });
  const boxes = Object.fromEntries(MACROS.map(([k]) => [k, numInput(src[k])]));
  const list = h('div', { class: 'items' }), status = h('p', { class: 'muted', role: 'status' });

  const recount = () => {
    for (const [k] of MACROS) boxes[k].value = Math.round(items.reduce((s, i) => s + i[k], 0));
    note.value = items.map((i) => `${i.name} ${i.grams} ג`).join(', ');
  };
  const drawItems = () => list.replaceChildren(...items.map((it, idx) => {
    const kcal = h('span', null, `${num(it.kcal, 0)} קק"ל`), base = { ...it };
    const grams = numInput(it.grams, { ariaLabel: `${it.name}, גרמים`, oninput: () => {
      const g = readNum(grams);
      if (!(g >= 0) || !base.grams) return;
      for (const [k] of MACROS) it[k] = base[k] * g / base.grams;
      it.grams = g; kcal.textContent = `${num(it.kcal, 0)} קק"ל`; recount();
    } });
    return h('div', { class: 'item' }, h('span', { class: 'grow' }, it.name), grams, h('small', null, 'ג'), kcal,
      iconButton('x', `הסרת ${it.name}`, () => { items.splice(idx, 1); recount(); drawItems(); }));
  }));

  const estimate = guard(async () => {
    const text = [name.value.trim(), note.value.trim()].filter(Boolean).join('. ');
    if (!photo && !text) return toast('צריך לכתוב מה אכלת');
    ask.disabled = true; status.textContent = 'מעריך את הארוחה, זה לוקח כמה שניות…';
    try {
      const r = await estimateMeal({ key, photo: pic, text });
      items = r.items; name.value ||= r.name; recount(); drawItems();
      status.textContent = `זו הערכה. ${r.comment}`;
    } catch (e) { status.textContent = e.message; } finally { ask.disabled = false; }
  });
  const ask = key ? button(photo ? 'הערכה מחדש' : 'הערכת קלוריות לפי התיאור', estimate, { kind: 'quiet' })
    : button('הפעלת הערכה אוטומטית', () => { d.close(); go('settings'); }, { kind: 'quiet' });

  const submit = guard(async (e) => {
    e.preventDefault();
    const vals = {};
    for (const [k, label] of MACROS) {
      const v = readNum(boxes[k]);
      if (v !== undefined && !(v >= 0 && v < 20000)) return toast(`${label}: הערך לא תקין`);
      vals[k] = v;
    }
    if (vals.kcal === undefined) return toast('חסר מספר הקלוריות');
    const m = await store.save('meal', { ...rec, date: rec?.date ?? day, time: time.value, name: name.value.trim(), note: note.value.trim(), ...vals });
    d.close();
    if (photo) await store.db.setPhoto(m.id, photo).then(() => store.commit('meal', [m], 'photo'));
  });
  const url = pic && URL.createObjectURL(pic);
  const d = sheet(rec ? 'עריכת ארוחה' : 'ארוחה חדשה', h('form', { onsubmit: submit },
    url && h('img', { src: url, class: 'meal-photo', alt: 'תמונת הארוחה' }),
    !key && h('p', { class: 'muted' }, 'הערכת קלוריות מתמונה או מתיאור דורשת מפתח Gemini חינמי. בינתיים אפשר להזין ידנית.'),
    field('שם הארוחה', name), status, list, ask,
    h('div', { class: 'grid2' }, MACROS.map(([k, label]) => field(label, boxes[k]))),
    field('פירוט', note), field('שעה', time),
    h('div', { class: 'row' }, h('button', { class: 'btn primary' }, 'שמירה'),
      rec && button('מחיקה', guard(async () => { await store.remove('meal', rec.id); d.close(); toast('הארוחה נמחקה', guard(() => store.save('meal', rec))); }), { kind: 'quiet danger-text' }))));
  d.addEventListener('close', () => url && URL.revokeObjectURL(url));
  if (photo && key) estimate();
}

export function foodView(ctx) {
  const { store, day } = ctx, meals = store.on('meal', day), sum = sumMeals(meals);
  const weights = store.list('weight');
  const target = dailyTarget(store.profile(), weekAverage(weights, day) ?? weights.filter((w) => w.date <= day).at(-1)?.value);
  const recent = new Map();
  for (const m of [...store.list('meal')].reverse()) { if (recent.size >= 8) break; if (!recent.has(m.name)) recent.set(m.name, m); }

  return [weekStrip(ctx),
    h('section', { class: 'card' }, h('h2', null, 'סיכום היום'),
      target ? [meter('קלוריות', sum.kcal, target.kcal, 'קק"ל'), target.protein && meter('חלבון', sum.protein, target.protein, 'ג')] : h('p', null, `${num(sum.kcal, 0)} קלוריות`),
      h('p', { class: 'muted' }, `פחמימות ${num(sum.carbs, 0)} ג, שומן ${num(sum.fat, 0)} ג`),
      h('div', { class: 'row' }, photoPicker(ctx, 'צילום', true, 'primary'), photoPicker(ctx, 'מהגלריה', false), button('בלי תמונה', guard(() => mealSheet(ctx, {})), { kind: 'quiet', ico: 'pen' }))),
    h('section', { class: 'card' }, h('h2', null, day === today() ? 'הארוחות של היום' : 'ארוחות'),
      meals.length ? h('div', { class: 'list' }, meals.map((m) => {
        const thumb = h('span', { class: 'thumb' }, icon('food'));
        store.db.photo(m.id).then((b) => { if (b) { const u = URL.createObjectURL(b); thumb.replaceChildren(h('img', { src: u, alt: '', onload: () => URL.revokeObjectURL(u) })); } });
        return h('button', { type: 'button', class: 'line', onclick: guard(() => mealSheet(ctx, { rec: m })) }, thumb,
          h('span', { class: 'grow' }, h('b', { dir: 'auto' }, m.name), h('small', null, m.time)), h('span', null, `${num(m.kcal ?? 0, 0)} קק"ל`));
      })) : h('p', { class: 'muted' }, 'עוד לא נרשמו ארוחות ביום הזה.')),
    recent.size > 0 && h('section', { class: 'card' }, h('h2', null, 'שוב אותה ארוחה'),
      h('div', { class: 'chips' }, [...recent.values()].map((m) => h('button', { type: 'button', class: 'chip', onclick: guard(() => mealSheet(ctx, { preset: m })) }, `${m.name}, ${num(m.kcal ?? 0, 0)}`))))];
}
