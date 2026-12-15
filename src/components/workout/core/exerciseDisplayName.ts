// exerciseDisplayName — splits catalog bilingual pipe strings ("סקוואט | Back Squat")
// into a clean Hebrew primary display title and an optional English secondary subtitle
// so headers, exercise rails, bottom bars, and summaries never show raw pipes or awkward
// mixed-direction truncation.

export interface SplitExerciseName {
  primary: string;
  secondary: string | null;
}

export function splitExerciseName(raw: string | undefined | null): SplitExerciseName {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { primary: 'תרגיל ללא שם', secondary: null };
  }
  if (!trimmed.includes('|')) {
    return { primary: trimmed, secondary: null };
  }
  const parts = trimmed
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length >= 2) {
    return {
      primary: parts[0] ?? trimmed,
      secondary: parts.slice(1).join(' · '),
    };
  }
  return { primary: parts[0] ?? trimmed, secondary: null };
}
