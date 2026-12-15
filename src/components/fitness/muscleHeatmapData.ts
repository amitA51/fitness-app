// ============================================================================
// muscleHeatmapData — anatomical SVG paths, bilateral mirroring, recovery
// tone tokens, and Hebrew copy helpers for MuscleRecoveryHeatmap.
// ============================================================================

import type {
  MuscleRecoveryItem,
  MuscleRecoveryStatus,
} from '../../services/analytics/muscleRecovery';
import { splitExerciseName } from '../workout/core/exerciseDisplayName';
import type { MuscleRegion } from './muscleMapData';

export type ViewSide = 'front' | 'back';

export interface RegionPathDef {
  readonly region: MuscleRegion;
  readonly paths: readonly string[];
}

export interface HaloAnchor {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

export interface LegendItem {
  readonly status: MuscleRecoveryStatus;
  readonly label: string;
  readonly range: string;
}

// ============================================================================
// Machined Athletic SVG Anatomy (viewBox 0 0 140 276, bilateral axis x = 70)
// ============================================================================

export const SVG_AXIS_X = 70;

/**
 * Reflect an absolute-command SVG path (`M`, `L`, `Q`, `C`, `Z`) horizontally
 * across `axisX` so bilateral muscle groups remain mathematically symmetric.
 */
export function mirrorPathX(d: string, axisX = SVG_AXIS_X): string {
  const tokens = d.match(/[MLQCZ]|-?\d*\.?\d+/g);
  if (!tokens) return d;
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i]!;
    out.push(cmd);
    i += 1;
    if (cmd === 'Z') continue;
    const pairCount = cmd === 'M' || cmd === 'L' ? 1 : cmd === 'Q' ? 2 : cmd === 'C' ? 3 : 0;
    for (let p = 0; p < pairCount && i + 1 < tokens.length; p++) {
      const x = Number(tokens[i]!);
      const y = tokens[i + 1]!;
      const mirroredX = Math.round((axisX * 2 - x) * 10) / 10;
      out.push(String(mirroredX), y);
      i += 2;
    }
  }
  return out.join(' ');
}

function pair(leftPath: string): readonly [string, string] {
  return [leftPath, mirrorPathX(leftPath)] as const;
}

function mirrorHalo(cx: number, cy: number, r: number): readonly HaloAnchor[] {
  return [
    { cx, cy, r },
    { cx: SVG_AXIS_X * 2 - cx, cy, r },
  ] as const;
}

// Shared quiet body contour (unified athletic silhouette + head, neck, joints, hands, feet).
export const SILHOUETTE_BODY_OUTLINE =
  'M 61 46 L 44 47 Q 30 48 27 59 L 23 106 L 13 148 Q 9 157 13 164 Q 19 166 23 159 L 25 148 L 36 110 L 43 74 Q 43 102 45 128 Q 43 140 43 152 Q 41 178 47 205 L 47 215 Q 44 237 49 260 L 46 270 Q 53 273 61 270 L 61 260 L 63 215 L 64 204 L 68 150 L 70 148 L 72 150 L 76 204 L 77 215 L 79 260 L 79 270 Q 87 273 94 270 L 91 260 Q 96 237 93 215 L 93 205 Q 99 178 97 152 Q 97 140 95 128 Q 97 102 97 74 L 104 110 L 115 148 L 117 159 Q 121 166 127 164 Q 131 157 127 148 L 117 106 L 113 59 Q 110 48 96 47 L 79 46 Z';
export const SILHOUETTE_HEAD =
  'M 70 10 C 78 10 82 16 82 24 C 82 32 77 38 70 38 C 63 38 58 32 58 24 C 58 16 62 10 70 10 Z';
export const SILHOUETTE_NECK = 'M 64 37 L 76 37 L 79 47 L 61 47 Z';
export const SILHOUETTE_PELVIS_FRONT =
  'M 48 128 L 92 128 L 95 144 L 74 149 L 70 146 L 66 149 L 45 144 Z';
export const SILHOUETTE_HANDS = pair('M 14 150 Q 11 157 14 163 Q 19 165 22 159 L 23 150 Z');
export const SILHOUETTE_KNEES = pair('M 49 205 L 62 205 L 61 214 L 50 214 Z');
export const SILHOUETTE_FEET = pair('M 50 261 L 59 261 L 60 269 Q 53 272 47 269 Z');

export const REGION_HALOS: Record<MuscleRegion, readonly HaloAnchor[]> = {
  shoulders: mirrorHalo(36, 60, 22),
  chest: mirrorHalo(57, 65, 25),
  biceps: mirrorHalo(34, 89, 22),
  triceps: mirrorHalo(34, 89, 22),
  forearms: mirrorHalo(24, 128, 22),
  abs: [{ cx: 70, cy: 102, r: 30 }],
  obliques: mirrorHalo(51, 102, 22),
  traps: [{ cx: 70, cy: 61, r: 30 }],
  lats: mirrorHalo(55, 83, 25),
  lowerback: [{ cx: 70, cy: 114, r: 26 }],
  glutes: mirrorHalo(58, 141, 24),
  quads: mirrorHalo(56, 175, 32),
  hamstrings: mirrorHalo(56, 179, 30),
  calves: mirrorHalo(55, 237, 26),
};

export const FRONT_REGIONS: readonly RegionPathDef[] = [
  {
    region: 'shoulders',
    paths: pair('M 45 48 Q 33 49 29 58 Q 28 67 34 73 L 43 68 Q 44 58 45 48 Z'),
  },
  {
    region: 'chest',
    paths: pair('M 46 52 L 68 54 L 68 77 Q 55 79 46 73 Q 44 63 46 52 Z'),
  },
  {
    region: 'biceps',
    paths: pair('M 33 74 L 42 71 L 36 107 L 25 106 Q 26 89 33 74 Z'),
  },
  {
    region: 'forearms',
    paths: pair('M 24 109 L 35 110 L 24 148 L 15 148 Q 17 127 24 109 Z'),
  },
  {
    region: 'abs',
    paths: ['M 57 80 L 83 80 L 80 125 L 60 125 Z'],
  },
  {
    region: 'obliques',
    paths: pair('M 46 78 L 55 81 L 57 124 L 48 124 Q 45 101 46 78 Z'),
  },
  {
    region: 'quads',
    paths: pair('M 45 147 L 67 151 L 63 203 L 49 203 Q 43 175 45 147 Z'),
  },
  {
    region: 'calves',
    paths: pair('M 49 216 L 61 216 L 59 259 L 51 259 Q 46 238 49 216 Z'),
  },
];

export const BACK_REGIONS: readonly RegionPathDef[] = [
  {
    region: 'traps',
    paths: ['M 61 46 L 79 46 L 96 54 L 83 68 L 70 79 L 57 68 L 44 54 Z'],
  },
  {
    region: 'shoulders',
    paths: pair('M 43 52 Q 32 52 29 60 Q 28 68 34 73 L 43 67 Z'),
  },
  {
    region: 'lats',
    paths: pair('M 44 65 L 57 71 L 68 82 L 67 100 L 52 100 Q 44 84 44 65 Z'),
  },
  {
    region: 'lowerback',
    paths: ['M 54 103 L 86 103 L 88 125 L 52 125 Z'],
  },
  {
    region: 'triceps',
    paths: pair('M 33 74 L 42 71 L 36 107 L 25 106 Q 26 89 33 74 Z'),
  },
  {
    region: 'forearms',
    paths: pair('M 24 109 L 35 110 L 24 148 L 15 148 Q 17 127 24 109 Z'),
  },
  {
    region: 'glutes',
    paths: pair('M 48 128 L 69 128 L 69 154 Q 54 156 46 147 Q 45 137 48 128 Z'),
  },
  {
    region: 'hamstrings',
    paths: pair('M 47 156 L 67 156 L 63 203 L 49 203 Q 44 180 47 156 Z'),
  },
  {
    region: 'calves',
    paths: pair('M 49 215 Q 55 212 62 216 L 60 259 L 51 259 Q 45 236 49 215 Z'),
  },
];

// ============================================================================
// Semantic Tokens & Copy Helpers (Zero Hardcoded Hex, Natural Gender-Neutral Hebrew)
// ============================================================================

export const STATUS_LABEL_HE: Record<MuscleRecoveryStatus, string> = {
  fresh: 'מוכן לאימון',
  recovering: 'בהתאוששות',
  fatigued: 'דורש מנוחה',
  untrained: 'מוכן · לא אומן השבוע',
};

export const STATUS_SHORT_HE: Record<MuscleRecoveryStatus, string> = {
  fresh: 'מוכן',
  recovering: 'בהתאוששות',
  fatigued: 'עייף',
  untrained: 'לא אומן',
};

export const LEGEND_ITEMS: readonly LegendItem[] = [
  { status: 'fresh', label: 'מוכן', range: '85%+' },
  { status: 'recovering', label: 'בהתאוששות', range: '50–84%' },
  { status: 'fatigued', label: 'עייף', range: '0–49%' },
  { status: 'untrained', label: 'לא אומן', range: '' },
];

/** SVG region fill using strictly DESIGN.md semantic tokens. */
export function regionFillColor(status: MuscleRecoveryStatus): string {
  switch (status) {
    case 'fresh':
      return 'color-mix(in srgb, var(--fs-accent) 72%, var(--fs-surface-2))';
    case 'recovering':
      return 'color-mix(in srgb, var(--fs-accent-2) 78%, var(--fs-surface-2))';
    case 'fatigued':
      return 'color-mix(in srgb, var(--fs-warn) 84%, var(--fs-surface-2))';
    case 'untrained':
      return 'var(--fs-surface-2)';
  }
}

/** Solid indicator dot / progress bar color for a recovery status. */
export function statusSwatchColor(status: MuscleRecoveryStatus): string {
  switch (status) {
    case 'fresh':
      return 'var(--fs-accent)';
    case 'recovering':
      return 'var(--fs-accent-2)';
    case 'fatigued':
      return 'var(--fs-warn)';
    case 'untrained':
      return 'var(--fs-muted)';
  }
}

/** Tinted pill background that keeps var(--fs-ink) comfortably above WCAG AAA across themes. */
export function statusBadgeBg(status: MuscleRecoveryStatus): string {
  switch (status) {
    case 'fresh':
      return 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))';
    case 'recovering':
      return 'color-mix(in srgb, var(--fs-accent-2) 15%, var(--fs-surface))';
    case 'fatigued':
      return 'color-mix(in srgb, var(--fs-warn) 16%, var(--fs-surface))';
    case 'untrained':
      return 'var(--fs-surface-2)';
  }
}

export function statusBadgeBorder(status: MuscleRecoveryStatus): string {
  switch (status) {
    case 'fresh':
      return 'color-mix(in srgb, var(--fs-accent) 44%, transparent)';
    case 'recovering':
      return 'color-mix(in srgb, var(--fs-accent-2) 44%, transparent)';
    case 'fatigued':
      return 'color-mix(in srgb, var(--fs-warn) 48%, transparent)';
    case 'untrained':
      return 'var(--color-border)';
  }
}

/** Strip trailing "| English Name" for cleaner Hebrew chip display via shared helper. */
export function formatExerciseLabel(name: string): string {
  return splitExerciseName(name).primary;
}

export function formatHoursAgo(hours: number | null): string {
  if (hours === null) return 'לא אומן ב־7 הימים האחרונים';
  if (hours < 1) return 'לפני פחות משעה';
  if (hours < 24) {
    const rounded = Math.round(hours);
    return rounded === 1 ? 'לפני שעה' : `לפני ${rounded} שע׳`;
  }
  const days = Math.round(hours / 24);
  if (days === 1) return 'אתמול';
  if (days === 2) return 'לפני יומיים';
  return `לפני ${days} ימים`;
}

/** Order quick-select muscle chips: trained (most fatigued -> freshest), then untrained. */
export function orderMuscleChips(muscles: readonly MuscleRecoveryItem[]): MuscleRecoveryItem[] {
  const trained: MuscleRecoveryItem[] = [];
  const untrained: MuscleRecoveryItem[] = [];
  for (const item of muscles) {
    if (item.status === 'untrained') {
      untrained.push(item);
    } else {
      trained.push(item);
    }
  }
  trained.sort(
    (a, b) => a.recoveryPct - b.recoveryPct || b.recentWorkingSets - a.recentWorkingSets
  );
  return [...trained, ...untrained];
}

export function getOverallRecoveryStatus(score: number): MuscleRecoveryStatus {
  if (score >= 85) return 'fresh';
  if (score >= 50) return 'recovering';
  return 'fatigued';
}
