import { InsightBanner, SegmentedArcGauge, SegmentedMiniTicks } from '@/components/atmospheric';
import { Activity, Info, Sparkles } from 'lucide-react';
import { type ReactNode, memo, useMemo, useState } from 'react';
import { PlateauActionSheet } from '../../../components/ai/PlateauActionSheet';
import type { RecoveryLog } from '../../../services/bodyStatsService';
import {
  type PlateauAlert,
  detectPlateausAndDeload,
} from '../../../services/intelligence/plateauDetector';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';
import type { WorkoutSession } from '../../../types';

/** The effort the engine assumes for a set with no logged RPE (DEFAULT_RPE_FACTOR 0.7). */
const ASSUMED_RPE = 7;

const READINESS_LABEL: Record<TrainingLoadResult['readinessLabel'], string> = {
  high: 'מוכנות גבוהה',
  good: 'מוכנות טובה',
  moderate: 'מוכנות בינונית',
  low: 'מוכנות נמוכה',
};

const RECOMMENDATION_TEXT: Record<TrainingLoadResult['recommendation'], string> = {
  push: 'העלו עומס באימון הבא',
  maintain: 'שמרו על העומס הנוכחי',
  deload: 'הפחיתו עומס באימון הבא',
  rest: 'קחו יום מנוחה',
};

const CONSTRAINT_REASON: Record<TrainingLoadResult['primaryConstraint'], string> = {
  recovery: 'מה שמגביל אתכם עכשיו זו ההתאוששות שדיווחתם, לא העומס.',
  load_spike: 'מה שמגביל אתכם עכשיו זה זינוק בנפח האימון מול השבוע הקודם.',
  high_rpe: 'מה שמגביל אתכם עכשיו זה מאמץ (RPE) ממוצע גבוה באימוני השבוע.',
  low_volume: 'מה שמגביל אתכם עכשיו זה היעדר נפח אימון בשבוע האחרון.',
  balanced: 'אין גורם מגביל בולט — העומס וההתאוששות מאוזנים.',
};

function HedgeNote({ children }: { children: ReactNode }) {
  return (
    <p
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 8,
        fontSize: 12,
        lineHeight: 1.6,
        color: 'var(--fs-muted)',
        margin: 0,
      }}
    >
      <Info size={13} aria-hidden="true" style={{ flexShrink: 0, marginBlockStart: 3 }} />
      <span>{children}</span>
    </p>
  );
}

export const ReadinessReadingCard = memo(function ReadinessReadingCard({
  load,
  sessions,
  latestRecovery,
  onOpenDeloadSheet,
}: {
  load: TrainingLoadResult;
  /** Optional sessions enabling the 1-tap AI deload sheet when recommendation is deload/rest. */
  sessions?: WorkoutSession[];
  /** Optional latest recovery log to populate the recessed 2x2 sleep/energy/soreness/stress tray. */
  latestRecovery?: RecoveryLog | null;
  /** Optional external handler override when the parent owns the deload sheet. */
  onOpenDeloadSheet?: () => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const deloadAlert = useMemo<PlateauAlert | null>(() => {
    if (load.recommendation !== 'deload' && load.recommendation !== 'rest') return null;
    if (!sessions) return null;
    const detected = detectPlateausAndDeload(sessions, load);
    if (detected.topAlert && detected.topAlert.kind === 'deload') {
      return detected.topAlert;
    }
    return {
      kind: 'deload',
      severity: 'high',
      title: load.recommendation === 'rest' ? 'נדרשת מנוחה והורדת עומס' : 'מומלץ שבוע דלואד',
      summary: CONSTRAINT_REASON[load.primaryConstraint],
      reasons: [CONSTRAINT_REASON[load.primaryConstraint]],
    };
  }, [load, sessions]);

  // No recovery log → withhold score & recommendation honestly.
  if (!load.hasRecoveryData) {
    return (
      <section data-atmo="readiness" className="atmo-hero-card" aria-label="קריאת מוכנות">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="atmo-pill">
            <Activity size={13} aria-hidden="true" />
            מוכנות
          </span>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fs-muted)' }}>
            ממתין לדיווח
          </span>
        </div>

        <p
          style={{
            fontSize: 16,
            fontWeight: 700,
            lineHeight: 1.45,
            color: 'var(--fs-ink)',
            margin: '0 0 8px',
          }}
        >
          אין עדיין קריאת מוכנות
        </p>
        <p style={{ fontSize: 13, lineHeight: 1.65, color: 'var(--fs-muted)', margin: 0 }}>
          בלי דיווח התאוששות החישוב מסתמך על ערך ברירת מחדל, ומספר כזה לא מספר עליכם כלום — לכן הוא
          לא מוצג. מלאו דיווח התאוששות (שינה, כאב שרירים, אנרגיה ולחץ) והקריאה תופיע כאן מיד, יחד עם
          המלצת העומס לאימון הבא.
        </p>
      </section>
    );
  }

  const isPartial = !load.hasRpeData || !load.hasChronicBaseline;
  const isCaution = load.recommendation === 'deload' || load.recommendation === 'rest';

  const sleepHours = latestRecovery?.sleepHours ?? null;
  const energyPct = latestRecovery ? Math.round(((latestRecovery.energyLevel - 1) / 4) * 100) : 0;
  const sorenessPct = latestRecovery
    ? Math.round(((latestRecovery.sorenessLevel - 1) / 4) * 100)
    : 0;
  const stressPct = latestRecovery ? Math.round(((latestRecovery.stressLevel - 1) / 4) * 100) : 0;
  const sleepPct = sleepHours !== null ? Math.min(100, Math.round((sleepHours / 8) * 100)) : 0;

  return (
    <div className="space-y-3">
      {/* Deep-Teal Brand Atmospheric Readiness Hero Card */}
      <section data-atmo="readiness" className="atmo-hero-card" aria-label="קריאת מוכנות">
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="atmo-pill">
              <Activity size={13} aria-hidden="true" />
              מוכנות
            </span>
            {isPartial && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '4px 10px',
                  borderRadius: 9999,
                  background: 'var(--atmo-control-bg)',
                  border: '1px solid var(--atmo-control-border)',
                  color: 'var(--fs-muted)',
                }}
              >
                קריאה חלקית
              </span>
            )}
          </div>

          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              fontWeight: 600,
              color: 'var(--atmo-text)',
            }}
          >
            {READINESS_LABEL[load.readinessLabel]}
          </span>
        </div>

        {/* Segmented Radial Readiness Gauge */}
        <SegmentedArcGauge
          progress={load.readinessScore}
          ariaLabel={`ציון מוכנות ${load.readinessScore} מתוך 100 — ${READINESS_LABEL[load.readinessLabel]}`}
          value={<span dir="ltr">{load.readinessScore}</span>}
          sublabel={
            <>
              {READINESS_LABEL[load.readinessLabel]}
              <span className="sr-only"> מתוך 100</span>
            </>
          }
        />

        {/* Recessed 2x2 Recovery Signals Tray (sleep, energy, soreness, stress) */}
        {latestRecovery && (
          <div
            className="atmo-kpi-tray atmo-kpi-tray--2x2 mt-3"
            role="group"
            aria-label="מדדי התאוששות אחרונים"
          >
            <div className="atmo-kpi-cell" style={{ paddingInline: 14 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                שינה
              </span>
              {sleepHours !== null ? (
                <div className="inline-flex items-baseline self-start" style={{ gap: 4 }}>
                  <span dir="ltr" className="inline-flex items-baseline gap-0.5">
                    <span
                      className="kinetic-number"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 16,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {sleepHours}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>/8</span>
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    {' '}
                    שע׳
                  </span>
                </div>
              ) : (
                <div dir="ltr" className="inline-flex items-baseline gap-0.5 self-start">
                  <span
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 16,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {latestRecovery.sleepQuality}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>/5</span>
                </div>
              )}
              <div className="pt-0.5">
                <SegmentedMiniTicks
                  percent={
                    sleepHours !== null
                      ? sleepPct
                      : Math.round(((latestRecovery.sleepQuality - 1) / 4) * 100)
                  }
                  color="var(--atmo-water-accent)"
                  delayMs={0}
                />
              </div>
            </div>

            <div className="atmo-kpi-cell" style={{ paddingInline: 14 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                אנרגיה
              </span>
              <div dir="ltr" className="inline-flex items-baseline gap-0.5 self-start">
                <span
                  className="kinetic-number"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 16,
                    color: 'var(--fs-ink)',
                  }}
                >
                  {latestRecovery.energyLevel}
                </span>
                <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>/5</span>
              </div>
              <div className="pt-0.5">
                <SegmentedMiniTicks
                  percent={energyPct}
                  color="var(--atmo-nutrition-accent)"
                  delayMs={70}
                />
              </div>
            </div>

            <div className="atmo-kpi-cell" style={{ paddingInline: 14 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                רעננות
              </span>
              <div dir="ltr" className="inline-flex items-baseline gap-0.5 self-start">
                <span
                  className="kinetic-number"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 16,
                    color: 'var(--fs-ink)',
                  }}
                >
                  {latestRecovery.sorenessLevel}
                </span>
                <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>/5</span>
              </div>
              <div className="pt-0.5">
                <SegmentedMiniTicks
                  percent={sorenessPct}
                  color="var(--atmo-strength-accent)"
                  delayMs={140}
                />
              </div>
            </div>

            <div className="atmo-kpi-cell" style={{ paddingInline: 14 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>לחץ</span>
              <div dir="ltr" className="inline-flex items-baseline gap-0.5 self-start">
                <span
                  className="kinetic-number"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 16,
                    color: 'var(--fs-ink)',
                  }}
                >
                  {latestRecovery.stressLevel}
                </span>
                <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>/5</span>
              </div>
              <div className="pt-0.5">
                <SegmentedMiniTicks
                  percent={stressPct}
                  color="var(--atmo-readiness-accent)"
                  delayMs={210}
                />
              </div>
            </div>
          </div>
        )}

        {/* Load-vs-baseline comparison (suppressed without baseline) */}
        {load.hasChronicBaseline && (
          <p
            style={{
              fontSize: 12,
              color: 'var(--fs-muted)',
              marginBlockStart: 12,
              marginBlockEnd: 0,
              textAlign: 'center',
            }}
          >
            עומס השבוע מול הבסיס:{' '}
            <span
              dir="ltr"
              className="kinetic-number"
              style={{ color: 'var(--fs-ink)', fontWeight: 700 }}
            >
              {load.acuteChronicRatio.toFixed(2)}
            </span>
          </p>
        )}

        {/* Hedge caveats for partial inputs */}
        {isPartial && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              marginBlockStart: 12,
              paddingBlockStart: 12,
              borderBlockStart: '1px solid var(--atmo-tray-divider)',
            }}
          >
            {!load.hasRpeData && (
              <HedgeNote>
                לא רשמתם RPE באימוני השבוע, ולכן החישוב הניח מאמץ בינוני של{' '}
                <span dir="ltr">{ASSUMED_RPE}</span>. רשמו RPE בסטים כדי לחדד את הקריאה.
              </HedgeNote>
            )}
            {!load.hasChronicBaseline && (
              <HedgeNote>
                אין עדיין שבוע היסטוריה לפני השבוע הנוכחי, ולכן אי אפשר להשוות את העומס לבסיס. עוד
                שבוע של אימונים והשוואת העומס תיכנס לקריאה.
              </HedgeNote>
            )}
          </div>
        )}
      </section>

      {/* Actionable Coach Insight Banner right below */}
      <InsightBanner
        tone={isCaution ? 'strength' : 'readiness'}
        icon={<Activity size={18} strokeWidth={2.2} />}
        title={RECOMMENDATION_TEXT[load.recommendation]}
        subtitle={CONSTRAINT_REASON[load.primaryConstraint]}
        trailing={
          isCaution && (onOpenDeloadSheet || deloadAlert) ? (
            <button
              type="button"
              onClick={() => {
                if (onOpenDeloadSheet) onOpenDeloadSheet();
                else setSheetOpen(true);
              }}
              className="focus-ring inline-flex items-center gap-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                padding: '8px 14px',
                borderRadius: 'var(--radius-full)',
                border: '1px solid rgba(var(--atmo-strength-rgb), 0.45)',
                background: 'rgba(var(--atmo-strength-rgb), 0.14)',
                color: 'var(--atmo-strength-text)',
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Sparkles size={13} aria-hidden="true" />
              בנו לי שבוע דלואד (AI)
            </button>
          ) : undefined
        }
      />

      {sheetOpen && deloadAlert && sessions && (
        <PlateauActionSheet
          isOpen={sheetOpen}
          onClose={() => setSheetOpen(false)}
          alert={deloadAlert}
          sessions={sessions}
          trainingLoad={load}
        />
      )}
    </div>
  );
});

export default ReadinessReadingCard;
