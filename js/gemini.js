import { GEMINI_MODEL } from './config.js';

const num = { type: 'NUMBER' };
const SCHEMA = {
  type: 'OBJECT', required: ['name', 'items', 'comment'],
  properties: {
    name: { type: 'STRING', description: 'שם קצר לארוחה בעברית' },
    items: { type: 'ARRAY', items: { type: 'OBJECT', required: ['name', 'grams', 'kcal', 'protein', 'carbs', 'fat', 'fiber'],
      properties: { name: { type: 'STRING' }, grams: num, kcal: num, protein: num, carbs: num, fat: num, fiber: num } } },
    comment: { type: 'STRING', description: 'במשפט אחד: מה הכי לא ודאי בהערכה' },
  },
};
const PROMPT = `הערך את הערכים התזונתיים של הארוחה.
פרט כל רכיב בנפרד: שם בעברית, משקל משוער בגרמים, קלוריות, חלבון, שומן, פחמימות וסיבים תזונתיים לכמות שבתמונה.
היעזר בגודל הצלחת והסכו"ם כדי להעריך כמויות. כלול שמן, רטבים ומשקאות שסביר שיש.
אם אין אוכל, החזר items ריק.`;

export async function shrink(file, max = 1024) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('לא הצלחתי לפתוח את התמונה'); });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('לא הצלחתי לעבד את התמונה'))), 'image/jpeg', 0.82));
}

const base64 = (blob) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(blob);
});

export async function estimateMeal({ key, photo, text }) {
  const parts = [{ text: PROMPT + (text ? `\nתיאור מהמשתמש: ${text}` : '') }];
  if (photo) parts.unshift({ inline_data: { mime_type: 'image/jpeg', data: await base64(photo) } });
  let res;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA } }),
      signal: AbortSignal.timeout(90e3),
    });
  } catch (e) { throw new Error(e.name === 'TimeoutError' ? 'ההערכה לקחה יותר מדי זמן. אפשר לנסות שוב' : 'אין חיבור לאינטרנט. אפשר להזין ידנית'); }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(res.status === 429 ? 'נגמרה המכסה החינמית לעכשיו. אפשר לנסות מאוחר יותר או להזין ידנית'
      : [400, 401, 403].includes(res.status) ? `Gemini דחה את הבקשה. כדאי לבדוק את המפתח בפרופיל. ${body?.error?.message ?? ''}`
      : `שירות ההערכה לא זמין כרגע (${res.status}). אפשר להזין ידנית`);
  }
  const out = (body?.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
  return parseEstimate(out);
}

export function parseEstimate(text) {
  let r;
  try { r = JSON.parse(text); } catch { throw new Error('ההערכה חזרה לא תקינה. אפשר לנסות שוב'); }
  const pos = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const items = (Array.isArray(r?.items) ? r.items : []).map((i) => ({
    name: String(i.name ?? ''), grams: pos(i.grams), kcal: pos(i.kcal), protein: pos(i.protein), carbs: pos(i.carbs), fat: pos(i.fat), fiber: pos(i.fiber) }));
  if (!items.length) throw new Error('לא זיהיתי אוכל בתמונה. אפשר לנסות תמונה אחרת או להוסיף תיאור');
  return { name: String(r.name || 'ארוחה'), items, comment: String(r.comment ?? '') };
}

/** בודק שהמפתח מתקבל, בלי לשלוח מידע ובלי לנצל מכסה של הערכות. */
export async function checkKey(key) {
  let res;
  try { res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(20e3) }); }
  catch { throw new Error('אין חיבור לאינטרנט, אי אפשר לבדוק את המפתח כרגע'); }
  if (!res.ok) throw new Error([400, 401, 403].includes(res.status) ? 'גוגל לא קיבלה את המפתח. כדאי להעתיק אותו שוב' : `הבדיקה נכשלה (${res.status}). אפשר לנסות שוב`);
}
