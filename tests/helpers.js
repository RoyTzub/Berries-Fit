import { readFileSync } from 'node:fs';
import { createStore } from '../js/store.js';

export async function sql() {
  const module = { exports: {} }, code = readFileSync(new URL('../vendor/sql-wasm.js', import.meta.url), 'utf8');
  new Function('module', 'exports', 'require', '__dirname', '__filename', code)(module, module.exports, () => ({}), '', '');
  return module.exports({ wasmBinary: readFileSync(new URL('../vendor/sql-wasm-browser.wasm', import.meta.url)) });
}

export function memoryDb() {
  const recs = new Map(), local = new Map();
  return { recs, all: async () => [...recs.values()], putRecords: async (l) => l.forEach((r) => recs.set(`${r.type}:${r.id}`, { key: `${r.type}:${r.id}`, ...r })),
    local: async (k) => local.get(k), setLocal: async (k, v) => { local.set(k, v); } };
}
export const memoryStore = () => createStore(memoryDb());

/** מדמה את Drive ו-Sheets, כולל מגבלת השורות של הגיליון. */
export function fakeGoogle(email = 'a@example.com') {
  const g = { email, file: null, tabs: new Map(), writes: 0, failWrites: false };
  let ids = 1;
  const rowsOf = (range) => { const [, tab, row] = range.match(/^'(.+)'!A(\d+)/); return [g.tabs.get(tab), Number(row) - 1]; };
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const u = decodeURIComponent(url), b = body && JSON.parse(body);
    const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    const fail = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }) });
    if (u.includes('/about')) return ok({ user: { emailAddress: g.email } });
    if (u.includes('/drive/v3/files')) {
      if (method === 'POST') { g.file = 'sheet1'; g.tabs.set('Sheet1', { sheetId: 0, rowCount: 1000, rows: [] }); return ok({ id: g.file }); }
      return ok({ files: g.file ? [{ id: g.file }] : [] });
    }
    if (u.includes('values:batchGet')) {
      return ok({ valueRanges: [...new URL(url).searchParams.getAll('ranges')].map((r) => ({ values: rowsOf(r)[0].rows.map((x) => [...x]) })) });
    }
    if (u.includes('values:batchUpdate')) {
      if (g.failWrites) return fail(500, 'boom');
      g.writes++;
      for (const { range, values } of b.data) {
        const [tab, start] = rowsOf(range);
        if (start + values.length > tab.rowCount) return fail(400, 'exceeds grid limits');
        while (tab.rows.length < start) tab.rows.push([]);
        values.forEach((v, i) => { tab.rows[start + i] = v; });
      }
      return ok({});
    }
    if (u.includes(':batchUpdate')) {
      for (const r of b.requests) {
        if (r.addSheet) g.tabs.set(r.addSheet.properties.title, { sheetId: ids++, rowCount: r.addSheet.properties.gridProperties.rowCount, rows: [] });
        if (r.deleteSheet) for (const [k, t] of g.tabs) if (t.sheetId === r.deleteSheet.sheetId) g.tabs.delete(k);
        if (r.appendDimension) for (const t of g.tabs.values()) if (t.sheetId === r.appendDimension.sheetId) t.rowCount += r.appendDimension.length;
      }
      return ok({});
    }
    if (u.includes('fields=sheets.properties')) return ok({ sheets: [...g.tabs].map(([title, t]) => ({ properties: { title, sheetId: t.sheetId, gridProperties: { rowCount: t.rowCount } } })) });
    throw new Error(`כתובת לא צפויה: ${u}`);
  };
  globalThis.google = { accounts: { oauth2: { hasGrantedAllScopes: () => true, initTokenClient: (c) => ({ requestAccessToken: () => c.callback({ access_token: 't', expires_in: 3600 }) }) } } };
  return g;
}

export function browserGlobals() {
  const ls = new Map();
  globalThis.localStorage = { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)) };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: (_, f) => f() } } });
}
