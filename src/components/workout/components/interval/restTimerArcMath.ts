// Pure arc geometry, tick descriptors, and preset helpers for InlineRestTimer.

import type React from 'react';

export const REST_PRESETS_SEC = [45, 60, 90, 120, 180, 300] as const;

export const QUICK_RIR_OPTIONS = [
  { rir: '3', rpe: 7, label: 'RIR 3', ariaLabel: 'דירוג מאמץ לסט האחרון: 3 במאגר (RPE 7)' },
  { rir: '2', rpe: 8, label: 'RIR 2', ariaLabel: 'דירוג מאמץ לסט האחרון: 2 במאגר (RPE 8)' },
  { rir: '1', rpe: 9, label: 'RIR 1', ariaLabel: 'דירוג מאמץ לסט האחרון: 1 במאגר (RPE 9)' },
  { rir: '0', rpe: 10, label: 'RIR 0', ariaLabel: 'דירוג מאמץ לסט האחרון: כשל (RPE 10)' },
] as const;

export const ARC_WIDTH = 264;
export const ARC_HEIGHT = 136;
export const ARC_CX = ARC_WIDTH / 2;
export const ARC_CY = 116;
export const ARC_INNER_R = 70;
export const ARC_OUTER_R = 92;
export const ARC_MID_R = (ARC_INNER_R + ARC_OUTER_R) / 2;
export const ARC_HALO_R = ARC_OUTER_R + 7;
export const ARC_TICK_COUNT = 36;
export const ARC_START_DEG = 178;
export const ARC_END_DEG = 362;
export const ARC_SWEEP_DEG = ARC_END_DEG - ARC_START_DEG;

export interface ArcTick {
  tickId: string;
  index: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function buildArcPath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const s = degToRad(startDeg);
  const e = degToRad(endDeg);
  const x1 = cx + Math.cos(s) * r;
  const y1 = cy + Math.sin(s) * r;
  const x2 = cx + Math.cos(e) * r;
  const y2 = cy + Math.sin(e) * r;
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export const HALO_ARC_PATH = buildArcPath(ARC_CX, ARC_CY, ARC_HALO_R, ARC_START_DEG, ARC_END_DEG);

/** Precomputed static angular ticks so renders avoid per-frame trig and index keys. */
export const ARC_TICKS: readonly ArcTick[] = Array.from({ length: ARC_TICK_COUNT }, (_, i) => {
  const frac = ARC_TICK_COUNT > 1 ? i / (ARC_TICK_COUNT - 1) : 0;
  const deg = ARC_START_DEG + frac * ARC_SWEEP_DEG;
  const rad = degToRad(deg);
  return {
    tickId: `rest-tick-${i}`,
    index: i,
    x1: ARC_CX + Math.cos(rad) * ARC_INNER_R,
    y1: ARC_CY + Math.sin(rad) * ARC_INNER_R,
    x2: ARC_CX + Math.cos(rad) * ARC_OUTER_R,
    y2: ARC_CY + Math.sin(rad) * ARC_OUTER_R,
  };
});

export function formatPresetLabel(seconds: number): { num: string; unit: string } {
  if (seconds >= 60 && seconds % 60 === 0) {
    return { num: String(seconds / 60), unit: 'דק׳' };
  }
  return { num: String(seconds), unit: 'שנ׳' };
}

export function buildRestNotifyBody(
  displaySupersetNext: string | undefined,
  nextSetHint: string | undefined,
  nextSetWeight: number,
  nextSetReps: number
): string | undefined {
  const parts: string[] = [];
  if (displaySupersetNext) {
    parts.push(`הבא בסופרסט: ${displaySupersetNext}`);
  } else if (nextSetHint) {
    parts.push(nextSetHint);
  }
  const target = [
    nextSetWeight > 0 ? `${nextSetWeight} ק״ג` : '',
    nextSetReps > 0 ? `${nextSetReps}` : '',
  ]
    .filter(Boolean)
    .join(' × ');
  if (target) parts.push(target);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

export function dispatchRestTimerKeyShortcut(
  e: KeyboardEvent,
  onAddTime: (seconds: number) => void,
  onSkip: () => void
): void {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement | null;
  const tag = target?.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
    return;
  }
  if (document.querySelector('[role="dialog"]')) return;
  if (e.key === '+' || e.key === '=') {
    e.preventDefault();
    onAddTime(15);
  } else if (e.key === '-') {
    e.preventDefault();
    onAddTime(-15);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    onSkip();
  }
}

export function buildRestCardStyle(
  isFinalCountdown: boolean,
  isUrgentMotion: boolean,
  prefersReduced: boolean
): React.CSSProperties {
  return {
    padding: '13px 14px 12px',
    borderRadius: 24,
    border: isFinalCountdown ? '2px solid var(--fs-warn)' : undefined,
    backgroundImage: isFinalCountdown
      ? 'radial-gradient(ellipse 92% 72% at 50% 18%, color-mix(in srgb, var(--fs-warn) 24%, transparent) 0%, color-mix(in srgb, var(--fs-warn) 8%, transparent) 55%, transparent 82%)'
      : undefined,
    boxShadow: isUrgentMotion
      ? '0 0 28px color-mix(in srgb, var(--fs-warn) 38%, transparent)'
      : undefined,
    transition: prefersReduced
      ? 'none'
      : 'border-color 240ms ease, box-shadow 240ms ease, background-image 240ms ease',
  };
}
