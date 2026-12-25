import { h, icon, button, field, input, guard, toast } from './ui.js';
import { today } from './dates.js';
import { openDb, profiles } from './db.js';
import { createStore } from './store.js';
import { sync, signIn, hasToken, googleReady, preloadGoogle, forgetToken } from './sheets.js';
import { homeView } from './views/home.js';
import { trainView, exerciseView } from './views/train.js';
import { foodView } from './views/food.js';
import { profileView } from './views/profile.js';
import { progressView } from './views/progress.js';
import { settingsView, importButton } from './views/settings.js';

const TABS = [['', 'היום', 'home'], ['train', 'אימון', 'train'], ['food', 'אוכל', 'food'], ['progress', 'התקדמות', 'chart']];
const app = document.getElementById('app');
const logo = () => h('a', { href: '#/', class: 'logo' }, h('img', { src: 'icons/icon.svg', alt: '', width: 28, height: 28 }), 'Berries Fit');

function welcome(isFirst) {
  const name = input({ required: true, maxLength: 40, autocomplete: 'given-name' });
  app.replaceChildren(h('main', { class: 'welcome' }, h('img', { src: 'icons/icon.svg', alt: '', width: 96, height: 96 }), h('h1', null, 'Berries Fit'),
    h('p', null, 'משקל, אימונים ואוכל במקום אחד.'),
    h('form', { onsubmit: guard(async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return;
      profiles.add(name.value.trim());
      await start();
    }) }, field('איך קוראים לך?', name), h('button', { class: 'btn primary wide' }, 'התחלה')),
    !isFirst && button('חזרה', guard(start), { kind: 'quiet' })));
}

let stopPrevious;
async function start() {
  stopPrevious?.();
  const active = profiles.active();
  if (!active) return welcome(true);
  const store = createStore(await openDb(active.id));
  await store.load();
  const local = { geminiKey: await store.db.local('geminiKey'), lastSync: await store.db.local('lastSync'), dirty: await store.db.local('dirty') };
  let day = today(), lastToday = day, autoTimer, syncing = false;
  const abort = new AbortController();

  const go = (path) => { if (location.hash === `#/${path}`) render(); else location.hash = `#/${path}`; };
  const doSync = async () => {
    syncing = true; render();
    try { await sync(store, ctx.profile); } finally {
      syncing = false;
      local.lastSync = await store.db.local('lastSync'); local.dirty = await store.db.local('dirty');
      if (!abort.signal.aborted) render();
    }
  };
  const runSync = guard(async () => {
    if (syncing) return;
    if (!hasToken(active.id)) await signIn(ctx.profile);
    await doSync(); toast('הנתונים מסונכרנים');
  });
  const ctx = {
    store, local, go, runSync,
    get profile() { return profiles.list().find((p) => p.id === active.id); },
    get day() { return day; },
    setDay(d) { day = d; render(); },
    rerender: () => render(),
    async switchProfile(id) {
      forgetToken();
      if (!id) { stopPrevious(); return welcome(false); }
      profiles.activate(id); location.hash = '#/'; await start();
    },
  };

  function render() {
    const path = decodeURIComponent(location.hash.replace(/^#\/?/, '')), y = scrollY, same = app.dataset.path === path;
    const view = path.startsWith('ex/') ? exerciseView(ctx, path.slice(3)) : ({ train: trainView, food: foodView, progress: progressView, profile: profileView, settings: settingsView }[path] ?? homeView)(ctx);
    const tab = path.startsWith('ex/') ? 'train' : path;
    const empty = path === '' && !store.list('weight').length && !store.list('set').length;
    app.dataset.path = path;
    app.replaceChildren(
      h('header', { class: 'top' }, logo(), h('span', { class: 'grow' }),
        googleReady() && ctx.profile.email && (local.dirty || syncing) && h('button', { type: 'button', class: 'chip', disabled: syncing, onclick: runSync }, icon('sync'), syncing ? 'מסנכרן…' : 'יש מה לסנכרן'),
        h('a', { href: '#/profile', class: 'ib', ariaLabel: `הפרופיל של ${ctx.profile.name}`, ...(path === 'profile' && { ariaCurrent: 'page' }) }, icon('user')),
        h('a', { href: '#/settings', class: 'ib', ariaLabel: 'הגדרות', ...(path === 'settings' && { ariaCurrent: 'page' }) }, icon('gear'))),
      h('main', null, empty && h('section', { class: 'card hello' }, h('h2', null, 'יש לך היסטוריה ב-FitNotes?'), h('p', null, 'אפשר להעביר לכאן את כל האימונים והשקילות מקובץ הגיבוי.'), importButton(ctx, 'primary')), ...view.filter(Boolean)),
      h('nav', { ariaLabel: 'ניווט ראשי' }, TABS.map(([p, label, ico]) => h('a', { href: `#/${p}`, ...(p === tab && { ariaCurrent: 'page' }) }, icon(ico), label))));
    scrollTo(0, same ? y : 0);
  }

  const offStore = store.onChange(async (origin) => {
    if (origin === 'user' || origin === 'import') {
      local.dirty = true;
      await store.db.setLocal('dirty', true);
      clearTimeout(autoTimer);
      // כל עוד ההתחברות בתוקף, הסנכרון קורה לבד כמה שניות אחרי שינוי
      if (googleReady() && ctx.profile.email) autoTimer = setTimeout(() => { if (hasToken(active.id) && !syncing) doSync().catch((e) => toast(e.message)); }, 4000);
    }
    if (!(origin === 'sync' && document.activeElement?.matches('input, textarea, select'))) render();
  });
  addEventListener('hashchange', render, abort);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || today() === lastToday) return;
    if (day === lastToday) day = today();
    lastToday = today(); render();
  }, abort);
  stopPrevious = () => { abort.abort(); offStore(); clearTimeout(autoTimer); };
  preloadGoogle().catch(() => {});
  render();
}

guard(start)();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
