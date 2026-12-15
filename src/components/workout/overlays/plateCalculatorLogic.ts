// Pure constants, visual specs, and barbell layout geometry for PlateCalculatorOverlay.

export type PlateUnit = 'kg' | 'lb';

export interface PlateRow {
  weight: number;
  count: number;
}

export interface PlateVisualSpec {
  height: number;
  width: number;
  rx: number;
  fill: string;
  ink: string;
  /** Recessed center badge guarantees AAA numeral contrast over mid-luminance fills. */
  recessedLabel?: boolean;
  bordered?: boolean;
  verticalLabel?: boolean;
}

export interface PositionedPlate {
  key: string;
  weight: number;
  label: string;
  x: number;
  width: number;
  height: number;
  spec: PlateVisualSpec;
  index: number;
}

export const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const;
export const PLATES_LB = [45, 35, 25, 10, 5, 2.5] as const;

export const BAR_PRESETS_KG = [20, 15, 10] as const;
export const BAR_PRESETS_LB = [45, 35, 25] as const;

export const QUICK_DELTAS_KG = [-10, -5, 5, 10] as const;
export const QUICK_DELTAS_LB = [-20, -10, 10, 20] as const;

export const UNIT_OPTIONS = [
  { key: 'kg', label: 'ק״ג' },
  { key: 'lb', label: 'ליברות' },
] as const;

/** Stable empty array fallback to keep BarbellSleeveSvg memo hits intact. */
export const EMPTY_PLATES: readonly number[] = [];

export const SVG_WIDTH = 360;
export const SVG_HEIGHT = 136;
export const BAR_CY = 68;
export const COLLAR_END_X = 78;
export const SLEEVE_END_X = 342;
export const LOCK_COLLAR_WIDTH = 10;
export const MAX_STACK_SPAN = SLEEVE_END_X - COLLAR_END_X - LOCK_COLLAR_WIDTH - 14;

export const SHAFT_KNURL_XS = [18, 23, 28, 33, 38, 43, 48] as const;
export const EMPTY_GUIDE_XS = [118, 166, 214, 262] as const;

export const formatWeightNumber = (value: number): string => String(Math.round(value * 100) / 100);

/**
 * Proportional plate geometry & tokenized athletic colors (zero hardcoded hex,
 * zero --fs-signal lime which stays strictly reserved for PR celebrations).
 */
export function getPlateVisual(weight: number, unit: PlateUnit): PlateVisualSpec {
  const kgEquiv = unit === 'kg' ? weight : weight * 0.453592;
  const labelStr = formatWeightNumber(weight);
  const verticalLabel = labelStr.length >= 3;

  if (kgEquiv >= 22) {
    return {
      height: 102,
      width: 24,
      rx: 5,
      fill: 'var(--color-error)',
      ink: 'var(--color-ink-on-error)',
      verticalLabel,
    };
  }
  if (kgEquiv >= 17) {
    return {
      height: 94,
      width: 23,
      rx: 5,
      fill: 'var(--atmo-water-accent)',
      ink: 'var(--color-ink-on-dark)',
      recessedLabel: true,
      verticalLabel,
    };
  }
  if (kgEquiv >= 12) {
    return {
      height: 82,
      width: 21,
      rx: 4.5,
      fill: 'var(--atmo-amber-accent)',
      ink: 'var(--color-ink-on-accent)',
      verticalLabel,
    };
  }
  if (kgEquiv >= 7) {
    return {
      height: 70,
      width: 20,
      rx: 4,
      fill: 'var(--fs-accent)',
      ink: 'var(--color-ink-on-accent)',
      verticalLabel,
    };
  }
  if (kgEquiv >= 4) {
    return {
      height: 56,
      width: 18,
      rx: 3.5,
      fill: 'var(--fs-panel)',
      ink: 'var(--color-ink-on-dark)',
      bordered: true,
      verticalLabel,
    };
  }
  if (kgEquiv >= 2) {
    return {
      height: 46,
      width: 16,
      rx: 3,
      fill: 'var(--fs-warn)',
      ink: 'var(--color-ink-on-accent)',
      verticalLabel: true,
    };
  }
  return {
    height: 36,
    width: 15,
    rx: 3,
    fill: 'var(--fs-surface-2)',
    ink: 'var(--fs-ink)',
    bordered: true,
    verticalLabel: true,
  };
}

export function groupPlates(platesPerSide: readonly number[]): PlateRow[] {
  const rows: PlateRow[] = [];
  for (const weight of platesPerSide) {
    const last = rows[rows.length - 1];
    if (last && last.weight === weight) {
      last.count += 1;
    } else {
      rows.push({ weight, count: 1 });
    }
  }
  return rows;
}

export function computeBarbellLayout(
  platesPerSide: readonly number[],
  unit: PlateUnit
): { positioned: PositionedPlate[]; lockCollarX: number } {
  const gap = 3;
  const rawSpecs = platesPerSide.map((weight) => ({
    weight,
    spec: getPlateVisual(weight, unit),
  }));
  const rawTotal = rawSpecs.reduce(
    (sum, item, idx) => sum + item.spec.width + (idx > 0 ? gap : 0),
    0
  );
  const scaleX = rawTotal > MAX_STACK_SPAN && rawTotal > 0 ? MAX_STACK_SPAN / rawTotal : 1;
  const effectiveGap = gap * scaleX;

  let cursorX = COLLAR_END_X + 3;
  const positioned: PositionedPlate[] = rawSpecs.map((item, idx) => {
    const width = Math.max(12, item.spec.width * scaleX);
    const x = cursorX;
    cursorX += width + effectiveGap;
    return {
      key: `${idx}-${item.weight}`,
      weight: item.weight,
      label: formatWeightNumber(item.weight),
      x,
      width,
      height: item.spec.height,
      spec: item.spec,
      index: idx,
    };
  });

  const lockCollarX = Math.min(SLEEVE_END_X - LOCK_COLLAR_WIDTH - 4, cursorX + 2);
  return { positioned, lockCollarX };
}
