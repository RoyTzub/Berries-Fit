// כל התאריכים נשמרים כטקסט YYYY-MM-DD לפי השעון המקומי.
const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toISO(new Date());
export const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const parse = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (iso, n) => { const d = parse(iso); d.setDate(d.getDate() + n); return toISO(d); };
export const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);
export const weekStart = (iso) => addDays(iso, -parse(iso).getDay());
const fmt = (o) => { const f = new Intl.DateTimeFormat('he-IL', o); return (iso) => f.format(parse(iso)); };
export const fmtShort = fmt({ day: 'numeric', month: 'numeric' });
export const fmtFull = fmt({ day: 'numeric', month: 'numeric', year: 'numeric' });
export const fmtDay = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
export const fmtMonth = fmt({ month: 'short', year: '2-digit' });
export const relDay = (iso) => {
  const n = diffDays(today(), iso);
  return n === 0 ? 'היום' : n === 1 ? 'אתמול' : iso.slice(0, 4) === today().slice(0, 4) ? fmtDay(iso) : `${fmtDay(iso)} ${iso.slice(0, 4)}`;
};
