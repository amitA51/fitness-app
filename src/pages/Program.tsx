/**
 * Program page — the built-in 12-week "Bodybuilding Transformation System"
 * presented as a guided, self-paced program. Shows the current week/day, lets
 * the trainee start the day's workout (which seeds the runner with the exact
 * sets/reps/RPE/technique/substitutions for that week), browse all weeks grouped
 * by mesocycle block, and tracks completion as they advance.
 *
 * Design contract: tokens only (no hardcoded hex), mint --fs-accent for action,
 * lime --fs-signal for celebration, --fs-surface-2 hairline borders (visible in
 * both Fresh Steel + Obsidian), editorial mono-kicker + display masthead idiom,
 * RTL bidi-isolation on composite numerals, and reduced-motion honored.
 */

import { m } from 'framer-motion';
import { Check, ChevronDown, CloudOff, Dumbbell, PartyPopper, Play, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GlassActionButton } from '../components/liquid-glass/glass-action-button';
import { Stagger, StaggerItem } from '../components/motion/Stagger';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { SkeletonBox, SkeletonCircle } from '../components/ui/SkeletonLoader';
import { StepPathTimeline } from '../components/ui/StepPathTimeline';
import {
  BBT_PROGRAM_METADATA,
  getBlockForWeek,
  getProgramDayMetadata,
} from '../data/bbtProgramMetadata';
import { useReducedMotion } from '../hooks/useReducedMotion';
import {
  type BbtDay,
  type BbtProgram,
  enDashRange,
  findProgramDay,
  getExerciseOptions,
  loadProgramCatalog,
  restRangeHe,
  startProgramDay,
} from '../services/programCatalogService';
import {
  TRAINING_DAYS,
  type TrainingDay,
  getProgress,
  getSwaps,
  resetProgram,
  setSwap,
  startProgram,
} from '../services/programProgressService';
import { ensurePersistentStorage } from '../services/storagePersistence';

const TOTAL_DAYS = BBT_PROGRAM_METADATA.totalWeeks * TRAINING_DAYS.length;
const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

export default function Program() {
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [progress, setProgress] = useState(() => startProgram());
  const [selectedWeek, setSelectedWeek] = useState<number>(() => progress.currentWeek);
  // Auto-expand the current training day on desktop so the right column shows
  // the day's exercises right away without an extra click.
  const [expanded, setExpanded] = useState<TrainingDay | null>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches) {
      return TRAINING_DAYS[progress.currentDayIndex] ?? 'Upper';
    }
    return null;
  });
  const [starting, setStarting] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [swaps, setSwaps] = useState<Record<string, string>>(() => getSwaps());
  const [catalog, setCatalog] = useState<BbtProgram | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState(false);
  const mountedRef = useRef(true);

  // Dynamically load the ~339KB generated exercise catalog via programCatalogService
  // while the page shell, progress bar, ContinueCard, and week selector paint
  // immediately from lightweight BBT_PROGRAM_METADATA.
  const fetchCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(false);
    try {
      const loaded = await loadProgramCatalog();
      if (!mountedRef.current) return;
      setCatalog(loaded);
    } catch {
      if (!mountedRef.current) return;
      setCatalogError(true);
    } finally {
      if (mountedRef.current) {
        setCatalogLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void fetchCatalog();
    return () => {
      mountedRef.current = false;
    };
  }, [fetchCatalog]);

  // Persist a movement substitution for one day-slot, then re-read so the card
  // (and the next start of that day) reflects the choice. `choice === null`
  // restores the original movement.
  const handleSwap = useCallback(
    (week: number, dayType: TrainingDay, order: number, choice: string | null) => {
      setSwap(week, dayType, order, choice);
      setSwaps(getSwaps());
    },
    []
  );

  // Re-read progress when returning to the page (e.g. after finishing a workout,
  // the reconcile in the save flow advances the pointer).
  useEffect(() => {
    const refresh = () => {
      const p = getProgress();
      if (p) setProgress(p);
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const completedSet = useMemo(
    () => new Set(progress.completed.map((c) => `${c.week}-${c.dayType}`)),
    [progress.completed]
  );

  const currentDayType = TRAINING_DAYS[progress.currentDayIndex] ?? 'Upper';
  const block = getBlockForWeek(selectedWeek);
  const isDone = (week: number, dt: TrainingDay) => completedSet.has(`${week}-${dt}`);

  const handleStart = useCallback(
    async (week: number, dayType: TrainingDay) => {
      if (starting) return;
      setStarting(true);
      // Durability: the trainee just committed to a program day by a real tap —
      // the right moment to ask the browser to keep our offline storage from
      // being evicted over the 12-week haul. Best-effort, never blocks the start.
      void ensurePersistentStorage();
      try {
        const id = await startProgramDay(week, dayType);
        if (id) navigate(`/workout/${id}`);
        else setStarting(false);
      } catch {
        setStarting(false);
      }
    },
    [navigate, starting]
  );

  const handleReset = () => {
    resetProgram();
    const fresh = startProgram();
    setProgress(fresh);
    setSelectedWeek(fresh.currentWeek);
    setExpanded(null);
    setSwaps(getSwaps());
    setShowReset(false);
  };

  const pct = Math.round((completedSet.size / TOTAL_DAYS) * 100);

  return (
    <div
      dir="rtl"
      lang="he"
      style={{ background: 'var(--fs-bg)', color: 'var(--fs-ink)', minHeight: '100dvh' }}
    >
      <div className="page-shell page-shell--wide">
        <Stagger>
          <StaggerItem>
            {/* Editorial masthead — mono kicker + display title */}
            <header
              style={{
                padding: 'max(20px, env(safe-area-inset-top, 20px)) 0 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '-0.01em',
                  color: 'var(--fs-accent-text)',
                }}
              >
                {BBT_PROGRAM_METADATA.level} ·{' '}
                <span className="kinetic-number" dir="ltr">
                  {BBT_PROGRAM_METADATA.totalWeeks}
                </span>{' '}
                שבועות
              </div>
              <h1
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: 'clamp(30px, 8.5vw, 46px)',
                  lineHeight: 0.95,
                  letterSpacing: '-0.02em',
                  margin: 0,
                }}
              >
                {BBT_PROGRAM_METADATA.titleHe}
              </h1>
              <p style={{ color: 'var(--fs-muted)', fontSize: 14, margin: '2px 0 0' }}>
                5 אימונים בשבוע · התקדמות מודרכת לפי RPE
              </p>
              {/* Progress bar */}
              <div style={{ marginTop: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    color: 'var(--fs-muted)',
                    marginBottom: 4,
                  }}
                >
                  <span>
                    <bdi className="kinetic-number" dir="ltr">
                      {completedSet.size}/{TOTAL_DAYS}
                    </bdi>{' '}
                    אימונים הושלמו
                  </span>
                  <span className="kinetic-number" dir="ltr">
                    {pct}%
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  style={{
                    height: 8,
                    borderRadius: 999,
                    background: 'var(--fs-surface-2)',
                    overflow: 'hidden',
                  }}
                >
                  <m.div
                    initial={reduceMotion ? false : { scaleX: 0 }}
                    animate={{ scaleX: pct / 100 }}
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT }}
                    style={{
                      height: '100%',
                      width: '100%',
                      transformOrigin: 'var(--progress-fill-origin-inline-start)',
                      background: 'linear-gradient(90deg, var(--fs-accent), var(--fs-accent-2))',
                      borderRadius: 999,
                    }}
                  />
                </div>
                {/* Mesocycle Step Path milestone strip */}
                <div style={{ marginTop: 14 }}>
                  <StepPathTimeline
                    orientation="horizontal"
                    ariaLabel="בלוקי תוכנית 12 השבועות"
                    items={BBT_PROGRAM_METADATA.blocks.map((b, idx) => {
                      const blockDaysTotal = b.weeks.length * TRAINING_DAYS.length;
                      const blockDaysDone = b.weeks.reduce(
                        (sum, w) => sum + TRAINING_DAYS.filter((dt) => isDone(w, dt)).length,
                        0
                      );
                      const isCurrentBlock = b.weeks.includes(progress.currentWeek);
                      return {
                        id: b.name,
                        badge: String(idx + 1),
                        label: b.nameHe,
                        sublabel: `${b.weeks[0]}–${b.weeks[b.weeks.length - 1]}`,
                        status:
                          blockDaysDone >= blockDaysTotal
                            ? 'done'
                            : isCurrentBlock
                              ? 'current'
                              : 'upcoming',
                      };
                    })}
                  />
                </div>
              </div>
            </header>
          </StaggerItem>

          <div className="mt-3 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
            {/* Sticky inline-start control rail on desktop: current-day CTA + 12-week selector */}
            <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-5 min-w-0">
              <StaggerItem>
                {/* Continue / current-day hero */}
                {progress.status === 'active' ? (
                  <ContinueCard
                    week={progress.currentWeek}
                    dayType={currentDayType}
                    starting={starting}
                    onStart={() => handleStart(progress.currentWeek, currentDayType)}
                  />
                ) : (
                  <div
                    style={{
                      margin: '12px 0',
                      padding: 20,
                      borderRadius: 18,
                      background: 'var(--fs-signal)',
                      color: 'var(--color-ink-on-accent)',
                      textAlign: 'center',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 10,
                      boxShadow: 'var(--shadow-glow-signal)',
                    }}
                  >
                    <PartyPopper size={20} aria-hidden />
                    סיימתם את כל {BBT_PROGRAM_METADATA.totalWeeks} השבועות! כל הכבוד.
                  </div>
                )}
              </StaggerItem>

              <StaggerItem>
                {/* Week selector — grouped by mesocycle block */}
                <section
                  style={{ padding: '4px 0 0', display: 'flex', flexDirection: 'column', gap: 14 }}
                >
                  {BBT_PROGRAM_METADATA.blocks.map((b) => {
                    const first = b.weeks[0];
                    const last = b.weeks[b.weeks.length - 1];
                    return (
                      <div key={b.name}>
                        <div
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 11,
                            fontWeight: 600,
                            letterSpacing: '-0.01em',
                            color: 'var(--fs-ink-muted)',
                            marginBottom: 8,
                          }}
                        >
                          {b.nameHe} · שבועות{' '}
                          <bdi dir="ltr">
                            {first}–{last}
                          </bdi>
                        </div>
                        {/* direction:ltr so the numeric week progression reads 1→12
                      left→right. Under the page's RTL the digits would otherwise
                      flow right→left and scan as "end to beginning". */}
                        <div
                          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, direction: 'ltr' }}
                        >
                          {b.weeks.map((w) => {
                            const active = w === selectedWeek;
                            const isCurrent = w === progress.currentWeek;
                            const doneInWeek = TRAINING_DAYS.filter((dt) => isDone(w, dt)).length;
                            const weekCompleted = doneInWeek >= TRAINING_DAYS.length;
                            return (
                              <button
                                key={w}
                                type="button"
                                className="focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
                                onClick={() => {
                                  setSelectedWeek(w);
                                  setExpanded(null);
                                }}
                                style={{
                                  position: 'relative',
                                  flex: '0 0 auto',
                                  minWidth: 48,
                                  height: 44,
                                  borderRadius: 12,
                                  border: isCurrent
                                    ? '2px solid var(--fs-accent)'
                                    : weekCompleted
                                      ? '1px solid color-mix(in srgb, var(--fs-accent) 50%, var(--color-border))'
                                      : '1px solid var(--color-border)',
                                  background: active
                                    ? 'var(--fs-accent)'
                                    : weekCompleted
                                      ? 'color-mix(in srgb, var(--fs-accent) 12%, transparent)'
                                      : 'transparent',
                                  color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                                  fontWeight: 700,
                                  fontSize: 14,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 2,
                                }}
                                aria-pressed={active}
                                aria-label={`שבוע ${w}${isCurrent ? ' · השבוע הנוכחי' : ''}${doneInWeek > 0 ? ` · הושלמו ${doneInWeek} מתוך ${TRAINING_DAYS.length}` : ''}`}
                              >
                                <span
                                  className="kinetic-number"
                                  dir="ltr"
                                  style={{ lineHeight: 1 }}
                                >
                                  {w}
                                </span>
                                {doneInWeek > 0 && (
                                  <span
                                    aria-hidden="true"
                                    style={{
                                      width: 20,
                                      height: 3,
                                      borderRadius: 99,
                                      background: active
                                        ? 'rgba(0,0,0,0.22)'
                                        : 'var(--fs-surface-2)',
                                      overflow: 'hidden',
                                    }}
                                  >
                                    <span
                                      style={{
                                        display: 'block',
                                        height: '100%',
                                        width: '100%',
                                        transform: `scaleX(${Math.min(1, doneInWeek / TRAINING_DAYS.length)})`,
                                        transformOrigin: 'var(--progress-fill-origin-inline-start)',
                                        background: active
                                          ? 'var(--color-ink-on-accent)'
                                          : 'var(--fs-accent)',
                                      }}
                                    />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </section>
              </StaggerItem>
            </div>

            <div className="lg:col-span-7 min-w-0">
              <StaggerItem>
                {/* Days of the selected week */}
                <section
                  style={{
                    padding: '14px 0 8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ color: 'var(--fs-muted)', fontSize: 13, marginBottom: 2 }}>
                    שבוע {selectedWeek} · {block.nameHe}
                  </div>
                  {catalogLoading && !catalog ? (
                    <ProgramDaysSkeleton
                      selectedWeek={selectedWeek}
                      currentWeek={progress.currentWeek}
                      currentDayType={currentDayType}
                      expanded={expanded}
                    />
                  ) : catalogError && !catalog ? (
                    <div
                      role="alert"
                      style={{
                        borderRadius: 'var(--radius-xl)',
                        border: '1px solid var(--color-border)',
                        background: 'var(--fs-surface)',
                        padding: '28px 20px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        gap: 12,
                      }}
                    >
                      <CloudOff size={28} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                      <p style={{ margin: 0, fontSize: 14, color: 'var(--fs-muted)' }}>
                        טעינת תרגילי התוכנית נכשלה. בדקו את החיבור ונסו שוב.
                      </p>
                      <button
                        type="button"
                        onClick={() => void fetchCatalog()}
                        className="btn-primary focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                        style={{ minHeight: 44 }}
                      >
                        נסו שוב
                      </button>
                    </div>
                  ) : catalog ? (
                    TRAINING_DAYS.map((dt) => {
                      const day = findProgramDay(catalog, selectedWeek, dt);
                      if (!day) return null;
                      return (
                        <DayCard
                          key={dt}
                          day={day}
                          week={selectedWeek}
                          swaps={swaps}
                          done={isDone(selectedWeek, dt)}
                          isCurrent={selectedWeek === progress.currentWeek && dt === currentDayType}
                          expanded={expanded === dt}
                          starting={starting}
                          reduceMotion={reduceMotion}
                          onToggle={() => setExpanded((e) => (e === dt ? null : dt))}
                          onStart={() => handleStart(selectedWeek, dt)}
                          onSwap={(order, choice) => handleSwap(selectedWeek, dt, order, choice)}
                        />
                      );
                    })
                  ) : null}
                </section>
              </StaggerItem>
            </div>
          </div>
        </Stagger>

        {/* Reset */}
        <div style={{ padding: '8px 0 16px', display: 'flex', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={() => setShowReset(true)}
            className="focus-ring rounded-full active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              minHeight: 44,
              padding: '10px 14px',
              background: 'transparent',
              border: 'none',
              color: 'var(--fs-muted)',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={14} aria-hidden /> איפוס ההתקדמות בתוכנית
          </button>
        </div>
      </div>

      <ConfirmDialog
        isOpen={showReset}
        title="לאפס את התוכנית?"
        description="כל ההתקדמות בתוכנית (אילו אימונים סומנו כהושלמו) תימחק. האימונים השמורים שלכם לא יושפעו."
        confirmLabel="איפוס"
        variant="warning"
        cancelLabel="ביטול"
        onConfirm={handleReset}
        onCancel={() => setShowReset(false)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

function ProgramDaysSkeleton({
  selectedWeek,
  currentWeek,
  currentDayType,
  expanded,
}: {
  selectedWeek: number;
  currentWeek: number;
  currentDayType: TrainingDay;
  expanded: TrainingDay | null;
}) {
  return (
    <output
      aria-live="polite"
      aria-busy="true"
      aria-label="טוען את תרגילי התוכנית"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      {TRAINING_DAYS.map((dt) => {
        const isCurrent = selectedWeek === currentWeek && dt === currentDayType;
        const isExpanded = expanded === dt;
        const meta = getProgramDayMetadata(selectedWeek, dt);
        return (
          <div
            key={dt}
            style={{
              borderRadius: 'var(--radius-xl)',
              border: isCurrent ? '2px solid var(--fs-accent)' : '1px solid var(--color-border)',
              background: 'var(--fs-surface)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '14px 16px',
              }}
            >
              <SkeletonCircle size={30} />
              <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 6 }}>
                <SkeletonBox height={15} width={meta ? '58%' : '52%'} borderRadius="sm" />
                <SkeletonBox height={11} width="32%" borderRadius="sm" />
              </div>
              <SkeletonBox height={18} width={18} borderRadius="sm" />
            </div>
            {isExpanded && (
              <div style={{ padding: '0 16px 16px', display: 'grid', gap: 10 }}>
                {[0, 1, 2, 3].map((row) => (
                  <div
                    key={row}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'var(--fs-surface-2)',
                      display: 'grid',
                      gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <SkeletonBox height={14} width="54%" borderRadius="sm" />
                      <SkeletonBox height={14} width={44} borderRadius="sm" />
                    </div>
                    <SkeletonBox height={11} width="38%" borderRadius="sm" />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <SkeletonBox height={20} width={76} borderRadius="full" />
                      <SkeletonBox height={20} width={88} borderRadius="full" />
                    </div>
                  </div>
                ))}
                <SkeletonBox height={46} width="100%" borderRadius="full" className="mt-1" />
              </div>
            )}
          </div>
        );
      })}
    </output>
  );
}

function ContinueCard({
  week,
  dayType,
  starting,
  onStart,
}: {
  week: number;
  dayType: TrainingDay;
  starting: boolean;
  onStart: () => void;
}) {
  const day = getProgramDayMetadata(week, dayType);
  if (!day) return null;
  return (
    <div
      style={{
        margin: '14px 0 4px',
        padding: 20,
        borderRadius: 'var(--radius-2xl)',
        border: '1px solid var(--color-border)',
        background: 'var(--fs-surface)',
        boxShadow: 'var(--shadow-card)',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div>
        <div
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '-0.01em',
            color: 'var(--fs-accent-text)',
            marginBottom: 4,
          }}
        >
          האימון הבא שלכם
        </div>
        <div style={{ fontSize: 18, fontWeight: 800 }}>
          שבוע {week} · {day.dayHe}
        </div>
        <div style={{ color: 'var(--fs-muted)', fontSize: 13, marginTop: 2 }}>
          <span className="kinetic-number" dir="ltr">
            {day.exerciseCount}
          </span>{' '}
          תרגילים · {day.blockHe}
        </div>
      </div>
      <div dir="ltr" className="w-full flex justify-center">
        <GlassActionButton
          material="tinted"
          size="lg"
          disabled={starting}
          pendingLabel="מתחילים…"
          successLabel="יוצאים לדרך"
          icon={<Play size={16} aria-hidden="true" fill="currentColor" />}
          onAction={onStart}
          className="bg-[var(--fs-accent)] text-[var(--color-ink-on-accent)]"
        >
          התחלת האימון
        </GlassActionButton>
      </div>
    </div>
  );
}

function DayCard({
  day,
  week,
  swaps,
  done,
  isCurrent,
  expanded,
  starting,
  reduceMotion,
  onToggle,
  onStart,
  onSwap,
}: {
  day: BbtDay;
  week: number;
  swaps: Record<string, string>;
  done: boolean;
  isCurrent: boolean;
  expanded: boolean;
  starting: boolean;
  reduceMotion: boolean;
  onToggle: () => void;
  onStart: () => void;
  onSwap: (order: number, choice: string | null) => void;
}) {
  return (
    <div
      className="transition-colors [@media(hover:hover)]:hover:border-[var(--color-border-strong)]"
      style={{
        borderRadius: 'var(--radius-xl)',
        border: isCurrent ? '2px solid var(--fs-accent)' : '1px solid var(--color-border)',
        background: 'var(--fs-surface)',
        boxShadow: 'var(--shadow-card)',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        className="focus-ring"
        style={{
          width: '100%',
          minHeight: 56,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '14px 16px',
          background: 'transparent',
          border: 'none',
          color: 'var(--fs-ink)',
          cursor: 'pointer',
          textAlign: 'start',
        }}
        aria-expanded={expanded}
      >
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flex: '0 0 auto',
            background: done ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
            color: done ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
          }}
        >
          {done ? <Check size={16} aria-hidden /> : <Dumbbell size={15} aria-hidden />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--fs-heading)' }}>
            {day.dayHe}
          </div>
          <div style={{ color: 'var(--fs-muted)', fontSize: 12.5 }}>
            <span dir="ltr" className="kinetic-number">
              {day.exercises.length}
            </span>{' '}
            תרגילים{done ? ' · הושלם' : ''}
          </div>
        </div>
        <ChevronDown
          size={18}
          aria-hidden
          style={{
            color: 'var(--fs-muted)',
            transform: expanded ? 'rotate(180deg)' : 'none',
            transition: reduceMotion ? 'none' : 'transform 180ms var(--ease-out)',
          }}
        />
      </button>

      {expanded && (
        <div style={{ padding: '0 16px 16px' }}>
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            {day.exercises.map((ex) => {
              const options = getExerciseOptions(ex);
              const original = options[0];
              const chosenLabel =
                swaps[`${week}-${day.dayType}-${ex.order}`] ?? original?.label ?? ex.nameHe;
              const chosen = options.find((o) => o.label === chosenLabel) ?? original;
              const chosenHe = chosen?.he ?? ex.nameHe;
              const chosenEn = chosenLabel.includes('|')
                ? (chosenLabel.split('|').pop() ?? '').trim()
                : chosenLabel;
              const isSwapped = chosenLabel !== (original?.label ?? chosenLabel);
              return (
                <li
                  key={ex.order}
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--radius-lg)',
                    background: 'var(--fs-surface-2)',
                    border: '1px solid var(--color-border)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                      alignItems: 'baseline',
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 14 }}>
                      {chosenHe}
                      {isSwapped && (
                        <span
                          style={{
                            marginInlineStart: 6,
                            fontFamily: 'var(--font-body)',
                            fontSize: 11,
                            fontWeight: 700,
                            letterSpacing: '-0.01em',
                            color: 'var(--fs-accent-text)',
                          }}
                        >
                          הוחלף
                        </span>
                      )}
                    </span>
                    <span
                      style={{
                        color: 'var(--fs-accent-text)',
                        fontSize: 13,
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <bdi className="kinetic-number" dir="ltr">
                        {ex.workingSets}×{enDashRange(ex.reps)}
                      </bdi>
                    </span>
                  </div>
                  <div
                    style={{
                      color: 'var(--fs-muted)',
                      fontSize: 12,
                      marginTop: 3,
                      textAlign: 'start',
                    }}
                  >
                    <bdi dir="ltr">{chosenEn}</bdi>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    <Tag>
                      <bdi dir="ltr">
                        RPE {ex.earlyRpe}→{ex.lastRpe}
                      </bdi>
                    </Tag>
                    <Tag>
                      מנוחה <bdi dir="ltr">{restRangeHe(ex.rest)}</bdi>
                    </Tag>
                    {ex.techniqueHe ? <Tag accent>{ex.techniqueHe}</Tag> : null}
                  </div>
                  {options.length > 1 && (
                    <div style={{ marginTop: 8 }}>
                      <div
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 10,
                          fontWeight: 500,
                          letterSpacing: '-0.01em',
                          color: 'var(--fs-muted)',
                          marginBottom: 5,
                        }}
                      >
                        החלפת תרגיל
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {options.map((opt, oi) => {
                          const active = opt.label === chosenLabel;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => onSwap(ex.order, oi === 0 ? null : opt.label)}
                              aria-pressed={active}
                              className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                              style={{
                                fontSize: 11.5,
                                fontWeight: 600,
                                padding: '7px 11px',
                                minHeight: 44,
                                borderRadius: 999,
                                cursor: 'pointer',
                                border: active
                                  ? '1px solid var(--fs-accent)'
                                  : '1px solid var(--color-border)',
                                background: active ? 'var(--fs-accent)' : 'var(--fs-surface)',
                                color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                              }}
                            >
                              {opt.he}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={onStart}
            disabled={starting}
            className="start-workout-btn focus-ring whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              marginTop: 14,
              width: '100%',
              minHeight: 48,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              opacity: starting ? 0.7 : 1,
            }}
          >
            <Play size={16} aria-hidden fill="currentColor" />
            התחלת אימון זה
          </button>
        </div>
      )}
    </div>
  );
}

function Tag({ children, accent }: { children: React.ReactNode; accent?: boolean }) {
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 600,
        padding: '2px 8px',
        borderRadius: 999,
        background: accent ? 'var(--fs-accent)' : 'var(--fs-surface)',
        color: accent ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
      }}
    >
      {children}
    </span>
  );
}
