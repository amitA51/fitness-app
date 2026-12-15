// SlideToComplete — Fresh Steel slide-to-confirm
// Pill shape (border-radius: 999px) · accent thumb · signal fill · check icon on complete
// Haptic tick on threshold cross, success pattern on complete.
// Keyboard: Enter / Space completes immediately (accessibility fallback).
//
// GSAP upgrade: on release past threshold the thumb FLINGS to the end with a
// back.out overshoot, the Check icon scale-stamps, the accent fill flashes, and
// a small radial spark burst fires from the thumb center. onComplete fires at
// the lock-in instant so the next set is never gated on the cosmetic tail.

import { type AnimationPlaybackControls, animate } from 'framer-motion';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { fireSparks } from '../../../lib/gsapSparks';
import { DUR, FRAMER_EASE } from '../../../lib/motionTokens';
import { triggerHaptic, triggerHapticEffect } from '../../../utils/haptics';

interface SlideToCompleteProps {
  label: string;
  onComplete: () => void;
  disabled?: boolean;
}

const THUMB_SIZE = 60;
const TRACK_HEIGHT = 68;
const TRACK_PAD = 4;
const THRESHOLD = 0.75;
// Tap-and-hold quick-complete: a stationary press fills the track over this many
// ms (with a haptic ramp) and then locks in via the same finish() path as a
// slide. Opt-in — a slide still completes instantly; this only triggers when the
// pointer stays put long enough to start the hold ramp.
const HOLD_FILL_MS = 450;
// Movement (px) past which a press is treated as a slide, not a hold — cancels
// the hold ramp so a real drag never double-fires.
const HOLD_MOVE_TOLERANCE = 8;
// Haptic ramp ticks during the hold fill (fraction of progress → light buzz).
const HOLD_HAPTIC_MARKS = [0.33, 0.66] as const;

// --- Momentum -------------------------------------------------------------
// A release used to be a pure POSITION test, so a fast flick let go at 70% was
// discarded exactly like an abandoned crawl at 70%. The release now decides from
// a PROJECTED resting point (Apple's decelerating-scroll model): where the thumb
// WOULD come to rest, not where the finger happened to lift.
// d / (1 - d) for d = 0.998 → 499ms, expressed in seconds so it pairs directly
// with a velocity in px/s.
const PROJECTION_S = 0.499;
// Position samples older than this no longer describe the release.
const VELOCITY_WINDOW_MS = 100;
// A finger that came to rest before lifting carries no momentum: that gesture
// was abandoned, not thrown, so it must not be credited with a projection.
const STALE_RELEASE_MS = 80;
// Snap-home springs, two-parameter form. Bounce is EARNED by momentum: a real
// gesture that fell short gets it, a tap or a crawl does not.
const SPRING_TAP = { type: 'spring', bounce: 0, duration: 0.35 } as const;
const SPRING_MOMENTUM = { type: 'spring', bounce: 0.2, duration: 0.3 } as const;

const SlideToComplete = memo<SlideToCompleteProps>(({ label, onComplete, disabled }) => {
  const trackRef = useRef<HTMLButtonElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const checkRef = useRef<HTMLDivElement>(null);
  const startXRef = useRef(0);
  const startOffsetRef = useRef(0);
  const maxOffsetRef = useRef(0);
  const trackWidthRef = useRef(0);
  const flingFromRef = useRef(0);
  const finishTickRef = useRef(0);
  // The offset currently ON SCREEN. Every animation and every re-grab starts
  // from this presentation value, never from the target: seeding a re-grab from
  // `offset` state (already 0 while the thumb was still visually mid-return)
  // is what used to teleport the thumb to the finger.
  const offsetRef = useRef(0);
  // Position + timestamp history for the drag, trimmed to the recent window and
  // used to derive release velocity.
  const samplesRef = useRef<{ x: number; t: number }[]>([]);
  // Handle on the snap-home spring so a re-grab can interrupt it mid-flight —
  // the thing a CSS transition structurally cannot do.
  const snapAnimRef = useRef<AnimationPlaybackControls | null>(null);
  // Tap-and-hold quick-complete bookkeeping: the rAF id driving the fill, the
  // hold start timestamp, and which haptic ramp marks have already fired.
  const holdRafRef = useRef<number | null>(null);
  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdStartRef = useRef(0);
  const holdHapticIdxRef = useRef(0);
  const isHoldingRef = useRef(false);
  // Re-entrancy guard for finish(): set synchronously the first time a commit
  // locks in, so a second trigger in the SAME gesture (e.g. the rAF hold ramp
  // auto-completes, then the still-pressed pointer lifts) can't fire onComplete
  // twice. Cleared when the slider resets to idle.
  const finishedRef = useRef(false);
  const instructionId = useId();

  const [offset, setOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [isFlinging, setIsFlinging] = useState(false);
  const [finishTick, setFinishTick] = useState(0);
  // Screen-reader announcement fired once when the slider crosses the commit
  // threshold. Empty between crosses so re-entering re-announces.
  const [thresholdAnnounce, setThresholdAnnounce] = useState('');

  const prefersReducedMotion = useReducedMotion();

  const isRTL = typeof document !== 'undefined' && document.dir === 'rtl';
  const sign = isRTL ? -1 : 1;

  const recalcMax = useCallback(() => {
    if (!trackRef.current) return;
    const w = trackRef.current.getBoundingClientRect().width;
    trackWidthRef.current = w;
    maxOffsetRef.current = Math.max(0, w - THUMB_SIZE - TRACK_PAD * 2);
  }, []);

  // Single writer for the thumb position: keeps the presentation-value mirror
  // and the rendered state in step. Clamped at the rail — a spring settling
  // through zero must not render the thumb outside its housing, even though the
  // spring's own trajectory continues underneath.
  const writeOffset = useCallback((next: number) => {
    const clamped = next > 0 ? next : 0;
    offsetRef.current = clamped;
    setOffset(clamped);
  }, []);

  const stopSnap = useCallback(() => {
    snapAnimRef.current?.stop();
    snapAnimRef.current = null;
  }, []);

  /**
   * Return the thumb to the rail from wherever it is right now.
   *
   * A spring rather than a CSS transition, because a transition cannot be
   * grabbed and reversed mid-flight and a gesture must always be interruptible.
   * `velocity` is handed to the spring so there is no seam between the finger
   * and the animation; bounce is only spent when the release carried momentum.
   */
  const snapHome = useCallback(
    (velocity: number) => {
      stopSnap();
      setThresholdAnnounce('');
      if (prefersReducedMotion || offsetRef.current === 0) {
        writeOffset(0);
        return;
      }
      const earned = velocity !== 0;
      snapAnimRef.current = animate(offsetRef.current, 0, {
        ...(earned ? { ...SPRING_MOMENTUM, velocity } : SPRING_TAP),
        onUpdate: writeOffset,
        onComplete: () => {
          writeOffset(0);
          snapAnimRef.current = null;
        },
      });
    },
    [prefersReducedMotion, stopSnap, writeOffset]
  );

  const recalcMaxRef = useRef(recalcMax);
  recalcMaxRef.current = recalcMax;

  useEffect(() => {
    const handleResize = () => recalcMaxRef.current();
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const finish = useCallback(() => {
    // Re-entrancy guard: a single commit must call onComplete exactly once. The
    // hold ramp can auto-complete while the pointer is still down, and the later
    // pointerUp would otherwise re-enter finish() (offset is still ~max), firing
    // onComplete a second time and advancing two sets from one gesture.
    if (finishedRef.current) return;
    finishedRef.current = true;
    // A commit takes the thumb over from any in-flight snap-home.
    stopSnap();
    // The press is over once a commit locks in; clear the drag flag so a later
    // pointerUp from the same gesture bails on its `if (!isDragging) return`.
    setIsDragging(false);
    // No haptic here: the set-complete buzz is owned by the COMPLETE_SET reducer
    // (fired once in WorkoutProvider). The slider's own spark+check animation is
    // its visual confirmation, so self-buzzing would double/triple the vibration.
    if (prefersReducedMotion) {
      setIsComplete(true);
      writeOffset(maxOffsetRef.current);
      onComplete();
      writeOffset(0);
      setIsComplete(false);
      finishedRef.current = false;
      return;
    }
    // Hand the thumb transform off to WAAPI: remember where the drag ended, flag
    // flinging (so React stops writing translateX), and trigger the cosmetic tail.
    // Call onComplete directly at the lock-in instant (in this event/rAF handler,
    // never inside a React effect) so the next set is never gated on the animation.
    flingFromRef.current = offsetRef.current;
    setIsComplete(true);
    setIsFlinging(true);
    finishTickRef.current += 1;
    setFinishTick(finishTickRef.current);
    onComplete();
  }, [onComplete, prefersReducedMotion, stopSnap, writeOffset]);

  // Cancel an in-progress hold fill (early release or drag). Resets the thumb
  // back to the rail and clears the ramp bookkeeping (rAF for the animated fill,
  // or the timeout used under reduced motion).
  // `springHome` glides the fill back for a RELEASE; a drag taking over resets
  // instantly, because the same pointer-move writes the finger position next and
  // a spring would fight it.
  const cancelHold = useCallback(
    (springHome = false) => {
      if (holdRafRef.current !== null) {
        cancelAnimationFrame(holdRafRef.current);
        holdRafRef.current = null;
      }
      if (holdTimeoutRef.current !== null) {
        clearTimeout(holdTimeoutRef.current);
        holdTimeoutRef.current = null;
      }
      if (!isHoldingRef.current) return;
      isHoldingRef.current = false;
      holdHapticIdxRef.current = 0;
      if (springHome) {
        snapHome(0);
        return;
      }
      writeOffset(0);
      setThresholdAnnounce('');
    },
    [snapHome, writeOffset]
  );

  // Begin the tap-and-hold quick-complete ramp. Drives `offset` from 0 → max
  // over HOLD_FILL_MS with a light haptic at each ramp mark, then locks in via
  // the SAME finish() path as a slide. Under reduced motion finish() completes
  // instantly anyway; we still gate the visual ramp here for a calm fill.
  const startHold = useCallback(() => {
    recalcMax();
    if (maxOffsetRef.current <= 0) return;
    isHoldingRef.current = true;
    holdStartRef.current = performance.now();
    holdHapticIdxRef.current = 0;
    setThresholdAnnounce('');

    // Reduced motion: keep the HOLD requirement (still NOT a single tap) but
    // skip the animated fill — wait out HOLD_FILL_MS then complete. Releasing
    // early still cancels via cancelHold().
    if (prefersReducedMotion) {
      holdTimeoutRef.current = setTimeout(() => {
        holdTimeoutRef.current = null;
        isHoldingRef.current = false;
        finish();
      }, HOLD_FILL_MS);
      return;
    }

    const step = () => {
      const elapsed = performance.now() - holdStartRef.current;
      const ratio = Math.min(1, elapsed / HOLD_FILL_MS);
      writeOffset(maxOffsetRef.current * ratio);

      // Light haptic ramp at the configured marks (once each).
      const nextMark = HOLD_HAPTIC_MARKS[holdHapticIdxRef.current];
      if (nextMark !== undefined && ratio >= nextMark) {
        holdHapticIdxRef.current += 1;
        triggerHaptic('light');
      }

      if (ratio >= 1) {
        holdRafRef.current = null;
        isHoldingRef.current = false;
        holdHapticIdxRef.current = 0;
        finish();
        return;
      }
      holdRafRef.current = requestAnimationFrame(step);
    };
    holdRafRef.current = requestAnimationFrame(step);
  }, [recalcMax, finish, prefersReducedMotion, writeOffset]);

  // Tear down any pending hold rAF and any in-flight snap spring on unmount.
  useEffect(
    () => () => {
      cancelHold();
      stopSnap();
    },
    [cancelHold, stopSnap]
  );

  // Fling + spark stamp driven by WAAPI (zero GSAP), fired when finishTick
  // advances (after isFlinging lifts React's inline transform). onComplete runs
  // at lock-in so the next set is never gated on the cosmetic tail.
  useEffect(() => {
    if (finishTick === 0 || prefersReducedMotion) return;
    const thumb = thumbRef.current;
    const track = trackRef.current;
    if (!thumb || !track) return;

    const target = maxOffsetRef.current * sign;
    const overshoot = 6 * sign;
    const thumbCenter = TRACK_PAD + THUMB_SIZE / 2 + maxOffsetRef.current;
    const fromX = flingFromRef.current * sign;

    const anims: Animation[] = [];
    if (typeof thumb.animate === 'function') {
      anims.push(
        thumb.animate(
          [
            { transform: `translateX(${fromX}px)`, offset: 0 },
            { transform: `translateX(${target + overshoot}px)`, offset: 0.72 },
            { transform: `translateX(${target}px)`, offset: 1 },
          ],
          {
            duration: (DUR.fast + DUR.micro) * 1000,
            easing: `cubic-bezier(${FRAMER_EASE.pop.join(', ')})`,
            fill: 'forwards',
          }
        )
      );
    }

    const burst = fireSparks(track, {
      count: 12,
      originX: isRTL ? track.clientWidth - thumbCenter : thumbCenter,
      originY: TRACK_HEIGHT / 2,
      minVelocity: 160,
      maxVelocity: 340,
      gravity: 700,
      sizeMin: 4,
      sizeMax: 8,
      duration: 0.7,
    });

    if (checkRef.current && typeof checkRef.current.animate === 'function') {
      anims.push(
        checkRef.current.animate(
          [
            { transform: 'scale(0)', offset: 0 },
            { transform: 'scale(1.15)', offset: 0.65 },
            { transform: 'scale(1)', offset: 1 },
          ],
          {
            duration: (DUR.micro + 0.1) * 1000,
            easing: `cubic-bezier(${FRAMER_EASE.popHard.join(', ')})`,
            fill: 'none',
          }
        )
      );
    }

    if (fillRef.current && typeof fillRef.current.animate === 'function') {
      anims.push(
        fillRef.current.animate(
          [
            { filter: 'brightness(1)', offset: 0 },
            { filter: 'brightness(1.6)', offset: 0.5 },
            { filter: 'brightness(1)', offset: 1 },
          ],
          { duration: 120, easing: 'ease-out' }
        )
      );
    }

    const resetTimer = window.setTimeout(
      () => {
        for (const a of anims) a.cancel();
        writeOffset(0);
        setIsComplete(false);
        setIsFlinging(false);
        // Re-arm for the next set: the commit's cosmetic tail has played out.
        finishedRef.current = false;
      },
      Math.round((DUR.fast + DUR.micro) * 1000)
    );

    return () => {
      window.clearTimeout(resetTimer);
      for (const a of anims) a.cancel();
      burst?.kill();
    };
  }, [finishTick, isRTL, prefersReducedMotion, sign, writeOffset]);

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || isComplete) return;
    e.preventDefault();
    // preventDefault suppresses the native focus-on-press, so a following Enter
    // would activate whatever was focused before. Focus the track explicitly so
    // keyboard activation lands on the slider, not the previous control.
    e.currentTarget.focus();
    recalcMax();
    // A re-grab during the snap-home must continue from the thumb's LIVE
    // position: stop the spring, then seed the grab offset from the presentation
    // value. Seeding from `offset` state (already 0) is what made the thumb
    // teleport to the finger.
    stopSnap();
    startXRef.current = e.clientX;
    startOffsetRef.current = offsetRef.current;
    samplesRef.current = [{ x: offsetRef.current, t: performance.now() }];
    setIsDragging(true);
    triggerHaptic('light');
    e.currentTarget.setPointerCapture(e.pointerId);
    // Start the tap-and-hold ramp in parallel: if the pointer stays put it fills
    // and completes; the first real movement past tolerance cancels it (slide).
    startHold();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    // Hold-cancel is checked off the synchronous ref BEFORE the isDragging
    // (state) guard: any meaningful movement means this is a slide, not a hold,
    // so abort the ramp so the two inputs never both complete the set.
    if (isHoldingRef.current && Math.abs(e.clientX - startXRef.current) > HOLD_MOVE_TOLERANCE) {
      cancelHold();
    }
    if (!isDragging) return;
    const delta = (e.clientX - startXRef.current) * sign;
    // While the hold ramp owns `offset`, don't let small in-tolerance jitter
    // from the same press fight it — the ramp drives the fill until cancelled.
    if (isHoldingRef.current) return;

    const prev = offsetRef.current;
    const next = Math.max(0, Math.min(maxOffsetRef.current, startOffsetRef.current + delta));

    // Position + time history for the release velocity, trimmed to the recent
    // window (one sample of history is always kept so a single fast move still
    // yields a velocity).
    const now = performance.now();
    const samples = samplesRef.current;
    samples.push({ x: next, t: now });
    while (samples.length > 2) {
      const second = samples[1];
      if (!second || now - second.t <= VELOCITY_WINDOW_MS) break;
      samples.shift();
    }

    const prevRatio = maxOffsetRef.current > 0 ? prev / maxOffsetRef.current : 0;
    const nextRatio = maxOffsetRef.current > 0 ? next / maxOffsetRef.current : 0;
    if (nextRatio >= THRESHOLD && prevRatio < THRESHOLD) {
      // One-shot at the cross into the committed zone: firmer impact haptic
      // + a polite SR announcement so non-visual users know they can release.
      triggerHapticEffect('impact', 'medium');
      setThresholdAnnounce('אפשר לשחרר — הסט יסומן');
    } else if (nextRatio < THRESHOLD && prevRatio >= THRESHOLD) {
      // Dropped back below the threshold — clear so the next cross re-announces.
      setThresholdAnnounce('');
    }
    writeOffset(next);
  };

  /** Release velocity in px/s over the sample window; 0 for a stopped finger. */
  const releaseVelocity = () => {
    const samples = samplesRef.current;
    const first = samples[0];
    const last = samples[samples.length - 1];
    samplesRef.current = [];
    if (!first || !last) return 0;
    if (performance.now() - last.t > STALE_RELEASE_MS) return 0;
    const dt = last.t - first.t;
    if (dt <= 0) return 0;
    return ((last.x - first.x) / dt) * 1000;
  };

  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // pointer may already be released
    }
    setIsDragging(false);
    // A hold released before the ramp completed is a cancel — never a partial
    // commit. cancelHold() resets the fill; if the ramp already locked in,
    // isHoldingRef is false and this no-ops.
    if (isHoldingRef.current) {
      cancelHold(true);
      return;
    }
    // Decide from the PROJECTED resting point, not the release position: a fast
    // flick let go at 40% is a thrown gesture and completes, while a crawl
    // abandoned at 74% carries no momentum and still does not.
    const velocity = releaseVelocity();
    const projected = offsetRef.current + velocity * PROJECTION_S;
    const ratio = maxOffsetRef.current > 0 ? projected / maxOffsetRef.current : 0;
    if (ratio >= THRESHOLD) {
      finish();
    } else {
      snapHome(velocity);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled || isComplete) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      recalcMax();
      finish();
    }
  };

  const progress = maxOffsetRef.current > 0 ? offset / maxOffsetRef.current : 0;
  // GPU-composited scaleX ratio for the accent fill bar — avoids writing layout
  // `width` on every pointermove / rAF frame during drag and snap-home springs.
  const fillScaleX =
    trackWidthRef.current > 0
      ? Math.min(1, Math.max(0, (offset + THUMB_SIZE + TRACK_PAD) / trackWidthRef.current))
      : Math.min(1, Math.max(0.18, progress));
  // The thumb and the fill are driven frame-by-frame — by the finger, by the
  // hold ramp, or by the snap-home spring. A CSS transition on transform/width
  // would be a SECOND animation on the same value, and a CSS transition cannot
  // be grabbed and reversed mid-flight, which is exactly what the return journey
  // has to allow. So: no transition on the tracked properties, and none on the
  // opacities that are derived from them either, or they would lag a frame-
  // accurate position by 200ms.
  const liveMotion = isDragging || isFlinging || offset > 0;

  // Apply GPU layer hint only during active drag/snap/fling, and release when idle.
  useEffect(() => {
    const fill = fillRef.current;
    if (!fill) return;
    fill.style.willChange = liveMotion ? 'transform' : '';
    return () => {
      fill.style.willChange = '';
    };
  }, [liveMotion]);

  // Pattern fill for track background
  const patternFill =
    'repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0 1px, transparent 1px 14px)';

  return (
    <button
      ref={trackRef}
      type="button"
      disabled={disabled}
      aria-label={label}
      aria-describedby={instructionId}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      className="relative w-full rounded-full select-none overflow-hidden touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed"
      style={{
        height: TRACK_HEIGHT,
        // --fs-panel: this track is deliberate dark chrome on the PAGE backdrop.
        // WorkoutBottomBar sets the footer to --fs-bg on purpose (it stays visible
        // behind a sheet, so an opaque surface avoids a second backdrop sample on
        // the same pixels) -- a page backdrop, which is exactly where --fs-panel is
        // sanctioned, not the --fs-surface-2 case that reads 1.00:1. --fs-primary
        // measured 1.06:1 there in both dark and dark+HC, so the app's hottest
        // control had no edge; --fs-panel is 1.39:1 / 1.64:1, and the
        // --color-ink-on-dark label on it stays 13.27:1 (dark), 12.80:1
        // (light+HC) and 11.23:1 (dark+HC).
        background: `${patternFill}, var(--fs-panel)`,
        opacity: disabled ? 0.48 : 1,
        cursor: disabled ? 'not-allowed' : isDragging ? 'grabbing' : 'grab',
        border: '1px solid color-mix(in srgb, var(--fs-accent) 22%, transparent)',
        boxShadow: isDragging
          ? '0 0 0 3px color-mix(in srgb, var(--fs-accent) 16%, transparent)'
          : 'var(--elevation-1, 0 2px 10px rgba(0,0,0,0.08))',
      }}
    >
      <span id={instructionId} className="sr-only">
        החליקו עד סוף המסילה כדי לסמן את הסט. אפשר גם ללחוץ ולהחזיק, או להקיש Enter.
      </span>
      {/* Polite SR feedback at the commit-threshold cross (visual users get the
          haptic + fill cues instead). */}
      <span aria-live="polite" className="sr-only">
        {thresholdAnnounce}
      </span>
      {/* Accent fill — GPU scaleX trails behind the thumb with zero layout thrash */}
      <div
        ref={fillRef}
        className="absolute inset-0 rounded-full pointer-events-none transition-none"
        style={{
          background: 'var(--fs-accent)',
          opacity: 0.12 + progress * 0.2,
          transform: `scaleX(${fillScaleX})`,
          transformOrigin: 'var(--progress-fill-origin-inline-start)',
        }}
      />

      {/* Center label — fades as progress grows */}
      <div
        className="absolute inset-0 flex items-center justify-center pointer-events-none text-[15px] font-semibold tracking-[-0.01em]"
        style={{
          fontFamily: 'var(--font-body)',
          color: 'var(--color-ink-on-dark)',
          opacity: 1 - progress * 0.85,
          transition: liveMotion ? 'none' : 'opacity 200ms ease',
          padding: `0 ${THUMB_SIZE + TRACK_PAD * 4}px`,
        }}
      >
        {label}
      </div>

      {/* Direction hint (opposite side from thumb start) */}
      <div
        className="absolute pointer-events-none flex items-center"
        style={{
          top: 0,
          bottom: 0,
          insetInlineEnd: 14,
          color: 'color-mix(in srgb, var(--fs-accent) 40%, transparent)',
          opacity: 1 - progress,
          transition: liveMotion ? 'none' : 'opacity 200ms ease',
        }}
        aria-hidden
      >
        {isRTL ? (
          <ChevronLeft size={16} strokeWidth={3} />
        ) : (
          <ChevronRight size={16} strokeWidth={3} />
        )}
      </div>

      {/* Thumb (pointer events handled on parent). While flinging, WAAPI owns the
          transform — React must not write translateX or the two will fight. */}
      <div
        ref={thumbRef}
        className="absolute flex items-center justify-center rounded-full pointer-events-none transition-none shadow-[0_2px_8px_rgba(0,0,0,0.12)]"
        style={{
          top: TRACK_PAD,
          width: THUMB_SIZE,
          height: TRACK_HEIGHT - TRACK_PAD * 2,
          insetInlineStart: TRACK_PAD,
          ...(isFlinging ? {} : { transform: `translateX(${offset * sign}px)` }),
          background: 'var(--fs-accent)',
          color: 'var(--color-ink-on-accent)',
        }}
        aria-hidden
      >
        <div ref={checkRef} className="flex items-center justify-center">
          {isComplete ? (
            <Check size={20} strokeWidth={3} />
          ) : isRTL ? (
            <ChevronLeft size={20} strokeWidth={3} />
          ) : (
            <ChevronRight size={20} strokeWidth={3} />
          )}
        </div>
      </div>
    </button>
  );
});

SlideToComplete.displayName = 'SlideToComplete';

export default SlideToComplete;
