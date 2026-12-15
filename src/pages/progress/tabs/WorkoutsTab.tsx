// ============================================================================
// WorkoutsTab — grouped "אימונים" section (history + volume trend + strength).
// ============================================================================
// Merges the former standalone Workouts and Strength tabs behind a secondary
// segmented control so the surface is no longer one long undifferentiated
// scroll:
//   • היסטוריה — the calendar heatmap + the unified <WorkoutHistory mode="full" />
//                surface (search, summary stats, month grouping, virtualization).
//                The range control and the volume-trend chart live behind the
//                shared `מתקדם` expander: the calendar answers "did I show up"
//                honestly and instantly, while the trend is range-scoped
//                analysis nobody needs to read the log.
//   • כוח      — the big-three tiles (relocated off Overview) above the
//                de-densified <StrengthSection /> (PR board, exercise analysis
//                curve, per-exercise history).

import { Dumbbell } from 'lucide-react';
import { memo, useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import WorkoutCalendar from '../../../components/workout/WorkoutCalendar';
import { WorkoutHistory } from '../../../components/workout/history/WorkoutHistory';
import type { PersonalRecord, WorkoutSession } from '../../../types';
import { BigThreeCard } from '../components/BigThreeCard';
import { ChartSummary } from '../components/ChartSummary';
import { AdvancedSection, SectionCard } from '../components/SectionCard';
import { type SegmentOption, SegmentedControl } from '../components/SegmentedControl';
import { TrendChartCard } from '../components/TrendChartCard';
import {
  DEFAULT_RANGE,
  RANGE_DAYS,
  type RangeKey,
  buildVolumeTrend,
  sliceByRangeDays,
} from '../progressMetrics';
import type { WorkoutsSubTab } from '../types';
import { CardioSection } from './CardioSection';
import { StrengthSection } from './StrengthSection';

// Range options for the volume-trend control (W/M/3M/6M/Y), mono LTR labels.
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

// Direction of the volume trend across the window — direction ONLY.
// The signed `±N%` this used to print was first-session-vs-last-session, which
// at the 3-session minimum is two data points; presenting that as a percentage
// (and attaching "שווה לחזק את העומס" to it) asserted far more than the data
// supports. Until there is a real regression here, the sentence states which
// way the window went and nothing else.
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
  /** Deep-link entry (e.g. the big-three widget) opens a specific sub-tab. */
  initialSub?: WorkoutsSubTab;
  /** Exercise name pre-selected inside the strength sub-tab (big-three deep link). */
  initialStrengthSelection?: string | null;
}) {
  const navigate = useNavigate();
  const [sub, setSub] = useState<WorkoutsSubTab>(initialSub ?? 'history');
  const [range, setRange] = useState<RangeKey>(DEFAULT_RANGE);

  // Strength drill-down pick. The big-three tiles now live INSIDE the strength
  // panel, so a tap arrives while <StrengthSection /> is already mounted — and
  // it seeds its own selection from `initialSelected` in a useState initializer
  // that never re-runs. The bumped token is the remount key, so every tap opens
  // its exercise (including the same tile twice after backing out to the list).
  const [pick, setPick] = useState<{ exercise: string | null; token: number }>({
    exercise: initialStrengthSelection ?? null,
    token: 0,
  });
  const openExercise = useCallback((exerciseName: string) => {
    setPick((p) => ({ exercise: exerciseName, token: p.token + 1 }));
  }, []);

  // Slice the already-loaded sessions by the selected date window (no re-fetch),
  // then build the trend over the full slice (length as limit, so a long range
  // isn't re-capped by buildVolumeTrend's default count).
  const volumeData = useMemo(() => {
    const ranged = sliceByRangeDays(sessions, RANGE_DAYS[range], (s) => s.startTime);
    return buildVolumeTrend(ranged, ranged.length || 1);
  }, [sessions, range]);
  const volumeSentence = useMemo(() => volumeTrendSummary(volumeData), [volumeData]);

  // Composed empty state (parity with Overview/Recovery) — only once data has
  // loaded and there is genuinely nothing to show, not a bare "אין נתונים".
  if (!isLoading && sessions.length === 0) {
    return (
      <div className="space-y-4">
        <SectionCard rail={false} style={{ border: '1px solid var(--color-border)' }}>
          <div className="flex flex-col items-center py-10 text-center gap-4 px-2">
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 9999,
                background: 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, var(--color-border))',
                color: 'var(--fs-accent-text)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Dumbbell size={26} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div style={{ display: 'grid', gap: 8, maxWidth: 280 }}>
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: 22,
                  letterSpacing: '-0.022em',
                  color: 'var(--fs-ink)',
                  margin: 0,
                }}
              >
                עדיין אין אימונים
              </h2>
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  color: 'var(--fs-muted)',
                  margin: 0,
                  lineHeight: 1.5,
                }}
              >
                האימון הראשון יופיע כאן עם נפח, משך ותרגילים.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/templates')}
              className="start-workout-btn focus-ring motion-reduce:active:scale-100"
              style={{ maxWidth: 300, whiteSpace: 'nowrap' }}
            >
              בחרו תבנית והתחילו
            </button>
            <button
              type="button"
              onClick={() => navigate('/workout')}
              className="cta-ghost focus-ring motion-reduce:active:scale-100"
              style={{ whiteSpace: 'nowrap' }}
            >
              או אימון ריק
            </button>
          </div>
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="space-y-4">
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
          className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start"
        >
          {/* Sticky inline-start rail on desktop: Month calendar heatmap + Volume trend */}
          <div className="space-y-4 lg:col-span-5 lg:sticky lg:top-20 min-w-0">
            <WorkoutCalendar sessions={sessions} />

            {/* מתקדם — expanded by default on desktop so lifters see the volume trend
                right beside their history log; collapsed on mobile. */}
            <AdvancedSection id="workouts-history-advanced" defaultOpenOnDesktop>
              <div className="space-y-3">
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
                    <div className="space-y-2">
                      <ChartSummary
                        kicker={`מגמת נפח · ${RANGE_LABEL_HE[range]} · ${volumeData.length} אימונים`}
                      >
                        {volumeSentence}
                      </ChartSummary>
                      <TrendChartCard
                        title="מגמת נפח"
                        data={volumeData}
                        ariaLabel="מגמת נפח האימונים לאורך זמן"
                      />
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 10,
                        paddingBlock: 16,
                        paddingInline: 14,
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--fs-surface-2)',
                        border: '1px solid var(--color-border)',
                        textAlign: 'center',
                      }}
                    >
                      <p
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 13,
                          lineHeight: 1.45,
                          color: 'var(--fs-muted)',
                          margin: 0,
                        }}
                      >
                        {range !== 'Y' ? (
                          <>
                            נדרשים לפחות{' '}
                            <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
                              3
                            </span>{' '}
                            אימונים בטווח להצגת מגמה — אפשר להרחיב את הטווח.
                          </>
                        ) : (
                          <>
                            נדרשים לפחות{' '}
                            <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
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
                          className="focus-ring inline-flex items-center justify-center transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
                          style={{
                            minHeight: 44,
                            paddingBlock: 8,
                            paddingInline: 16,
                            borderRadius: 'var(--radius-full)',
                            background: 'var(--fs-surface)',
                            border: '1px solid var(--color-border)',
                            color: 'var(--fs-accent-text)',
                            fontFamily: 'var(--font-body)',
                            fontSize: 13,
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                          }}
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
            <WorkoutHistory mode="full" sessions={sessions} isLoading={isLoading} />
          </div>
        </div>
      ) : sub === 'cardio' ? (
        <div
          id="workouts-sub-panel-cardio"
          role="tabpanel"
          aria-labelledby="workouts-sub-tab-cardio"
          className="space-y-4"
        >
          <CardioSection sessions={sessions} />
        </div>
      ) : (
        <div
          id="workouts-sub-panel-strength"
          role="tabpanel"
          aria-labelledby="workouts-sub-tab-strength"
          className="space-y-4"
        >
          {/* The big three — squat/bench/deadlift e1RM, at the strength surface
              instead of on Overview. Self-hides until one is trained. */}
          <BigThreeCard sessions={sessions} onSelect={openExercise} hideHeaderCalculator />

          <StrengthSection
            key={pick.token}
            sessions={sessions}
            prs={prs}
            initialSelected={pick.exercise}
          />
        </div>
      )}
    </div>
  );
});

export default WorkoutsTab;
