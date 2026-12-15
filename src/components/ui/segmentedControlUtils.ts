/**
 * Resolve keyboard arrow / Home / End navigation in visual order:
 * in RTL, ArrowLeft advances and ArrowRight moves back.
 * Returns `null` for non-navigation keys so the browser handles them normally.
 */
export function resolveSegmentKeyIndex(
  key: string,
  isRTL: boolean,
  currentIndex: number,
  count: number
): number | null {
  if (count <= 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key !== 'ArrowRight' && key !== 'ArrowLeft') return null;
  const forward = isRTL ? key === 'ArrowLeft' : key === 'ArrowRight';
  return (currentIndex + (forward ? 1 : -1) + count) % count;
}
