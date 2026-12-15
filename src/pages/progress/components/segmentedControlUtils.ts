export interface SegmentOption<T extends string> {
  key: T;
  label: string;
}

/**
 * Where a horizontal arrow key should move a roving-tabindex tablist, resolved by
 * VISUAL direction: in RTL, ArrowLeft advances and ArrowRight goes back. Wraps at
 * both ends.
 *
 * Returns `null` when the key is not a horizontal arrow (or the list is empty) —
 * the caller must then leave the event alone rather than preventDefault it.
 */
export function arrowKeyTargetIndex(
  key: string,
  isRTL: boolean,
  currentIndex: number,
  count: number
): number | null {
  if (key !== 'ArrowRight' && key !== 'ArrowLeft') return null;
  if (count <= 0) return null;
  const forward = isRTL ? key === 'ArrowLeft' : key === 'ArrowRight';
  return (currentIndex + (forward ? 1 : -1) + count) % count;
}
