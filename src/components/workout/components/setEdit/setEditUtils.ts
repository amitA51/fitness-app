import type React from 'react';
import type { WorkoutSet } from '../../../../types';

export function getSetKey(set: WorkoutSet, index: number): string {
  if (set.completedAt) return `set-${set.completedAt}`;
  return `set-pending-${index}-${set.weight ?? 0}-${set.reps ?? 0}`;
}

export function countFollowingPendingSets(
  sets: readonly WorkoutSet[],
  editingSetIndex: number | null
): number {
  if (editingSetIndex === null) return 0;
  let count = 0;
  for (let i = editingSetIndex + 1; i < sets.length; i += 1) {
    if (!sets[i]?.completedAt) count += 1;
  }
  return count;
}

export function parseWeightValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return 0;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : null;
}

export function parseRepsValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return 0;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : null;
}

const STEPPER_BASE_STYLE: React.CSSProperties = {
  width: 44,
  height: 44,
  minWidth: 44,
  minHeight: 44,
  borderRadius: 12,
  cursor: 'pointer',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 18,
};

export const STEPPER_ACCENT_STYLE: React.CSSProperties = {
  ...STEPPER_BASE_STYLE,
  background: 'var(--fs-panel)',
  border: '2px solid var(--fs-panel)',
  color: 'var(--color-ink-on-dark)',
};

export const STEPPER_NEUTRAL_STYLE: React.CSSProperties = {
  ...STEPPER_BASE_STYLE,
  background: 'var(--fs-surface)',
  border: '2px solid var(--fs-edge)',
  color: 'var(--fs-heading)',
};

export const EDIT_INPUT_STYLE: React.CSSProperties = {
  flex: 1,
  height: 44,
  minWidth: 0,
  background: 'var(--fs-surface)',
  border: '2px solid var(--fs-edge)',
  borderRadius: 12,
  textAlign: 'center',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 18,
  color: 'var(--fs-heading)',
};

export const EDIT_LABEL_STYLE: React.CSSProperties = {
  display: 'block',
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  letterSpacing: '-0.01em',
  color: 'var(--color-ink-on-accent)',
  marginBottom: 6,
  fontWeight: 700,
};

export const CANCEL_BTN_STYLE: React.CSSProperties = {
  flex: 1,
  minHeight: 44,
  background: 'var(--fs-surface)',
  border: '2px solid var(--fs-edge)',
  color: 'var(--fs-heading)',
  fontFamily: 'var(--font-body)',
};

export const SAVE_BTN_STYLE: React.CSSProperties = {
  flex: 1,
  minHeight: 44,
  background: 'var(--fs-panel)',
  border: '2px solid var(--fs-panel)',
  color: 'var(--color-ink-on-dark)',
  fontFamily: 'var(--font-body)',
};

export const EDIT_ICON_TILE_STYLE: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 8,
  background: 'var(--fs-surface-2)',
  color: 'var(--fs-muted)',
};

export const UNIT_SUFFIX_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 500,
  color: 'var(--fs-muted)',
  marginInline: 3,
};

/**
 * Preserves the Fresh Steel / Obsidian row border contract pinned by
 * fsPrimaryEdgePanelConversion.test.tsx:
 *   pending   -> --fs-surface + 2px --fs-edge
 *   completed -> --color-check
 *   editing   -> --fs-accent  + 2px --fs-primary
 */
export function getRowContainerStyle(
  state: 'editing' | 'completed' | 'pending'
): React.CSSProperties {
  if (state === 'editing') {
    return {
      background: 'var(--fs-accent)',
      border: '2px solid var(--fs-primary)',
      borderRadius: 12,
      padding: 16,
    };
  }
  if (state === 'completed') {
    return {
      background: 'color-mix(in srgb, var(--color-check) 8%, transparent)',
      border: '2px solid var(--color-check)',
      borderRadius: 12,
      padding: 16,
    };
  }
  return {
    background: 'var(--fs-surface)',
    border: '2px solid var(--fs-edge)',
    borderRadius: 12,
    padding: 16,
  };
}
