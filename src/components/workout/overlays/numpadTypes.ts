// Types, static keypad layouts, and smart preset helpers for NumpadOverlay.

export interface NumpadOverlayProps {
  isOpen: boolean;
  target: 'weight' | 'reps' | null;
  value: string;
  onInput: (digit: string) => void;
  onSetValue: (value: string) => void;
  onDelete: () => void;
  onSubmit: () => void;
  /** Clear the whole value in one tap (calculator "C"). */
  onClear?: () => void;
  /** Submit weight and re-target the numpad to reps without closing. */
  onSubmitAdvance?: () => void;
  onClose: () => void;
  /** Previous value for this set (ghost value) */
  previousValue?: number;
  /** Recent values used for this exercise */
  recentValues?: number[];
  /** Exercise name for context */
  exerciseName?: string;
  /** Last workout's value for comparison */
  lastWorkoutValue?: number;
  /** Live value of the active set when opened (seeds stepper mode when value === '') */
  currentValue?: number;
  /** Catalogue equipment key for barbell plate-pill detection */
  equipment?: string;
  /** Barbell weight in kg (defaults to 20 kg) */
  barWeight?: number;
  /** Opens PlateCalculatorOverlay in 1 tap from the inline barbell plate pill */
  onOpenPlateCalc?: () => void;
}

export interface KeypadCell {
  id: string;
  value: number | string | null;
}

export interface KeypadRow {
  id: string;
  cells: readonly KeypadCell[];
}

export interface DigitSlot {
  slotId: string;
  char: string;
  delaySec: number;
}

/** Stable default array so memoized NumpadOverlay does not break memoization. */
export const EMPTY_RECENT_VALUES: number[] = [];

export const WEIGHT_PRESETS = [20, 40, 60, 80, 100, 120] as const;
export const REPS_PRESETS = [6, 8, 10, 12, 15, 20] as const;
export const WEIGHT_INCREMENTS = [1.25, 2.5, 5, 10] as const;
export const REPS_INCREMENTS = [1, 2, 3, 5] as const;

export const NUMPAD_WEIGHT_ROWS: readonly KeypadRow[] = [
  {
    id: 'row-top',
    cells: [
      { id: 'key-1', value: 1 },
      { id: 'key-2', value: 2 },
      { id: 'key-3', value: 3 },
    ],
  },
  {
    id: 'row-mid',
    cells: [
      { id: 'key-4', value: 4 },
      { id: 'key-5', value: 5 },
      { id: 'key-6', value: 6 },
    ],
  },
  {
    id: 'row-low',
    cells: [
      { id: 'key-7', value: 7 },
      { id: 'key-8', value: 8 },
      { id: 'key-9', value: 9 },
    ],
  },
  {
    id: 'row-bottom-weight',
    cells: [
      { id: 'key-dot', value: '.' },
      { id: 'key-0', value: 0 },
      { id: 'key-del', value: '⌫' },
    ],
  },
];

export const NUMPAD_REPS_ROWS: readonly KeypadRow[] = [
  NUMPAD_WEIGHT_ROWS[0]!,
  NUMPAD_WEIGHT_ROWS[1]!,
  NUMPAD_WEIGHT_ROWS[2]!,
  {
    id: 'row-bottom-reps',
    cells: [
      { id: 'key-spacer', value: null },
      { id: 'key-0', value: 0 },
      { id: 'key-del', value: '⌫' },
    ],
  },
];

/** Converts a numeric string into uniquely keyed digit slots without index keys in JSX. */
export function toDigitSlots(displayValue: string): DigitSlot[] {
  const seen = new Map<string, number>();
  const slots: DigitSlot[] = [];
  for (let i = 0; i < displayValue.length; i += 1) {
    const char = displayValue[i] ?? '';
    const occurrence = (seen.get(char) ?? 0) + 1;
    seen.set(char, occurrence);
    slots.push({
      slotId: `${char}#${occurrence}`,
      char,
      delaySec: i * 0.02,
    });
  }
  return slots;
}

/** Smart presets: exercise history or nearby steps around active/previous load. */
export function computeSmartPresets(
  target: 'weight' | 'reps' | null,
  recentValues: readonly number[],
  baseCurrentValue: number,
  previousValue: number | undefined,
  lastWorkoutValue: number | undefined
): number[] {
  const defaults = target === 'weight' ? WEIGHT_PRESETS : REPS_PRESETS;
  if (target === 'weight') {
    const anchor = baseCurrentValue || previousValue || lastWorkoutValue || 0;
    const aroundAnchor =
      anchor > 0
        ? [-5, -2.5, 0, 2.5, 5, 10]
            .map((delta) => Math.round((anchor + delta) * 100) / 100)
            .filter((w) => w > 0)
        : [];
    const pool =
      recentValues.length > 0
        ? [...recentValues, ...aroundAnchor, ...defaults]
        : aroundAnchor.length > 0
          ? [...aroundAnchor, ...defaults]
          : [...defaults];
    return [...new Set(pool.filter((v) => Number.isFinite(v) && v > 0))]
      .slice(0, 6)
      .sort((a, b) => a - b);
  }
  return [...new Set([...recentValues, ...defaults].filter((v) => Number.isFinite(v) && v > 0))]
    .slice(0, 6)
    .sort((a, b) => a - b);
}

export interface NumpadKeyboardCallbacks {
  target: 'weight' | 'reps' | null;
  canClear: boolean;
  showAdvance: boolean;
  isConfirmDisabled: boolean;
  onDigitInput: (digit: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onStepAdjust: (delta: number) => void;
  onConfirmAndAdvance: () => void;
  onConfirmValue: () => void;
}

export function dispatchNumpadKeyboardEvent(
  e: KeyboardEvent,
  callbacks: NumpadKeyboardCallbacks
): void {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key >= '0' && e.key <= '9') {
    e.preventDefault();
    callbacks.onDigitInput(e.key);
  } else if ((e.key === '.' || e.key === ',') && callbacks.target === 'weight') {
    e.preventDefault();
    callbacks.onDigitInput('.');
  } else if (e.key === 'Backspace') {
    e.preventDefault();
    callbacks.onBackspace();
  } else if (
    (e.key === 'Delete' || e.code === 'KeyC' || e.key.toLowerCase() === 'c') &&
    callbacks.canClear
  ) {
    e.preventDefault();
    callbacks.onClear();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    callbacks.onStepAdjust(callbacks.target === 'weight' ? 2.5 : 1);
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    callbacks.onStepAdjust(callbacks.target === 'weight' ? -2.5 : -1);
  } else if (
    e.key === 'Tab' &&
    !e.shiftKey &&
    callbacks.showAdvance &&
    !callbacks.isConfirmDisabled
  ) {
    e.preventDefault();
    callbacks.onConfirmAndAdvance();
  } else if (e.key === 'Enter' && !callbacks.isConfirmDisabled) {
    e.preventDefault();
    callbacks.onConfirmValue();
  }
}
