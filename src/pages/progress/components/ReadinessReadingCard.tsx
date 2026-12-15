import { Activity, Info, Sparkles } from 'lucide-react';
import { type ReactNode, memo, useMemo, useState } from 'react';
import { PlateauActionSheet } from '../../../components/ai/PlateauActionSheet';
import { InsightBanner } from '../../../components/atmospheric/InsightBanner';
import { SegmentedArcGauge } from '../../../components/atmospheric/SegmentedArcGauge';
import { SegmentedMiniTicks } from '../../../components/atmospheric/SegmentedMiniTicks';
import type { RecoveryLog } from '../../../services/bodyStatsService';
import {
  type PlateauAlert,
  detectPlateausAndDeload,
} from '../../../services/intelligence/plateauDetector';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';
import type { WorkoutSession } from '../../../types';
import '../progress.css';

/** The effort the engine assumes for a set with no logged RPE (DEFAULT_RPE_FACTOR 0.7). */
const ASSUMED_RPE = 7;

const BANNER_ICON = <Activity size={18} strokeWidth={2.2} aria-hidden="true" />;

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
  balanced: 'אין גורם מגביל בולט, העומס וההתאוששות מאוזנים.',
};

function HedgeNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-xs leading-relaxed text-[var(--fs-muted)] m-0">
      <Info size={13} aria-hidden="true" className="shrink-0 mt-[3px]" />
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
  sessions?: WorkoutSession[] | undefined;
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

  const isCaution = load.recommendation === 'deload' || load.recommendation === 'rest';
  const readinessLabelText = READINESS_LABEL[load.readinessLabel];

  const gaugeValue = useMemo(
    () => <span dir="ltr">{load.readinessScore}</span>,
    [load.readinessScore]
  );

  const gaugeSublabel = useMemo(
    () => (
      <>
        {readinessLabelText}
        <span className="sr-only"> מתוך 100</span>
      </>
    ),
    [readinessLabelText]
  );

  const bannerTrailing = useMemo(() => {
    if (!isCaution || (!onOpenDeloadSheet && !deloadAlert)) return undefined;
    return (
      <button
        type="button"
        onClick={() => {
          if (onOpenDeloadSheet) onOpenDeloadSheet();
          else setSheetOpen(true);
        }}
        className="pg-deload-cta focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
      >
        <Sparkles size={13} aria-hidden="true" />
        בנו לי שבוע דלואד (AI)
      </button>
    );
  }, [isCaution, onOpenDeloadSheet, deloadAlert]);

  // No recovery log -> withhold score & recommendation honestly.
  if (!load.hasRecoveryData) {
    return (
      <section data-atmo="readiness" className="atmo-hero-card" aria-label="קריאת מוכנות">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="atmo-pill">
            <Activity size={13} aria-hidden="true" />
            מוכנות
          </span>
          <span className="text-xs font-semibold text-[var(--fs-muted)]">ממתין לדיווח</span>
        </div>

        <p className="text-base font-bold leading-snug text-[var(--fs-ink)] mt-0 mb-2">
          אין עדיין קריאת מוכנות
        </p>
        <p className="text-[13px] leading-relaxed text-[var(--fs-muted)] m-0">
          בלי דיווח התאוששות החישוב מסתמך על ערך ברירת מחדל, ומספר כזה לא מספר עליכם כלום, לכן הוא
          לא מוצג. מלאו דיווח התאוששות (שינה, כאב שרירים, אנרגיה ולחץ) והקריאה תופיע כאן מיד, יחד עם
          המלצת העומס לאימון הבא.
        </p>
      </section>
    );
  }

  const isPartial = !load.hasRpeData || !load.hasChronicBaseline;

  const sleepHours = latestRecovery?.sleepHours ?? null;
  const energyPct = latestRecovery ? Math.round(((latestRecovery.energyLevel - 1) / 4) * 100) : 0;
  const sorenessPct = latestRecovery
    ? Math.round(((latestRecovery.sorenessLevel - 1) / 4) * 100)
    : 0;
  const stressPct = latestRecovery ? Math.round(((latestRecovery.stressLevel - 1) / 4) * 100) : 0;
  const sleepPct = sleepHours !== null ? Math.min(100, Math.round((sleepHours / 8) * 100)) : 0;

  return (
    <div className="flex flex-col gap-3">
      {/* Deep-Teal Brand Atmospheric Readiness Hero Card */}
      <section data-atmo="readiness" className="atmo-hero-card" aria-label="קריאת מוכנות">
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="atmo-pill">
              <Activity size={13} aria-hidden="true" />
              מוכנות
            </span>
            {isPartial && <span className="pg-partial-badge">קריאה חלקית</span>}
          </div>

          <span className="text-[12.5px] font-semibold text-[var(--atmo-text)]">
            {readinessLabelText}
          </span>
        </div>

        {/* Segmented Radial Readiness Gauge */}
        <SegmentedArcGauge
          progress={load.readinessScore}
          ariaLabel={`ציון מוכנות ${load.readinessScore} מתוך 100, ${readinessLabelText}`}
          value={gaugeValue}
          sublabel={gaugeSublabel}
        />

        {/* Recessed 2x2 Recovery Signals Tray (sleep, energy, soreness, stress) */}
        {latestRecovery && (
          <fieldset
            className="atmo-kpi-tray atmo-kpi-tray--2x2 mt-3 pg-fieldset-reset"
            aria-label="מדדי התאוששות אחרונים"
          >
            <div className="atmo-kpi-cell px-3.5">
              <span className="pg-readiness-label">שינה</span>
              {sleepHours !== null ? (
                <div dir="rtl" className="inline-flex items-baseline gap-1 self-start">
                  <span dir="ltr" className="inline-flex items-baseline">
                    <span className="kinetic-number pg-readiness-val">{sleepHours}</span>
                    <span className="pg-readiness-denom">/8</span>
                  </span>
                  <span className="pg-readiness-unit"> שע׳</span>
                </div>
              ) : (
                <div dir="ltr" className="inline-flex items-baseline self-start">
                  <span className="kinetic-number pg-readiness-val">
                    {latestRecovery.sleepQuality}
                  </span>
                  <span className="pg-readiness-denom">/5</span>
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

            <div className="atmo-kpi-cell px-3.5">
              <span className="pg-readiness-label">אנרגיה</span>
              <div dir="ltr" className="inline-flex items-baseline self-start">
                <span className="kinetic-number pg-readiness-val">
                  {latestRecovery.energyLevel}
                </span>
                <span className="pg-readiness-denom">/5</span>
              </div>
              <div className="pt-0.5">
                <SegmentedMiniTicks
                  percent={energyPct}
                  color="var(--atmo-nutrition-accent)"
                  delayMs={70}
                />
              </div>
            </div>

            <div className="atmo-kpi-cell px-3.5">
              <span className="pg-readiness-label">רעננות</span>
              <div dir="ltr" className="inline-flex items-baseline self-start">
                <span className="kinetic-number pg-readiness-val">
                  {latestRecovery.sorenessLevel}
                </span>
                <span className="pg-readiness-denom">/5</span>
              </div>
              <div className="pt-0.5">
                <SegmentedMiniTicks
                  percent={sorenessPct}
                  color="var(--atmo-strength-accent)"
                  delayMs={140}
                />
              </div>
            </div>

            <div className="atmo-kpi-cell px-3.5">
              <span className="pg-readiness-label">לחץ</span>
              <div dir="ltr" className="inline-flex items-baseline self-start">
                <span className="kinetic-number pg-readiness-val">
                  {latestRecovery.stressLevel}
                </span>
                <span className="pg-readiness-denom">/5</span>
              </div>
              <div className="pt-0.5">
                <SegmentedMiniTicks
                  percent={stressPct}
                  color="var(--atmo-readiness-accent)"
                  delayMs={210}
                />
              </div>
            </div>
          </fieldset>
        )}

        {/* Load-vs-baseline comparison (suppressed without baseline) */}
        {load.hasChronicBaseline && (
          <p className="text-xs text-[var(--fs-muted)] mt-3 mb-0 text-center">
            עומס השבוע מול הבסיס:{' '}
            <span dir="ltr" className="kinetic-number font-bold text-[var(--fs-ink)]">
              {load.acuteChronicRatio.toFixed(2)}
            </span>
          </p>
        )}

        {/* Hedge caveats for partial inputs */}
        {isPartial && (
          <div className="flex flex-col gap-1.5 mt-3 pt-3 border-t border-[var(--atmo-tray-divider)]">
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
        icon={BANNER_ICON}
        title={RECOMMENDATION_TEXT[load.recommendation]}
        subtitle={CONSTRAINT_REASON[load.primaryConstraint]}
        trailing={bannerTrailing}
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
