import { addDays, diffDays, weekStart } from './dates.js';

const KCAL_PER_KG = 7700;
export const ACTIVITY = [
  { value: 1.2, label: 'יושבני, כמעט בלי תנועה' },
  { value: 1.375, label: 'קל, 1–3 אימונים בשבוע' },
  { value: 1.55, label: 'בינוני, 3–5 אימונים בשבוע' },
  { value: 1.725, label: 'גבוה, 6–7 אימונים בשבוע' },
];
export const PACE = [
  { value: 0, label: 'שמירה על המשקל' },
  { value: 0.25, label: 'רבע קילו בשבוע' },
  { value: 0.5, label: 'חצי קילו בשבוע' },
  { value: 0.75, label: 'שלושת רבעי קילו בשבוע' },
];

/** ממוצע 7 ימים שמסתיים ב-date. מחזיר null אם אין שקילות בחלון. */
export function weekAverage(weights, date) {
  const from = addDays(date, -6);
  const xs = weights.filter((w) => w.date >= from && w.date <= date);
  return xs.length ? xs.reduce((s, w) => s + w.value, 0) / xs.length : null;
}

/** weights ממוינות לפי תאריך. לכל שקילה מחושב ממוצע 7 הימים שקדמו לה. */
export function movingAverage(weights) {
  let start = 0, sum = 0;
  return weights.map((w, i) => {
    sum += w.value;
    while (diffDays(w.date, weights[start].date) > 6) sum -= weights[start++].value;
    return { date: w.date, value: sum / (i - start + 1) };
  });
}

/** יעד יומי לפי Mifflin-St Jeor. מחזיר null כשחסרים נתונים. */
export function dailyTarget(profile, weightKg, year = new Date().getFullYear()) {
  const { sex, birthYear, height, activity = 1.375, pace = 0.5, kcalOverride } = profile;
  const protein = weightKg ? Math.round(weightKg * 1.6) : null;
  if (kcalOverride) return { kcal: Math.round(kcalOverride), protein, manual: true };
  if (!sex || !birthYear || !height || !weightKg) return null;
  const bmr = 10 * weightKg + 6.25 * height - 5 * (year - birthYear) + (sex === 'm' ? 5 : -161);
  const tdee = bmr * activity;
  const floor = sex === 'm' ? 1500 : 1200;
  const wanted = tdee - (pace * KCAL_PER_KG) / 7;
  return {
    kcal: Math.round(Math.max(wanted, floor) / 10) * 10,
    tdee: Math.round(tdee / 10) * 10,
    protein, floored: wanted < floor,
  };
}

export const goalTooLow = (goal, height) => !!goal && !!height && goal / (height / 100) ** 2 < 18.5;

export const sumMeals = (meals) => meals.reduce((s, m) => ({
  kcal: s.kcal + (m.kcal || 0), protein: s.protein + (m.protein || 0),
  carbs: s.carbs + (m.carbs || 0), fat: s.fat + (m.fat || 0), fiber: s.fiber + (m.fiber || 0),
}), { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });

/** גבולות התקופה שמכילה את date: יום, שבוע מראשון עד שבת, או חודש. */
export function periodOf(kind, date) {
  if (kind === 'week') { const from = weekStart(date); return { from, to: addDays(from, 6), days: 7 }; }
  if (kind === 'month') {
    const [y, m] = date.split('-').map(Number), days = new Date(y, m, 0).getDate();
    return { from: `${date.slice(0, 8)}01`, to: `${date.slice(0, 8)}${days}`, days };
  }
  return { from: date, to: date, days: 1 };
}

/** צריכה מול יעד בתקופה. הממוצע מחושב רק על ימים שבהם נרשמו ארוחות. */
export function periodIntake(meals, target, kind, date, now) {
  const p = periodOf(kind, date), inside = meals.filter((m) => m.date >= p.from && m.date <= p.to), sum = sumMeals(inside);
  const logged = new Set(inside.map((m) => m.date)).size, end = p.to < now ? p.to : now;
  return { ...p, sum, logged, elapsed: Math.max(0, diffDays(end, p.from) + 1),
    average: logged ? { kcal: sum.kcal / logged, protein: sum.protein / logged } : null,
    target: target && { kcal: target.kcal * p.days, protein: (target.protein ?? 0) * p.days } };
}

/** סטים של אימון קודם באותו תרגיל, לפני date. */
export function previousSession(sets, date) {
  let last = '';
  for (const s of sets) if (s.date < date && s.date > last) last = s.date;
  return last ? { date: last, sets: sets.filter((s) => s.date === last) } : null;
}

/** שיא: משקל גבוה מכל מה שהורם בעבר באותו מספר חזרות או יותר. */
export function isRecord(set, sets) {
  if (!set.weight || !set.reps) return false;
  const earlier = sets.filter((s) => s.id !== set.id && s.reps > 0 &&
    (s.date < set.date || (s.date === set.date && (s.order ?? 0) < (set.order ?? 0))));
  return earlier.length > 0 && !earlier.some((s) => s.reps >= set.reps && s.weight >= set.weight);
}

export function bestByDay(sets, metric = 'weight') {
  const best = new Map();
  for (const s of sets) if (s[metric] > (best.get(s.date) ?? 0)) best.set(s.date, s[metric]);
  return [...best].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, value]) => ({ date, value }));
}

export function workoutsPerWeek(dates, endDate, weeks) {
  const uniq = new Set(dates);
  const counts = new Map();
  for (const d of uniq) { const k = weekStart(d); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const last = weekStart(endDate);
  return Array.from({ length: weeks }, (_, i) => {
    const date = addDays(last, -7 * (weeks - 1 - i));
    return { date, value: counts.get(date) ?? 0 };
  });
}
