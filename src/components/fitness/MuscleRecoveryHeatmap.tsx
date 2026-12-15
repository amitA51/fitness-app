// ============================================================================
// MuscleRecoveryHeatmap — Interactive Front + Back Per-Muscle Recovery Heatmap
// ============================================================================
// Fitbod / WHOOP-grade anatomical fatigue & readiness visualizer built on this
// app's canonical 14-region muscle taxonomy (`muscleMapData.ts`) and pure
// recovery engine (`src/services/analytics/muscleRecovery.ts`).
//
// Design & Accessibility contract:
// - Strictly tokenized Fresh Steel (light) / Obsidian (dark) / High-Contrast:
//   Fresh (>=85%) = var(--fs-accent), Recovering (50-84%) = var(--fs-accent-2),
//   Fatigued (<50%) = var(--fs-warn), Untrained = var(--fs-surface-2).
// - No purple, no PR lime (--fs-signal), no hardcoded hex, zero emojis.
// - All interactive buttons/chips >= 44px, keyboard accessible SVG regions,
//   CSS logical properties, numbers isolated with dir="ltr" + .kinetic-number,
//   and prefers-reduced-motion honored via useReducedMotion().
// ============================================================================

import { m } from 'framer-motion';
import { Activity, ChevronLeft, Clock, Dumbbell, Layers, Sparkles, X } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useId, useMemo, useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  type MuscleRecoveryItem,
  type MuscleRecoveryStatus,
  computeMuscleRecovery,
} from '../../services/analytics/muscleRecovery';
import type { WorkoutSession } from '../../types';
import { useHighContrast } from '../charts/useHighContrast';
import type { MuscleRegion } from './muscleMapData';

export interface MuscleRecoveryHeatmapProps {
  /** Completed (or mixed) workout sessions; the engine filters completed workouts from the last 7d. */
  sessions?: readonly WorkoutSession[];
  /** Optional clock override for deterministic rendering and tests. */
  now?: Date;
  /** Optional initially expanded muscle region. */
  initialSelected?: MuscleRegion | null;
  /** Optional callback fired when a muscle region is selected or cleared. */
  onSelectMuscle?: (muscle: MuscleRecoveryItem | null) => void;
  className?: string;
}

type ViewSide = 'front' | 'back';

interface RegionPathDef {
  readonly region: MuscleRegion;
  readonly paths: readonly string[];
}

// ============================================================================
// Machined Athletic SVG Anatomy (viewBox 0 0 140 276, bilateral axis x = 70)
// ============================================================================

const SVG_AXIS_X = 70;

/**
 * Reflect an absolute-command SVG path (`M`, `L`, `Q`, `C`, `Z`) horizontally
 * across `axisX` so bilateral muscle groups remain mathematically symmetric.
 */
function mirrorPathX(d: string, axisX = SVG_AXIS_X): string {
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

// Shared quiet body contour (unified athletic silhouette + head, neck, joints, hands, feet).
const SILHOUETTE_BODY_OUTLINE =
  'M 61 46 L 44 47 Q 30 48 27 59 L 23 106 L 13 148 Q 9 157 13 164 Q 19 166 23 159 L 25 148 L 36 110 L 43 74 Q 43 102 45 128 Q 43 140 43 152 Q 41 178 47 205 L 47 215 Q 44 237 49 260 L 46 270 Q 53 273 61 270 L 61 260 L 63 215 L 64 204 L 68 150 L 70 148 L 72 150 L 76 204 L 77 215 L 79 260 L 79 270 Q 87 273 94 270 L 91 260 Q 96 237 93 215 L 93 205 Q 99 178 97 152 Q 97 140 95 128 Q 97 102 97 74 L 104 110 L 115 148 L 117 159 Q 121 166 127 164 Q 131 157 127 148 L 117 106 L 113 59 Q 110 48 96 47 L 79 46 Z';
const SILHOUETTE_HEAD =
  'M 70 10 C 78 10 82 16 82 24 C 82 32 77 38 70 38 C 63 38 58 32 58 24 C 58 16 62 10 70 10 Z';
const SILHOUETTE_NECK = 'M 64 37 L 76 37 L 79 47 L 61 47 Z';
const SILHOUETTE_PELVIS_FRONT = 'M 48 128 L 92 128 L 95 144 L 74 149 L 70 146 L 66 149 L 45 144 Z';
const SILHOUETTE_HANDS = pair('M 14 150 Q 11 157 14 163 Q 19 165 22 159 L 23 150 Z');
const SILHOUETTE_KNEES = pair('M 49 205 L 62 205 L 61 214 L 50 214 Z');
const SILHOUETTE_FEET = pair('M 50 261 L 59 261 L 60 269 Q 53 272 47 269 Z');

interface HaloAnchor {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

function mirrorHalo(cx: number, cy: number, r: number): readonly HaloAnchor[] {
  return [
    { cx, cy, r },
    { cx: SVG_AXIS_X * 2 - cx, cy, r },
  ] as const;
}

const REGION_HALOS: Record<MuscleRegion, readonly HaloAnchor[]> = {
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

const FRONT_REGIONS: readonly RegionPathDef[] = [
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

const BACK_REGIONS: readonly RegionPathDef[] = [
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

const STATUS_LABEL_HE: Record<MuscleRecoveryStatus, string> = {
  fresh: 'מוכן לאימון',
  recovering: 'בהתאוששות',
  fatigued: 'דורש מנוחה',
  untrained: 'מוכן · לא אומן השבוע',
};

const STATUS_SHORT_HE: Record<MuscleRecoveryStatus, string> = {
  fresh: 'מוכן',
  recovering: 'בהתאוששות',
  fatigued: 'עייף',
  untrained: 'לא אומן',
};

/** SVG region fill using strictly DESIGN.md semantic tokens. */
function regionFillColor(status: MuscleRecoveryStatus): string {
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
function statusSwatchColor(status: MuscleRecoveryStatus): string {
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
function statusBadgeBg(status: MuscleRecoveryStatus): string {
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

function statusBadgeBorder(status: MuscleRecoveryStatus): string {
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

/** Strip trailing "| English Name" for cleaner Hebrew chip display when Hebrew exists. */
function formatExerciseLabel(name: string): string {
  const pipeIdx = name.indexOf('|');
  if (pipeIdx === -1) return name;
  const he = name.slice(0, pipeIdx).trim();
  return he || name;
}

function formatHoursAgo(hours: number | null): string {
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

/** Router-safe action link (uses react-router Link when inside Router, plain <a> otherwise). */
function ActionLink({
  to,
  className,
  style,
  children,
}: {
  to: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return (
      <Link to={to} className={className} style={style}>
        {children}
      </Link>
    );
  }
  return (
    <a href={to} className={className} style={style}>
      {children}
    </a>
  );
}

// ============================================================================
// Interactive Anatomical Figure
// ============================================================================

interface AnatomyFigureProps {
  side: ViewSide;
  caption: string;
  byId: Record<MuscleRegion, MuscleRecoveryItem>;
  selectedRegion: MuscleRegion | null;
  onSelect: (region: MuscleRegion) => void;
  reduced: boolean;
  highContrast: boolean;
  decorativeOnly?: boolean;
}

const AnatomyFigure = memo(function AnatomyFigure({
  side,
  caption,
  byId,
  selectedRegion,
  onSelect,
  reduced,
  highContrast,
  decorativeOnly = false,
}: AnatomyFigureProps) {
  const uid = useId();
  const regions = side === 'front' ? FRONT_REGIONS : BACK_REGIONS;
  const [focusedRegion, setFocusedRegion] = useState<MuscleRegion | null>(null);

  const haloGradId = `mrh-halo-${side}-${uid}`;
  const hcHatchId = `mrh-hatch-${side}-${uid}`;
  const hcDotsId = `mrh-dots-${side}-${uid}`;

  const selectedInThisSide = useMemo(
    () =>
      !decorativeOnly && selectedRegion && regions.some((r) => r.region === selectedRegion)
        ? selectedRegion
        : null,
    [decorativeOnly, selectedRegion, regions]
  );

  const selectedItem = selectedInThisSide ? byId[selectedInThisSide] : null;
  const haloAnchors = selectedInThisSide ? REGION_HALOS[selectedInThisSide] : [];

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<SVGGElement>, region: MuscleRegion) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(region);
      }
    },
    [onSelect]
  );

  return (
    <div className="flex flex-col items-center gap-1.5 flex-1 min-w-0">
      <svg
        viewBox="0 0 140 276"
        aria-hidden={decorativeOnly || undefined}
        role={decorativeOnly ? undefined : 'group'}
        aria-label={decorativeOnly ? undefined : `מפת שרירים — ${caption}`}
        className="w-full max-w-[152px] sm:max-w-[166px] h-auto block select-none"
        style={{ overflow: 'visible' }}
      >
        <title>{caption}</title>

        <defs>
          {selectedItem && !highContrast && (
            <radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
              <stop
                offset="0%"
                stopColor={statusSwatchColor(selectedItem.status)}
                stopOpacity={0.38}
              />
              <stop
                offset="55%"
                stopColor={statusSwatchColor(selectedItem.status)}
                stopOpacity={0.14}
              />
              <stop
                offset="100%"
                stopColor={statusSwatchColor(selectedItem.status)}
                stopOpacity={0}
              />
            </radialGradient>
          )}
          {/* Accessible High-Contrast geometric texture patterns (color-independent status cues) */}
          <pattern
            id={hcHatchId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--fs-surface)" strokeWidth="1.9" />
          </pattern>
          <pattern id={hcDotsId} width="5.5" height="5.5" patternUnits="userSpaceOnUse">
            <circle cx="2.75" cy="2.75" r="1.2" fill="var(--fs-surface)" />
          </pattern>
        </defs>

        {/* Subtle unified athletic body contour outline behind all muscle plates */}
        <path
          d={SILHOUETTE_BODY_OUTLINE}
          fill={highContrast ? 'none' : 'var(--fs-surface-2)'}
          fillOpacity={decorativeOnly ? 0.22 : 0.34}
          stroke={highContrast ? 'var(--color-border)' : 'var(--color-border-strong)'}
          strokeOpacity={highContrast ? 0.72 : 0.44}
          strokeWidth={highContrast ? 1.5 : 1.1}
          strokeLinejoin="round"
          pointerEvents="none"
        />

        {/* Quiet anatomical frame (head, neck, joints, hands, feet) */}
        <g
          fill="var(--fs-surface-2)"
          stroke={highContrast ? 'var(--color-border)' : 'var(--fs-surface)'}
          strokeWidth={highContrast ? 1.25 : 1.1}
          opacity={decorativeOnly ? 0.65 : highContrast ? 0.95 : 0.85}
          pointerEvents="none"
        >
          <path d={SILHOUETTE_HEAD} />
          <path d={SILHOUETTE_NECK} />
          {side === 'front' && <path d={SILHOUETTE_PELVIS_FRONT} />}
          {SILHOUETTE_HANDS.map((d) => (
            <path key={d} d={d} />
          ))}
          {SILHOUETTE_KNEES.map((d) => (
            <path key={d} d={d} />
          ))}
          {SILHOUETTE_FEET.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>

        {/* Quiet anatomical centerline cue (sternum/collarbone front, spine back) */}
        {!decorativeOnly && (
          <g
            stroke={highContrast ? 'var(--color-border)' : 'var(--color-border-strong)'}
            strokeOpacity={highContrast ? 0.35 : 0.24}
            strokeWidth={0.9}
            strokeLinecap="round"
            pointerEvents="none"
          >
            {side === 'front' ? (
              <path d="M 56 49 Q 70 52 84 49" fill="none" />
            ) : (
              <line x1={70} y1={48} x2={70} y2={125} strokeDasharray="2 3" />
            )}
          </g>
        )}

        {/* Smooth radial highlight halo behind the selected muscle region */}
        {selectedItem && !highContrast && (
          <g pointerEvents="none">
            {haloAnchors.map((anchor) => (
              <circle
                key={`${anchor.cx}-${anchor.cy}`}
                cx={anchor.cx}
                cy={anchor.cy}
                r={anchor.r}
                fill={`url(#${haloGradId})`}
                style={{
                  transition: reduced ? 'none' : 'opacity 200ms var(--ease-out)',
                }}
              />
            ))}
          </g>
        )}

        {/* Interactive muscle plates */}
        {regions.map(({ region, paths }) => {
          const item = byId[region];
          const isSelected = !decorativeOnly && selectedRegion === region;
          const isFocused = !decorativeOnly && focusedRegion === region;
          const isDimmed = !decorativeOnly && selectedRegion !== null && !isSelected && !isFocused;
          const fill = decorativeOnly
            ? 'var(--fs-surface-2)'
            : highContrast && item.status !== 'untrained'
              ? statusSwatchColor(item.status)
              : regionFillColor(item.status);
          const stroke =
            isSelected || isFocused
              ? 'var(--fs-ink)'
              : highContrast
                ? 'var(--color-border)'
                : 'var(--fs-surface)';
          const strokeWidth = isSelected || isFocused ? 2.4 : highContrast ? 1.5 : 1.25;
          const hcPatternOverlay =
            highContrast && !decorativeOnly
              ? item.status === 'fatigued'
                ? `url(#${hcHatchId})`
                : item.status === 'recovering'
                  ? `url(#${hcDotsId})`
                  : null
              : null;

          if (decorativeOnly) {
            return (
              <g
                key={region}
                fill={fill}
                stroke="var(--fs-surface)"
                strokeWidth={1.1}
                opacity={0.7}
              >
                {paths.map((d) => (
                  <path key={d} d={d} />
                ))}
              </g>
            );
          }

          return (
            <g
              key={region}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              aria-label={`${item.nameHe}: ${item.recoveryPct}% התאוששות (${STATUS_LABEL_HE[item.status]})`}
              data-muscle-region={region}
              data-status={item.status}
              onClick={() => onSelect(region)}
              onFocus={() => setFocusedRegion(region)}
              onBlur={() => setFocusedRegion((prev) => (prev === region ? null : prev))}
              onKeyDown={(e) => handleKeyDown(e, region)}
              className="cursor-pointer focus-ring"
              style={{
                opacity: isDimmed ? (highContrast ? 0.72 : 0.64) : 1,
                transition: reduced ? 'none' : 'opacity 180ms var(--ease-out)',
              }}
            >
              {paths.map((d) => (
                <path
                  key={d}
                  d={d}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeLinejoin="round"
                  style={{
                    transition: reduced
                      ? 'none'
                      : 'fill 220ms var(--ease-out), stroke 160ms var(--ease-out)',
                  }}
                />
              ))}
              {hcPatternOverlay &&
                paths.map((d) => (
                  <path key={`hc-${d}`} d={d} fill={hcPatternOverlay} pointerEvents="none" />
                ))}
              {/* Subtle midline separation ticks on abs for crisp athletic geometry */}
              {region === 'abs' && (
                <g stroke="var(--fs-surface)" strokeWidth={1} opacity={0.55} pointerEvents="none">
                  <line x1={70} y1={82} x2={70} y2={123} />
                  <line x1={59} y1={95} x2={81} y2={95} />
                  <line x1={60} y1={110} x2={80} y2={110} />
                </g>
              )}
            </g>
          );
        })}
      </svg>

      <span
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--fs-muted)',
        }}
      >
        {caption}
      </span>
    </div>
  );
});

// ============================================================================
// Main Component
// ============================================================================

const LEGEND_ITEMS: readonly { status: MuscleRecoveryStatus; label: string; range: string }[] = [
  { status: 'fresh', label: 'מוכן', range: '85%+' },
  { status: 'recovering', label: 'בהתאוששות', range: '50–84%' },
  { status: 'fatigued', label: 'עייף', range: '0–49%' },
  { status: 'untrained', label: 'לא אומן', range: '' },
];

const EMPTY_SESSIONS: readonly WorkoutSession[] = [];

export const MuscleRecoveryHeatmap = memo(function MuscleRecoveryHeatmap({
  sessions = EMPTY_SESSIONS,
  now,
  initialSelected = null,
  onSelectMuscle,
  className,
}: MuscleRecoveryHeatmapProps) {
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();
  const isWide = useMediaQuery('(min-width: 640px)');

  const [activeSide, setActiveSide] = useState<ViewSide>('front');
  const [selectedRegion, setSelectedRegion] = useState<MuscleRegion | null>(initialSelected);
  const [showAllChips, setShowAllChips] = useState(false);

  const report = useMemo(() => computeMuscleRecovery(sessions, now), [sessions, now]);
  const selectedItem = selectedRegion ? report.byId[selectedRegion] : null;

  const handleSelectRegion = useCallback(
    (region: MuscleRegion, syncSide = false) => {
      setSelectedRegion((prev) => {
        const next = prev === region ? null : region;
        onSelectMuscle?.(next ? report.byId[next] : null);
        return next;
      });
      if (syncSide) {
        const item = report.byId[region];
        if (item.side === 'front' || item.side === 'back') {
          setActiveSide(item.side);
        }
      }
    },
    [onSelectMuscle, report.byId]
  );

  const handleFigureSelect = useCallback(
    (region: MuscleRegion) => {
      handleSelectRegion(region, false);
    },
    [handleSelectRegion]
  );

  const handleClearSelection = useCallback(() => {
    setSelectedRegion(null);
    onSelectMuscle?.(null);
  }, [onSelectMuscle]);

  const handleSideKeyDown = useCallback((e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveSide((prev) => (prev === 'front' ? 'back' : 'front'));
    }
  }, []);

  // Quick-select muscle chips: trained muscles first (most fatigued -> freshest),
  // followed by untrained muscles by priority.
  const orderedChips = useMemo(() => {
    const trained = report.muscles
      .filter((m) => m.status !== 'untrained')
      .sort((a, b) => a.recoveryPct - b.recoveryPct || b.recentWorkingSets - a.recentWorkingSets);
    const untrained = report.muscles.filter((m) => m.status === 'untrained');
    return [...trained, ...untrained];
  }, [report.muscles]);

  const visibleChips = showAllChips ? orderedChips : orderedChips.slice(0, 6);
  const topReady = useMemo(() => report.readyToTrain.slice(0, 5), [report.readyToTrain]);

  const overallStatus: MuscleRecoveryStatus =
    report.overallScore >= 85 ? 'fresh' : report.overallScore >= 50 ? 'recovering' : 'fatigued';

  return (
    <section
      dir="rtl"
      aria-label="מפת התאוששות שרירים"
      className={className}
      style={{
        background: 'var(--fs-surface)',
        borderRadius: 'var(--radius-2xl)',
        border: highContrast ? '2px solid var(--color-border)' : '1px solid var(--color-border)',
        boxShadow: highContrast ? 'none' : 'var(--shadow-card)',
        padding: 20,
        color: 'var(--fs-ink)',
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Activity size={16} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
            <h3
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 18,
                fontWeight: 700,
                lineHeight: 1.25,
                color: 'var(--fs-heading)',
                margin: 0,
              }}
            >
              מפת התאוששות שרירים
            </h3>
          </div>
          <p
            style={{
              fontSize: 12.5,
              color: 'var(--fs-muted)',
              margin: '4px 0 0',
              lineHeight: 1.4,
            }}
          >
            {report.hasRecentWorkouts
              ? 'הערכת עומס והתאוששות לפי 7 הימים האחרונים'
              : 'מעקב אוטומטי אחר התאוששות כל קבוצת שרירים'}
          </p>
        </div>

        {report.hasRecentWorkouts && (
          <div
            className="shrink-0 flex flex-col items-end"
            aria-label={`מוכנות כללית: ${report.overallScore}%`}
          >
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1"
              style={{
                background: statusBadgeBg(overallStatus),
                border: `1px solid ${statusBadgeBorder(overallStatus)}`,
                color: 'var(--fs-ink)',
              }}
            >
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: statusSwatchColor(overallStatus) }}
              />
              <span
                dir="ltr"
                className="kinetic-number font-bold"
                style={{ fontSize: 14, lineHeight: 1 }}
              >
                {report.overallScore}%
              </span>
            </span>
            <span style={{ fontSize: 11, color: 'var(--fs-muted)', marginTop: 4 }}>
              מוכנות כללית
            </span>
          </div>
        )}
      </div>

      {/* Empty State for brand-new users */}
      {!report.hasRecentWorkouts ? (
        <div
          className="flex flex-col items-center text-center py-4 px-2 gap-4"
          data-testid="muscle-recovery-empty"
        >
          <div className="flex items-center justify-center gap-6 w-full max-w-[260px]">
            <AnatomyFigure
              side="front"
              caption="חזית"
              byId={report.byId}
              selectedRegion={null}
              onSelect={handleSelectRegion}
              reduced={reduced}
              highContrast={highContrast}
              decorativeOnly
            />
            <AnatomyFigure
              side="back"
              caption="גב"
              byId={report.byId}
              selectedRegion={null}
              onSelect={handleSelectRegion}
              reduced={reduced}
              highContrast={highContrast}
              decorativeOnly
            />
          </div>

          <div className="max-w-[320px] space-y-1.5">
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--fs-ink)',
                margin: 0,
              }}
            >
              מפת השרירים תתעדכן לאחר האימון הראשון
            </p>
            <p
              style={{
                fontSize: 13,
                lineHeight: 1.6,
                color: 'var(--fs-muted)',
                margin: 0,
              }}
            >
              אחרי תיעוד אימון כוח, כל קבוצת שרירים תיצבע אוטומטית לפי נפח הסטים וזמן ההתאוששות שלה
              כדי לעזור לבחור מה לאמן היום.
            </p>
          </div>

          <ActionLink
            to="/templates"
            className="focus-ring inline-flex items-center justify-center gap-2 rounded-full px-6 font-semibold whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              minHeight: 44,
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              fontSize: 14,
              textDecoration: 'none',
              transition: reduced ? 'none' : 'transform 120ms var(--ease-out)',
            }}
          >
            <Dumbbell size={16} aria-hidden="true" />
            <span>בחירת תבנית אימון</span>
          </ActionLink>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Mobile Front / Back Segmented Toggle */}
          {!isWide && (
            <div
              role="tablist"
              aria-label="בחירת צד הגוף"
              className="grid grid-cols-2 gap-1 p-1 rounded-full"
              style={{
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
              }}
            >
              {(
                [
                  { id: 'front', label: 'חזית' },
                  { id: 'back', label: 'גב' },
                ] as const
              ).map((tab) => {
                const active = activeSide === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveSide(tab.id)}
                    onKeyDown={handleSideKeyDown}
                    className="focus-ring rounded-full font-semibold whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                    style={{
                      minHeight: 44,
                      fontSize: 13.5,
                      border: active ? '1px solid var(--color-border)' : '1px solid transparent',
                      background: active ? 'var(--fs-surface)' : 'transparent',
                      color: active ? 'var(--fs-ink)' : 'var(--fs-muted)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                      cursor: 'pointer',
                      transition: reduced
                        ? 'none'
                        : 'background 180ms var(--ease-out), color 160ms var(--ease-out), transform 100ms ease',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Legend */}
          <div
            className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5"
            aria-label="מקרא צבעי התאוששות"
          >
            {LEGEND_ITEMS.map((entry) => (
              <div key={entry.status} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      highContrast && entry.status !== 'untrained'
                        ? statusSwatchColor(entry.status)
                        : regionFillColor(entry.status),
                    backgroundImage: highContrast
                      ? entry.status === 'fatigued'
                        ? 'repeating-linear-gradient(45deg, transparent 0 2px, var(--fs-surface) 2px 3.5px)'
                        : entry.status === 'recovering'
                          ? 'radial-gradient(var(--fs-surface) 1px, transparent 1.2px)'
                          : undefined
                      : undefined,
                    backgroundSize:
                      highContrast && entry.status === 'recovering' ? '4px 4px' : undefined,
                    border: highContrast
                      ? '1.5px solid var(--color-border)'
                      : '1px solid var(--color-border)',
                  }}
                />
                <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-ink)' }}>
                  {entry.label}
                </span>
                {entry.range && (
                  <bdo
                    dir="ltr"
                    className="kinetic-number"
                    style={{ fontSize: 10.5, color: 'var(--fs-muted)' }}
                  >
                    {entry.range}
                  </bdo>
                )}
              </div>
            ))}
          </div>

          {/* Interactive SVG Body Map */}
          {isWide ? (
            <div className="flex items-start justify-center gap-6 py-1">
              <AnatomyFigure
                side="front"
                caption="חזית"
                byId={report.byId}
                selectedRegion={selectedRegion}
                onSelect={handleFigureSelect}
                reduced={reduced}
                highContrast={highContrast}
              />
              <AnatomyFigure
                side="back"
                caption="גב"
                byId={report.byId}
                selectedRegion={selectedRegion}
                onSelect={handleFigureSelect}
                reduced={reduced}
                highContrast={highContrast}
              />
            </div>
          ) : (
            <m.div
              key={activeSide}
              initial={reduced ? false : { opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={reduced ? { duration: 0 } : { duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className="flex items-start justify-center py-1"
            >
              <AnatomyFigure
                side={activeSide}
                caption={activeSide === 'front' ? 'חזית' : 'גב'}
                byId={report.byId}
                selectedRegion={selectedRegion}
                onSelect={handleFigureSelect}
                reduced={reduced}
                highContrast={highContrast}
              />
            </m.div>
          )}

          {/* Inline Detail Panel (Level 2 container — no deeper nesting) */}
          {selectedItem ? (
            <m.div
              key={selectedItem.id}
              initial={reduced ? false : { opacity: 0, y: 4, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={reduced ? { duration: 0 } : { duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              role="region"
              aria-live="polite"
              aria-label={`פירוט התאוששות: ${selectedItem.nameHe}`}
              data-testid="muscle-detail-panel"
              style={{
                background: 'var(--fs-bg)',
                borderRadius: 'var(--radius-xl)',
                border: highContrast
                  ? '2px solid var(--color-border)'
                  : '1px solid var(--color-border)',
                padding: 16,
              }}
            >
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 16,
                        fontWeight: 700,
                        color: 'var(--fs-ink)',
                        margin: 0,
                      }}
                    >
                      {selectedItem.nameHe}
                    </h4>
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5"
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        background: statusBadgeBg(selectedItem.status),
                        border: `1px solid ${statusBadgeBorder(selectedItem.status)}`,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: statusSwatchColor(selectedItem.status) }}
                      />
                      {STATUS_LABEL_HE[selectedItem.status]}
                    </span>
                  </div>
                  <p style={{ fontSize: 12, color: 'var(--fs-muted)', margin: '4px 0 0' }}>
                    {formatHoursAgo(selectedItem.hoursSinceTrained)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleClearSelection}
                  aria-label="סגירת פירוט שריר"
                  className="focus-ring inline-flex items-center justify-center rounded-full shrink-0 active:scale-[0.96] motion-reduce:active:scale-100"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    background: 'var(--fs-surface)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--fs-ink)',
                    cursor: 'pointer',
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>

              {/* Recovery progress track (GPU scaleX anchored at inline-start in RTL) */}
              <div
                aria-hidden="true"
                className="w-full h-2 rounded-full overflow-hidden mb-3"
                style={{
                  background: 'var(--fs-surface-2)',
                  border: highContrast ? '1px solid var(--color-border)' : undefined,
                }}
              >
                <div
                  className="w-full h-full rounded-full"
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(1, selectedItem.recoveryPct / 100))})`,
                    transformOrigin: 'var(--progress-fill-origin-inline-start)',
                    background: statusSwatchColor(selectedItem.status),
                    transition: reduced ? 'none' : 'transform 260ms var(--ease-out)',
                  }}
                />
              </div>

              {/* Flat 3-column metrics strip with hairline dividers */}
              <div
                className="grid grid-cols-3 gap-2 py-2.5 mb-3"
                style={{
                  borderTop: '1px solid var(--color-border)',
                  borderBottom: '1px solid var(--color-border)',
                }}
              >
                <div className="min-w-0 text-start">
                  <div style={{ fontSize: 11, color: 'var(--fs-muted)', marginBottom: 2 }}>
                    התאוששות
                  </div>
                  <div className="font-bold" style={{ fontSize: 16, color: 'var(--fs-ink)' }}>
                    <span dir="ltr" className="kinetic-number">
                      {selectedItem.recoveryPct}%
                    </span>
                  </div>
                </div>

                <div
                  className="min-w-0 ps-2 text-start"
                  style={{ borderInlineStart: '1px solid var(--color-border)' }}
                >
                  <div
                    className="flex items-center gap-1"
                    style={{ fontSize: 11, color: 'var(--fs-muted)', marginBottom: 2 }}
                  >
                    <Clock size={11} aria-hidden="true" />
                    <span>להתאוששות מלאה</span>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fs-ink)' }}>
                    {selectedItem.hoursUntilFresh === 0 ? (
                      'מוכן עכשיו'
                    ) : (
                      <>
                        עוד{' '}
                        <span dir="ltr" className="kinetic-number">
                          {selectedItem.hoursUntilFresh}
                        </span>{' '}
                        שע׳
                      </>
                    )}
                  </div>
                </div>

                <div
                  className="min-w-0 ps-2 text-start"
                  style={{ borderInlineStart: '1px solid var(--color-border)' }}
                >
                  <div
                    className="flex items-center gap-1"
                    style={{ fontSize: 11, color: 'var(--fs-muted)', marginBottom: 2 }}
                  >
                    <Layers size={11} aria-hidden="true" />
                    <span>סטים (7 ימים)</span>
                  </div>
                  <div className="font-bold" style={{ fontSize: 16, color: 'var(--fs-ink)' }}>
                    <span dir="ltr" className="kinetic-number">
                      {selectedItem.recentWorkingSets}
                    </span>
                  </div>
                </div>
              </div>

              {/* Last trained exercises */}
              {selectedItem.lastExercises.length > 0 && (
                <div className="mb-3">
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: 'var(--fs-muted)',
                      marginBottom: 6,
                    }}
                  >
                    תרגילים אחרונים
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedItem.lastExercises.slice(0, 4).map((exName) => (
                      <span
                        key={exName}
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          padding: '4px 10px',
                          borderRadius: 'var(--radius-full)',
                          background: 'var(--fs-surface)',
                          border: '1px solid var(--color-border)',
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {formatExerciseLabel(exName)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* 1-tap Templates CTA */}
              <ActionLink
                to={`/templates?muscle=${encodeURIComponent(selectedItem.id)}`}
                className="focus-ring w-full inline-flex items-center justify-center gap-2 rounded-full px-5 font-semibold whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  minHeight: 48,
                  background: 'var(--btn-primary-bg)',
                  color: 'var(--btn-primary-text)',
                  fontSize: 14.5,
                  textDecoration: 'none',
                  transition: reduced ? 'none' : 'transform 120ms var(--ease-out)',
                }}
              >
                <span>תבניות לשריר הזה</span>
                <ChevronLeft size={16} aria-hidden="true" />
              </ActionLink>
            </m.div>
          ) : (
            <p
              className="text-center"
              style={{ fontSize: 12, color: 'var(--fs-muted)', margin: 0 }}
            >
              לחיצה על אזור במפה או על אחד השרירים למטה תציג פירוט מלא
            </p>
          )}

          {/* Quick Muscle Pill Chips */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--fs-muted)' }}>
                פירוט לפי שריר
              </span>
              {orderedChips.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllChips((prev) => !prev)}
                  className="focus-ring rounded-full px-3 font-semibold whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                  style={{
                    minHeight: 44,
                    fontSize: 12,
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--fs-link)',
                    cursor: 'pointer',
                  }}
                >
                  {showAllChips ? 'הצגת פחות' : `כל השרירים (${orderedChips.length})`}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-label="בחירת קבוצת שרירים">
              {visibleChips.map((muscle) => {
                const isSelected = selectedRegion === muscle.id;
                return (
                  <button
                    key={muscle.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectRegion(muscle.id, true)}
                    className="focus-ring inline-flex items-center gap-2 rounded-full px-3.5 whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                    style={{
                      minHeight: 44,
                      fontSize: 12.5,
                      fontWeight: isSelected ? 700 : 600,
                      background: isSelected ? statusBadgeBg(muscle.status) : 'var(--fs-bg)',
                      border: isSelected
                        ? '1.5px solid var(--fs-edge)'
                        : '1px solid var(--color-border)',
                      color: 'var(--fs-ink)',
                      cursor: 'pointer',
                      transition: reduced
                        ? 'none'
                        : 'background 160ms var(--ease-out), border-color 160ms var(--ease-out), transform 100ms ease',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: statusSwatchColor(muscle.status) }}
                    />
                    <span>{muscle.nameHe}</span>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{ fontSize: 11.5, color: 'var(--fs-muted)' }}
                    >
                      {muscle.recoveryPct}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ready To Train Today Strip */}
          <div
            data-testid="ready-to-train-strip"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
              borderRadius: 'var(--radius-xl)',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 30%, transparent)',
              padding: 14,
            }}
          >
            <div className="flex items-center gap-1.5 mb-2.5">
              <Sparkles size={14} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--fs-accent-text)',
                }}
              >
                מוכן לאימון היום
              </span>
            </div>

            {topReady.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {topReady.map((muscle) => (
                  <button
                    key={muscle.id}
                    type="button"
                    onClick={() => handleSelectRegion(muscle.id, true)}
                    aria-label={`${muscle.nameHe}: ${muscle.recoveryPct}% (${STATUS_SHORT_HE[muscle.status]})`}
                    className="focus-ring inline-flex items-center gap-1.5 rounded-full px-3.5 whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                    style={{
                      minHeight: 44,
                      fontSize: 12.5,
                      fontWeight: 600,
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--fs-ink)',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: 'var(--fs-accent)' }}
                    />
                    <span>{muscle.nameHe}</span>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{ fontSize: 11.5, color: 'var(--fs-accent-text)', fontWeight: 700 }}
                    >
                      {muscle.recoveryPct}%
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 12.5, color: 'var(--fs-ink)', margin: 0, lineHeight: 1.55 }}>
                כל קבוצות השרירים בעומס כרגע — יום מנוחה או תנועתיות קלה יתרמו להתאוששות מיטבית.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
});

export default MuscleRecoveryHeatmap;
