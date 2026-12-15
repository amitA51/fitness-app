// Shared pure constants & helpers for the camera form-check UI.
// Kept in a dedicated `.ts` module so React component files only export components
// (clean Vite Fast Refresh & zero react-doctor/only-export-components errors).
import { RULE, type RuleId } from '../../services/formCheck/rules';

export const INK = 'var(--color-ink-on-dark)';
export const STAGE_BG = 'var(--fs-rubber)';

/** The brand accent as a concrete colour (canvas can't read CSS variables). */
export function accentColor(): string {
  if (typeof document === 'undefined') return '#ffffff';
  const v = getComputedStyle(document.documentElement).getPropertyValue('--fs-accent').trim();
  return v || '#ffffff';
}

/** "ברכיים החוצה" for a fault, "3" for a clean rep. */
export function cueText(fault: RuleId | undefined, n: number): { text: string; bad: boolean } {
  return fault ? { text: RULE[fault].cue, bad: true } : { text: String(n), bad: false };
}

export const VIEW_LABEL: Record<'side' | 'front' | 'any', string> = {
  side: 'מצלמים מהצד',
  front: 'מצלמים מלפנים',
  any: 'מהצד או מלפנים',
};

/** Catalog names are "עברית | English": return the Hebrew half. */
export function hebrewOf(name: string): string {
  const idx = name.indexOf('|');
  return (idx >= 0 ? name.slice(0, idx) : name).trim() || name;
}
