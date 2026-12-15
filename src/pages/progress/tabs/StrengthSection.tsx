// ============================================================================
// StrengthSection — the "כוח" area of the Workouts tab.
// ============================================================================

import { AnimatePresence, m } from 'framer-motion';
import { Calculator, Dumbbell, Search, X } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useMemo, useState } from 'react';
import { MuscleVolumeLandmarks } from '../../../components/insights/MuscleVolumeLandmarks';
import { OneRepMaxCalculatorSheet } from '../../../components/strength/OneRepMaxCalculatorSheet';
import PRHistoryTab from '../../../components/workout/PRHistoryTab';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { PersonalRecord, WorkoutSession } from '../../../types';
import { ChartSummary, ChartSummaryNumber } from '../components/ChartSummary';
import { ExerciseDetail } from '../components/ExerciseDetail';
import { ExerciseProgressRow } from '../components/ExerciseProgressRow';
import { SectionCard } from '../components/SectionCard';
import '../progress.css';
import {
  STRENGTH_FILTER_LABEL,
  STRENGTH_SORT_LABEL,
  type StrengthFilter,
  type StrengthSort,
  type StrengthSummary,
  buildExerciseProgress,
  buildPRBoard,
  filterExerciseProgress,
  sortExerciseProgress,
  strengthFilterCount,
  summarizeStrength,
} from '../progressMetrics';
import { exerciseLabel } from '../strengthFormat';
import { StrengthPRBoardCard } from './StrengthPRBoardCard';

const FILTER_ORDER: StrengthFilter[] = ['all', 'improving', 'stalled', 'dormant'];
const SORT_ORDER: StrengthSort[] = ['recent', 'improved', 'heaviest', 'alpha'];

function StrengthVerdict({ summary }: { summary: StrengthSummary }) {
  const { tracked, improving, stalled } = summary;
  if (improving > 0) {
    return (
      <ChartSummary kicker="כוח · סיכום">
        מתוך <ChartSummaryNumber value={tracked} /> תרגילים במעקב,{' '}
        <ChartSummaryNumber value={improving} zone="good" /> במגמת שיפור.
      </ChartSummary>
    );
  }
  if (stalled > 0) {
    return (
      <ChartSummary kicker="כוח · סיכום">
        <ChartSummaryNumber value={stalled} zone="attention" /> תרגילים תקועים, כדאי להעלות משקל או
        חזרות באימון הבא.
      </ChartSummary>
    );
  }
  return (
    <ChartSummary kicker="כוח · סיכום">
      <ChartSummaryNumber value={tracked} /> תרגילים במעקב. עוד כמה אימונים ותהיה תמונת מגמה ברורה.
    </ChartSummary>
  );
}

function OneRmCalculatorButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="pg-pill-cta pg-pill-cta--surface focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
    >
      <Calculator size={15} aria-hidden="true" />
      מחשבון 1RM
    </button>
  );
}

function Chip({
  onClick,
  ariaPressed,
  children,
}: {
  onClick: () => void;
  ariaPressed: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={ariaPressed}
      onClick={onClick}
      className="pg-filter-chip focus-ring shrink-0 active:scale-[0.97] motion-reduce:active:scale-100"
    >
      {children}
    </button>
  );
}

export const StrengthSection = memo(function StrengthSection({
  sessions,
  prs,
  initialSelected,
}: {
  sessions: WorkoutSession[];
  prs: PersonalRecord[];
  initialSelected?: string | null;
}) {
  const reduced = useReducedMotion();
  const isDesktop = useIsDesktop();
  const progress = useMemo(() => buildExerciseProgress(sessions), [sessions]);
  const summary = useMemo(() => summarizeStrength(progress), [progress]);
  const prBoard = useMemo(() => buildPRBoard(prs), [prs]);

  const [selected, setSelected] = useState<string | null>(initialSelected ?? null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sort, setSort] = useState<StrengthSort>('recent');
  const [filter, setFilter] = useState<StrengthFilter>('all');
  const [isCalcOpen, setIsCalcOpen] = useState(false);
  const [calcPrefill, setCalcPrefill] = useState<{
    weight?: number;
    reps?: number;
    exerciseName?: string;
  }>({});

  const openCalculator = useCallback(
    (prefill?: { weight?: number; reps?: number; exerciseName?: string }) => {
      setCalcPrefill(prefill ?? {});
      setIsCalcOpen(true);
    },
    []
  );

  const visible = useMemo(() => {
    const base = sortExerciseProgress(filterExerciseProgress(progress, filter), sort);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((p) => {
      const lbl = exerciseLabel(p.exerciseName).toLowerCase();
      return lbl.includes(q) || p.exerciseName.toLowerCase().includes(q);
    });
  }, [progress, filter, sort, searchQuery]);

  // Derived directly during render: if the selected exercise disappears on reload,
  // selectedProgress evaluates to null without a cascading effect/setState.
  const selectedProgress = useMemo(
    () => (selected ? (progress.find((p) => p.exerciseName === selected) ?? null) : null),
    [selected, progress]
  );

  const desktopActiveProgress = selectedProgress ?? visible[0] ?? progress[0] ?? null;

  if (progress.length === 0 && prBoard.length === 0) {
    return (
      <>
        <SectionCard rail={false} style={{ padding: 20 }}>
          <div className="flex flex-col items-center py-12 text-center gap-3">
            <Dumbbell size={36} className="text-[var(--fs-muted)]" aria-hidden="true" />
            <p
              className="text-lg font-semibold text-[var(--fs-ink)] m-0"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              אין נתוני כוח עדיין
            </p>
            <p className="text-[13px] text-[var(--fs-muted)] m-0">
              השלימו אימונים עם משקלים כדי לעקוב אחרי ההתקדמות בכל תרגיל.
            </p>
            <div className="pt-2">
              <OneRmCalculatorButton onClick={() => openCalculator()} />
            </div>
          </div>
        </SectionCard>

        <OneRepMaxCalculatorSheet
          isOpen={isCalcOpen}
          onClose={() => setIsCalcOpen(false)}
          initialWeight={calcPrefill.weight}
          initialReps={calcPrefill.reps}
          exerciseName={calcPrefill.exerciseName}
        />
      </>
    );
  }

  const easeOut: [number, number, number, number] = [0.16, 1, 0.3, 1];
  const transition = reduced ? { duration: 0 } : { duration: 0.18, ease: easeOut };

  const activeLiftPrefill = (() => {
    const target = selectedProgress ?? (isDesktop ? desktopActiveProgress : null) ?? progress[0];
    if (target) {
      return {
        weight: target.latestTopWeight,
        reps: target.latestTopReps,
        exerciseName: exerciseLabel(target.exerciseName),
      };
    }
    const topPr = prBoard[0];
    if (topPr) {
      return {
        weight: topPr.weight,
        reps: topPr.reps,
        exerciseName: exerciseLabel(topPr.exerciseName),
      };
    }
    return undefined;
  })();

  const masterListContent = (
    <div className="flex flex-col gap-4">
      {progress.length > 0 ? (
        <>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0 flex-1">
              <StrengthVerdict summary={summary} />
            </div>
            <OneRmCalculatorButton onClick={() => openCalculator(activeLiftPrefill)} />
          </div>

          <MuscleVolumeLandmarks sessions={sessions} compact />

          {progress.length >= 5 && (
            <div className="pg-search-box">
              <Search size={16} className="text-[var(--fs-muted)] shrink-0" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="חיפוש תרגיל במעקב…"
                aria-label="חיפוש תרגיל במעקב כוח"
                className="pg-search-input"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="ניקוי חיפוש תרגילים"
                  className="pg-search-clear focus-ring"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {/* Filters — semantic fieldset (implicit role="group") */}
          <fieldset
            aria-label="סינון תרגילים"
            className="pg-fieldset-reset flex gap-2 overflow-x-auto flex-wrap pb-0.5"
            style={{ scrollbarWidth: 'none' }}
          >
            {FILTER_ORDER.map((f) => {
              const count = strengthFilterCount(summary, f);
              if (f !== 'all' && count === 0) return null;
              const active = filter === f;
              return (
                <Chip key={f} ariaPressed={active} onClick={() => setFilter(f)}>
                  {STRENGTH_FILTER_LABEL[f]}
                  <span dir="ltr" className="pg-filter-chip-count">
                    {count}
                  </span>
                </Chip>
              );
            })}
          </fieldset>

          {/* Sort — semantic fieldset (implicit role="group") */}
          <fieldset
            aria-label="מיון תרגילים"
            className="pg-fieldset-reset flex items-center gap-2 overflow-x-auto flex-wrap pb-0.5"
            style={{ scrollbarWidth: 'none' }}
          >
            <span className="pg-kicker shrink-0">מיון</span>
            {SORT_ORDER.map((s) => {
              const active = sort === s;
              return (
                <Chip key={s} ariaPressed={active} onClick={() => setSort(s)}>
                  {STRENGTH_SORT_LABEL[s]}
                </Chip>
              );
            })}
          </fieldset>

          {visible.length > 0 ? (
            <div className="grid gap-2">
              {visible.map((p) => {
                const isActiveDesktop =
                  isDesktop && desktopActiveProgress?.exerciseName === p.exerciseName;
                return (
                  <div
                    key={p.exerciseName}
                    style={
                      isActiveDesktop
                        ? {
                            borderRadius: 'var(--radius-card)',
                            outline: '2px solid var(--fs-accent)',
                            outlineOffset: 1,
                          }
                        : undefined
                    }
                  >
                    <ExerciseProgressRow progress={p} onOpen={() => setSelected(p.exerciseName)} />
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[13px] text-[var(--fs-muted)] text-center py-4 m-0">
              אין תרגילים בקטגוריה הזו.
            </p>
          )}
        </>
      ) : (
        <SectionCard rail={false} style={{ padding: 20 }}>
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-[13px] text-[var(--fs-muted)] m-0">
              עוד לא נצברו מספיק נתונים למגמות כוח. השיאים שלכם מופיעים למטה.
            </p>
            <OneRmCalculatorButton onClick={() => openCalculator(activeLiftPrefill)} />
          </div>
        </SectionCard>
      )}

      <StrengthPRBoardCard prBoard={prBoard} reduced={reduced} transition={transition} />

      <PRHistoryTab />
    </div>
  );

  if (isDesktop && desktopActiveProgress) {
    return (
      <>
        <div className="grid grid-cols-12 gap-6 items-start">
          <div className="col-span-5 min-w-0">{masterListContent}</div>
          <div className="col-span-7 sticky top-20 min-w-0">
            <ExerciseDetail
              key={desktopActiveProgress.exerciseName}
              progress={desktopActiveProgress}
              sessions={sessions}
              onBack={() => setSelected(null)}
              hideBackButton
            />
          </div>
        </div>

        <OneRepMaxCalculatorSheet
          isOpen={isCalcOpen}
          onClose={() => setIsCalcOpen(false)}
          initialWeight={calcPrefill.weight}
          initialReps={calcPrefill.reps}
          exerciseName={calcPrefill.exerciseName}
        />
      </>
    );
  }

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {selectedProgress ? (
          <m.div
            key="detail"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
            className="flex flex-col gap-3"
          >
            <div className="flex justify-end">
              <OneRmCalculatorButton
                onClick={() =>
                  openCalculator({
                    weight: selectedProgress.latestTopWeight,
                    reps: selectedProgress.latestTopReps,
                    exerciseName: exerciseLabel(selectedProgress.exerciseName),
                  })
                }
              />
            </div>
            <ExerciseDetail
              progress={selectedProgress}
              sessions={sessions}
              onBack={() => setSelected(null)}
            />
          </m.div>
        ) : (
          <m.div
            key="list"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
          >
            {masterListContent}
          </m.div>
        )}
      </AnimatePresence>

      <OneRepMaxCalculatorSheet
        isOpen={isCalcOpen}
        onClose={() => setIsCalcOpen(false)}
        initialWeight={calcPrefill.weight}
        initialReps={calcPrefill.reps}
        exerciseName={calcPrefill.exerciseName}
      />
    </>
  );
});

export default StrengthSection;
