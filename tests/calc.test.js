import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyTarget, goalTooLow, isRecord, movingAverage, periodIntake, previousSession, weekAverage, workoutsPerWeek } from '../js/calc.js';
import { parseEstimate } from '../js/gemini.js';

const w = [{ date: '2026-01-01', value: 80 }, { date: '2026-01-07', value: 78 }, { date: '2026-01-08', value: 76 }];
test('ממוצע שבועי כולל 7 ימים בלבד', () => {
  assert.equal(weekAverage(w, '2026-01-07'), 79);
  assert.equal(weekAverage(w, '2026-01-08'), 77);
  assert.equal(weekAverage(w, '2025-01-01'), null);
  assert.deepEqual(movingAverage(w).map((x) => x.value), [80, 79, 77]);
});
test('יעד קלוריות לפי Mifflin-St Jeor', () => {
  const p = { sex: 'm', birthYear: 1986, height: 180, activity: 1.375, pace: 0.5 };
  const t = dailyTarget(p, 80, 2026); // BMR 1730, הוצאה 2379, פחות 550
  assert.equal(t.kcal, 1830); assert.equal(t.tdee, 2380); assert.equal(t.protein, 128);
  assert.equal(dailyTarget({ ...p, height: undefined }, 80), null);
  assert.equal(dailyTarget({ ...p, kcalOverride: 2000 }, 80).kcal, 2000);
  const low = dailyTarget({ sex: 'f', birthYear: 1970, height: 155, activity: 1.2, pace: 0.75 }, 52, 2026);
  assert.equal(low.kcal, 1200); assert.equal(low.floored, true);
});
test('משקל יעד נמוך מדי נחסם', () => { assert.equal(goalTooLow(50, 175), true); assert.equal(goalTooLow(68, 175), false); });
test('שיא ואימון קודם', () => {
  const s = [{ id: 1, date: '2026-01-01', weight: 40, reps: 12, order: 1 }, { id: 2, date: '2026-01-03', weight: 42.5, reps: 10, order: 2 }, { id: 3, date: '2026-01-05', weight: 42.5, reps: 10, order: 3 }];
  assert.deepEqual(s.map((x) => isRecord(x, s)), [false, true, false]);
  assert.equal(previousSession(s, '2026-01-05').date, '2026-01-03');
  assert.equal(previousSession(s, '2026-01-01'), null);
});
test('ימי אימון בשבוע נספרים פעם אחת ליום', () => {
  assert.deepEqual(workoutsPerWeek(['2026-12-20', '2026-12-20', '2026-12-22', '2026-12-19'], '2026-12-25', 2).map((x) => x.value), [1, 2]);
});
test('מונה תקופתי: שבוע מלא, וממוצע רק על ימים רשומים', () => {
  const meals = [{ date: '2026-12-19', kcal: 999 }, { date: '2026-12-20', kcal: 1500, protein: 100, fiber: 10 }, { date: '2026-12-22', kcal: 1000, protein: 50 }, { date: '2026-12-22', kcal: 700, fiber: 5 }];
  const r = periodIntake(meals, { kcal: 1800, protein: 120 }, 'week', '2026-12-23', '2026-12-23');
  assert.deepEqual([r.from, r.to, r.sum.kcal, r.sum.fiber, r.target.kcal, r.target.protein], ['2026-12-20', '2026-12-26', 3200, 15, 12600, 840]);
  assert.deepEqual([r.logged, r.elapsed, r.average.kcal], [2, 4, 1600]);
  const feb = periodIntake(meals, null, 'month', '2028-02-10', '2028-03-05');
  assert.deepEqual([feb.to, feb.days, feb.elapsed, feb.average, feb.target], ['2028-02-29', 29, 29, null, null]);
});
test('תשובת הערכה לא תקינה נדחית', () => {
  assert.throws(() => parseEstimate('{')); assert.throws(() => parseEstimate('{"items":[]}'));
  assert.equal(parseEstimate('{"name":"x","items":[{"name":"a","grams":100,"kcal":-5}],"comment":""}').items[0].kcal, 0);
});
