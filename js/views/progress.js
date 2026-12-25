import { h, button, sheet, field, input, numInput, readNum, toast, guard, num, signed } from '../ui.js';
import { today, addDays, fmtFull, nowTime } from '../dates.js';
import { movingAverage, workoutsPerWeek } from '../calc.js';
import { lineChart, barChart } from '../charts.js';
import { weightSheet } from './shared.js';

const RANGES = [['3 חודשים', 91], ['שנה', 365], ['הכול', 0]];
const KIND_HE = { 'Body Fat': 'אחוז שומן', Waist: 'מותניים', Hips: 'ירכיים', Chest: 'חזה', Shoulders: 'כתפיים', Neck: 'צוואר' };
const KINDS = [['Waist', 'cm'], ['Body Fat', '%'], ['Hips', 'cm'], ['Chest', 'cm'], ['Shoulders', 'cm'], ['Neck', 'cm']];
const UNIT_HE = { cm: 'ס"מ' };
let range = 365;

function measureSheet({ store }, rec) {
  const kinds = [...KINDS, ...store.list('measure').map((m) => [m.kind, m.unit])].filter(([k], i, a) => a.findIndex(([x]) => x === k) === i);
  const kind = h('select', null, kinds.map(([k, u]) => h('option', { value: k }, `${KIND_HE[k] ?? k} (${UNIT_HE[u] ?? u})`)));
  kind.value = rec?.kind ?? kinds[0][0];
  const value = numInput(rec?.value), date = input({ type: 'date', value: rec?.date ?? today(), max: today(), required: true });
  const d = sheet(rec ? 'עריכת מדידה' : 'מדידה חדשה', h('form', { onsubmit: guard(async (e) => {
    e.preventDefault();
    const v = readNum(value);
    if (!(v > 0 && v < 400)) return toast('הערך לא תקין');
    await store.save('measure', { ...rec, kind: kind.value, unit: kinds.find(([k]) => k === kind.value)[1], value: v, date: date.value, time: rec?.time ?? nowTime() });
    d.close();
  }) }, field('מה נמדד', kind), field('ערך', value), field('תאריך', date), h('div', { class: 'row' }, h('button', { class: 'btn primary' }, 'שמירה'),
    rec && button('מחיקה', guard(async () => { await store.remove('measure', rec.id); d.close(); }), { kind: 'quiet danger-text' }))));
}

export function progressView(ctx) {
  const { store, rerender } = ctx, all = store.list('weight'), from = range ? addDays(today(), -range) : '';
  const seen = all.filter((w) => w.date >= from), avg = movingAverage(all).filter((w) => w.date >= from);
  const goal = store.setting('goalWeight'), dates = [...new Set(store.list('set').map((s) => s.date))];
  const kinds = [...new Set(store.list('measure').map((m) => m.kind))];
  const table = h('div', { class: 'list' });
  const rows = [...all].reverse();
  let shown = 0;
  const more = button('עוד שקילות', () => grow(), { kind: 'quiet' });
  const grow = () => {
    table.append(...rows.slice(shown, shown += 14).map((w) => h('button', { type: 'button', class: 'line', onclick: () => weightSheet(ctx, w.date, w) },
      h('span', { class: 'grow' }, fmtFull(w.date), w.note && h('small', { dir: 'auto' }, w.note)), h('b', null, `${num(w.value)} ק"ג`))));
    more.hidden = shown >= rows.length;
  };
  grow();
  const change = avg.length > 1 && avg.at(-1).value - avg[0].value;
  return [h('h1', null, 'התקדמות'),
    h('section', { class: 'card' }, h('h2', null, 'משקל'),
      h('div', { class: 'seg' }, RANGES.map(([label, days]) => h('button', { type: 'button', ariaPressed: String(range === days), onclick: () => { range = days; rerender(); } }, label))),
      avg.length > 1 ? [h('p', null, `הממוצע השבועי עכשיו ${num(avg.at(-1).value)} ק"ג, ${signed(change)} מאז ${fmtFull(avg[0].date)}.`),
        lineChart({ line: avg, dots: seen, goal, unit: 'ק"ג', lineName: 'ממוצע', dotName: 'שקילה', label: `משקל לאורך זמן, מ-${num(avg[0].value)} ל-${num(avg.at(-1).value)} ק"ג` }),
        h('p', { class: 'legend' }, h('i', { class: 'k-line' }), 'ממוצע 7 ימים', h('i', { class: 'k-dot' }), 'שקילה')]
        : h('p', { class: 'muted' }, all.length ? 'אין מספיק שקילות בטווח הזה.' : 'אחרי כמה שקילות יופיע כאן גרף.')),
    dates.length > 0 && h('section', { class: 'card' }, h('h2', null, 'ימי אימון בשבוע, 12 שבועות אחרונים'),
      barChart({ bars: workoutsPerWeek(dates, today(), 12), label: 'ימי אימון בכל שבוע', format: (b) => `שבוע ${fmtFull(b.date)} · ${b.value === 1 ? 'יום אימון אחד' : `${b.value} ימי אימון`}` }),
      h('p', { class: 'muted' }, `${num(dates.length, 0)} ימי אימון מאז ${fmtFull(dates[0])}.`)),
    h('section', { class: 'card' }, h('h2', null, 'מדידות גוף'), kinds.map((k) => {
      const list = store.list('measure').filter((m) => m.kind === k), unit = UNIT_HE[list[0].unit] ?? list[0].unit;
      return h('details', null, h('summary', null, `${KIND_HE[k] ?? k}: ${num(list.at(-1).value)} ${unit}, ${fmtFull(list.at(-1).date)}`),
        h('div', { class: 'list' }, [...list].reverse().map((m) => h('button', { type: 'button', class: 'line', onclick: () => measureSheet(ctx, m) }, h('span', { class: 'grow' }, fmtFull(m.date)), h('b', null, `${num(m.value)} ${unit}`)))));
    }), button('הוספת מדידה', () => measureSheet(ctx), { kind: 'quiet', ico: 'plus' })),
    all.length > 0 && h('section', { class: 'card' }, h('h2', null, 'כל השקילות'), table, more)];
}
