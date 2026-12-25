/** יוצר אלמנט. טקסט תמיד נכנס כטקסט ולא כ-HTML. */
export function h(tag, props, ...kids) {
  const svg = tag.startsWith('svg:');
  const el = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4)) : document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (!svg && k in el && !['list', 'form', 'style'].includes(k)) el[k === 'class' ? 'className' : k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}

const ICONS = {
  home: 'M3 11l9-8 9 8M5 9.5V21h14V9.5', train: 'M2 12h2M20 12h2M6 7v10M18 7v10M9 5v14M15 5v14M9 12h6', food: 'M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 3c-2 1-3 4-3 7 0 2 1 3 3 3zM17 13v8',
  chart: 'M3 17l6-6 4 4 8-9M3 21h18', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', camera: 'M3 8h4l2-3h6l2 3h4v12H3zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9.5h.01', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', back: 'M9 5l7 7-7 7', next: 'M15 5l-7 7 7 7', trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-6 8-6s8 2 8 6',
  sync: 'M20 11a8 8 0 0 0-14-5L3 9M3 4v5h5M4 13a8 8 0 0 0 14 5l3-3M21 20v-5h-5', pen: 'M4 20l1-5L16 4l4 4L9 19z', x: 'M6 6l12 12M18 6L6 18',
};
export const icon = (name) => h('svg:svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, h('svg:path', { d: ICONS[name] }));

export const button = (label, onclick, { kind = '', ico, ...rest } = {}) =>
  h('button', { type: 'button', class: `btn ${kind}`, onclick, ...rest }, ico && icon(ico), label && h('span', null, label));
export const iconButton = (name, label, onclick, cls = '') => h('button', { type: 'button', class: `ib ${cls}`, onclick, ariaLabel: label, title: label }, icon(name));

export const field = (label, control, hint) => h('label', { class: 'field' }, h('span', null, label), control, hint && h('small', null, hint));
export const input = (props) => h('input', { autocomplete: 'off', ...props });
export const numInput = (value, props) => input({ inputMode: 'decimal', value: value ?? '', class: 'num', ...props });
export const select = (options, value) => {
  const el = h('select', null, options.map((o) => h('option', { value: o.value }, o.label)));
  if (value !== undefined) el.value = value;
  return el;
};

/** מקבל גם פסיק עשרוני. מחזיר undefined כשהשדה ריק ו-NaN כשאינו תקין. */
export const readNum = (el) => { const s = el.value.trim().replace(',', '.'); return s === '' ? undefined : Number(s); };

export function stepper(label, value, step, { max = 999, integer } = {}) {
  const box = numInput(value, { ariaLabel: label, ...(integer && { inputMode: 'numeric' }) });
  const bump = (d) => () => { const v = Math.min(max, Math.max(0, (readNum(box) || 0) + d)); box.value = String(Math.round(v * 100) / 100); };
  box.addEventListener('focus', () => box.select());
  return { box, el: h('div', { class: 'stepper' }, h('span', { class: 'stepper-label' }, label),
    h('div', { class: 'stepper-row' }, iconButton('plus', `${label}: הוספה`, bump(step)), box, iconButton('minus', `${label}: הפחתה`, bump(-step)))) };
}

export function sheet(title, ...body) {
  const d = h('dialog', { class: 'sheet', ariaLabel: title },
    h('header', null, h('h2', { dir: 'auto' }, title), iconButton('x', 'סגירה', () => d.close())), h('div', { class: 'sheet-body' }, body));
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  document.body.append(d);
  d.showModal();
  return d;
}

export const confirmSheet = (title, text, action) => new Promise((ok) => {
  const d = sheet(title, h('p', null, text), h('div', { class: 'row' },
    button(action, () => { ok(true); d.close(); }, { kind: 'danger' }), button('ביטול', () => d.close(), { kind: 'quiet' })));
  d.addEventListener('close', () => ok(false));
});

let toastTimer;
export function toast(text, undo) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, h('span', null, text), undo && h('button', { type: 'button', onclick: () => { t.remove(); undo(); } }, 'ביטול'));
  (document.querySelector('dialog[open]') ?? document.body).append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), undo ? 6000 : 3500);
}
/** מריץ פעולה ומציג שגיאה למסך אם נכשלה. */
export const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { console.error(e); toast(e.message || 'משהו השתבש'); } };

const nf = new Map();
export const num = (v, digits = 1) => {
  if (!nf.has(digits)) nf.set(digits, new Intl.NumberFormat('he-IL', { maximumFractionDigits: digits }));
  return nf.get(digits).format(v);
};
export const signed = (v, digits = 1) => `\u2066${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v), digits)}\u2069`;
