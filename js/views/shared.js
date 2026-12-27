import { h, button, sheet, stepper, input, field, readNum, toast, guard, icon } from '../ui.js';
import { addDays, fmtDay, today, weekStart, parse, nowTime, relDay } from '../dates.js';

const DAY = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];

function berry(filled, leaf) {
  return h('svg:svg', { viewBox: '0 0 32 36', class: 'berry', 'aria-hidden': 'true' },
    h('svg:circle', { cx: 16, cy: 21, r: 12, class: filled ? 'berry-full' : 'berry-empty' }),
    filled && h('svg:path', { d: 'M9.5 17.5a7.5 7.5 0 0 1 5-4', class: 'berry-shine' }),
    leaf && h('svg:path', { d: 'M16 10C16 4 20 1 27 2c0 6-4 9-11 8zM16 10C15 6 12 4 7 5c0 4 4 6 9 5z', class: 'berry-leaf' }));
}

/** שבוע אחד: גרגר מלא = נרשם משקל, עלה = היה אימון. */
export function weekStrip({ store, day, setDay }) {
  const start = weekStart(day), now = today();
  const move = (n) => () => { const d = addDays(day, n); setDay(d > now ? now : d); };
  return h('section', { class: 'week' },
    h('div', { class: 'week-nav' },
      h('button', { type: 'button', class: 'ib', ariaLabel: 'שבוע קודם', onclick: move(-7) }, icon('back')),
      h('strong', null, relDay(day)),
      h('button', { type: 'button', class: 'ib', ariaLabel: 'שבוע הבא', disabled: addDays(start, 7) > now, onclick: move(7) }, icon('next'))),
    h('div', { class: 'week-days' }, DAY.map((letter, i) => {
      const d = addDays(start, i), w = store.on('weight', d).length > 0, t = store.on('set', d).length > 0;
      return h('button', { type: 'button', class: `day${d === day ? ' on' : ''}`, disabled: d > now, onclick: () => setDay(d),
        ariaLabel: `${fmtDay(d)}${w ? ', נרשם משקל' : ''}${t ? ', היה אימון' : ''}`, ariaPressed: String(d === day) },
        h('span', null, letter), berry(w, t), h('b', null, parse(d).getDate()));
    })),
    store.list('weight').length < 7 && h('p', { class: 'week-key' }, 'גרגר מלא: נרשם משקל. עלה: היה אימון.'));
}

export function weightSheet({ store }, date, rec) {
  const last = rec ?? store.list('weight').filter((w) => w.date <= date).at(-1);
  const s = stepper('ק"ג', last?.value ?? '', 0.1), note = input({ value: rec?.note ?? '' });
  const save = guard(async (e) => {
    e.preventDefault();
    const value = readNum(s.box);
    if (!(value >= 25 && value <= 350)) return toast('המשקל צריך להיות בין 25 ל-350 ק"ג');
    await store.save('weight', { ...rec, date, time: rec?.time ?? nowTime(), value, note: note.value.trim() });
    d.close();
  });
  const d = sheet(`משקל, ${relDay(date)}`, h('form', { onsubmit: save }, s.el, field('הערה', note),
    h('div', { class: 'row' }, h('button', { class: 'btn primary' }, 'שמירה'),
      rec && button('מחיקה', guard(async () => { await store.remove('weight', rec.id); d.close(); toast('השקילה נמחקה', guard(() => store.save('weight', rec))); }), { kind: 'quiet danger-text' }))));
}

export function meter(label, value, target) {
  const over = value > target;
  return h('div', { class: `meter${over ? ' over' : ''}` },
    h('div', { class: 'meter-top' }, h('span', null, label), h('span', { dir: 'ltr' }, `${Math.round(value).toLocaleString('he-IL')} / ${target.toLocaleString('he-IL')}`)),
    h('div', { class: 'track' }, h('i', { style: `width:${Math.min(100, (value / target) * 100)}%` })));
}

export const setText = (s, cardio) => cardio
  ? [s.distance && `${s.distance.toLocaleString('he-IL')} ק"מ`, s.seconds && `${Math.floor(s.seconds / 60)}:${String(s.seconds % 60).padStart(2, '0')} דק'`].filter(Boolean).join(' · ')
  : `${(s.weight ?? 0).toLocaleString('he-IL')} ק"ג × ${s.reps ?? 0}`;

/** סטים זהים ברצף מוצגים יחד: "3 סטים, 35 ק"ג × 12". */
export function setsText(sets, cardio) {
  const out = [];
  for (const s of sets) {
    const text = setText(s, cardio);
    if (out.at(-1)?.text === text) out.at(-1).n++; else out.push({ text, n: 1 });
  }
  return out.map((x) => (x.n > 1 ? `${x.n} סטים, ${x.text}` : x.text)).join(' | ');
}
