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
import { UNIT_KM, formatKm } from '../../../../utils/cardio';
import { SectionCard } from '../../components/SectionCard';
import { mutedStyle, titleStyle } from './styles';

export interface MileageSafetyCardProps {
  load: RunningLoad;
  /** Render inline without an outer SectionCard wrapper (e.g. embedded inside WeekCard). */
  embedded?: boolean;
}

const ZONE_META: Record<
  RunningSafetyZone,
  { label: string; color: string; bg: string; summary: string }
> = {
  under: {
    label: 'עומס קל',
    color: 'var(--fs-muted)',
    bg: 'var(--fs-surface-2)',
    summary: 'הנפח ב-7 הימים האחרונים נמוך מהבסיס שלכם — מתאים להתאוששות או חזרה הדרגתית.',
  },
  optimal: {
    label: 'טווח בטוח',
    color: 'var(--fs-accent-text)',
    bg: 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
    summary: 'קצב העלייה בנפח מאוזן ובטווח הבטוח לבניית סיבולת.',
  },
  caution: {
    label: 'זהירות עומס',
    color: 'var(--fs-warn)',
    bg: 'color-mix(in srgb, var(--fs-warn) 16%, var(--fs-surface))',
    summary: 'הנפח עלה מהר יחסית לבסיס — שמרו על ריצות קלות ואל תאריכו בבת אחת.',
  },
  danger: {
    label: 'סיכון לעומס יתר',
    color: 'var(--color-error-fg)',
    bg: 'var(--color-error-muted)',
    summary: 'קפיצה חדה בנפח או בריצה הארוכה — שלבו יום מנוחה או קצרו את הריצות הקרובות.',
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
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={16} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
          <h3 style={titleStyle}>בטיחות עומס ריצה (ACWR)</h3>
        </div>
        <p style={mutedStyle}>
          בסיס העומס בבנייה — אחרי שבוע ריצה נוסף נציג כאן את יחס העומס (ACWR) ואת התקרה השבועית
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
          <div style={{ display: 'grid', gap: 12 }}>
            {/* Header + zone badge */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <h3 style={{ ...titleStyle, display: 'flex', alignItems: 'center', gap: 8 }}>
                {zone === 'danger' || zone === 'caution' ? (
                  <AlertTriangle size={16} style={{ color: meta.color }} aria-hidden="true" />
                ) : (
                  <ShieldCheck size={16} style={{ color: meta.color }} aria-hidden="true" />
                )}
                בטיחות עומס ריצה (ACWR)
              </h3>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: meta.color,
                  background: meta.bg,
                  padding: '4px 10px',
                  borderRadius: 'var(--radius-full)',
                  whiteSpace: 'nowrap',
                }}
              >
                {meta.label}
              </span>
            </div>

            {/* 4-zone ACWR gauge track (LTR 0.0 -> 2.0) */}
            <div style={{ display: 'grid', gap: 6 }}>
              <div
                dir="ltr"
                role="img"
                aria-label={`יחס עומס ACWR: ${acwr.toFixed(2)}, ${meta.label}`}
                style={{
                  position: 'relative',
                  height: 12,
                  borderRadius: 'var(--radius-full)',
                  display: 'flex',
                  overflow: 'visible',
                }}
              >
                {/* Under (< 0.8 = 40%) */}
                <div
                  style={{
                    width: '40%',
                    height: '100%',
                    borderTopLeftRadius: 999,
                    borderBottomLeftRadius: 999,
                    background: 'color-mix(in srgb, var(--fs-muted) 28%, var(--fs-surface-2))',
                  }}
                />
                {/* Optimal (0.8–1.25 = 22.5%) */}
                <div
                  style={{
                    width: '22.5%',
                    height: '100%',
                    background: 'color-mix(in srgb, var(--fs-accent) 48%, var(--fs-surface-2))',
                  }}
                />
                {/* Caution (1.25–1.5 = 12.5%) */}
                <div
                  style={{
                    width: '12.5%',
                    height: '100%',
                    background: 'color-mix(in srgb, var(--fs-warn) 50%, var(--fs-surface-2))',
                  }}
                />
                {/* Danger (1.5–2.0 = 25%) */}
                <div
                  style={{
                    width: '25%',
                    height: '100%',
                    borderTopRightRadius: 999,
                    borderBottomRightRadius: 999,
                    background: 'color-mix(in srgb, var(--color-error) 50%, var(--fs-surface-2))',
                  }}
                />
                {/* Marker needle */}
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: `${needleLeftPct}%`,
                    top: -3,
                    bottom: -3,
                    width: 4,
                    transform: 'translateX(-50%)',
                    borderRadius: 999,
                    background: 'var(--fs-heading)',
                    boxShadow: '0 0 0 2px var(--fs-surface)',
                  }}
                />
              </div>

              {/* Scale ticks */}
              <div
                dir="ltr"
                aria-hidden="true"
                style={{
                  position: 'relative',
                  height: 14,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 10,
                  color: 'var(--fs-muted)',
                }}
              >
                <span style={{ position: 'absolute', left: '0%' }}>0.0</span>
                <span style={{ position: 'absolute', left: '40%', transform: 'translateX(-50%)' }}>
                  0.8
                </span>
                <span
                  style={{ position: 'absolute', left: '62.5%', transform: 'translateX(-50%)' }}
                >
                  1.25
                </span>
                <span style={{ position: 'absolute', left: '75%', transform: 'translateX(-50%)' }}>
                  1.5
                </span>
                <span style={{ position: 'absolute', right: '0%' }}>2.0+</span>
              </div>
            </div>

            {/* Summary KPI tiles */}
            <div className="grid grid-cols-3 gap-2">
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--fs-surface-2)',
                }}
              >
                <div
                  className="kinetic-number"
                  dir="ltr"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 18,
                    fontWeight: 700,
                    color: meta.color,
                  }}
                >
                  {acwr.toFixed(2)}
                </div>
                <div
                  style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--fs-muted)' }}
                >
                  יחס ACWR
                </div>
              </div>

              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--fs-surface-2)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 3 }}>
                  <span
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 18,
                      fontWeight: 700,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {formatKm(load.kmLast7Days)}
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    {UNIT_KM}
                  </span>
                </div>
                <div
                  style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--fs-muted)' }}
                >
                  7 ימים (בסיס{' '}
                  <span className="kinetic-number" dir="ltr">
                    {formatKm(load.activePriorAvgKm ?? 0)}
                  </span>
                  )
                </div>
              </div>

              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--fs-surface-2)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 3 }}>
                  <span
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 18,
                      fontWeight: 700,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {load.safeNextWeekCapKm !== null ? formatKm(load.safeNextWeekCapKm) : '—'}
                  </span>
                  {load.safeNextWeekCapKm !== null && (
                    <span
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 11,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      {UNIT_KM}
                    </span>
                  )}
                </div>
                <div
                  style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--fs-muted)' }}
                >
                  תקרה בטוחה (+10%)
                </div>
              </div>
            </div>

            {/* Coaching text + optional single-run spike note */}
            <p style={{ ...mutedStyle, color: 'var(--fs-ink)' }}>{meta.summary}</p>

            {load.longestRunJumpPct !== null && load.longestRunJumpPct > 10 && (
              <p
                style={{
                  ...mutedStyle,
                  color: load.longestRunJumpPct > 30 ? 'var(--color-error-fg)' : 'var(--fs-warn)',
                  fontWeight: 600,
                }}
              >
                קפיצה בריצה בודדת: +
                <span className="kinetic-number" dir="ltr">
                  {load.longestRunJumpPct}%
                </span>{' '}
                מעל הריצה הארוכה ביותר ב-30 הימים שלפניה.
              </p>
            )}

            {lowBaseline && (
              <p
                style={{
                  ...mutedStyle,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 6,
                  paddingTop: 8,
                  borderTop: '1px solid var(--fs-surface-2)',
                }}
              >
                <Info size={13} aria-hidden="true" style={{ flexShrink: 0, marginTop: 3 }} />
                <span>
                  מבוסס על{' '}
                  <span className="kinetic-number" dir="ltr">
                    {load.activePriorWeeks}
                  </span>{' '}
                  {load.activePriorWeeks === 1 ? 'שבוע פעיל' : 'שבועות פעילים'} בלבד — מדד הבטיחות
                  יתייצב לאחר 3 שבועות ריצה רצופים.
                </span>
              </p>
            )}
          </div>
        );
      })()
    );

  if (embedded) {
    return (
      <div
        style={{
          marginTop: 4,
          paddingTop: 12,
          borderTop: '1px solid var(--fs-surface-2)',
        }}
      >
        {content}
      </div>
    );
  }

  return <SectionCard>{content}</SectionCard>;
});

export default MileageSafetyCard;
