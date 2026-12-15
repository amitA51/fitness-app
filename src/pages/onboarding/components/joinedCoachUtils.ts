/** A name that starts with a Hebrew letter takes the prefix ל directly. */
const STARTS_HEBREW = /^[\u0590-\u05FF]/;

/**
 * The words before the coach's name: "מחוברים ל" for a Hebrew name, "מחוברים
 * ל־" (with a maqaf) before a Latin one, and the whole line "מחוברים למאמן"
 * when the name is not known.
 */
export function joinedLinePrefix(name: string | null): string {
  if (!name) return 'מחוברים למאמן';
  return STARTS_HEBREW.test(name) ? 'מחוברים ל' : 'מחוברים ל־';
}
