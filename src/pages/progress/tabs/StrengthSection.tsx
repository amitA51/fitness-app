// ============================================================================
// StrengthSection — the "כוח" area of the Workouts tab.
// ============================================================================
// Reworked from four always-on stacked cards into a master → detail flow:
//
//   LIST (the "big picture"): a one-line verdict, sort + status filters, and a
//   scannable row per exercise (current e1RM, trend, recency, sparkline). Below
//   it, the personal-records board + full PR history as secondary "records".
//
//   DETAIL (on tap): <ExerciseDetail> — the honest e1RM hero, a note on how the
//   number is derived, the trend curve, the weekly forecast, and per-session
//   history. Progressive disclosure (state-driven, no modal) keeps the default
//   view calm while every detail stays one tap away.
//
// The metric is estimated 1RM of the best working set per session (warmups
// excluded) — one comparable number whether you went heavier-for-fewer or
// lighter-for-more, which is the honest answer to "am I getting stronger?".

import { AnimatePresence, m } from 'framer-motion';
import { Calculator, ChevronDown, Dumbbell, Search, X } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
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

const FILTER_ORDER: StrengthFilter[] = ['all', 'improving', 'stalled', 'dormant'];
const SORT_ORDER: StrengthSort[] = ['recent', 'improved', 'heaviest', 'alpha'];
const PR_BOARD_COLLAPSED = 5;

const kicker: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 700,
  color: 'var(--fs-muted)',
};

/** One-line, zone-tinted takeaway for the whole strength picture. */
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
        <ChartSummaryNumber value={stalled} zone="attention" /> תרגילים תקועים — כדאי להעלות משקל או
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

/** Compact 1-tap trigger for the 1RM & training-zones calculator sheet. */
function OneRmCalculatorButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="focus-ring inline-flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.97] motion-reduce:active:scale-100"
      style={{
        minHeight: 44,
        paddingInline: 14,
        borderRadius: 'var(--radius-full)',
        border: '1px solid var(--color-border)',
        background: 'var(--fs-surface)',
        color: 'var(--fs-accent-text)',
        fontFamily: 'var(--font-hebrew)',
        fontSize: 13,
        fontWeight: 700,
        cursor: 'pointer',
        transition: 'transform 0.1s var(--ease-out, ease-out)',
      }}
    >
      <Calculator size={15} aria-hidden="true" />
      מחשבון 1RM
    </button>
  );
}

/** A single sort/filter pill. */
function Chip({
  active,
  onClick,
  ariaPressed,
  children,
}: {
  active: boolean;
  onClick: () => void;
  ariaPressed: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={ariaPressed}
      onClick={onClick}
      className="focus-ring shrink-0 active:scale-[0.97] motion-reduce:active:scale-100"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        minHeight: 44,
        paddingInline: 14,
        border: active ? '1px solid transparent' : '1px solid var(--color-border)',
        borderRadius: 999,
        cursor: 'pointer',
        background: active ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
        color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
        fontFamily: 'var(--font-hebrew)',
        fontSize: 13,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        transition:
          'background-color 150ms var(--ease-out), color 150ms var(--ease-out), transform 100ms ease',
      }}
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
  // Already status-filtered to completed by the parent (single data source).
  sessions: WorkoutSession[];
  prs: PersonalRecord[];
  /** Deep-link entry (e.g. the big-three widget) opens this exercise's detail. */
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
  const [showAllPRs, setShowAllPRs] = useState(false);
  const [isPRBoardOpen, setIsPRBoardOpen] = useState(false);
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

  const selectedProgress = useMemo(
    () => (selected ? (progress.find((p) => p.exerciseName === selected) ?? null) : null),
    [selected, progress]
  );

  // Desktop Master-Detail always keeps an active exercise pinned in the detail pane
  const desktopActiveProgress = selectedProgress ?? visible[0] ?? progress[0] ?? null;

  // If the selected exercise disappears (e.g. data reload), fall back to the list.
  useEffect(() => {
    if (selected && !progress.some((p) => p.exerciseName === selected)) setSelected(null);
  }, [selected, progress]);

  // ── Fully empty: no strength points and no PRs ──────────────────────────────
  if (progress.length === 0 && prBoard.length === 0) {
    return (
      <>
        <SectionCard rail={false} style={{ padding: 20 }}>
          <div className="flex flex-col items-center py-12 text-center gap-3">
            <Dumbbell size={36} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            <p
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 18,
                fontWeight: 600,
                color: 'var(--fs-ink)',
              }}
            >
              אין נתוני כוח עדיין
            </p>
            <p style={{ fontFamily: 'var(--font-hebrew)', fontSize: 13, color: 'var(--fs-muted)' }}>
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
    <div className="space-y-4">
      {progress.length > 0 ? (
        <>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0 flex-1">
              <StrengthVerdict summary={summary} />
            </div>
            <OneRmCalculatorButton onClick={() => openCalculator(activeLiftPrefill)} />
          </div>

          {/* Compact weekly MEV/MAV/MRV set volume tracker */}
          <MuscleVolumeLandmarks sessions={sessions} compact />

          {/* Quick search over tracked lifts */}
          {progress.length >= 5 && (
            <div
              className="relative flex items-center rounded-xl px-3 focus-within:ring-2 focus-within:ring-[var(--fs-accent)]"
              style={{
                minHeight: 44,
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
              }}
            >
              <Search size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="חיפוש תרגיל במעקב…"
                aria-label="חיפוש תרגיל במעקב כוח"
                className="flex-1 bg-transparent border-0 outline-none px-2.5 text-sm"
                style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-body)' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="ניקוי חיפוש תרגילים"
                  className="focus-ring inline-flex items-center justify-center rounded-lg"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    marginInlineEnd: -10,
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--fs-muted)',
                    cursor: 'pointer',
                  }}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {/* Filters — status buckets with live counts (empty buckets hidden). */}
          <div
            role="group"
            aria-label="סינון תרגילים"
            className="flex gap-2 overflow-x-auto flex-wrap"
            style={{ scrollbarWidth: 'none', paddingBottom: 2 }}
          >
            {FILTER_ORDER.map((f) => {
              const count = strengthFilterCount(summary, f);
              if (f !== 'all' && count === 0) return null;
              const active = filter === f;
              return (
                <Chip key={f} active={active} ariaPressed={active} onClick={() => setFilter(f)}>
                  {STRENGTH_FILTER_LABEL[f]}
                  <span
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      fontWeight: 700,
                      color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
                    }}
                  >
                    {count}
                  </span>
                </Chip>
              );
            })}
          </div>

          {/* Sort */}
          <div
            role="group"
            aria-label="מיון תרגילים"
            className="flex items-center gap-2 overflow-x-auto flex-wrap"
            style={{ scrollbarWidth: 'none', paddingBottom: 2 }}
          >
            <span style={{ ...kicker, flexShrink: 0 }}>מיון</span>
            {SORT_ORDER.map((s) => {
              const active = sort === s;
              return (
                <Chip key={s} active={active} ariaPressed={active} onClick={() => setSort(s)}>
                  {STRENGTH_SORT_LABEL[s]}
                </Chip>
              );
            })}
          </div>

          {/* The scannable master list */}
          {visible.length > 0 ? (
            <div style={{ display: 'grid', gap: 8 }}>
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
            <p
              style={{
                fontFamily: 'var(--font-hebrew)',
                fontSize: 13,
                color: 'var(--fs-muted)',
                textAlign: 'center',
                padding: '16px 0',
              }}
            >
              אין תרגילים בקטגוריה הזו.
            </p>
          )}
        </>
      ) : (
        <SectionCard rail={false} style={{ padding: 20 }}>
          <div className="flex flex-col items-center gap-3 text-center">
            <p
              style={{
                fontFamily: 'var(--font-hebrew)',
                fontSize: 13,
                color: 'var(--fs-muted)',
                margin: 0,
              }}
            >
              עוד לא נצברו מספיק נתונים למגמות כוח — השיאים שלכם למטה.
            </p>
            <OneRmCalculatorButton onClick={() => openCalculator(activeLiftPrefill)} />
          </div>
        </SectionCard>
      )}

      {/* ── Records: PR leaderboard + full PR history (secondary) ──────────── */}
      {prBoard.length > 0 && (
        <SectionCard rail={false} style={{ padding: '16px 20px' }}>
          <button
            type="button"
            onClick={() => setIsPRBoardOpen((o) => !o)}
            aria-expanded={isPRBoardOpen}
            className="focus-ring flex items-center justify-between w-full rounded-lg"
            style={{
              minHeight: 44,
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              marginBottom: isPRBoardOpen ? 12 : 0,
            }}
          >
            <div className="flex items-baseline gap-2">
              <h3 style={kicker}>שיאים אישיים · PR</h3>
              <span
                className="kinetic-number"
                style={{ ...kicker, fontFamily: 'var(--font-mono)', fontSize: 11 }}
                dir="ltr"
              >
                {prBoard.length}
              </span>
            </div>
            <ChevronDown
              size={16}
              aria-hidden="true"
              style={{
                color: 'var(--fs-muted)',
                transform: isPRBoardOpen ? 'rotate(180deg)' : 'none',
                transition: reduced ? 'none' : 'transform 180ms var(--ease-out)',
              }}
            />
          </button>

          <AnimatePresence>
            {isPRBoardOpen && (
              <m.div
                initial={{ gridTemplateRows: '0fr', opacity: 0 }}
                animate={{ gridTemplateRows: '1fr', opacity: 1 }}
                exit={{ gridTemplateRows: '0fr', opacity: 0 }}
                transition={transition}
                style={{ display: 'grid', overflow: 'hidden' }}
              >
                {/* A bounded grid row reveals variable PR content without
                    measuring and reflowing `height: auto` every frame. */}
                <div style={{ minHeight: 0, overflow: 'hidden' }}>
                  <div style={{ display: 'grid', gap: 6 }}>
                    {(showAllPRs ? prBoard : prBoard.slice(0, PR_BOARD_COLLAPSED)).map(
                      (entry, i) => (
                        <div
                          key={entry.exerciseName}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 12px',
                            background:
                              i === 0
                                ? 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))'
                                : 'var(--fs-surface-2)',
                            borderRadius: 10,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              minWidth: 0,
                            }}
                          >
                            <span
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: 10,
                                fontWeight: 700,
                                color: i === 0 ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                                width: 18,
                              }}
                              dir="ltr"
                            >
                              #{i + 1}
                            </span>
                            <span
                              className="line-clamp-1"
                              style={{
                                fontFamily: 'var(--font-hebrew)',
                                fontSize: 13,
                                fontWeight: 600,
                                color: 'var(--fs-ink)',
                              }}
                            >
                              {exerciseLabel(entry.exerciseName)}
                            </span>
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'baseline',
                              gap: 4,
                              flexShrink: 0,
                            }}
                          >
                            <span
                              className="kinetic-number"
                              dir="ltr"
                              style={{
                                fontFamily: 'var(--font-display)',
                                fontWeight: 600,
                                fontSize: 18,
                                color: 'var(--fs-ink)',
                              }}
                            >
                              {entry.e1RM}
                            </span>
                            <span
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: 9,
                                fontWeight: 700,
                                color: 'var(--fs-muted)',
                              }}
                            >
                              1RM
                            </span>
                            <span
                              dir="ltr"
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: 9,
                                fontWeight: 600,
                                color: 'var(--fs-muted)',
                                marginInlineStart: 4,
                              }}
                            >
                              {entry.weight}×{entry.reps}
                            </span>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                  {prBoard.length > PR_BOARD_COLLAPSED && (
                    <button
                      type="button"
                      onClick={() => setShowAllPRs((v) => !v)}
                      aria-expanded={showAllPRs}
                      className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                      style={{
                        marginTop: 10,
                        width: '100%',
                        minHeight: 44,
                        background: 'transparent',
                        border: '1px solid var(--color-border)',
                        borderRadius: 'var(--radius-lg)',
                        cursor: 'pointer',
                        fontFamily: 'var(--font-hebrew)',
                        fontSize: 13,
                        fontWeight: 600,
                        color: 'var(--fs-accent-text)',
                      }}
                    >
                      {showAllPRs ? (
                        'הצגת פחות'
                      ) : (
                        <>
                          הצגת הכל · <span dir="ltr">+{prBoard.length - PR_BOARD_COLLAPSED}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </m.div>
            )}
          </AnimatePresence>
        </SectionCard>
      )}

      <PRHistoryTab />
    </div>
  );

  // Desktop (>= 1024px): Master-Detail split — exercise list stays visible beside the live curve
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
            className="space-y-3"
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
