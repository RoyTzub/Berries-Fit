import { h, button, iconButton, sheet, field, input, stepper, select, readNum, toast, guard, num, icon } from '../ui.js';
import { addDays, today, relDay, fmtFull } from '../dates.js';
import { previousSession, isRecord, bestByDay } from '../calc.js';
import { CATEGORIES, CATEGORY_HE } from '../schema.js';
import { lineChart } from '../charts.js';
import { weekStrip, setText, setsText } from './shared.js';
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

/** הזנה של אימון שכבר נעשה: קבוצת שריר, סימון התרגילים, ושמירה אחת לכולם. */
function wholeWorkout(ctx) {
  const { store, day } = ctx, last = new Map();
  for (const s of store.list('set')) last.set(s.exerciseId, s.date);
  const used = [...store.list('exercise')].sort((a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? '') || a.name.localeCompare(b.name));
  const cats = [...new Set(used.map((e) => e.category).filter(Boolean))];
  if (!cats.length) return toast('קודם צריך להוסיף תרגיל אחד לפחות');
  const rows = new Map(), box = h('div', { class: 'list' }), save = h('button', { class: 'btn primary wide' });
  let cat = cats[0], all = false;
  const chosen = () => [...rows.values()].filter((r) => r.check.checked);
  const label = () => { const n = chosen().length; save.disabled = !n; save.textContent = n > 1 ? `שמירת ${n} תרגילים` : n ? 'שמירת תרגיל אחד' : 'סימון התרגילים שנעשו'; };
  const row = (ex) => {
    if (rows.has(ex.id)) return rows.get(ex.id);
    const cardio = isCardio(ex), sets = store.setsOf(ex.id), prev = sets.filter((s) => s.date === sets.at(-1)?.date), from = prev.at(-1);
    const small = (text, value) => { const el = input({ inputMode: 'decimal', value: value ?? '', ariaLabel: `${ex.name}, ${text}`, onfocus: () => el.select() }); return { el, box: h('label', null, h('small', null, text), el) }; };
    const f = cardio ? [small('ק"מ', from?.distance), small('דקות', from?.seconds && Math.round(from.seconds / 60))]
      : [small('סטים', prev.length > 1 ? prev.length : 3), small('חזרות', from?.reps ?? 12), small('ק"ג', from?.weight)];
    const check = h('input', { type: 'checkbox', onchange: () => { fields.hidden = !check.checked; label(); } });
    const fields = h('div', { class: 'whole-fields', hidden: true }, f.map((x) => x.box));
    const read = () => {
      const v = f.map((x) => readNum(x.el) ?? 0), bad = (why) => { f[0].el.focus(); throw new Error(`${ex.name}: ${why}`); };
      if (v.some((x) => !(x >= 0 && x < 1000))) bad('ערך לא תקין');
      if (cardio) return v[0] || v[1] ? [{ distance: v[0] || undefined, seconds: Math.round(v[1] * 60) || undefined }] : bad('צריך מרחק או זמן');
      if (!(Number.isInteger(v[0]) && v[0] >= 1 && v[0] <= 20)) bad('מספר הסטים צריך להיות בין 1 ל-20');
      if (!(Number.isInteger(v[1]) && v[1] >= 1)) bad('צריך מספר חזרות שלם');
      return Array.from({ length: v[0] }, () => ({ reps: v[1], weight: v[2] || undefined }));
    };
    const r = { id: ex.id, check, read, el: h('div', { class: 'whole' }, h('label', { class: 'whole-name' }, check, h('b', { dir: 'auto' }, ex.name)), fields) };
    rows.set(ex.id, r);
    return r;
  };
  const draw = () => {
    const list = used.filter((e) => e.category === cat), shown = all ? list : list.slice(0, 6);
    box.replaceChildren(...shown.map((e) => row(e).el), ...(list.length > shown.length ? [button('עוד תרגילים', () => { all = true; draw(); }, { kind: 'quiet small' })] : []));
    chips.forEach((c, i) => c.setAttribute('aria-pressed', String(cats[i] === cat)));
  };
  const chips = cats.map((c) => h('button', { type: 'button', class: 'chip', onclick: () => { cat = c; all = false; draw(); } }, catName(c)));
  const d = sheet(`אימון שלם, ${relDay(day)}`, h('form', { onsubmit: guard(async (e) => {
    e.preventDefault();
    let order = Date.now();
    const picked = chosen(), recs = picked.flatMap((r) => r.read().map((v) => ({ exerciseId: r.id, date: day, order: order++, ...v })));
    if (!recs.length) return;
    const saved = await store.saveAll('set', recs);
    d.close();
    toast(`נשמרו ${recs.length} סטים ב-${picked.length === 1 ? 'תרגיל אחד' : `${picked.length} תרגילים`}`, guard(() => store.removeAll('set', saved.map((s) => s.id))));
  }) }, h('div', { class: 'chips' }, chips), box, save));
  draw(); label();
}

export function trainView(ctx) {
  const { store, day, go, setDay } = ctx, sets = store.on('set', day);
  const groups = Map.groupBy ? Map.groupBy(sets, (s) => s.exerciseId) : sets.reduce((m, s) => m.set(s.exerciseId, [...(m.get(s.exerciseId) ?? []), s]), new Map());
  const days = [...new Set(store.list('set').map((s) => s.date))].filter((d) => d !== day).reverse().slice(0, 10);
  const nameOf = (id) => store.get('exercise', id)?.name ?? 'תרגיל שנמחק';
  return [weekStrip(ctx),
    h('section', { class: 'card' }, h('h2', null, day === today() ? 'האימון של היום' : 'אימון'),
      groups.size ? h('div', { class: 'list' }, [...groups].map(([id, list]) => h('button', { type: 'button', class: 'line', onclick: () => go(`ex/${id}`) },
        h('span', { class: 'grow' }, h('b', { dir: 'auto' }, nameOf(id)), h('small', null, setsText(list, isCardio(store.get('exercise', id))))), icon('next'))))
        : h('p', { class: 'muted' }, 'עוד לא נרשמו תרגילים ביום הזה.'),
      h('div', { class: 'row' }, button('הוספת תרגיל', () => pickExercise(ctx), { kind: 'primary', ico: 'plus' }), button('הזנת אימון שלם', () => wholeWorkout(ctx), { kind: 'quiet' }))),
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
  let count = Math.min(5, Math.max(1, store.setting('setsAtOnce', 3)));
  const save = h('button', { class: 'btn primary wide' });
  const picks = [1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', onclick: guard(async () => { count = n; label(); await store.commit('setting', [{ id: 'setsAtOnce', value: String(n), updatedAt: new Date().toISOString() }], 'quiet'); }) }, n));
  const counter = h('div', { class: 'counter', role: 'group', ariaLabel: 'כמה סטים לשמור' }, h('span', null, 'סטים'), h('div', { class: 'seg' }, picks));
  const label = () => {
    picks.forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === count)));
    save.textContent = cardio ? 'שמירה' : count > 1 ? `שמירת ${count} סטים` : `שמירת סט ${now.length + 1}`;
  };
  label();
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
      h('p', null, prev ? `בפעם הקודמת, ${fmtFull(prev.date)}: ${setsText(prev.sets, cardio)}` : 'זו הפעם הראשונה בתרגיל הזה.',
        prev?.sets.some((s) => s.note) && ` (${prev.sets.map((s) => s.note).filter(Boolean).join(', ')})`),
      h('form', { onsubmit: guard(async (e) => {
        e.preventDefault();
        const v = f.read();
        if (!v) return;
        const n = cardio ? 1 : count, order = Date.now(), text = note.value.trim();
        const saved = await store.saveAll('set', Array.from({ length: n }, (_, i) => ({ exerciseId: id, date: day, order: order + i, ...v, note: i ? '' : text })));
        if (n > 1) toast(`נשמרו ${n} סטים`, guard(() => store.removeAll('set', saved.map((s) => s.id))));
        else if (day === today()) startRest(store.setting('restSeconds', 60));
      }) }, f.el, !cardio && counter, note, save),
      now.length > 0 && h('div', { class: 'list' }, now.map(line))),
    best.length > 1 && h('section', { class: 'card' }, h('h2', null, `${cardio ? 'המרחק הארוך' : 'המשקל הגבוה'} בכל אימון${best === year ? ', בשנה האחרונה' : ''}`),
      lineChart({ line: best, dots: best, unit: cardio ? 'ק"מ' : 'ק"ג', label: `${ex.name}: מ-${num(best[0].value)} ל-${num(best.at(-1).value)}`, height: 180 })),
    past.length > 0 && h('section', { class: 'card' }, h('h2', null, 'היסטוריה'), history, more)];
}
