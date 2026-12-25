import { h, iconButton } from './ui.js';
let timer;
/** ספירה לאחור של מנוחה בין סטים. */
export function startRest(seconds) {
  clearInterval(timer);
  document.querySelector('.rest')?.remove();
  if (!seconds) return;
  const end = Date.now() + seconds * 1000, label = h('b', { role: 'timer' }), stop = () => { clearInterval(timer); el.remove(); };
  const el = h('div', { class: 'rest' }, h('span', null, 'מנוחה'), label, iconButton('x', 'סיום המנוחה', stop));
  const tick = () => {
    const left = Math.ceil((end - Date.now()) / 1000);
    label.textContent = `${Math.floor(Math.max(0, left) / 60)}:${String(Math.max(0, left) % 60).padStart(2, '0')}`;
    if (left <= 0) { stop(); navigator.vibrate?.([200, 100, 200]); }
  };
  tick(); timer = setInterval(tick, 250);
  document.body.append(el);
}
