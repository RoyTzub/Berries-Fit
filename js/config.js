// מזהה הלקוח של גוגל אינו סוד. הוראות להפקתו נמצאות ב-README.
export const GOOGLE_CLIENT_ID = '';
// לפי הסדר: שני מודלים מהירים, ובסוף המודל הגדול. במסלול החינמי הגדול איטי
// (כ-20 עד 35 שניות), לעיתים עמוס, ומוגבל לכ-20 בקשות ביום. לכל מודל מכסה נפרדת.
export const GEMINI_MODELS = [
  { id: 'gemini-3.5-flash-lite', ms: 20e3 },
  { id: 'gemini-3.1-flash-lite', ms: 20e3 },
  { id: 'gemini-3.8-flash', ms: 45e3 },
];
