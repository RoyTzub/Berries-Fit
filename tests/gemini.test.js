import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateMeal } from '../js/gemini.js';

const good = JSON.stringify({ name: 'אורז', items: [{ name: 'אורז', grams: '180', kcal: '1,234', protein: '5', carbs: '51 ג', fat: '1', fiber: '' }], comment: '' });
const answer = (text, finishReason = 'STOP') => ({ status: 200, json: { candidates: [{ finishReason, content: { parts: [{ text: 'מחשבה', thought: true }, { text }] } }] } });
function gemini(...replies) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url.match(/models\/(.+):/)[1]);
    const r = replies.shift();
    if (r instanceof Error) throw r;
    return { ok: r.status === 200, status: r.status, json: async () => r.json ?? {} };
  };
  return calls;
}
const run = () => estimateMeal({ key: 'k', text: 'אורז' });

test('מספרים כטקסט נקראים, ותשובה תקינה לא גוררת ניסיון שני', async () => {
  const calls = gemini(answer(good));
  assert.deepEqual((await run()).items[0], { name: 'אורז', grams: 180, kcal: 1234, protein: 5, carbs: 51, fat: 1, fiber: 0 });
  assert.equal(calls.length, 1);
});
for (const [name, bad] of [['קטועה', answer('{"items":[{"kcal":2000000', 'MAX_TOKENS')], ['פגומה', answer('{"items":[')], ['עומס', { status: 503 }], ['מכסה', { status: 429 }], ['איטית', Object.assign(new Error(), { name: 'TimeoutError' })]]) {
  test(`תשובה ${name}: עוברים למודל הבא`, async () => {
    const calls = gemini(bad, answer(good));
    assert.equal((await run()).items[0].kcal, 1234);
    assert.deepEqual(calls, ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
  });
}
test('מפתח שגוי, ניתוק ותמונה בלי אוכל לא גוררים ניסיון שני', async () => {
  for (const [r, re] of [[{ status: 400 }, /המפתח/], [new TypeError('x'), /אין חיבור/], [answer('{"items":[]}'), /לא זיהיתי/]]) {
    const calls = gemini(r); await assert.rejects(run(), re); assert.equal(calls.length, 1);
  }
});
test('כשכל המודלים נכשלים ההודעה מפרטת מה קרה בכל אחד', async () => {
  const calls = gemini({ status: 503 }, answer('x', 'MAX_TOKENS'), { status: 429 });
  await assert.rejects(run(), /מכסה.*3\.5-flash-lite: 503, .*3\.1-flash-lite: MAX_TOKENS, .*3\.8-flash: 429/);
  assert.equal(calls.length, 3);
});
