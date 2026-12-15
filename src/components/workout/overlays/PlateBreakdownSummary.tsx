// Live telemetry summary, per-side plate breakdown pills, and Apply CTA for PlateCalculatorOverlay.

import { Check } from 'lucide-react';
import type React from 'react';
import { memo } from 'react';
import {
  type PlateRow,
  type PlateUnit,
  formatWeightNumber,
  getPlateVisual,
} from './plateCalculatorLogic';

const kpiLabelStyle: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--fs-muted)',
};

const kpiNumStyle: React.CSSProperties = {
  fontFamily: 'var(--font-display)',
  fontWeight: 700,
  fontSize: 24,
  lineHeight: 1,
};

const emptyStateStyle: React.CSSProperties = {
  color: 'var(--fs-muted)',
  fontSize: 13,
  fontFamily: 'var(--font-body)',
  background: 'var(--fs-bg)',
  borderRadius: 'var(--radius-lg)',
  border: '1px dashed var(--color-border)',
};

const pillItemStyle: React.CSSProperties = {
  padding: '7px 12px',
  background: 'var(--fs-bg)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-full)',
};

const applyBtnBaseStyle: React.CSSProperties = {
  minHeight: 52,
  borderRadius: 'var(--radius-full)',
  border: '1px solid var(--fs-edge)',
  background: 'var(--fs-accent)',
  color: 'var(--color-ink-on-accent)',
  fontFamily: 'var(--font-body)',
};

export interface PlateBreakdownSummaryProps {
  unit: PlateUnit;
  unitLabel: string;
  target: number;
  bar: number;
  perSideLoaded: number;
  loadedWeight: number;
  rows: readonly PlateRow[];
  isExact: boolean;
  residualPerSide: number;
  showApply: boolean;
  canApply: boolean;
  onApply: () => void;
}

export const PlateBreakdownSummary = memo<PlateBreakdownSummaryProps>(
  ({
    unit,
    unitLabel,
    target,
    bar,
    perSideLoaded,
    loadedWeight,
    rows,
    isExact,
    residualPerSide,
    showApply,
    canApply,
    onApply,
  }) => (
    <>
      <div aria-live="polite" aria-atomic="true">
        <div
          className="atmo-kpi-tray mt-3"
          style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
        >
          <div className="atmo-kpi-cell" style={{ padding: '10px 14px', alignItems: 'center' }}>
            <span style={kpiLabelStyle}>לכל צד</span>
            <span className="inline-flex items-baseline gap-1">
              <span
                dir="ltr"
                className="kinetic-number"
                data-testid="per-side-weight"
                style={{ ...kpiNumStyle, color: 'var(--fs-heading)' }}
              >
                {formatWeightNumber(perSideLoaded)}
              </span>
              <span style={kpiLabelStyle}>{unitLabel}</span>
            </span>
          </div>

          <div className="atmo-kpi-cell" style={{ padding: '10px 14px', alignItems: 'center' }}>
            <span style={kpiLabelStyle}>סה״כ על המוט</span>
            <span className="inline-flex items-baseline gap-1">
              <span
                dir="ltr"
                className="kinetic-number"
                data-testid="total-loaded-weight"
                style={{ ...kpiNumStyle, color: 'var(--fs-accent-text)' }}
              >
                {formatWeightNumber(loadedWeight)}
              </span>
              <span style={kpiLabelStyle}>{unitLabel}</span>
            </span>
          </div>
        </div>

        <div className="mt-3">
          {rows.length === 0 ? (
            <p className="text-center font-medium py-2.5 px-2 m-0" style={emptyStateStyle}>
              {target < bar ? 'משקל היעד קטן ממשקל המוט' : 'מוט ריק — אין צורך בפלטות'}
            </p>
          ) : (
            <ul
              aria-label="פירוט פלטות לכל צד"
              data-testid="plate-breakdown-pills"
              className="list-none p-0 m-0 flex flex-wrap justify-center gap-2"
            >
              {rows.map((row) => {
                const spec = getPlateVisual(row.weight, unit);
                return (
                  <li
                    key={row.weight}
                    className="inline-flex items-center gap-[7px]"
                    style={pillItemStyle}
                  >
                    <span
                      aria-hidden="true"
                      className="shrink-0"
                      style={{
                        width: 11,
                        height: 11,
                        borderRadius: 'var(--radius-full)',
                        background: spec.fill,
                        border: spec.bordered
                          ? '1.5px solid var(--fs-edge)'
                          : '1px solid rgba(0,0,0,0.18)',
                      }}
                    />
                    <span
                      dir="ltr"
                      className="kinetic-number font-bold"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 13.5,
                        color: 'var(--fs-heading)',
                      }}
                    >
                      {row.count}× {formatWeightNumber(row.weight)}
                    </span>
                    <span style={kpiLabelStyle}>{unitLabel}</span>
                  </li>
                );
              })}
            </ul>
          )}

          {!isExact && residualPerSide > 0.001 && (
            <p
              className="mt-2.5 mb-0 text-xs font-semibold text-center"
              style={{ color: 'var(--fs-warn)', fontFamily: 'var(--font-body)' }}
            >
              בפועל{' '}
              <span dir="ltr" className="kinetic-number">
                {formatWeightNumber(loadedWeight)}
              </span>{' '}
              {unitLabel} (שארית של{' '}
              <span dir="ltr" className="kinetic-number">
                {formatWeightNumber(residualPerSide)}
              </span>{' '}
              {unitLabel} לכל צד)
            </p>
          )}
        </div>
      </div>

      {showApply && (
        <button
          type="button"
          onClick={onApply}
          disabled={!canApply}
          className="mt-4 w-full py-3 px-5 inline-flex items-center justify-center gap-2 text-base font-bold focus-ring transition-[transform,filter,opacity] duration-150 hover:brightness-[0.97] active:scale-[0.98] motion-reduce:active:scale-100 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          style={{
            ...applyBtnBaseStyle,
            boxShadow: canApply
              ? '0 6px 20px color-mix(in srgb, var(--fs-accent) 30%, transparent)'
              : 'none',
          }}
        >
          <Check size={18} strokeWidth={2.8} aria-hidden="true" />
          <span>
            החל משקל לסט ·{' '}
            <span dir="ltr" className="kinetic-number">
              {formatWeightNumber(loadedWeight)}
            </span>{' '}
            {unitLabel}
          </span>
        </button>
      )}
    </>
  )
);
PlateBreakdownSummary.displayName = 'PlateBreakdownSummary';
