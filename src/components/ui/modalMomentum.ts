// Apple's exponential-decay momentum projection (Designing Fluid Interfaces):
// where a flick would come to rest, so a throw dismisses even from a small drag.
// Module-scope pure function — stable across renders, no hook dependency needed.
//
// `decel = 0.998` is Apple's shipped deceleration rate and resolves the formula
// to EXACTLY `velocity_px_per_second * 0.499`:
//   (v / 1000) * 0.998 / (1 - 0.998) = (v / 1000) * 499 = v * 0.499
export const projectMomentum = (velocity: number): number => {
  const decel = 0.998;
  return ((velocity / 1000) * decel) / (1 - decel);
};
