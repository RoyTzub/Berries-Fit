import { h, button, iconButton, sheet, field, input, numInput, readNum, toast, guard, num, icon } from '../ui.js';
import { nowTime, today, fmtShort } from '../dates.js';
import { dailyTarget, periodIntake, weekAverage } from '../calc.js';
import { estimateMeal, shrink } from '../gemini.js';
import { weekStrip, meter } from './shared.js';

const MACROS = [['kcal', 'קלוריות'], ['protein', 'חלבון'], ['fat', 'שומן'], ['carbs', 'פחמימות'], ['fiber', 'סיבים']];

const PERIODS = [['day', 'יום'], ['week', 'שבוע'], ['month', 'חודש']];
let period = 'day';

export function photoPicker(ctx, label, camera, kind = 'quiet') {
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: guard(async () => {
    const f = file.files[0];
    file.value = '';
    if (f) mealSheet(ctx, { photo: await shrink(f) });
  }) });
  if (camera) file.setAttribute('capture', 'environment');
  return h('span', { class: 'pick' }, file, button(label, () => file.click(), { kind: `${kind} small`, ico: camera ? 'camera' : 'image' }));
}

export const writeButton = (ctx) => button('כתיבה', guard(() => mealSheet(ctx, {})), { kind: 'quiet small', ico: 'pen' });

async function deleteMeal(store, meal) {
  await store.remove('meal', meal.id);
  toast(`הארוחה "${meal.name}" נמחקה`, guard(() => store.save('meal', meal)));
  // התמונה נמחקת רק אחרי שעבר הזמן לביטול
  setTimeout(() => { if (!store.get('meal', meal.id)) store.db.dropPhoto(meal.id).catch(console.error); }, 8000);
}

export async function mealSheet({ store, day, go }, { rec, photo, preset }) {
  const src = rec ?? preset ?? {};
  const [key, saved] = await Promise.all([store.db.local('geminiKey'), rec && store.db.photo(rec.id)]);
  const pic = photo ?? saved;
  let items = [];
  const name = input({ value: src.name ?? '', placeholder: 'שם הארוחה', ariaLabel: 'שם הארוחה' });
  const time = input({ type: 'time', value: rec?.time ?? nowTime(), ariaLabel: 'שעה' });
  const write = !photo && !rec && !preset; // ארוחה שנכתבת במילים: התיאור למעלה והוא העיקר
  let typed = false, autoName = null;
  const note = h('textarea', { rows: write ? 3 : 1, value: src.note ?? '', placeholder: write ? 'למשל: 2 ביצים, פרוסת לחם מלא וסלט עם כף שמן' : '', oninput: () => { typed = true; } });
  const boxes = Object.fromEntries(MACROS.map(([k, label]) => [k, numInput(src[k], { ariaLabel: k === 'kcal' ? 'קלוריות' : `${label}, גרמים` })]));
  const list = h('div', { class: 'items' }), status = h('p', { class: 'muted', role: 'status' });

  const recount = () => {
    for (const [k] of MACROS) boxes[k].value = Math.round(items.reduce((s, i) => s + i[k], 0));
    if (!typed) note.value = items.map((i) => `${i.name} ${i.grams} ג`).join(', ');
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
    const text = (write && note.value.trim() ? [note.value.trim()] : [name.value.trim(), note.value.trim()]).filter(Boolean).join('. ');
    if (!photo && !text) { note.focus(); return toast('צריך לכתוב מה אכלת'); }
    ask.disabled = true; status.textContent = 'מעריך את הארוחה, זה לוקח כמה שניות…';
    try {
      const r = await estimateMeal({ key, photo: pic, text, onRetry: (n) => { status.textContent = `לא התקבלה תשובה טובה, ניסיון ${n} מתוך 3…`; } });
      items = r.items; if (!name.value.trim() || name.value === autoName) name.value = autoName = r.name; recount(); drawItems();
      status.textContent = `זו הערכה. ${r.comment}`;
      if (write) { note.rows = 2; d.querySelector('.save').className = 'btn primary save'; ask.className = 'btn quiet small'; ask.textContent = 'חישוב מחדש'; }
    } catch (e) { status.textContent = `${e.message}${photo ? ' התמונה תישמר עם הארוחה.' : ''}`; } finally { ask.disabled = false; }
  });
  const ask = key ? button(write ? 'חישוב הערכים' : photo ? 'הערכה מחדש' : 'חישוב לפי הפירוט', estimate, { kind: write ? 'primary' : 'quiet small' })
    : button('חיבור Gemini', () => { d.close(); go('profile'); }, { kind: 'quiet small' });

  const submit = guard(async (e) => {
    e.preventDefault();
    const vals = {};
    for (const [k, label] of MACROS) {
      const v = readNum(boxes[k]);
      if (v !== undefined && !(v >= 0 && v < 20000)) return toast(`${label}: הערך לא תקין`);
      vals[k] = v;
    }
    if (vals.kcal === undefined) return toast('חסר מספר הקלוריות');
    const m = await store.save('meal', { ...rec, date: rec?.date ?? day, time: time.value, name: name.value.trim() || note.value.trim().slice(0, 40) || 'ארוחה', note: note.value.trim(), ...vals });
    d.close();
    if (photo) await store.db.setPhoto(m.id, photo).then(() => store.commit('meal', [m], 'photo'));
  });
  const url = pic && URL.createObjectURL(pic);
  const d = sheet(rec ? 'עריכת ארוחה' : 'ארוחה חדשה', h('form', { onsubmit: submit },
    write && [field('מה אכלתי?', note), ask],
    !key && h('p', { class: 'muted' }, 'חישוב אוטומטי דורש חיבור ל-Gemini. בינתיים אפשר להזין ערכים ידנית.'),
    h('div', { class: 'meal-head' }, url && h('img', { src: url, class: 'meal-photo', alt: 'תמונת הארוחה' }), name, time),
    h('div', { class: 'macros' }, MACROS.map(([k, label]) => h('label', null, h('span', null, label), boxes[k]))),
    status, list,
    !write && field('פירוט', note),
    h('div', { class: 'row meal-actions' }, h('button', { class: `btn ${write && key ? 'quiet' : 'primary'} save` }, 'שמירה'), !write && ask,
      rec && button('מחיקה', guard(async () => { d.close(); await deleteMeal(store, rec); }), { kind: 'quiet small danger-text' }))));
  d.addEventListener('close', () => url && URL.revokeObjectURL(url));
  if (photo && key) estimate();
}

export function foodView(ctx) {
  const { store, day } = ctx, meals = store.on('meal', day);
  const weights = store.list('weight');
  const target = dailyTarget(store.profile(), weekAverage(weights, day) ?? weights.filter((w) => w.date <= day).at(-1)?.value);
  const t = periodIntake(store.list('meal'), target, period, day, today()), { sum } = t;
  const left = t.target && t.target.kcal - sum.kcal, one = period === 'day';
  const recent = new Map();
  for (const m of [...store.list('meal')].reverse()) { if (recent.size >= 8) break; if (!recent.has(m.name)) recent.set(m.name, m); }

  return [weekStrip(ctx),
    h('section', { class: 'card', ariaLabel: 'יעד מול צריכה' },
      h('div', { class: 'seg' }, PERIODS.map(([k, label]) => h('button', { type: 'button', ariaPressed: String(period === k), onclick: () => { period = k; ctx.rerender(); } }, label))),
      !one && h('p', { class: 'muted' }, `${fmtShort(t.from)} עד ${fmtShort(t.to)}`),
      t.target ? [
        h('p', { class: 'big' }, h('b', null, num(Math.abs(left), 0)), h('span', null, left >= 0 ? 'קלוריות נשארו' : 'קלוריות מעל היעד')),
        h('div', { class: 'grid2' }, meter('קלוריות', sum.kcal, t.target.kcal), t.target.protein > 0 && meter('חלבון (ג)', sum.protein, t.target.protein)),
      ] : [h('p', null, `נצרכו ${num(sum.kcal, 0)} קלוריות ו-${num(sum.protein, 0)} ג חלבון. כדי לראות יעד צריך למלא פרופיל.`), button('מילוי הפרופיל', () => ctx.go('profile'), { kind: 'quiet' })],
      h('p', null, `שומן ${num(sum.fat, 0)} ג, פחמימות ${num(sum.carbs, 0)} ג, סיבים ${num(sum.fiber, 0)} ג`),
      !one && t.average && h('p', null, `ממוצע ליום: ${num(t.average.kcal, 0)} קלוריות ו-${num(t.average.protein, 0)} ג חלבון`, target && `. היעד ליום: ${num(target.kcal, 0)}${target.protein ? ` ו-${target.protein} ג` : ''}`, '.'),
      !one && t.logged < t.elapsed && h('p', { class: 'muted' }, `נרשמו ארוחות ב-${t.logged} מתוך ${t.elapsed} ימים. ימים בלי רישום לא נכנסים לממוצע, והצריכה האמיתית כנראה גבוהה יותר.`),
      h('div', { class: 'row' }, photoPicker(ctx, 'צילום', true, 'primary'), photoPicker(ctx, 'גלריה', false), writeButton(ctx))),
    h('section', { class: 'card' }, h('h2', null, day === today() ? 'הארוחות של היום' : 'ארוחות'),
      meals.length ? h('div', { class: 'list' }, meals.map((m) => {
        const thumb = h('span', { class: 'thumb' }, icon('food'));
        store.db.photo(m.id).then((b) => { if (b) { const u = URL.createObjectURL(b); thumb.replaceChildren(h('img', { src: u, alt: '', onload: () => URL.revokeObjectURL(u) })); } });
        return h('div', { class: 'line-row' }, h('button', { type: 'button', class: 'line', onclick: guard(() => mealSheet(ctx, { rec: m })) }, thumb,
          h('span', { class: 'grow' }, h('b', { dir: 'auto' }, m.name), h('small', null, m.time)), h('span', null, `${num(m.kcal ?? 0, 0)} קק"ל`)),
          iconButton('trash', `מחיקת הארוחה ${m.name}`, guard(() => deleteMeal(store, m))));
      })) : h('p', { class: 'muted' }, 'עוד לא נרשמו ארוחות ביום הזה.')),
    recent.size > 0 && h('section', { class: 'card' }, h('h2', null, 'שוב אותה ארוחה'),
      h('div', { class: 'chips' }, [...recent.values()].map((m) => h('button', { type: 'button', class: 'chip', onclick: guard(() => mealSheet(ctx, { preset: m })) }, `${m.name}, ${num(m.kcal ?? 0, 0)}`))))];
}
