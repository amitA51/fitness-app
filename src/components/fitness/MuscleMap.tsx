// ============================================================================
// MuscleMap — front + back body diagram highlighting the muscles an exercise
// works. Fresh, dependency-free SVG built from this app's own muscle taxonomy
// (see muscleMapData.ts).
//
// Fresh Steel / Obsidian: tokenized for light + dark + high-contrast. Primary
// muscles fill with the mint accent, secondary muscles with a softened accent,
// the rest of the body reads as a faint --fs-surface-2 silhouette.
// ============================================================================

import type React from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { translateMuscle } from '../../constants/muscleNames';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { cn } from '../../utils/styles';
import { useHighContrast } from '../charts/useHighContrast';
import './muscle-heatmap.css';
import {
  type MuscleRegion,
  REGION_LABEL_HE,
  REGION_TO_COARSE_MUSCLE,
  regionsForMuscles,
} from './muscleMapData';

type Ellipse = { t: 'e'; cx: number; cy: number; rx: number; ry: number };
type Rect = { t: 'r'; x: number; y: number; w: number; h: number; rx?: number };
type Shape = (Ellipse | Rect) & { region: MuscleRegion | null };

interface ShapeGroup {
  readonly key: string;
  readonly region: MuscleRegion | null;
  readonly shapes: readonly Shape[];
}

// Stylized anatomy, viewBox 0 0 100 250, body centred on x=50. region:null is
// decorative (head/neck/pelvis) and always reads as the faint silhouette.
const FRONT: Shape[] = [
  { region: null, t: 'e', cx: 50, cy: 21, rx: 12, ry: 13 }, // head
  { region: null, t: 'r', x: 45, y: 31, w: 10, h: 8 }, // neck
  { region: 'shoulders', t: 'e', cx: 31, cy: 50, rx: 11, ry: 9 },
  { region: 'shoulders', t: 'e', cx: 69, cy: 50, rx: 11, ry: 9 },
  { region: 'chest', t: 'e', cx: 41, cy: 64, rx: 12, ry: 9 },
  { region: 'chest', t: 'e', cx: 59, cy: 64, rx: 12, ry: 9 },
  { region: 'biceps', t: 'e', cx: 22, cy: 74, rx: 7, ry: 15 },
  { region: 'biceps', t: 'e', cx: 78, cy: 74, rx: 7, ry: 15 },
  { region: 'forearms', t: 'e', cx: 17, cy: 104, rx: 6, ry: 16 },
  { region: 'forearms', t: 'e', cx: 83, cy: 104, rx: 6, ry: 16 },
  { region: 'abs', t: 'r', x: 41, y: 76, w: 18, h: 30, rx: 5 },
  { region: 'obliques', t: 'e', cx: 35, cy: 90, rx: 4, ry: 13 },
  { region: 'obliques', t: 'e', cx: 65, cy: 90, rx: 4, ry: 13 },
  { region: null, t: 'r', x: 39, y: 114, w: 22, h: 22, rx: 6 }, // pelvis
  { region: 'quads', t: 'e', cx: 40, cy: 162, rx: 10, ry: 30 },
  { region: 'quads', t: 'e', cx: 60, cy: 162, rx: 10, ry: 30 },
  { region: 'calves', t: 'e', cx: 41, cy: 214, rx: 8, ry: 22 },
  { region: 'calves', t: 'e', cx: 59, cy: 214, rx: 8, ry: 22 },
];

const BACK: Shape[] = [
  { region: null, t: 'e', cx: 50, cy: 21, rx: 12, ry: 13 }, // head
  { region: null, t: 'r', x: 45, y: 31, w: 10, h: 8 }, // neck
  { region: 'traps', t: 'e', cx: 50, cy: 47, rx: 17, ry: 9 },
  { region: 'lats', t: 'e', cx: 41, cy: 68, rx: 11, ry: 15 },
  { region: 'lats', t: 'e', cx: 59, cy: 68, rx: 11, ry: 15 },
  { region: 'lowerback', t: 'r', x: 42, y: 88, w: 16, h: 18, rx: 4 },
  { region: 'triceps', t: 'e', cx: 22, cy: 74, rx: 7, ry: 15 },
  { region: 'triceps', t: 'e', cx: 78, cy: 74, rx: 7, ry: 15 },
  { region: 'forearms', t: 'e', cx: 17, cy: 104, rx: 6, ry: 16 },
  { region: 'forearms', t: 'e', cx: 83, cy: 104, rx: 6, ry: 16 },
  { region: 'glutes', t: 'e', cx: 41, cy: 128, rx: 11, ry: 11 },
  { region: 'glutes', t: 'e', cx: 59, cy: 128, rx: 11, ry: 11 },
  { region: 'hamstrings', t: 'e', cx: 40, cy: 168, rx: 10, ry: 27 },
  { region: 'hamstrings', t: 'e', cx: 60, cy: 168, rx: 10, ry: 27 },
  { region: 'calves', t: 'e', cx: 41, cy: 216, rx: 8, ry: 22 },
  { region: 'calves', t: 'e', cx: 59, cy: 216, rx: 8, ry: 22 },
];

/**
 * Group contiguous shapes that belong to the same anatomical region so paired
 * bilateral muscles (pecs, biceps, quads, etc.) share one paint group and one
 * accessible keyboard button without altering z-order.
 */
function groupShapes(shapes: readonly Shape[]): readonly ShapeGroup[] {
  const groups: ShapeGroup[] = [];
  for (const shape of shapes) {
    const prev = groups[groups.length - 1];
    if (prev && prev.region === shape.region) {
      (prev.shapes as Shape[]).push(shape);
    } else {
      const key = shape.region ? `region-${shape.region}` : `deco-${groups.length}`;
      groups.push({ key, region: shape.region, shapes: [shape] });
    }
  }
  return groups;
}

const FRONT_GROUPS = groupShapes(FRONT);
const BACK_GROUPS = groupShapes(BACK);

function shapeKey(s: Shape): string {
  return s.t === 'e' ? `e-${s.cx}-${s.cy}-${s.rx}-${s.ry}` : `r-${s.x}-${s.y}-${s.w}-${s.h}`;
}

function renderSvgShape(
  s: Shape,
  props: {
    fill: string;
    stroke: string;
    strokeWidth: number;
    strokeDasharray?: string;
    className: string;
  }
) {
  const key = shapeKey(s);
  return s.t === 'e' ? (
    <ellipse key={key} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} {...props} />
  ) : (
    <rect key={key} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx ?? 0} {...props} />
  );
}

function fillFor(
  region: MuscleRegion | null,
  primary: Set<MuscleRegion>,
  secondary: Set<MuscleRegion>
): string {
  if (region && primary.has(region)) return 'var(--fs-accent)';
  if (region && secondary.has(region)) {
    return 'color-mix(in srgb, var(--fs-accent) 42%, var(--fs-surface-2))';
  }
  return 'var(--fs-surface-2)';
}

function StaticBodyView({
  shapes,
  primary,
  secondary,
  caption,
  reduced,
  highContrast,
  size,
  accessibleLabel,
}: {
  shapes: Shape[];
  primary: Set<MuscleRegion>;
  secondary: Set<MuscleRegion>;
  caption: string;
  reduced: boolean;
  highContrast: boolean;
  size: 'compact' | 'interactive';
  accessibleLabel?: string;
}) {
  const svgSizeClass =
    size === 'interactive'
      ? 'w-[116px] sm:w-[136px] h-auto block max-w-full'
      : 'w-[78px] lg:w-[104px] h-auto block max-w-full';

  return (
    <div className={reduced ? 'muscle-map-view mrh-reduced' : 'muscle-map-view'}>
      <svg
        viewBox="0 0 100 250"
        role={accessibleLabel ? 'img' : undefined}
        aria-label={accessibleLabel}
        aria-hidden={accessibleLabel ? undefined : true}
        className={svgSizeClass}
      >
        <title>{accessibleLabel ?? caption}</title>
        {shapes.map((s) => {
          const isPrimary = Boolean(s.region && primary.has(s.region));
          const isSecondary = Boolean(s.region && secondary.has(s.region));
          const fill = fillFor(s.region, primary, secondary);
          const stroke = highContrast
            ? isPrimary || isSecondary
              ? 'var(--fs-ink)'
              : 'var(--color-border)'
            : 'var(--fs-surface)';
          return renderSvgShape(s, {
            fill,
            stroke,
            strokeWidth: isPrimary ? 1.2 : 0.8,
            strokeDasharray: highContrast && isSecondary ? '3 2' : undefined,
            className: 'muscle-map-shape',
          });
        })}
      </svg>
      <span className="muscle-map-caption">{caption}</span>
    </div>
  );
}

function InteractiveBodyView({
  groups,
  primary,
  secondary,
  selectedRegion,
  hoveredRegion,
  focusedRegion,
  caption,
  reduced,
  highContrast,
  size,
  onSelectRegion,
  onHoverRegion,
  onFocusRegion,
  onBlurRegion,
  onPointerType,
}: {
  groups: readonly ShapeGroup[];
  primary: Set<MuscleRegion>;
  secondary: Set<MuscleRegion>;
  selectedRegion: MuscleRegion | null;
  hoveredRegion: MuscleRegion | null;
  focusedRegion: MuscleRegion | null;
  caption: string;
  reduced: boolean;
  highContrast: boolean;
  size: 'compact' | 'interactive';
  onSelectRegion: (region: MuscleRegion) => void;
  onHoverRegion: (region: MuscleRegion | null) => void;
  onFocusRegion: (region: MuscleRegion) => void;
  onBlurRegion: (region: MuscleRegion) => void;
  onPointerType: (pointerType: string) => void;
}) {
  const hasAnySelected = selectedRegion !== null || primary.size > 0;

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<SVGGElement>, region: MuscleRegion) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectRegion(region);
      }
    },
    [onSelectRegion]
  );

  const svgClass = cn(
    size === 'interactive'
      ? 'w-[116px] sm:w-[136px] h-auto block max-w-full'
      : 'w-[78px] lg:w-[104px] h-auto block max-w-full',
    'select-none muscle-map-svg--interactive'
  );

  return (
    <div className={reduced ? 'muscle-map-view mrh-reduced' : 'muscle-map-view'}>
      <svg
        viewBox="0 0 100 250"
        role="group"
        aria-label={`מפת שרירים: ${caption}`}
        className={svgClass}
      >
        <title>{caption}</title>
        {groups.map((group) => {
          if (!group.region) {
            return (
              <g key={group.key} pointerEvents="none" className="muscle-map-deco">
                {group.shapes.map((s) =>
                  renderSvgShape(s, {
                    fill: 'var(--fs-surface-2)',
                    stroke: highContrast ? 'var(--color-border)' : 'var(--fs-surface)',
                    strokeWidth: highContrast ? 1.2 : 0.8,
                    className: 'muscle-map-shape',
                  })
                )}
              </g>
            );
          }

          const region = group.region;
          const isSelected = selectedRegion === region || primary.has(region);
          const isSecondary = !isSelected && secondary.has(region);
          const isHovered = hoveredRegion === region;
          const isFocused = focusedRegion === region;
          const isDimmed = hasAnySelected && !isSelected && !isHovered && !isFocused;

          const fill = isSelected
            ? 'var(--fs-accent)'
            : isHovered
              ? 'color-mix(in srgb, var(--fs-accent) 46%, var(--fs-surface-2))'
              : isSecondary
                ? 'color-mix(in srgb, var(--fs-accent) 42%, var(--fs-surface-2))'
                : 'var(--fs-surface-2)';

          const stroke = isFocused
            ? 'var(--fs-ink)'
            : isSelected
              ? highContrast
                ? 'var(--fs-ink)'
                : 'var(--fs-edge)'
              : isHovered
                ? highContrast
                  ? 'var(--fs-ink)'
                  : 'var(--fs-accent-text)'
                : highContrast
                  ? 'var(--color-border)'
                  : 'var(--fs-surface)';

          const strokeWidth = isFocused
            ? 2.2
            : isSelected
              ? highContrast
                ? 2.2
                : 1.7
              : isHovered
                ? 1.4
                : highContrast
                  ? 1.3
                  : 0.9;

          return (
            <g
              key={group.key}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              aria-label={REGION_LABEL_HE[region]}
              data-muscle-region={region}
              data-selected={isSelected ? 'true' : 'false'}
              onClick={() => onSelectRegion(region)}
              onKeyDown={(e) => handleKeyDown(e, region)}
              onPointerDown={(e) => onPointerType(e.pointerType)}
              onPointerEnter={(e) => onPointerType(e.pointerType)}
              onMouseEnter={() => onHoverRegion(region)}
              onMouseLeave={() => onHoverRegion(null)}
              onFocus={() => onFocusRegion(region)}
              onBlur={() => onBlurRegion(region)}
              className={cn(
                'muscle-map-region-btn focus-ring',
                isSelected && 'muscle-map-region-btn--selected',
                isHovered && !isSelected && 'muscle-map-region-btn--hovered',
                isFocused && 'muscle-map-region-btn--focused',
                isDimmed && 'muscle-map-region-btn--dimmed'
              )}
            >
              {group.shapes.map((s) =>
                renderSvgShape(s, {
                  fill,
                  stroke,
                  strokeWidth,
                  strokeDasharray: highContrast && isSecondary ? '3 2' : undefined,
                  className: 'muscle-map-shape muscle-map-shape--interactive',
                })
              )}
            </g>
          );
        })}
      </svg>
      <span className="muscle-map-caption">{caption}</span>
    </div>
  );
}

interface CaptionChipState {
  readonly label: string;
  readonly kind: 'idle' | 'preview' | 'selected';
}

function resolveCaptionChip(
  hoveredRegion: MuscleRegion | null,
  focusedRegion: MuscleRegion | null,
  selectedRegion: MuscleRegion | null,
  primaryRegions: Set<MuscleRegion>
): CaptionChipState {
  const previewRegion = hoveredRegion ?? focusedRegion;
  if (previewRegion) {
    const isPreviewSelected = selectedRegion === previewRegion || primaryRegions.has(previewRegion);
    return {
      label: REGION_LABEL_HE[previewRegion],
      kind: isPreviewSelected ? 'selected' : 'preview',
    };
  }
  if (selectedRegion) {
    return { label: REGION_LABEL_HE[selectedRegion], kind: 'selected' };
  }
  if (primaryRegions.size === 1) {
    const [only] = primaryRegions;
    if (only) return { label: REGION_LABEL_HE[only], kind: 'selected' };
  }
  if (primaryRegions.size > 1) {
    const coarseKeys = new Set<string>();
    for (const region of primaryRegions) {
      coarseKeys.add(REGION_TO_COARSE_MUSCLE[region]);
    }
    if (coarseKeys.size === 1) {
      const [onlyCoarse] = coarseKeys;
      if (onlyCoarse) {
        return { label: translateMuscle(onlyCoarse), kind: 'selected' };
      }
    }
    const labels = [...primaryRegions].slice(0, 2).map((r) => REGION_LABEL_HE[r]);
    return { label: labels.join(', '), kind: 'selected' };
  }
  return { label: 'בחירת שריר לסינון', kind: 'idle' };
}

export interface MuscleMapProps {
  /** Primary muscles (English catalog keys or Hebrew labels) — filled in accent. */
  primary?: ReadonlyArray<string | undefined | null>;
  /** Secondary muscles — filled in a softened accent. */
  secondary?: ReadonlyArray<string | undefined | null>;
  /** Currently selected anatomical region in interactive mode. */
  selectedRegion?: MuscleRegion | null;
  /** Optional handler that enables interactive tap/keyboard region selection. */
  onSelectRegion?: (region: MuscleRegion) => void;
  /** Visual size preset: 'compact' (default for cards/sheets) or 'interactive' (larger tap targets). */
  size?: 'compact' | 'interactive';
  className?: string;
}

const EMPTY_MUSCLES: ReadonlyArray<string | undefined | null> = [];

/**
 * Body diagram of the muscles an exercise works. Pass `primary`/`secondary`
 * muscle keys (the same values exercises already carry); the map resolves them
 * to body regions and highlights front + back accordingly.
 *
 * When `onSelectRegion` is provided, each paired muscle region becomes a single
 * accessible interactive control supporting pointer tap and Enter/Space keys.
 */
export function MuscleMap({
  primary = EMPTY_MUSCLES,
  secondary = EMPTY_MUSCLES,
  selectedRegion = null,
  onSelectRegion,
  size = 'compact',
  className,
}: MuscleMapProps) {
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();
  const [hoveredRegion, setHoveredRegion] = useState<MuscleRegion | null>(null);
  const [focusedRegion, setFocusedRegion] = useState<MuscleRegion | null>(null);
  const lastPointerWasTouchRef = useRef(false);

  const isInteractive = Boolean(onSelectRegion);

  const primaryRegions = useMemo(() => regionsForMuscles(primary), [primary]);
  const secondaryRegions = useMemo(() => {
    const set = regionsForMuscles(secondary);
    for (const r of primaryRegions) set.delete(r);
    return set;
  }, [secondary, primaryRegions]);

  const handlePointerType = useCallback((pointerType: string) => {
    lastPointerWasTouchRef.current = pointerType === 'touch';
  }, []);

  const handleHoverRegion = useCallback((region: MuscleRegion | null) => {
    if (region !== null && lastPointerWasTouchRef.current) return;
    setHoveredRegion(region);
  }, []);

  const handleFocusRegion = useCallback((region: MuscleRegion) => {
    setFocusedRegion(region);
  }, []);

  const handleBlurRegion = useCallback((region: MuscleRegion) => {
    setFocusedRegion((prev) => (prev === region ? null : prev));
  }, []);

  const rootClass = cn(
    'muscle-map-root',
    isInteractive && 'muscle-map-root--interactive',
    highContrast && 'muscle-map-root--hc',
    reduced && 'mrh-reduced',
    className
  );

  if (isInteractive && onSelectRegion) {
    const captionState = resolveCaptionChip(
      hoveredRegion,
      focusedRegion,
      selectedRegion,
      primaryRegions
    );

    return (
      <figure className={rootClass} dir="rtl">
        <div className="muscle-map-figures">
          <InteractiveBodyView
            groups={FRONT_GROUPS}
            primary={primaryRegions}
            secondary={secondaryRegions}
            selectedRegion={selectedRegion}
            hoveredRegion={hoveredRegion}
            focusedRegion={focusedRegion}
            caption="חזית"
            reduced={reduced}
            highContrast={highContrast}
            size={size}
            onSelectRegion={onSelectRegion}
            onHoverRegion={handleHoverRegion}
            onFocusRegion={handleFocusRegion}
            onBlurRegion={handleBlurRegion}
            onPointerType={handlePointerType}
          />
          <InteractiveBodyView
            groups={BACK_GROUPS}
            primary={primaryRegions}
            secondary={secondaryRegions}
            selectedRegion={selectedRegion}
            hoveredRegion={hoveredRegion}
            focusedRegion={focusedRegion}
            caption="גב"
            reduced={reduced}
            highContrast={highContrast}
            size={size}
            onSelectRegion={onSelectRegion}
            onHoverRegion={handleHoverRegion}
            onFocusRegion={handleFocusRegion}
            onBlurRegion={handleBlurRegion}
            onPointerType={handlePointerType}
          />
        </div>
        <figcaption className="muscle-map-chip-bar">
          <span
            data-testid="muscle-map-caption-chip"
            data-state={captionState.kind}
            className={cn(
              'muscle-map-caption-chip',
              captionState.kind === 'selected' && 'muscle-map-caption-chip--selected',
              captionState.kind === 'preview' && 'muscle-map-caption-chip--preview'
            )}
          >
            <span aria-hidden="true" className="muscle-map-caption-dot" />
            <span>{captionState.label}</span>
          </span>
        </figcaption>
      </figure>
    );
  }

  // Screen-reader label: unique Hebrew muscle names (primary first, secondary after).
  const names = new Set<string>();
  for (const m of primary) {
    const he = translateMuscle(m ?? undefined);
    if (he && he !== 'אחר') names.add(he);
  }
  for (const m of secondary) {
    const he = translateMuscle(m ?? undefined);
    if (he && he !== 'אחר') names.add(he);
  }
  const ariaLabel = names.size > 0 ? `שרירים בעבודה: ${[...names].join(', ')}` : 'מפת שרירים';

  return (
    <figure className={rootClass} dir="rtl">
      <StaticBodyView
        shapes={FRONT}
        primary={primaryRegions}
        secondary={secondaryRegions}
        caption="חזית"
        reduced={reduced}
        highContrast={highContrast}
        size={size}
        accessibleLabel={ariaLabel}
      />
      <StaticBodyView
        shapes={BACK}
        primary={primaryRegions}
        secondary={secondaryRegions}
        caption="גב"
        reduced={reduced}
        highContrast={highContrast}
        size={size}
      />
    </figure>
  );
}

export default MuscleMap;
