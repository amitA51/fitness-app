// ============================================================================
// COACH PLATFORM — QuickReplyBar constants, storage & triage derivation
// ============================================================================

import type { ClientAnalytics, RosterStanding } from '../../services/coach/coachAnalytics';

export type QuickReplyCategory = 'missed' | 'fatigue' | 'encouragement' | 'program_end' | 'custom';

export const QUICK_REPLY_STORAGE_KEY = 'coach:quick-replies';

/** Cap stored custom phrases so the strip stays scannable and storage bounded. */
export const MAX_CUSTOM_REPLIES = 12;

export const QUICK_REPLY_CATEGORIES: readonly {
  id: QuickReplyCategory;
  label: string;
}[] = [
  { id: 'missed', label: 'פספוס אימון' },
  { id: 'fatigue', label: 'עייפות והתאוששות' },
  { id: 'encouragement', label: 'עידוד ושיאים' },
  { id: 'program_end', label: 'סיום תוכנית' },
  { id: 'custom', label: 'אישיים' },
];

export const BUILTIN_TEMPLATES: Record<Exclude<QuickReplyCategory, 'custom'>, readonly string[]> = {
  missed: [
    'שמנו לב שפספסתם אימון השבוע — הכול בסדר?',
    'איך אפשר לעזור לכם לחזור לשגרה השבוע?',
    'אפשר להשלים את האימון ביום אחר השבוע — נתאם יחד?',
  ],
  fatigue: [
    'איך האנרגיה וההתאוששות השבוע?',
    'שווה להוריד מעט עומס באימון הקרוב ולהתמקד בטכניקה',
    'תזכרו לשתות מספיק מים ולישון טוב לפני האימון הבא',
  ],
  encouragement: [
    'כל הכבוד על ההתמדה!',
    'אימון חזק מאוד — התקדמות מעולה!',
    'איך הרגשתם באימון?',
    'נתראה באימון הבא',
  ],
  program_end: [
    'התוכנית הנוכחית לקראת סיום — בואו נתכנן את הבלוק הבא',
    'איך הרגשתם עם התוכנית עד עכשיו? מה תרצו לשנות בהמשך?',
  ],
};

export const ALL_BUILTIN_PHRASES: ReadonlySet<string> = new Set(
  Object.values(BUILTIN_TEMPLATES).flat()
);

/** Read the coach's saved custom quick-replies (best-effort; [] on any failure). */
export function loadCustomQuickReplies(): string[] {
  try {
    const raw = localStorage.getItem(QUICK_REPLY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function saveCustomQuickReplies(replies: string[]): void {
  try {
    localStorage.setItem(QUICK_REPLY_STORAGE_KEY, JSON.stringify(replies));
  } catch {
    // Storage unavailable (private mode / quota) — keep in-memory state only.
  }
}

/**
 * Pick the most relevant quick-reply category from a client's roster standing
 * and analytics so triage navigation from CoachHome/CoachClients opens straight
 * on the matching coaching templates. Pure.
 */
export function deriveTriageCategory(
  standing?: RosterStanding,
  analytics?: ClientAnalytics
): QuickReplyCategory {
  if (standing?.reason?.includes('התוכנית נגמרת')) return 'program_end';
  if (standing?.lowReadiness || standing?.highFatigue || analytics?.highFatigue) return 'fatigue';
  if (standing && standing.bucket !== 'on_track') return 'missed';
  return 'encouragement';
}
