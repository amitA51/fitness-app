// ============================================================================
// EmberTideThemeSwitch — faithful Fresh Steel / Obsidian replication of
// Scrolltide's "Ember & Tide": a light/dark switch made of light where a
// 29-pixel moon bursts into sparks and re-forms as a pixel sun while a mint
// rim light orbits the frosted glass knob, and dragging scrubs the morph live.
// ============================================================================

import type React from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { triggerHaptic } from '../../utils/haptics';

export interface EmberTideThemeSwitchProps {
  /** True when Obsidian dark mode is active. */
  isDark: boolean;
  /** Called to flip between dark and light mode. */
  onToggle: () => void;
  /** Visual density: `md` for Settings, `sm` for compact header bar. */
  size?: 'sm' | 'md';
  label?: string;
}

interface PixelPoint {
  x: number;
  y: number;
  /** True for outer rays / stars that carry accent tint. */
  accent?: boolean;
}

// 11x11 pixel-art Sun (29 pixels: 21-pixel rounded core + 8 radiating rays)
const SUN_PIXELS: readonly PixelPoint[] = [
  // Core (21)
  { x: 4, y: 3 },
  { x: 5, y: 3 },
  { x: 6, y: 3 },
  { x: 3, y: 4 },
  { x: 4, y: 4 },
  { x: 5, y: 4 },
  { x: 6, y: 4 },
  { x: 7, y: 4 },
  { x: 3, y: 5 },
  { x: 4, y: 5 },
  { x: 5, y: 5 },
  { x: 6, y: 5 },
  { x: 7, y: 5 },
  { x: 3, y: 6 },
  { x: 4, y: 6 },
  { x: 5, y: 6 },
  { x: 6, y: 6 },
  { x: 7, y: 6 },
  { x: 4, y: 7 },
  { x: 5, y: 7 },
  { x: 6, y: 7 },
  // 8 rays (8)
  { x: 5, y: 1, accent: true },
  { x: 5, y: 9, accent: true },
  { x: 1, y: 5, accent: true },
  { x: 9, y: 5, accent: true },
  { x: 2, y: 2, accent: true },
  { x: 8, y: 2, accent: true },
  { x: 2, y: 8, accent: true },
  { x: 8, y: 8, accent: true },
];

// 11x11 pixel-art Crescent Moon + 2 twinkling stars (29 pixels, 1-to-1 with Sun)
const MOON_PIXELS: readonly PixelPoint[] = [
  // Crescent (23)
  { x: 4, y: 2 },
  { x: 5, y: 2 },
  { x: 3, y: 3 },
  { x: 4, y: 3 },
  { x: 2, y: 4 },
  { x: 3, y: 4 },
  { x: 4, y: 4 },
  { x: 2, y: 5 },
  { x: 3, y: 5 },
  { x: 4, y: 5 },
  { x: 2, y: 6 },
  { x: 3, y: 6 },
  { x: 4, y: 6 },
  { x: 5, y: 6 },
  { x: 3, y: 7 },
  { x: 4, y: 7 },
  { x: 5, y: 7 },
  { x: 6, y: 7 },
  { x: 7, y: 7 },
  { x: 4, y: 8 },
  { x: 5, y: 8 },
  { x: 6, y: 8 },
  { x: 7, y: 8 },
  // Twinkling pixel stars (6)
  { x: 8, y: 2, accent: true },
  { x: 7, y: 3, accent: true },
  { x: 8, y: 3, accent: true },
  { x: 9, y: 3, accent: true },
  { x: 8, y: 4, accent: true },
  { x: 6, y: 1, accent: true },
];

// Precompute deterministic radial burst vectors for each particle
const PARTICLES = SUN_PIXELS.map((sun, i) => {
  const moon = MOON_PIXELS[i]!;
  const angle = (i * 2.399963229728653) % (Math.PI * 2); // golden angle spread
  const radius = 1.6 + ((i * 37) % 10) * 0.24;
  return {
    id: i,
    sx: sun.x,
    sy: sun.y,
    mx: moon.x,
    my: moon.y,
    bx: Math.cos(angle) * radius,
    by: Math.sin(angle) * radius,
    sunAccent: Boolean(sun.accent),
    moonAccent: Boolean(moon.accent),
  };
});

const DIMENSIONS = {
  sm: { trackW: 72, trackH: 38, pad: 3, knob: 32, radius: 13, knobRadius: 10 },
  md: { trackW: 94, trackH: 48, pad: 4, knob: 40, radius: 16, knobRadius: 13 },
} as const;

export const EmberTideThemeSwitch = memo(function EmberTideThemeSwitch({
  isDark,
  onToggle,
  size = 'md',
  label = 'מצב כהה',
}: EmberTideThemeSwitchProps) {
  const reduced = useReducedMotion();
  const dim = DIMENSIONS[size];
  const travel = dim.trackW - dim.knob - dim.pad * 2;

  // Progress t in [0, 1]: 0 = light (sun), 1 = dark (moon)
  const [progress, setProgress] = useState<number>(isDark ? 1 : 0);
  const [isDragging, setIsDragging] = useState(false);

  const progressRef = useRef(progress);
  const rafRef = useRef<number | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startT: number;
    moved: boolean;
    crossedMid: boolean;
  } | null>(null);

  const stopAnim = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const animateTo = useCallback(
    (target: number) => {
      stopAnim();
      if (reduced) {
        progressRef.current = target;
        setProgress(target);
        return;
      }
      const from = progressRef.current;
      if (Math.abs(target - from) < 0.005) {
        progressRef.current = target;
        setProgress(target);
        return;
      }
      const startTime = performance.now();
      const duration = 460;
      const tick = (now: number) => {
        const raw = Math.min(1, (now - startTime) / duration);
        // Smooth ease-out-cubic with crisp finish
        const eased = 1 - (1 - raw) ** 3;
        const next = from + (target - from) * eased;
        progressRef.current = next;
        setProgress(next);
        if (raw < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          rafRef.current = null;
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [stopAnim, reduced]
  );

  // Sync external theme flips (e.g., toggled from another screen)
  useEffect(() => {
    if (isDragging) return;
    animateTo(isDark ? 1 : 0);
  }, [isDark, isDragging, animateTo]);

  useEffect(() => stopAnim, [stopAnim]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      stopAnim();
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDragging(true);
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startT: progressRef.current,
        moved: false,
        crossedMid: progressRef.current >= 0.5,
      };
    },
    [stopAnim]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const dx = e.clientX - drag.startX;
      if (Math.abs(dx) > 5) drag.moved = true;
      if (!drag.moved) return;

      // Visual left = Sun (0), visual right = Moon (1) in dir="ltr" switch frame
      const nextT = Math.min(1, Math.max(0, drag.startT + dx / travel));
      const nowPastMid = nextT >= 0.5;
      if (nowPastMid !== drag.crossedMid) {
        drag.crossedMid = nowPastMid;
        triggerHaptic('light');
      }
      progressRef.current = nextT;
      setProgress(nextT);
    },
    [travel]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      dragRef.current = null;
      setIsDragging(false);

      if (!drag.moved) {
        // Quick tap: toggle immediately
        triggerHaptic('light');
        onToggle();
        return;
      }

      const targetDark = progressRef.current >= 0.5;
      if (targetDark !== isDark) {
        triggerHaptic('light');
        onToggle();
      } else {
        animateTo(isDark ? 1 : 0);
      }
    },
    [isDark, onToggle, animateTo]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        triggerHaptic('light');
        onToggle();
      }
    },
    [onToggle]
  );

  // Mid-transition burst intensity (peaks at t=0.5)
  const burst = Math.sin(Math.PI * progress);
  const knobOffsetX = progress * travel;

  // Interpolated track & knob visual lighting
  const trackBg = useMemo(() => {
    const darkAlpha = Math.round(progress * 100);
    return `color-mix(in srgb, #080d0e ${darkAlpha}%, var(--fs-surface-2))`;
  }, [progress]);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={label}
      dir="ltr"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      className="ember-tide-switch focus-ring"
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        width: dim.trackW,
        height: dim.trackH,
        padding: dim.pad,
        borderRadius: dim.radius,
        background: trackBg,
        border:
          progress > 0.5
            ? '1px solid rgba(255, 255, 255, 0.14)'
            : '1px solid color-mix(in srgb, var(--color-border-strong) 45%, var(--color-border))',
        boxShadow:
          progress > 0.5
            ? 'inset 0 2px 8px rgba(0, 0, 0, 0.72), 0 1px 0 rgba(255, 255, 255, 0.08)'
            : 'inset 0 2px 6px rgba(13, 21, 22, 0.12), inset 0 -1px 0 rgba(255, 255, 255, 0.7)',
        cursor: isDragging ? 'grabbing' : 'pointer',
        touchAction: 'none',
        flexShrink: 0,
        outline: 'none',
        overflow: 'visible',
      }}
    >
      {/* Subtle ambient glow in the track behind the active knob */}
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: '50%',
          left: dim.pad + dim.knob / 2 + knobOffsetX,
          width: dim.knob * 1.15,
          height: dim.knob * 1.15,
          transform: 'translate(-50%, -50%)',
          borderRadius: '50%',
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--fs-accent) 42%, transparent) 0%, transparent 70%)',
          opacity: 0.45 + burst * 0.45,
          pointerEvents: 'none',
          filter: 'blur(6px)',
        }}
      />

      {/* Frosted glass squircle knob with orbiting rim light */}
      <span
        aria-hidden="true"
        className="ember-tide-knob"
        data-dark={progress > 0.5 ? 'true' : 'false'}
        style={{
          position: 'relative',
          display: 'grid',
          placeItems: 'center',
          width: dim.knob,
          height: dim.knob,
          borderRadius: dim.knobRadius,
          transform: `translate3d(${knobOffsetX}px, 0, 0) scale(${1 + burst * 0.06})`,
          background:
            progress > 0.5
              ? 'linear-gradient(155deg, rgba(64, 82, 88, 0.85) 0%, rgba(22, 34, 38, 0.92) 100%)'
              : 'linear-gradient(155deg, rgba(255, 255, 255, 0.96) 0%, rgba(232, 243, 240, 0.9) 100%)',
          boxShadow:
            progress > 0.5
              ? 'inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 4px 14px rgba(0, 0, 0, 0.55), 0 0 12px color-mix(in srgb, var(--fs-accent) 32%, transparent)'
              : 'inset 0 1px 0 rgba(255, 255, 255, 0.95), 0 3px 10px rgba(13, 21, 22, 0.16), 0 0 8px color-mix(in srgb, var(--fs-accent) 22%, transparent)',
          pointerEvents: 'none',
          overflow: 'hidden',
        }}
      >
        {/* Orbiting rim light ring */}
        <span className="ember-tide-rim" aria-hidden="true" />

        {/* 11x11 Pixel-Art Particle Burst Sun <-> Moon */}
        <svg
          aria-hidden="true"
          viewBox="0 0 11 11"
          width={Math.round(dim.knob * 0.68)}
          height={Math.round(dim.knob * 0.68)}
          style={{ position: 'relative', zIndex: 2, overflow: 'visible' }}
        >
          {PARTICLES.map((p) => {
            const x = p.sx + (p.mx - p.sx) * progress + p.bx * burst;
            const y = p.sy + (p.my - p.sy) * progress + p.by * burst;
            const pixelSize = 0.82 - burst * 0.18;
            const isAccentPixel =
              (progress < 0.5 && p.sunAccent) || (progress >= 0.5 && p.moonAccent);
            const fill =
              progress > 0.5
                ? isAccentPixel
                  ? 'var(--fs-accent)'
                  : '#f0fbf8'
                : isAccentPixel
                  ? 'var(--fs-accent-text)'
                  : 'var(--fs-primary)';
            return (
              <rect
                key={p.id}
                x={x + (1 - pixelSize) / 2}
                y={y + (1 - pixelSize) / 2}
                width={pixelSize}
                height={pixelSize}
                rx={0.14}
                fill={fill}
                opacity={isAccentPixel ? 0.72 + burst * 0.28 : 0.96}
              />
            );
          })}
        </svg>
      </span>
    </button>
  );
});

export default EmberTideThemeSwitch;
