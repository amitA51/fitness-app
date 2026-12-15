// Shared types and constants for AlternativesSheet and its sub-components.

import { AIError } from '../../../../services/ai/core';
import {
  type PainJoint,
  SWAP_REASON_LABELS,
  type SwapReason,
} from '../../../../services/ai/exerciseSwapper';
import type { PersonalExercise, RpeTag } from '../../../../types';

export interface AlternativesSheetProps {
  isOpen: boolean;
  alternatives: string[];
  exerciseName: string;
  /** Optional catalog metadata for sharper swap targeting (auto-resolved if omitted). */
  exerciseId?: string;
  muscleGroup?: string;
  targetMuscle?: string;
  primaryMuscle?: string;
  equipment?: string;
  rpeTag?: RpeTag | null;
  /** Swap to a preset substitution (name only — keeps the original targeting). */
  onSelect?: (altName: string) => void;
  /** Swap to ANY library exercise (built-in or custom); carries its muscles. */
  onSelectFromLibrary?: (exercise: PersonalExercise) => void;
  onClose: () => void;
}

export const SWAP_REASONS: readonly { id: SwapReason; label: string }[] = [
  { id: 'machine_busy', label: SWAP_REASON_LABELS.machine_busy },
  { id: 'joint_pain', label: SWAP_REASON_LABELS.joint_pain },
  { id: 'no_equipment', label: SWAP_REASON_LABELS.no_equipment },
  { id: 'lighter_load', label: SWAP_REASON_LABELS.lighter_load },
];

export const PAIN_JOINTS: readonly PainJoint[] = [
  'shoulder',
  'elbow',
  'wrist',
  'lower_back',
  'knee',
  'hip',
];

export function isAbortLikeError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if ((err as { name?: string }).name === 'AbortError') return true;
  return err instanceof AIError && err.code === 'cancelled';
}
