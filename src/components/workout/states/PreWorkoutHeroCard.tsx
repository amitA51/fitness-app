// PreWorkoutHeroCard — atmospheric dial hero card + 3-column preview KPI tray.

import { Minus, Plus } from 'lucide-react';
import type React from 'react';
import type { WorkoutTemplate } from '../../../types';
import { UNIT_KM, formatKm } from '../../../utils/cardio/format';
import { SegmentedArcGauge } from '../../atmospheric/SegmentedArcGauge';
import { type LaunchMode, type ModeConfig, formatRestClock } from './preWorkoutHelpers';

export interface PreWorkoutHeroCardProps {
  mode: LaunchMode;
  modeCfg: ModeConfig;
  activeTemplate: WorkoutTemplate | null;
  isRecommendedTemplate?: boolean | undefined;
  lastWorkoutTimeLabel: string;
  hasCardioBaseline: boolean;
  strengthProgress: number;
  cardioProgress: number;
  strengthEstMin: number;
  strengthExCount: number;
  strengthSetsCount: number;
  strengthEstKcal: number | null;
  restSec: number;
  currentKm: number;
  cardioPaceDisplay: { value: string; unit: string } | null;
  cardioEstMinutes: number | null;
  cardioEstKcal: number | null;
  dialDecreaseDisabled: boolean;
  dialIncreaseDisabled: boolean;
  onDialStep: (delta: -1 | 1) => void;
}

const kpiLabelClass = 'text-xs font-semibold text-[var(--fs-muted)]';
const kpiValueClass = 'kinetic-number font-bold text-[19px] text-[var(--fs-ink)]';
const cardioValueClass = 'kinetic-number font-bold text-lg text-[var(--fs-ink)]';
const kpiUnitClass = 'text-xs text-[var(--fs-muted)]';

export const PreWorkoutHeroCard: React.FC<PreWorkoutHeroCardProps> = ({
  mode,
  modeCfg,
  activeTemplate,
  isRecommendedTemplate = false,
  lastWorkoutTimeLabel,
  hasCardioBaseline,
  strengthProgress,
  cardioProgress,
  strengthEstMin,
  strengthExCount,
  strengthSetsCount,
  strengthEstKcal,
  restSec,
  currentKm,
  cardioPaceDisplay,
  cardioEstMinutes,
  cardioEstKcal,
  dialDecreaseDisabled,
  dialIncreaseDisabled,
  onDialStep,
}) => (
  <section data-atmo={modeCfg.tone} className="atmo-hero-card" aria-label="תצוגת אימון נבחר">
    <div className="flex items-center justify-between gap-2 mb-1">
      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
        <span className="atmo-pill truncate max-w-full">
          {mode === 'strength' ? activeTemplate?.name || 'אימון חופשי' : 'יעד מרחק'}
        </span>
        {mode === 'strength' && isRecommendedTemplate && (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold leading-none whitespace-nowrap bg-[color-mix(in_srgb,var(--fs-accent)_16%,var(--fs-surface))] border border-[color-mix(in_srgb,var(--fs-accent)_42%,transparent)] text-[var(--fs-accent-text)] [html.high-contrast_&]:bg-[var(--fs-surface)] [html.high-contrast_&]:border-[1.5px] [html.high-contrast_&]:border-[var(--fs-accent)] [html.a11y-contrast-high_&]:bg-[var(--fs-surface)] [html.a11y-contrast-high_&]:border-[1.5px] [html.a11y-contrast-high_&]:border-[var(--fs-accent)]">
            מומלץ הבא
          </span>
        )}
      </div>
      <span
        className="text-xs font-semibold shrink-0"
        style={{ fontFamily: 'var(--font-body)', color: 'var(--atmo-text)' }}
      >
        {mode === 'strength'
          ? lastWorkoutTimeLabel
          : hasCardioBaseline
            ? 'מבוסס היסטוריה'
            : 'ללא היסטוריה עדיין'}
      </span>
    </div>

    {/* Flanking dial controls live as siblings OUTSIDE SegmentedArcGauge's role="img" */}
    <div
      dir="ltr"
      className="relative flex items-center justify-center w-full mx-auto max-w-[320px]"
    >
      <button
        type="button"
        onClick={() => onDialStep(-1)}
        disabled={dialDecreaseDisabled}
        aria-label={mode === 'strength' ? 'תבנית קודמת' : 'הפחתת מרחק יעד'}
        className="atmo-dial-btn focus-ring absolute bottom-4 start-0.5 z-[3] min-w-11 min-h-11"
      >
        <Minus size={17} strokeWidth={2.4} aria-hidden="true" />
      </button>

      <SegmentedArcGauge
        progress={mode === 'strength' ? strengthProgress : cardioProgress}
        ariaLabel={
          mode === 'strength'
            ? `${activeTemplate?.name || 'אימון כוח'}, כ-${strengthEstMin} דקות משוערות`
            : `יעד ${modeCfg.label} ${formatKm(currentKm)} ${UNIT_KM}`
        }
        value={mode === 'strength' ? strengthEstMin : currentKm.toFixed(1)}
        sublabel={mode === 'strength' ? 'דק׳ משוערות' : UNIT_KM}
      />

      <button
        type="button"
        onClick={() => onDialStep(1)}
        disabled={dialIncreaseDisabled}
        aria-label={mode === 'strength' ? 'תבנית הבאה' : 'הגדלת מרחק יעד'}
        className="atmo-dial-btn focus-ring absolute bottom-4 end-0.5 z-[3] min-w-11 min-h-11"
      >
        <Plus size={17} strokeWidth={2.4} aria-hidden="true" />
      </button>
    </div>

    {/* Recessed 3-Column Preview KPI Tray */}
    <div className="atmo-kpi-tray mt-3">
      {mode === 'strength' ? (
        <>
          <div className="atmo-kpi-cell">
            <span className={kpiLabelClass}>תרגילים</span>
            <span dir="ltr" className={kpiValueClass} style={{ fontFamily: 'var(--font-display)' }}>
              {strengthExCount || '—'}
            </span>
          </div>
          <div className="atmo-kpi-cell">
            <span className={kpiLabelClass}>סטים</span>
            <span dir="ltr" className={kpiValueClass} style={{ fontFamily: 'var(--font-display)' }}>
              {strengthSetsCount || '—'}
            </span>
          </div>
          <div className="atmo-kpi-cell">
            <span className={kpiLabelClass}>
              {strengthEstKcal !== null ? 'אנרגיה משוערת' : 'מנוחה'}
            </span>
            {strengthEstKcal !== null ? (
              <div className="flex items-baseline gap-1">
                <span
                  dir="ltr"
                  className={kpiValueClass}
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {strengthEstKcal}
                </span>
                <span className={kpiUnitClass}>קק״ל</span>
              </div>
            ) : (
              <span
                dir="ltr"
                className={kpiValueClass}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {formatRestClock(restSec)}
              </span>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="atmo-kpi-cell">
            <span className={kpiLabelClass}>
              {mode === 'ride'
                ? cardioPaceDisplay
                  ? 'מהירות ממוצעת'
                  : 'מהירות'
                : cardioPaceDisplay
                  ? 'קצב ממוצע'
                  : 'קצב'}
            </span>
            <div className="flex items-baseline gap-1">
              <span
                dir="ltr"
                className={cardioValueClass}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {cardioPaceDisplay ? cardioPaceDisplay.value : '—'}
              </span>
              {cardioPaceDisplay && <span className={kpiUnitClass}>{cardioPaceDisplay.unit}</span>}
            </div>
          </div>
          <div className="atmo-kpi-cell">
            <span className={kpiLabelClass}>{cardioEstMinutes !== null ? 'זמן משוער' : 'זמן'}</span>
            <div className="flex items-baseline gap-1">
              <span
                dir="ltr"
                className={cardioValueClass}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {cardioEstMinutes ?? '—'}
              </span>
              {cardioEstMinutes !== null && <span className={kpiUnitClass}>דק׳</span>}
            </div>
          </div>
          <div className="atmo-kpi-cell">
            <span className={kpiLabelClass}>
              {cardioEstKcal !== null ? 'אנרגיה משוערת' : 'אנרגיה'}
            </span>
            <div className="flex items-baseline gap-1">
              <span
                dir="ltr"
                className={cardioValueClass}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {cardioEstKcal ?? '—'}
              </span>
              {cardioEstKcal !== null && <span className={kpiUnitClass}>קק״ל</span>}
            </div>
          </div>
        </>
      )}
    </div>
  </section>
);
