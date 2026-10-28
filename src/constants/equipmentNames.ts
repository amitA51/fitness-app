// ============================================================================
// Equipment names — English catalog keys → Hebrew labels.
// ----------------------------------------------------------------------------
// The built-in exercise catalog tags each exercise with an English equipment
// key (barbell / dumbbell / cable / machine / bodyweight / plate). The app is
// Hebrew-first, so every user-facing surface resolves the key to a Hebrew label
// through here — the single source of truth (mirrors constants/muscleNames).
// ============================================================================

/**
 * Canonical equipment keys used by the exercise catalog, in display order.
 *
 * Order is the filter's chip order, so the gear most gyms have comes first and
 * the specialty gear (sled, ropes, sandbag) last. The catalog test fails both a
 * key no exercise uses and an exercise whose key is missing here, so adding a
 * value means adding at least one exercise that uses it.
 */
export const EQUIPMENT_KEYS = [
  'barbell',
  'dumbbell',
  'cable',
  'machine',
  'smith',
  'bodyweight',
  'kettlebell',
  'band',
  'ez_bar',
  'trap_bar',
  'landmine',
  'suspension',
  'plate',
  'ball',
  'sled',
  'battle_rope',
  'sandbag',
] as const;

export type EquipmentKey = (typeof EQUIPMENT_KEYS)[number];

// Natural Israeli-gym Hebrew terms (not literal translations): a barbell is a
// "מוט", a dumbbell a "משקולת יד", a cable station a "כבל", etc.
const EQUIPMENT_LABELS_HE: Record<string, string> = {
  barbell: 'מוט',
  dumbbell: 'משקולת יד',
  cable: 'כבל',
  machine: 'מכונה',
  smith: 'מכונת סמית׳',
  bodyweight: 'משקל גוף',
  kettlebell: 'קטלבל',
  band: 'גומייה',
  ez_bar: 'מוט EZ',
  trap_bar: 'מוט משושה',
  landmine: 'לנדמיין',
  suspension: 'רצועות TRX',
  plate: 'פלטה',
  ball: 'כדור כוח',
  sled: 'מזחלת',
  battle_rope: 'חבלים',
  sandbag: 'שק חול',
};

/**
 * Hebrew label for an equipment key. Unknown but non-empty values pass through
 * unchanged (so user-authored equipment still shows); empty / nullish values
 * return '' so callers can simply skip rendering when there is nothing to show.
 */
export const translateEquipment = (key?: string | null): string => {
  if (!key) return '';
  return EQUIPMENT_LABELS_HE[key.toLowerCase()] ?? key;
};
