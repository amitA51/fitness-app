// ============================================================================
// MileageSafetyCard — Running ACWR & 10% Ramp-Rate Safety Gauge.
// ============================================================================
// Visualizes acute 7-day km against the active-week-adjusted 4-week baseline
// across 4 safety zones (`under` <0.8, `optimal` 0.8–1.25, `caution` 1.25–1.5,
// `danger` >1.5 or single-run spike >30%), plus the conservative +10% safe
// weekly ceiling and an explicit hedge when `activePriorWeeks < 3`.

import { AlertTriangle, Info, ShieldCheck } from 'lucide-react';
import { memo } from 'react';
import type { RunningLoad, RunningSafetyZone } from '../../../../services/running/trainingLoad';
import { UNIT_KM, formatKm } from '../../../../utils/cardio/format';
import { SectionCard } from '../../components/SectionCard';
import './progress-cardio.css';

export interface MileageSafetyCardProps {
  load: RunningLoad;
  /** Render inline without an outer SectionCard wrapper (e.g. embedded inside WeekCard). */
  embedded?: boolean;
}

const ZONE_META: Record<RunningSafetyZone, { label: string; summary: string }> = {
  under: {
    label: 'עומס קל',
    summary: 'הנפח ב־7 הימים האחרונים נמוך מהבסיס שלכם. מתאים להתאוששות או חזרה הדרגתית.',
  },
  optimal: {
    label: 'טווח בטוח',
    summary: 'קצב העלייה בנפח מאוזן ובטווח הבטוח לבניית סיבולת.',
  },
  caution: {
    label: 'זהירות עומס',
    summary: 'הנפח עלה מהר יחסית לבסיס. שמרו על ריצות קלות ואל תאריכו בבת אחת.',
  },
  danger: {
    label: 'סיכון לעומס יתר',
    summary: 'קפיצה חדה בנפח או בריצה הארוכה. שלבו יום מנוחה או קצרו את הריצות הקרובות.',
  },
};

const GAUGE_MAX_ACWR = 2.0;

export const MileageSafetyCard = memo(function MileageSafetyCard({
  load,
  embedded = false,
}: MileageSafetyCardProps) {
  if (load.acwr === null && load.kmLast7Days <= 0) return null;

  const content =
    load.acwr === null || load.safetyZone === null ? (
      <div className="pc-safety-building">
        <div className="pc-title-row">
          <ShieldCheck size={16} className="pc-accent-text-icon" aria-hidden="true" />
          <h3 className="pc-title">בטיחות עומס ריצה (ACWR)</h3>
        </div>
        <p className="pc-muted">
          בסיס העומס בבנייה. אחרי שבוע ריצה נוסף נציג כאן את יחס העומס (ACWR) ואת התקרה השבועית
          המומלצת לפי כלל 10%.
        </p>
      </div>
    ) : (
      (() => {
        const zone = load.safetyZone;
        const meta = ZONE_META[zone];
        const acwr = load.acwr;
        const needleLeftPct = Math.min(98, Math.max(2, (acwr / GAUGE_MAX_ACWR) * 100));
        const lowBaseline = load.activePriorWeeks < 3;

        return (
          <div className="pc-safety-stack">
            {/* Header + zone badge */}
            <div className="pc-card-header">
              <h3 className="pc-title pc-title-row">
                {zone === 'danger' || zone === 'caution' ? (
                  <AlertTriangle
                    size={16}
                    className="pc-zone-icon"
                    data-zone={zone}
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldCheck
                    size={16}
                    className="pc-zone-icon"
                    data-zone={zone}
                    aria-hidden="true"
                  />
                )}
                בטיחות עומס ריצה (ACWR)
              </h3>
              <span className="pc-zone-badge" data-zone={zone}>
                {meta.label}
              </span>
            </div>

            {/* 4-zone ACWR gauge track (LTR 0.0 -> 2.0) */}
            <figure className="pc-gauge-figure">
              <figcaption className="sr-only">
                יחס עומס ACWR: {acwr.toFixed(2)}, {meta.label}
              </figcaption>
              <div dir="ltr" className="pc-gauge-track" aria-hidden="true">
                <div className="pc-gauge-seg pc-gauge-seg--under" />
                <div className="pc-gauge-seg pc-gauge-seg--optimal" />
                <div className="pc-gauge-seg pc-gauge-seg--caution" />
                <div className="pc-gauge-seg pc-gauge-seg--danger" />
                <div
                  className="pc-gauge-needle"
                  style={{ insetInlineStart: `${needleLeftPct}%` }}
                />
              </div>

              {/* Scale ticks */}
              <div dir="ltr" aria-hidden="true" className="pc-gauge-ticks">
                <span className="pc-gauge-tick pc-gauge-tick--start">0.0</span>
                <span className="pc-gauge-tick pc-gauge-tick--p40">0.8</span>
                <span className="pc-gauge-tick pc-gauge-tick--p62">1.25</span>
                <span className="pc-gauge-tick pc-gauge-tick--p75">1.5</span>
                <span className="pc-gauge-tick pc-gauge-tick--end">2.0+</span>
              </div>
            </figure>

            {/* Summary KPI tiles */}
            <div className="pc-kpi-grid">
              <div className="pc-kpi-tile">
                <div className="kinetic-number pc-kpi-value" dir="ltr" data-zone={zone}>
                  {acwr.toFixed(2)}
                </div>
                <div className="pc-kpi-label">יחס ACWR</div>
              </div>

              <div className="pc-kpi-tile">
                <div className="pc-kpi-value-row">
                  <span className="kinetic-number pc-kpi-value" dir="ltr">
                    {formatKm(load.kmLast7Days)}
                  </span>
                  <span className="pc-kpi-unit">{UNIT_KM}</span>
                </div>
                <div className="pc-kpi-label">
                  7 ימים (בסיס{' '}
                  <span className="kinetic-number" dir="ltr">
                    {formatKm(load.activePriorAvgKm ?? 0)}
                  </span>
                  )
                </div>
              </div>

              <div className="pc-kpi-tile">
                <div className="pc-kpi-value-row">
                  <span className="kinetic-number pc-kpi-value" dir="ltr">
                    {load.safeNextWeekCapKm !== null ? formatKm(load.safeNextWeekCapKm) : '–'}
                  </span>
                  {load.safeNextWeekCapKm !== null && (
                    <span className="pc-kpi-unit">{UNIT_KM}</span>
                  )}
                </div>
                <div className="pc-kpi-label">תקרה בטוחה (+10%)</div>
              </div>
            </div>

            {/* Coaching text + optional single-run spike note */}
            <p className="pc-body-note">{meta.summary}</p>

            {load.longestRunJumpPct !== null && load.longestRunJumpPct > 10 && (
              <p
                className="pc-spike-note"
                data-severity={load.longestRunJumpPct > 30 ? 'danger' : 'caution'}
              >
                קפיצה בריצה בודדת:{' '}
                <span className="kinetic-number" dir="ltr">
                  +{load.longestRunJumpPct}%
                </span>{' '}
                מעל הריצה הארוכה ביותר ב־30 הימים שלפניה.
              </p>
            )}

            {lowBaseline && (
              <p className="pc-baseline-note">
                <Info size={13} aria-hidden="true" className="pc-baseline-icon" />
                <span>
                  מבוסס על{' '}
                  <span className="kinetic-number" dir="ltr">
                    {load.activePriorWeeks}
                  </span>{' '}
                  {load.activePriorWeeks === 1 ? 'שבוע פעיל' : 'שבועות פעילים'} בלבד. מדד הבטיחות
                  יתייצב לאחר 3 שבועות ריצה רצופים.
                </span>
              </p>
            )}
          </div>
        );
      })()
    );

  if (embedded) {
    return <div className="pc-safety-embedded">{content}</div>;
  }

  return <SectionCard>{content}</SectionCard>;
});

export default MileageSafetyCard;
