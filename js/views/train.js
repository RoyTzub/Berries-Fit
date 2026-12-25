import { h, button, iconButton, sheet, field, input, stepper, select, readNum, toast, guard, num, icon } from '../ui.js';
import { addDays, today, relDay, fmtFull } from '../dates.js';
import { previousSession, isRecord, bestByDay } from '../calc.js';
import { CATEGORIES, CATEGORY_HE } from '../schema.js';
import { lineChart } from '../charts.js';
import { weekStrip, setText } from './shared.js';
import { startRest } from '../rest.js';

const catName = (c) => CATEGORY_HE[c] ?? c ?? 'כללי';
const isCardio = (e) => !!e?.cardio;

function exerciseForm({ store, go }, rec, startName = '') {
  const name = input({ value: rec?.name ?? startName, required: true, dir: 'auto' });
  const cats = [...new Set([...CATEGORIES, ...store.list('exercise').map((e) => e.category).filter(Boolean)])];
  const cat = select(cats.map((c) => ({ value: c, label: catName(c) })), rec?.category ?? cats[0]);
  const note = input({ value: rec?.note ?? '', dir: 'auto' });
  const d = sheet(rec ? 'עריכת תרגיל' : 'תרגיל חדש', h('form', { onsubmit: guard(async (e) => {
    e.preventDefault();
    const saved = await store.save('exercise', { ...rec, name: name.value.trim(), category: cat.value, note: note.value.trim(), cardio: rec ? rec.cardio : cat.value === 'Cardio' ? 1 : undefined });
    d.close();
    if (!rec) go(`ex/${saved.id}`);
  }) }, field('שם', name), field('קבוצת שריר', cat), field('הערה', note), h('button', { class: 'btn primary' }, 'שמירה')));
}

function pickExercise(ctx) {
  const { store, go } = ctx, last = new Map();
  for (const s of store.list('set')) last.set(s.exerciseId, s.date);
  const all = [...store.list('exercise')].sort((a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? '') || a.name.localeCompare(b.name));
  const box = h('div', { class: 'list' }), q = input({ type: 'search', placeholder: 'חיפוש תרגיל', ariaLabel: 'חיפוש תרגיל' });
  const cat = select([{ value: '', label: 'כל הקבוצות' }, ...[...new Set(all.map((e) => e.category).filter(Boolean))].map((c) => ({ value: c, label: catName(c) }))]);
  cat.ariaLabel = 'קבוצת שריר';
  const draw = () => {
    const t = q.value.trim().toLowerCase();
    const hits = all.filter((e) => (!cat.value || e.category === cat.value) && e.name.toLowerCase().includes(t));
    box.replaceChildren(...hits.map((e) => h('button', { type: 'button', class: 'line', onclick: () => { d.close(); go(`ex/${e.id}`); } },
      h('span', { class: 'grow' }, h('b', { dir: 'auto' }, e.name), h('small', null, catName(e.category), last.has(e.id) && ` · ${fmtFull(last.get(e.id))}`)))),
      button(t ? `הוספת "${q.value.trim()}" כתרגיל חדש` : 'תרגיל חדש', () => { d.close(); exerciseForm(ctx, null, q.value.trim()); }, { kind: 'quiet', ico: 'plus' }));
  };
  q.addEventListener('input', draw); cat.addEventListener('change', draw);
  const d = sheet('בחירת תרגיל', h('div', { class: 'row filters' }, q, cat), box);
  draw();
}

export function trainView(ctx) {
  const { store, day, go, setDay } = ctx, sets = store.on('set', day);
  const groups = Map.groupBy ? Map.groupBy(sets, (s) => s.exerciseId) : sets.reduce((m, s) => m.set(s.exerciseId, [...(m.get(s.exerciseId) ?? []), s]), new Map());
  const days = [...new Set(store.list('set').map((s) => s.date))].filter((d) => d !== day).reverse().slice(0, 10);
  const nameOf = (id) => store.get('exercise', id)?.name ?? 'תרגיל שנמחק';
  return [weekStrip(ctx),
    h('section', { class: 'card' }, h('h2', null, day === today() ? 'האימון של היום' : 'אימון'),
      groups.size ? h('div', { class: 'list' }, [...groups].map(([id, list]) => h('button', { type: 'button', class: 'line', onclick: () => go(`ex/${id}`) },
        h('span', { class: 'grow' }, h('b', { dir: 'auto' }, nameOf(id)), h('small', null, list.map((s) => setText(s, isCardio(store.get('exercise', id)))).join(' | '))), icon('next'))))
        : h('p', { class: 'muted' }, 'עוד לא נרשמו תרגילים ביום הזה.'),
      button('הוספת תרגיל', () => pickExercise(ctx), { kind: 'primary', ico: 'plus' })),
    days.length > 0 && h('section', { class: 'card' }, h('h2', null, 'אימונים קודמים'), h('div', { class: 'list' }, days.map((d) => {
      const names = [...new Set(store.on('set', d).map((s) => s.exerciseId))].map(nameOf);
      return h('button', { type: 'button', class: 'line', onclick: () => { setDay(d); scrollTo(0, 0); } }, h('span', { class: 'grow' }, h('b', null, relDay(d)), h('small', { dir: 'auto' }, names.join(', '))), icon('next'));
    })))];
}

function setSheet({ store }, s, cardio) {
  const f = setInputs(s, cardio), note = input({ value: s.note ?? '', dir: 'auto' });
  const d = sheet('עריכת סט', h('form', { onsubmit: guard(async (e) => {
    e.preventDefault();
    const v = f.read();
    if (v) { await store.save('set', { ...s, ...v, note: note.value.trim() }); d.close(); }
  }) }, f.el, field('הערה', note), h('div', { class: 'row' }, h('button', { class: 'btn primary' }, 'שמירה'),
    button('מחיקה', guard(async () => { await store.remove('set', s.id); d.close(); toast('הסט נמחק', guard(() => store.save('set', s))); }), { kind: 'quiet danger-text' }))));
}

function setInputs(from, cardio) {
  const a = cardio ? stepper('ק"מ', from?.distance ?? '', 0.5) : stepper('ק"ג', from?.weight ?? '', 2.5);
  const b = cardio ? stepper('דקות', from?.seconds ? Math.round(from.seconds / 6) / 10 : '', 1) : stepper('חזרות', from?.reps ?? 12, 1, { integer: true });
  return { el: h('div', { class: 'grid2' }, a.el, b.el), read() {
    const x = readNum(a.box) ?? 0, y = readNum(b.box) ?? 0;
    if (!(x >= 0 && x < 1000 && y >= 0 && y < 1000) || (cardio ? !x && !y : !(y > 0 && Number.isInteger(y)))) { toast(cardio ? 'צריך להזין מרחק או זמן' : 'צריך להזין מספר חזרות שלם'); return null; }
    return cardio ? { distance: x || undefined, seconds: Math.round(y * 60) || undefined } : { weight: x || undefined, reps: y };
  } };
}

export function exerciseView(ctx, id) {
  const { store, day, go } = ctx, ex = store.get('exercise', id);
  if (!ex) return [h('section', { class: 'card' }, h('p', null, 'התרגיל לא נמצא.'), button('חזרה', () => go('train')))];
  const cardio = isCardio(ex), all = store.setsOf(id), now = all.filter((s) => s.date === day), prev = previousSession(all, day);
  const f = setInputs(now.at(-1) ?? prev?.sets.at(-1), cardio), note = input({ dir: 'auto', placeholder: 'הערה לסט (לא חובה)', ariaLabel: 'הערה לסט' });
  const every = bestByDay(all, cardio ? 'distance' : 'weight'), year = every.filter((b) => b.date >= addDays(today(), -365));
  const best = year.length >= 5 ? year : every; // השנה האחרונה, או הכול כשיש מעט אימונים
  const past = [...new Set(all.map((s) => s.date))].filter((d) => d !== day).reverse();
  const line = (s) => h('button', { type: 'button', class: 'line', onclick: () => setSheet(ctx, s, cardio) },
    h('span', { class: 'grow' }, h('b', null, setText(s, cardio)), s.note && h('small', { dir: 'auto' }, s.note)), !cardio && isRecord(s, all) && h('span', { class: 'tag' }, 'שיא'), icon('pen'));
  const history = h('div', { class: 'list' });
  let shown = 0;
  const more = button('עוד אימונים', () => { grow(); }, { kind: 'quiet' });
  const grow = () => {
    history.append(...past.slice(shown, shown += 8).map((d) => h('div', { class: 'session' }, h('h3', null, relDay(d)), all.filter((s) => s.date === d).map(line))));
    more.hidden = shown >= past.length;
  };
  grow();
  return [
    h('div', { class: 'title' }, iconButton('back', 'חזרה לאימון', () => go('train')), h('div', { class: 'grow' }, h('h1', { dir: 'auto' }, ex.name), h('small', null, `${catName(ex.category)} · ${relDay(day)}`)), iconButton('pen', 'עריכת התרגיל', () => exerciseForm(ctx, ex))),
    ex.note && h('p', { class: 'muted', dir: 'auto' }, ex.note),
    h('section', { class: 'card' },
      h('p', null, prev ? `בפעם הקודמת, ${fmtFull(prev.date)}: ${prev.sets.map((s) => setText(s, cardio)).join(' | ')}` : 'זו הפעם הראשונה בתרגיל הזה.',
        prev?.sets.some((s) => s.note) && ` (${prev.sets.map((s) => s.note).filter(Boolean).join(', ')})`),
      h('form', { onsubmit: guard(async (e) => {
        e.preventDefault();
        const v = f.read();
        if (!v) return;
        await store.save('set', { exerciseId: id, date: day, order: Date.now(), ...v, note: note.value.trim() });
        if (day === today()) startRest(store.setting('restSeconds', 60));
      }) }, f.el, note, h('button', { class: 'btn primary wide' }, `שמירת סט ${now.length + 1}`)),
      now.length > 0 && h('div', { class: 'list' }, now.map(line))),
    best.length > 1 && h('section', { class: 'card' }, h('h2', null, `${cardio ? 'המרחק הארוך' : 'המשקל הגבוה'} בכל אימון${best === year ? ', בשנה האחרונה' : ''}`),
      lineChart({ line: best, dots: best, unit: cardio ? 'ק"מ' : 'ק"ג', label: `${ex.name}: מ-${num(best[0].value)} ל-${num(best.at(-1).value)}`, height: 180 })),
    past.length > 0 && h('section', { class: 'card' }, h('h2', null, 'היסטוריה'), history, more)];
}
