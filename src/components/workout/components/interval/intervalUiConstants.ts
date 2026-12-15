// Shared constants and base styles for IntervalTimer views.

import type React from 'react';
import type { IntervalMode } from '../../core/intervalTimer';

export const INTERVAL_MODES: readonly IntervalMode[] = [
  'tabata',
  'emom',
  'amrap',
  'forTime',
  'custom',
];

export const INTERVAL_PHASE_LABEL = {
  ready: 'היכונו',
  work: 'עבודה',
  rest: 'מנוחה',
  done: 'סיימתם',
} as const;

export const INTERVAL_BTN_STYLE: React.CSSProperties = {
  minHeight: 48,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  borderRadius: 14,
  border: 'none',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 16,
  cursor: 'pointer',
};

export const formatMinutes = (sec: number): string => String(Math.round(sec / 60));
