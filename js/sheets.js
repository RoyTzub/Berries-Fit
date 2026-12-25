// התחברות לחשבון גוגל וסנכרון מול גיליון אחד שהאפליקציה יוצרת.
// ההרשאה drive.file נותנת גישה רק לקבצים שהאפליקציה עצמה יצרה.
import { GOOGLE_CLIENT_ID } from './config.js';
import { TYPES } from './schema.js';
import { headerOf, mergeType, toRanges } from './merge.js';
import { profiles } from './db.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
export const googleReady = () => !!GOOGLE_CLIENT_ID;

let token = null; // { value, expires, profileId }
export const hasToken = (profileId) => !!token && token.profileId === profileId && token.expires > Date.now() + 60e3;
export const forgetToken = () => { token = null; };

/** נטען מראש, כדי שחלון ההתחברות ייפתח מיד בלחיצה ולא ייחסם. */
export function preloadGoogle() {
  if (!googleReady() || globalThis.google?.accounts) return Promise.resolve();
  return preloadGoogle.p ??= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = ok;
    s.onerror = () => { preloadGoogle.p = null; s.remove(); no(new Error('אין חיבור לגוגל כרגע')); };
    document.head.append(s);
  });
}

export async function signIn(profile) {
  await preloadGoogle();
  return new Promise((ok, no) => {
    google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: SCOPE, prompt: profile.email ? '' : 'select_account',
      ...(profile.email && { login_hint: profile.email }),
      callback: (r) => {
        if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return no(new Error('לא ניתנה הרשאה לשמור בגוגל'));
        token = { value: r.access_token, expires: Date.now() + r.expires_in * 1000, profileId: profile.id };
        ok();
      },
      error_callback: (e) => no(new Error(e.type === 'popup_failed_to_open' ? 'הדפדפן חסם את חלון ההתחברות' : 'ההתחברות בוטלה')),
    }).requestAccessToken();
  });
}

async function api(url, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(url, { method, headers: { Authorization: `Bearer ${token.value}`, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  } catch { throw new Error('אין חיבור לאינטרנט. הנתונים שמורים בטלפון ויסונכרנו אחר כך'); }
  if (res.ok) return res.json();
  if (res.status === 401) token = null;
  const detail = (await res.json().catch(() => null))?.error?.message ?? '';
  const err = new Error(res.status === 401 ? 'צריך להתחבר שוב לגוגל' : `גוגל החזיר שגיאה ${res.status}. ${detail}`);
  err.status = res.status;
  throw err;
}

async function findOrCreateSheet(profile) {
  const q = encodeURIComponent("appProperties has { key='berriesFit' and value='1' } and trashed=false and 'me' in owners");
  const { files } = await api(`${DRIVE}/files?q=${q}&orderBy=createdTime&fields=files(id)`);
  if (files.length) return files[0].id;
  const f = await api(`${DRIVE}/files?fields=id`, { method: 'POST', body: {
    name: `Berries Fit – ${profile.name}`, mimeType: 'application/vnd.google-apps.spreadsheet', appProperties: { berriesFit: '1' } } });
  return f.id;
}

async function ensureTabs(id) {
  const read = async () => (await api(`${SHEETS}/${id}?fields=sheets.properties`)).sheets.map((s) => s.properties);
  let props = await read();
  const have = new Set(props.map((p) => p.title));
  const missing = Object.values(TYPES).filter((t) => !have.has(t.tab));
  if (missing.length) {
    const fresh = missing.length === Object.keys(TYPES).length;
    await api(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: { requests: [
      ...missing.map((t) => ({ addSheet: { properties: { title: t.tab, rightToLeft: true, gridProperties: { rowCount: 1000, columnCount: 26, frozenRowCount: 1 } } } })),
      ...(fresh ? props.map((p) => ({ deleteSheet: { sheetId: p.sheetId } })) : []),
    ] } });
    props = await read();
  }
  return new Map(props.map((p) => [p.title, p]));
}

async function run(store, profile) {
  const { user } = await api(`${DRIVE}/about?fields=user(emailAddress)`);
  if (profile.email && profile.email !== user.emailAddress) {
    token = null;
    throw new Error(`הפרופיל של ${profile.name} מחובר לחשבון ${profile.email}. צריך לבחור בחשבון הזה`);
  }
  const taken = profiles.list().find((p) => p.id !== profile.id && p.email === user.emailAddress);
  if (taken) { token = null; throw new Error(`החשבון הזה כבר מחובר לפרופיל של ${taken.name}`); }

  let id = profile.sheetId ?? await findOrCreateSheet(profile);
  let tabs;
  try { tabs = await ensureTabs(id); } catch (e) {
    if (e.status !== 404 || !profile.sheetId) throw e;
    id = await findOrCreateSheet(profile); // הגיליון נמחק, יוצרים חדש מהנתונים שבטלפון
    tabs = await ensureTabs(id);
  }
  profiles.update(profile.id, { email: user.emailAddress, sheetId: id });

  const types = ['exercise', ...Object.keys(TYPES).filter((t) => t !== 'exercise')];
  const params = types.map((t) => `ranges=${encodeURIComponent(`'${TYPES[t].tab}'!A1:Z`)}`).join('&');
  const { valueRanges } = await api(`${SHEETS}/${id}/values:batchGet?${params}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`);

  const now = new Date().toISOString(), newId = () => crypto.randomUUID();
  const names = new Map([...store.raw('exercise').values()].map((e) => [e.id, e.name]));
  const data = [], grow = [], saves = [];
  types.forEach((type, i) => {
    const values = valueRanges[i].values ?? [], header = headerOf(type), tab = tabs.get(TYPES[type].tab);
    const headBlank = !(values[0] ?? []).some((c) => c !== '');
    if (headBlank && values.length > 1 || !headBlank && header.some((h, j) => values[0][j] !== h)) {
      throw new Error(`הכותרות בלשונית "${TYPES[type].tab}" השתנו. צריך להחזיר אותן כדי לסנכרן`);
    }
    if (headBlank) data.push({ range: `'${TYPES[type].tab}'!A1`, values: [header] });
    const idByName = new Map([...names].map(([k, v]) => [v.trim(), k]));
    const m = mergeType(type, store.raw(type), values.slice(1), { now, newId, names, idByName });
    if (type === 'exercise') m.save.forEach((e) => names.set(e.id, e.name));
    data.push(...toRanges(type, m.writes));
    if (m.total + 1 > tab.gridProperties.rowCount) grow.push({ appendDimension: { sheetId: tab.sheetId, dimension: 'ROWS', length: m.total + 501 - tab.gridProperties.rowCount } });
    saves.push([type, m.save]);
  });
  if (grow.length) await api(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: { requests: grow } });
  if (data.length) await api(`${SHEETS}/${id}/values:batchUpdate`, { method: 'POST', body: { valueInputOption: 'RAW', data } });
  for (const [type, recs] of saves) {
    // אם נערך משהו בטלפון בזמן הסנכרון, העריכה החדשה נשארת.
    await store.commit(type, recs.filter((r) => (store.raw(type).get(r.id)?.updatedAt ?? '') <= r.updatedAt), 'sync');
  }
}

export function sync(store, profile) {
  return navigator.locks.request('berries-sync', async () => {
    await store.db.setLocal('dirty', false);
    try {
      await run(store, profiles.list().find((p) => p.id === profile.id));
      await store.db.setLocal('lastSync', new Date().toISOString());
    } catch (e) { await store.db.setLocal('dirty', true); throw e; }
  });
}
