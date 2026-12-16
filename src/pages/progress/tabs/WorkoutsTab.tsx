// ============================================================================
// WorkoutsTab — grouped "אימונים" section (history + volume trend + strength).
// ============================================================================

import { Dumbbell } from 'lucide-react';
import { Suspense, lazy, memo, useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import WorkoutCalendar from '../../../components/workout/WorkoutCalendar';
import { WorkoutHistory } from '../../../components/workout/history/WorkoutHistory';
import type { PersonalRecord, WorkoutSession } from '../../../types';
import { ChartSummary } from '../components/ChartSummary';
import { MuscleBalanceCard } from '../components/MuscleBalanceCard';
import { ProgressSkeleton } from '../components/ProgressSkeleton';
import { AdvancedSection, SectionCard } from '../components/SectionCard';
import { type SegmentOption, SegmentedControl } from '../components/SegmentedControl';
import '../progress.css';
import {
  DEFAULT_RANGE,
  RANGE_DAYS,
  type RangeKey,
  buildVolumeTrend,
  sliceByRangeDays,
} from '../progressMetrics';
import type { WorkoutsSubTab } from '../types';

const BigThreeCard = lazy(() =>
  import('../components/BigThreeCard').then((m) => ({ default: m.BigThreeCard }))
);
const CardioSection = lazy(() =>
  import('./CardioSection').then((m) => ({ default: m.CardioSection }))
);
const StrengthSection = lazy(() =>
  import('./StrengthSection').then((m) => ({ default: m.StrengthSection }))
);
const TrendChartCard = lazy(() =>
  import('../components/TrendChartCard').then((m) => ({ default: m.TrendChartCard }))
);

const RANGE_OPTIONS: readonly SegmentOption<RangeKey>[] = [
  { key: 'W', label: 'W' },
  { key: 'M', label: 'M' },
  { key: '3M', label: '3M' },
  { key: '6M', label: '6M' },
  { key: 'Y', label: 'Y' },
];

const RANGE_LABEL_HE: Record<RangeKey, string> = {
  W: 'שבוע',
  M: 'חודש',
  '3M': '3 חודשים',
  '6M': '6 חודשים',
  Y: 'שנה',
};

function volumeTrendSummary(data: { y: number }[]): string {
  const first = data[0]?.y ?? 0;
  const last = data[data.length - 1]?.y ?? 0;
  const pct = first > 0 ? Math.round(((last - first) / first) * 100) : 0;
  if (pct >= 5) return 'נפח האימונים גבוה בסוף התקופה מאשר בתחילתה.';
  if (pct <= -5) return 'נפח האימונים נמוך בסוף התקופה מאשר בתחילתה.';
  return 'נפח האימונים דומה בתחילת התקופה ובסופה.';
}

const SUB_TABS: readonly SegmentOption<WorkoutsSubTab>[] = [
  { key: 'history', label: 'היסטוריה' },
  { key: 'strength', label: 'כוח' },
  { key: 'cardio', label: 'אירובי' },
];

export const WorkoutsTab = memo(function WorkoutsTab({
  sessions,
  prs,
  isLoading,
  initialSub,
  initialStrengthSelection,
}: {
  sessions: WorkoutSession[];
  prs: PersonalRecord[];
  isLoading?: boolean;
  initialSub?: WorkoutsSubTab | undefined;
  initialStrengthSelection?: string | null | undefined;
}) {
  const navigate = useNavigate();
  const [sub, setSub] = useState<WorkoutsSubTab>(initialSub ?? 'history');
  const [range, setRange] = useState<RangeKey>(DEFAULT_RANGE);

  const [pick, setPick] = useState<{ exercise: string | null; token: number }>({
    exercise: initialStrengthSelection ?? null,
    token: 0,
  });
  const openExercise = useCallback((exerciseName: string) => {
    setPick((p) => ({ exercise: exerciseName, token: p.token + 1 }));
  }, []);

  const volumeData = useMemo(() => {
    const ranged = sliceByRangeDays(sessions, RANGE_DAYS[range], (s) => s.startTime);
    return buildVolumeTrend(ranged, ranged.length || 1);
  }, [sessions, range]);
  const volumeSentence = useMemo(() => volumeTrendSummary(volumeData), [volumeData]);

  if (!isLoading && sessions.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <SectionCard rail={false} style={{ border: '1px solid var(--color-border)' }}>
          <div className="flex flex-col items-center py-10 text-center gap-4 px-2">
            <div className="pg-empty-icon">
              <Dumbbell size={26} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="grid gap-2 max-w-[280px]">
              <h2
                className="text-[22px] font-semibold tracking-[-0.022em] text-[var(--fs-ink)] m-0"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                עדיין אין אימונים
              </h2>
              <p className="text-sm text-[var(--fs-muted)] m-0 leading-normal">
                האימון הראשון יופיע כאן עם נפח, משך ותרגילים.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/templates')}
              className="start-workout-btn focus-ring whitespace-nowrap max-w-[300px] motion-reduce:active:scale-100"
            >
              בחרו תבנית והתחילו
            </button>
            <button
              type="button"
              onClick={() => navigate('/workout')}
              className="cta-ghost focus-ring whitespace-nowrap motion-reduce:active:scale-100"
            >
              או אימון ריק
            </button>
          </div>
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        options={SUB_TABS}
        value={sub}
        onChange={setSub}
        ariaLabel="תצוגת אימונים"
        idPrefix="workouts-sub"
      />

      {sub === 'history' ? (
        <div
          id="workouts-sub-panel-history"
          role="tabpanel"
          aria-labelledby="workouts-sub-tab-history"
          className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start"
        >
          <div className="flex flex-col gap-4 lg:col-span-5 lg:sticky lg:top-20 min-w-0">
            <WorkoutCalendar sessions={sessions} />

            <MuscleBalanceCard sessions={sessions} />

            <AdvancedSection id="workouts-history-advanced" defaultOpenOnDesktop>
              <div className="flex flex-col gap-3">
                <SegmentedControl
                  options={RANGE_OPTIONS}
                  value={range}
                  onChange={setRange}
                  ariaLabel="טווח זמן למגמת הנפח"
                  idPrefix="volume-range"
                />
                <div
                  id={`volume-range-panel-${range}`}
                  role="tabpanel"
                  aria-labelledby={`volume-range-tab-${range}`}
                >
                  {volumeData.length >= 3 ? (
                    <div className="flex flex-col gap-2">
                      <ChartSummary
                        kicker={`מגמת נפח · ${RANGE_LABEL_HE[range]} · ${volumeData.length} אימונים`}
                      >
                        {volumeSentence}
                      </ChartSummary>
                      <Suspense fallback={null}>
                        <TrendChartCard
                          title="מגמת נפח"
                          data={volumeData}
                          ariaLabel="מגמת נפח האימונים לאורך זמן"
                        />
                      </Suspense>
                    </div>
                  ) : (
                    <div className="pg-volume-empty">
                      <p className="text-[13px] leading-snug text-[var(--fs-muted)] m-0">
                        {range !== 'Y' ? (
                          <>
                            נדרשים לפחות{' '}
                            <span dir="ltr" className="kinetic-number font-bold">
                              3
                            </span>{' '}
                            אימונים בטווח להצגת מגמה, אפשר להרחיב את הטווח.
                          </>
                        ) : (
                          <>
                            נדרשים לפחות{' '}
                            <span dir="ltr" className="kinetic-number font-bold">
                              3
                            </span>{' '}
                            אימונים כדי להציג מגמת נפח.
                          </>
                        )}
                      </p>
                      {range !== 'Y' && (
                        <button
                          type="button"
                          onClick={() => setRange('Y')}
                          className="pg-pill-cta pg-pill-cta--surface focus-ring transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
                          style={{ minHeight: 44 }}
                        >
                          הצגת שנה שלמה
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </AdvancedSection>
          </div>

          <div className="lg:col-span-7 min-w-0">
            <WorkoutHistory
              mode="full"
              sessions={sessions}
              {...(isLoading !== undefined ? { isLoading } : {})}
            />
          </div>
        </div>
      ) : sub === 'cardio' ? (
        <div
          id="workouts-sub-panel-cardio"
          role="tabpanel"
          aria-labelledby="workouts-sub-tab-cardio"
          className="flex flex-col gap-4"
        >
          <Suspense fallback={<ProgressSkeleton />}>
            <CardioSection sessions={sessions} />
          </Suspense>
        </div>
      ) : (
        <div
          id="workouts-sub-panel-strength"
          role="tabpanel"
          aria-labelledby="workouts-sub-tab-strength"
          className="flex flex-col gap-4"
        >
          <Suspense fallback={<ProgressSkeleton />}>
            <BigThreeCard sessions={sessions} onSelect={openExercise} hideHeaderCalculator />

            <StrengthSection
              key={pick.token}
              sessions={sessions}
              prs={prs}
              initialSelected={pick.exercise}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
});

export default WorkoutsTab;
