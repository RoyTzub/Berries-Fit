import { h, num } from './ui.js';
import { parse, diffDays, fmtFull, fmtMonth, fmtShort } from './dates.js';

const PAD = { top: 14, right: 12, bottom: 24, left: 38 };
const GAP_DAYS = 45; // הפסקה ארוכה בשקילות לא מחוברת בקו

export function ticks(min, max, count = 4) {
  const raw = (max - min) / count || 1, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw);
  const out = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}
const text = (x, y, s, anchor = 'middle') => h('svg:text', { x, y, 'text-anchor': anchor, class: 'axis' }, s);

/** מצייר מחדש לפי הרוחב האמיתי, כך שהטקסט לא נמתח. */
function responsive(label, height, draw) {
  const box = h('div', { class: 'chart', role: 'img', ariaLabel: label });
  let last = 0;
  new ResizeObserver(([e]) => {
    const w = Math.round(e.contentRect.width);
    if (w && w !== last) { last = w; box.replaceChildren(...draw(w, height)); }
  }).observe(box);
  box.style.height = `${height}px`;
  return box;
}

function hover(svg, tip, w, xs, show) {
  const move = (e) => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    let best = 0;
    xs.forEach((x, i) => { if (Math.abs(x - px) < Math.abs(xs[best] - px)) best = i; });
    tip.textContent = show(best);
    tip.hidden = false;
    tip.style.left = `${Math.min(w - 70, Math.max(70, xs[best]))}px`;
  };
  const leave = () => { tip.hidden = true; show(-1); };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', leave);
}

/** line: הקו הראשי. dots: נקודות גולמיות מאחור (לא חובה). goal: קו יעד (לא חובה). */
export function lineChart({ line, dots = [], goal, unit, label, lineName = '', dotName = '', height = 220 }) {
  return responsive(label, height, (w, ht) => {
    const all = [...line, ...dots].map((p) => p.value).concat(goal ?? []);
    const ys = ticks(Math.min(...all), Math.max(...all));
    const lo = ys[0], hi = ys.at(-1), first = line[0].date, span = Math.max(1, diffDays(line.at(-1).date, first));
    const X = (d) => PAD.left + (diffDays(d, first) / span) * (w - PAD.left - PAD.right);
    const Y = (v) => ht - PAD.bottom - ((v - lo) / (hi - lo)) * (ht - PAD.top - PAD.bottom);
    let path = '';
    line.forEach((p, i) => { path += `${i && diffDays(p.date, line[i - 1].date) <= GAP_DAYS ? 'L' : 'M'}${X(p.date).toFixed(1)} ${Y(p.value).toFixed(1)}`; });
    const n = Math.min(4, span), base = parse(first).getTime();
    const xt = Array.from({ length: n + 1 }, (_, i) => new Date(base + (span * i / n) * 864e5)).map((d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
    const mark = h('svg:circle', { r: 5, class: 'end', visibility: 'hidden' });
    const cross = h('svg:line', { y1: PAD.top, y2: ht - PAD.bottom, class: 'cross', visibility: 'hidden' });
    const end = line.at(-1);
    const svg = h('svg:svg', { width: w, height: ht, direction: 'ltr' }, // ב-RTL העוגנים start/end מתהפכים
     
      ys.map((v) => [h('svg:line', { x1: PAD.left, x2: w - PAD.right, y1: Y(v), y2: Y(v), class: 'grid' }), text(PAD.left - 6, Y(v) + 4, num(v), 'end')]),
      xt.map((d, i) => text(X(d), ht - 6, span > 120 ? fmtMonth(d) : fmtShort(d), i === 0 ? 'start' : i === n ? 'end' : 'middle')),
      dots.map((p) => h('svg:circle', { cx: X(p.date), cy: Y(p.value), r: 2, class: 'dot' })),
      goal !== undefined && [h('svg:line', { x1: PAD.left, x2: w - PAD.right, y1: Y(goal), y2: Y(goal), class: 'goal' }), text(PAD.left + 4, Y(goal) - 6, `יעד ${num(goal)}`, 'start')],
      h('svg:path', { d: path, class: 'line' }), cross,
      h('svg:circle', { cx: X(end.date), cy: Y(end.value), r: 4, class: 'end' }), mark);
    const tip = h('div', { class: 'tip', hidden: true });
    const raw = new Map(dots.map((p) => [p.date, p.value]));
    hover(svg, tip, w, line.map((p) => X(p.date)), (i) => {
      for (const el of [mark, cross]) el.setAttribute('visibility', i < 0 ? 'hidden' : 'visible');
      if (i < 0) return '';
      const p = line[i], x = X(p.date);
      mark.setAttribute('cx', x); mark.setAttribute('cy', Y(p.value)); cross.setAttribute('x1', x); cross.setAttribute('x2', x);
      const r = raw.get(p.date);
      return `${fmtFull(p.date)} · ${lineName} ${num(p.value)} ${unit}${r !== undefined && dotName ? ` · ${dotName} ${num(r)}` : ''}`;
    });
    return [svg, tip];
  });
}

export function barChart({ bars, label, height = 150, format }) {
  return responsive(label, height, (w, ht) => {
    const max = Math.max(1, ...bars.map((b) => b.value)), ys = [...new Set(ticks(0, max, 3).map(Math.ceil))].filter((v) => v <= max || v === Math.ceil(max));
    const hi = ys.at(-1), slot = (w - PAD.left - PAD.right) / bars.length, bw = Math.min(24, slot - 4);
    const Y = (v) => ht - PAD.bottom - (v / hi) * (ht - PAD.top - PAD.bottom);
    const cx = (i) => PAD.left + slot * (i + 0.5);
    const rects = bars.map((b, i) => {
      if (!b.value) return h('svg:g');
      const x = cx(i) - bw / 2, y = Y(b.value), y0 = Y(0), r = Math.min(4, y0 - y);
      return h('svg:path', { class: 'bar', d: `M${x} ${y0}V${y + r}q0 ${-r} ${r} ${-r}H${x + bw - r}q${r} 0 ${r} ${r}V${y0}z` });
    });
    const svg = h('svg:svg', { width: w, height: ht, direction: 'ltr' },
      ys.map((v) => [h('svg:line', { x1: PAD.left, x2: w - PAD.right, y1: Y(v), y2: Y(v), class: 'grid' }), text(PAD.left - 6, Y(v) + 4, num(v), 'end')]),
      rects, bars.map((b, i) => (bars.length - 1 - i) % 3 === 0 && text(cx(i), ht - 6, fmtShort(b.date))));
    const tip = h('div', { class: 'tip', hidden: true });
    hover(svg, tip, w, bars.map((_, i) => cx(i)), (i) => {
      rects.forEach((r, j) => r.classList.toggle('dim', i >= 0 && j !== i));
      return i < 0 ? '' : format(bars[i]);
    });
    return [svg, tip];
  });
}
