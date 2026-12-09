// useWeightTypoGuard — "800 instead of 80?". When the weight in the current set
// would be a far stronger set than anything the trainee did last time, show a
// gentle toast with a one-tap way back. Never blocks: a genuine record attempt
// just ignores it.
//
// Rule adapted from IronM (github.com/thetahealth/ironm, Apache-2.0, web/app.js
// live weight guard: e1RM above the previous best × 1.1). We compare the
// weight alone with last time's heaviest working set: the reps in the current
// set are often the plan's, not what will be lifted, and would make an
// unchanged weight look "10% stronger".
import { useEffect, useRef } from 'react';
import { showToast } from '../../../components/ui/GlobalToast';
import type { WorkoutSet } from '../../../types';

/** New weight above this multiple of last time's heaviest working set → ask… */
export const TYPO_WEIGHT_RATIO = 1.1;
/** …and at least this many kg heavier (10 → 12 kg dumbbells is +20% but normal). */
export const TYPO_MIN_JUMP_KG = 5;

/** Heaviest completed working set last session (0 if none). */
export function heaviestWorkingWeight(sets: readonly WorkoutSet[] | undefined): number {
  let best = 0;
  for (const s of sets ?? []) {
    if (s.isWarmup || !(s.weight > 0) || !(s.reps > 0)) continue;
    best = Math.max(best, s.weight);
  }
  return best;
}

/** Whether a typed weight looks like a typo next to last time's heaviest set. */
export function looksLikeTypo(weight: number, previousTop: number): boolean {
  if (!(weight > 0) || !(previousTop > 0)) return false;
  return weight > previousTop * TYPO_WEIGHT_RATIO && weight - previousTop >= TYPO_MIN_JUMP_KG;
}

export function useWeightTypoGuard({
  setId,
  weight,
  previousSets,
  onRevert,
}: {
  setId: string;
  weight: number;
  previousSets: readonly WorkoutSet[] | undefined;
  /** Put `weight` back into the set with this id (not whichever set is current then). */
  onRevert: (setId: string, weight: number) => void;
}): void {
  const last = useRef<{ setId: string; weight: number } | null>(null);
  const warned = useRef<Set<string>>(new Set());

  useEffect(() => {
    const prev = last.current;
    last.current = { setId, weight };
    // Only react to a change of weight within the same set.
    if (!prev || prev.setId !== setId || prev.weight === weight) return;
    const top = heaviestWorkingWeight(previousSets);
    if (!looksLikeTypo(weight, top)) return;
    const key = `${setId}:${weight}`;
    if (warned.current.has(key)) return;
    warned.current.add(key);
    const back = prev.weight;
    const pct = Math.round((weight / top - 1) * 100);
    showToast(`${weight} ק״ג — ${pct}% יותר מהסט הכבד בפעם הקודמת`, {
      variant: 'info',
      duration: 6000,
      description: 'שיא חדש, או טעות הקלדה?',
      action:
        back > 0 ? { label: `לחזור ל־${back}`, onClick: () => onRevert(setId, back) } : undefined,
    });
  }, [setId, weight, previousSets, onRevert]);
}
