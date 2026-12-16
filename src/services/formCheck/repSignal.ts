// ============================================================================
// formCheck/repSignal — zero-allocation signal filtering & excursion helpers.
// ----------------------------------------------------------------------------
// Pure, frame-rate-friendly primitives shared by the 2D `cycle()` counter and
// the 3D `jointCounter`:
//   1. `createMedian3`: zero-allocation 3-sample online median filter that
//      eliminates single-frame landmark occlusion spikes without adding lag.
//   2. `meetsMinExcursion`: rejects shallow threshold grazes (e.g. sitting up
//      at the end of a bench set) while preserving real shallow coached reps.
//   3. `createDescentTracker`: captures when the smoothed metric leaves the
//      rest band before crossing `enter`, so lowering timers reflect the full
//      eccentric phase from lockout to bottom.
// ============================================================================

export interface Median3Filter {
  /** Feed one sample and return the running 3-sample median (zero allocations). */
  push(v: number): number;
  /** Clear filter history (call on reset / new set). */
  reset(): void;
}

/**
 * Online 3-sample median filter with zero heap allocations per frame.
 * Removes isolated single-frame spikes (e.g. a wrist occluded behind a weight
 * plate jumping 30+ degrees for one frame) while preserving step edges.
 */
export function createMedian3(): Median3Filter {
  let a = 0;
  let b = 0;
  let c = 0;
  let count: 0 | 1 | 2 | 3 = 0;

  return {
    push(v: number): number {
      if (!Number.isFinite(v)) return v;
      if (count === 0) {
        a = v;
        count = 1;
        return v;
      }
      if (count === 1) {
        b = v;
        count = 2;
        return (a + b) * 0.5;
      }
      if (count === 2) {
        c = v;
        count = 3;
      } else {
        a = b;
        b = c;
        c = v;
      }
      return a > b ? (b > c ? b : a < c ? a : c) : a > c ? a : b < c ? b : c;
    },
    reset() {
      a = 0;
      b = 0;
      c = 0;
      count = 0;
    },
  };
}

export interface MinExcursionParams {
  readonly rest: 'high' | 'low';
  readonly enter: number;
  readonly back: number;
  readonly restRef: number | null;
  readonly far: number;
  readonly fast?: boolean | undefined;
}

/**
 * Validates that a controlled angle-based rep travelled meaningfully past the
 * `enter` threshold and swung far enough from the trainee's rest baseline.
 * Fast movements and normalized ratio metrics (`|back - enter| < 10`) pass.
 */
export function meetsMinExcursion(p: MinExcursionParams): boolean {
  const band = Math.abs(p.back - p.enter);
  if (p.fast || band < 10) return true;
  const low = p.rest === 'low';
  const pastEnter = low ? p.far - p.enter : p.enter - p.far;
  // Fall back to `back` when `restRef` is missing or already past `enter` (e.g. deadlift from floor).
  const refOnRestSide = p.restRef != null && (low ? p.restRef < p.enter : p.restRef > p.enter);
  const origin = refOnRestSide ? (p.restRef as number) : p.back;
  const totalSwing = low ? p.far - origin : origin - p.far;
  const minPastEnter = Math.min(6, band * 0.25);
  const minTotalSwing = Math.max(25, band * 1.1);
  return pastEnter >= minPastEnter && totalSwing >= minTotalSwing;
}

export interface DescentTracker {
  /**
   * Update while in the rest phase (`up`). Latches `t` once `v` moves away from
   * `restRef` toward `enter` by at least `departDelta`, and clears if `v` returns
   * within `resetDelta` of `restRef`.
   */
  update(
    v: number,
    restRef: number | null,
    t: number,
    rest: 'high' | 'low',
    departDelta: number,
    resetDelta?: number
  ): number | null;
  /** Timestamp when the current descent departed rest, or null if still at rest. */
  readonly startedAt: number | null;
  /** Clear latched descent timestamp (call on entering a rep or resetting a set). */
  reset(): void;
}

/**
 * Tracks pre-entry movement departure from the rest band so eccentric timers
 * include the first half of the lowering phase (before crossing `enter`).
 */
export function createDescentTracker(): DescentTracker {
  let startedAt: number | null = null;

  return {
    update(v, restRef, t, rest, departDelta, resetDelta = departDelta * 0.5): number | null {
      if (restRef == null || !Number.isFinite(v) || !Number.isFinite(restRef)) {
        startedAt = null;
        return null;
      }
      const away = rest === 'low' ? v - restRef : restRef - v;
      if (away <= resetDelta) {
        startedAt = null;
      } else if (startedAt == null && away >= departDelta) {
        startedAt = t;
      }
      return startedAt;
    },
    get startedAt() {
      return startedAt;
    },
    reset() {
      startedAt = null;
    },
  };
}
