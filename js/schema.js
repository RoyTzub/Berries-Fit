// מבנה הנתונים. אותו מבנה משמש את האחסון בטלפון ואת הגיליון בגוגל.
// n = מספר, d = תאריך, t = טקסט. עמודות _ הן לקריאה בלבד בגיליון.
export const TYPES = {
  weight: { tab: 'משקל', cols: [['date', 'תאריך', 'd'], ['value', 'משקל (ק"ג)', 'n'], ['time', 'שעה', 't'], ['note', 'הערה', 't']], need: ['date', 'value'] },
  set: { tab: 'אימונים', cols: [['date', 'תאריך', 'd'], ['_name', 'תרגיל', 't'], ['weight', 'משקל (ק"ג)', 'n'], ['reps', 'חזרות', 'n'], ['distance', 'מרחק (ק"מ)', 'n'], ['seconds', 'זמן (שניות)', 'n'], ['note', 'הערה', 't'], ['order', 'סדר', 'n'], ['exerciseId', 'מזהה תרגיל', 't']], need: ['date', 'exerciseId'] },
  meal: { tab: 'ארוחות', cols: [['date', 'תאריך', 'd'], ['time', 'שעה', 't'], ['name', 'ארוחה', 't'], ['kcal', 'קלוריות', 'n'], ['protein', 'חלבון (ג)', 'n'], ['carbs', 'פחמימות (ג)', 'n'], ['fat', 'שומן (ג)', 'n'], ['fiber', 'סיבים (ג)', 'n'], ['note', 'פירוט', 't']], need: ['date', 'name'] },
  measure: { tab: 'מדידות', cols: [['date', 'תאריך', 'd'], ['kind', 'מדידה', 't'], ['value', 'ערך', 'n'], ['unit', 'יחידה', 't'], ['time', 'שעה', 't'], ['note', 'הערה', 't']], need: ['date', 'kind', 'value'] },
  exercise: { tab: 'תרגילים', cols: [['name', 'תרגיל', 't'], ['category', 'קבוצת שריר', 't'], ['cardio', 'אירובי', 'n'], ['note', 'הערה', 't']], need: ['name'] },
  setting: { tab: 'הגדרות', cols: [['value', 'ערך', 't']], need: [] },
};
export const META = [['id', 'מזהה (לא לשנות)'], ['updatedAt', 'עודכן'], ['deleted', 'נמחק']];
export const CATEGORIES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Abs', 'Cardio'];
export const CATEGORY_HE = { Chest: 'חזה', Back: 'גב', Shoulders: 'כתפיים', Biceps: 'יד קדמית', Triceps: 'יד אחורית', Legs: 'רגליים', Abs: 'בטן', Cardio: 'אירובי' };
