/**
 * PreWorkoutScreen — Athletic Launchpad before starting a workout.
 * Fresh Steel / Obsidian design language with Apple Fluid glass hierarchy.
 */

import { AnimatePresence, type Variants, m } from 'framer-motion';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Dumbbell as DumbbellIcon,
  Flame,
  HeartPulse,
  LayoutGrid,
  Play,
  Plus,
  Sparkles,
  Star,
  TrendingUp,
  X,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { translateMuscle } from '../../../constants/muscleNames';
import { calculateStreak } from '../../../services/achievementService';
import {
  type LastWorkoutSummary,
  type MuscleGroupLastTrained,
  getLastWorkoutSummary,
  getMuscleGroupDaysSince,
} from '../../../services/analyticsService';
import {
  getWorkoutSessions,
  initializeBuiltInWorkoutTemplates,
} from '../../../services/dataService';
import { getWorkoutTemplateCount } from '../../../services/templateDb';
import { getWorkoutTemplates } from '../../../services/workoutDb';
import type { WorkoutTemplate } from '../../../types';
import { greeting } from '../../../utils/dateUtils';
import { triggerHaptic } from '../../../utils/haptics';
import { logger } from '../../../utils/logger';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05, delayChildren: 0.04 },
  },
  exit: { opacity: 0, transition: { duration: 0.18 } },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
  },
};

const getTodayDate = (): { day: string; full: string } => {
  const now = new Date();
  return {
    day: now.toLocaleDateString('he-IL', { weekday: 'long' }),
    full: now.toLocaleDateString('he-IL', {
      day: 'numeric',
      month: 'long',
    }),
  };
};

const MUSCLE_SUGGESTIONS: Record<string, string> = {
  Chest: 'חזה',
  Back: 'גב',
  Shoulders: 'כתפיים',
  Biceps: 'יד קדמית',
  Triceps: 'יד אחורית',
  Quadriceps: 'ארבע ראשי',
  Hamstrings: 'מיתרי הירך',
  Glutes: 'ישבן',
  Calves: 'תאומים',
  Abs: 'בטן',
  Core: 'בטן',
};

const muscleHe = (raw: string | undefined): string =>
  translateMuscle(raw) || (raw ? (MUSCLE_SUGGESTIONS[raw] ?? raw) : '');

/** Extract up to 3 distinct Hebrew muscle labels from a template's exercises. */
const extractTemplateMuscles = (template: WorkoutTemplate): string[] => {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const ex of template.exercises ?? []) {
    const raw = ex.muscleGroup || ex.targetMuscle;
    const translated = muscleHe(raw);
    if (translated && !seen.has(translated)) {
      seen.add(translated);
      labels.push(translated);
      if (labels.length === 3) break;
    }
  }
  return labels;
};

/** Estimate session duration in minutes from exercise & set count. */
const estimateTemplateMinutes = (template: WorkoutTemplate): number => {
  const exercises = template.exercises ?? [];
  if (exercises.length === 0) return 30;
  const totalSets = exercises.reduce((sum, ex) => {
    const setCount = ex.sets?.length || ex.targetSets || 3;
    return sum + setCount;
  }, 0);
  // ~2.5 min per set (work + rest), rounded to nearest 5 min
  return Math.max(15, Math.round((totalSets * 2.5) / 5) * 5);
};

interface PreWorkoutScreenProps {
  oledMode: boolean;
  onStartWorkout: () => void;
  onCancel: () => void;
  onSelectTemplate?: (templateId: string) => void;
  /** Inline coach injection: a coach-assigned program exists (kind === 'program'). */
  hasCoachProgram?: boolean;
  /** Title of the coach-assigned program (falls back to a generic label). */
  coachProgramTitle?: string | null;
  /** True while the coach program is being synced + started. */
  isStartingCoachProgram?: boolean;
  /** Start the coach-assigned program. */
  onStartCoachProgram?: () => void;
  /** Built-in 12-week program: the trainee has started it (kind === 'program'). */
  hasProgram?: boolean;
  /** Title of the built-in program's current day (week · day label). */
  programTitle?: string | null;
  /** One-line context for the program day (e.g. block · exercise count). */
  programSubtitle?: string | null;
  /** True while the program day is being materialized + started. */
  isStartingProgram?: boolean;
  /** Start the built-in program's current day. */
  onStartProgram?: () => void;
}

interface PreWorkoutScreenFC extends React.FC<PreWorkoutScreenProps> {
  displayName?: string;
}

const PreWorkoutScreen: PreWorkoutScreenFC = ({
  oledMode,
  onStartWorkout,
  onCancel,
  onSelectTemplate,
  hasCoachProgram = false,
  coachProgramTitle = null,
  isStartingCoachProgram = false,
  onStartCoachProgram,
  hasProgram = false,
  programTitle = null,
  programSubtitle = null,
  isStartingProgram = false,
  onStartProgram,
}) => {
  const navigate = useNavigate();
  const [favoriteTemplates, setFavoriteTemplates] = useState<WorkoutTemplate[]>([]);
  const [recentMuscles, setRecentMuscles] = useState<MuscleGroupLastTrained[]>([]);
  const [lastWorkout, setLastWorkout] = useState<LastWorkoutSummary | null>(null);
  const [workoutStreak, setWorkoutStreak] = useState(0);
  const [completedThisMonth, setCompletedThisMonth] = useState(0);
  const greetingText = greeting();
  const { day, full: todayFull } = getTodayDate();

  useEffect(() => {
    let cancelled = false;
    const loadData = async () => {
      try {
        // Seed built-in Hebrew starter templates on first visit so lifters who
        // enter /workout directly still land on rich 1-click workout cards.
        const count = await getWorkoutTemplateCount().catch(() => 1);
        if (count === 0) {
          await initializeBuiltInWorkoutTemplates().catch(() => {});
        }

        const [sessions, templates] = await Promise.all([
          getWorkoutSessions(50),
          getWorkoutTemplates().catch(() => []),
        ]);
        if (cancelled) return;

        // Prefer starred templates, falling back to recently used / starter templates
        const starred = templates.filter((t) => t.isFavorite);
        const remaining = templates
          .filter((t) => !t.isFavorite)
          .sort((a, b) => {
            const ta = a.lastUsed ? new Date(a.lastUsed).getTime() : 0;
            const tb = b.lastUsed ? new Date(b.lastUsed).getTime() : 0;
            return tb - ta;
          });
        setFavoriteTemplates([...starred, ...remaining].slice(0, 6));

        const muscleData = getMuscleGroupDaysSince(sessions);
        setRecentMuscles(muscleData.sort((a, b) => b.daysSince - a.daysSince));

        const lastSummary = getLastWorkoutSummary(sessions);
        setLastWorkout(lastSummary);

        const completed = sessions.filter((s) => s.status === 'completed');
        setWorkoutStreak(calculateStreak(completed).currentStreak);

        const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
        setCompletedThisMonth(
          completed.filter((s) => {
            const ts = s.endTime || s.startTime;
            return ts ? new Date(ts).getTime() >= thirtyDaysAgo : false;
          }).length
        );
      } catch (err) {
        logger.workout?.warn?.('PreWorkoutScreen: failed to load history stats', err);
      }
    };

    void loadData();
    return () => {
      cancelled = true;
    };
  }, []);

  const suggestion = useMemo(() => {
    const neglectedMuscles = recentMuscles.filter((m) => m.daysSince >= 3);

    if (neglectedMuscles.length > 0) {
      const muscle = neglectedMuscles[0];
      if (!muscle) return null;
      const hebrewName = muscleHe(muscle.muscle);
      return {
        text: `המלצה להיום: ${hebrewName} (${muscle.daysSince} ימים מאז האימון האחרון)`,
        type: 'neglected' as const,
      };
    }

    if (lastWorkout && lastWorkout.muscleGroups.length > 0) {
      const lastMuscle = lastWorkout.muscleGroups[0];
      if (!lastMuscle) return null;
      const complements: Record<string, string> = {
        Chest: 'Back',
        Back: 'Chest',
        Quadriceps: 'Hamstrings',
        Hamstrings: 'Quadriceps',
        Biceps: 'Triceps',
        Triceps: 'Biceps',
        Shoulders: 'Back',
      };
      const complement = complements[lastMuscle];
      if (complement) {
        const complementHe = muscleHe(complement);
        return {
          text: `מה עם אימון ${complementHe} היום?`,
          type: 'complement' as const,
        };
      }
    }

    return null;
  }, [recentMuscles, lastWorkout]);

  const handleStartWorkout = () => {
    triggerHaptic('medium');
    onStartWorkout();
  };

  const handleTemplateSelect = (template: WorkoutTemplate) => {
    triggerHaptic('light');
    if (onSelectTemplate) {
      onSelectTemplate(template.id);
    } else {
      onStartWorkout();
    }
  };

  const handleCancel = () => {
    triggerHaptic('light');
    onCancel();
  };

  const lastWorkoutLabel = useMemo(() => {
    if (!lastWorkout) return null;
    const diffMs = Date.now() - new Date(lastWorkout.date).getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    let timeLabel: string;
    if (diffDays === 0) timeLabel = 'היום';
    else if (diffDays === 1) timeLabel = 'אתמול';
    else if (diffDays < 7) timeLabel = `לפני ${diffDays} ימים`;
    else timeLabel = `לפני ${Math.floor(diffDays / 7)} שבועות`;
    return {
      volume: lastWorkout.totalVolume,
      exercises: lastWorkout.exerciseCount,
      timeLabel,
    };
  }, [lastWorkout]);

  const hasHistory = !!lastWorkout || workoutStreak > 0;

  return (
    <m.div
      className="fixed inset-0 z-overlay flex flex-col overflow-y-auto overscroll-contain ambient-mesh ambient-mesh-soft"
      style={{
        position: 'fixed',
        background: oledMode ? '#000000' : 'var(--fs-bg)',
      }}
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      role="main"
      aria-label="מסך פתיחה לפני אימון"
    >
      {/* ── ATHLETIC DARK MASTHEAD ── */}
      <header
        className="relative z-10 flex-shrink-0 premium-dark-surface"
        style={{
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        {/* Subtle radial mint ambient highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{
            background:
              'radial-gradient(640px 220px at 85% 0%, color-mix(in srgb, var(--fs-accent) 16%, transparent), transparent 68%)',
          }}
        />

        <div className="relative max-w-6xl mx-auto w-full px-5 sm:px-6 lg:px-8 pt-4 pb-6 lg:pb-7">
          {/* Top utility bar: live status pill + date + dismiss */}
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold"
                style={{
                  background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
                  color: 'var(--fs-accent)',
                  border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, transparent)',
                  fontFamily: 'var(--font-body)',
                }}
              >
                <DumbbellIcon size={13} strokeWidth={2.4} aria-hidden="true" />
                אימון חדש
              </span>
              <span
                className="text-xs font-medium truncate"
                style={{
                  color: 'rgba(255,255,255,0.68)',
                  fontFamily: 'var(--font-body)',
                }}
              >
                {day} · {todayFull}
              </span>
            </div>

            <button
              type="button"
              onClick={handleCancel}
              aria-label="סגירה וחזרה למסך הבית"
              className="focus-ring flex items-center justify-center rounded-full transition-[background-color,transform] duration-150 hover:bg-white/20 active:scale-95 shrink-0"
              style={{
                width: 40,
                height: 40,
                border: '1px solid rgba(255,255,255,0.12)',
                background: 'rgba(255,255,255,0.08)',
                color: 'var(--color-ink-on-dark)',
                cursor: 'pointer',
              }}
            >
              <X size={18} strokeWidth={2.25} aria-hidden="true" />
            </button>
          </div>

          {/* Main hero row: Greeting + Smart Suggestion (start) | Compact KPI Glass Strip (end) */}
          <div className="pt-5 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
            <div className="min-w-0">
              <h1
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 'clamp(32px, 5vw, 44px)',
                  color: 'var(--color-ink-on-dark)',
                  lineHeight: 1.05,
                  letterSpacing: '-0.025em',
                  textAlign: 'start',
                }}
              >
                {greetingText}
              </h1>

              {suggestion ? (
                <div
                  className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-full max-w-full"
                  style={{
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.12)',
                  }}
                >
                  <Sparkles
                    size={13}
                    strokeWidth={2.25}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                  />
                  <span
                    className="text-xs font-medium truncate"
                    style={{
                      fontFamily: 'var(--font-body)',
                      color: 'rgba(255,255,255,0.9)',
                    }}
                  >
                    {suggestion.text}
                  </span>
                </div>
              ) : (
                <p
                  className="mt-2 text-sm"
                  style={{
                    fontFamily: 'var(--font-body)',
                    color: 'rgba(255,255,255,0.72)',
                    textAlign: 'start',
                  }}
                >
                  {lastWorkoutLabel
                    ? `אימון אחרון ${lastWorkoutLabel.timeLabel} · מוכנים לצאת לדרך?`
                    : 'בחרו תבנית מוכנה או התחילו אימון חופשי בלחיצה אחת.'}
                </p>
              )}
            </div>

            {/* Compact Glass KPI strip */}
            {hasHistory ? (
              <div
                className="grid grid-cols-3 rounded-2xl overflow-hidden lg:min-w-[340px]"
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                <div
                  className="px-3.5 py-3 text-center"
                  style={{ borderInlineEnd: '1px solid rgba(255,255,255,0.1)' }}
                >
                  <div
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 26,
                      color: 'var(--fs-accent)',
                      lineHeight: 1,
                      letterSpacing: '-0.02em',
                      direction: 'ltr',
                    }}
                  >
                    {lastWorkoutLabel ? lastWorkoutLabel.exercises : 0}
                  </div>
                  <div
                    className="mt-1 text-[11px] font-medium"
                    style={{
                      fontFamily: 'var(--font-body)',
                      color: 'rgba(255,255,255,0.72)',
                    }}
                  >
                    תרגילים אחרון
                  </div>
                </div>

                <div
                  className="px-3.5 py-3 text-center"
                  style={{ borderInlineEnd: '1px solid rgba(255,255,255,0.1)' }}
                >
                  <div
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 26,
                      color: 'var(--color-ink-on-dark)',
                      lineHeight: 1,
                      letterSpacing: '-0.02em',
                      direction: 'ltr',
                    }}
                  >
                    {lastWorkoutLabel && lastWorkoutLabel.volume > 0
                      ? lastWorkoutLabel.volume >= 1000
                        ? `${(lastWorkoutLabel.volume / 1000).toFixed(1)}k`
                        : lastWorkoutLabel.volume
                      : 0}
                  </div>
                  <div
                    className="mt-1 text-[11px] font-medium"
                    style={{
                      fontFamily: 'var(--font-body)',
                      color: 'rgba(255,255,255,0.72)',
                    }}
                  >
                    נפח (ק״ג)
                  </div>
                </div>

                <div className="px-3.5 py-3 text-center">
                  <div
                    className="kinetic-number inline-flex items-center justify-center gap-1"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 26,
                      color: workoutStreak > 0 ? 'var(--fs-accent)' : 'var(--color-ink-on-dark)',
                      lineHeight: 1,
                      letterSpacing: '-0.02em',
                      direction: 'ltr',
                    }}
                  >
                    {workoutStreak > 0 ? (
                      <>
                        {workoutStreak}
                        <Flame size={16} aria-hidden="true" />
                      </>
                    ) : (
                      completedThisMonth
                    )}
                  </div>
                  <div
                    className="mt-1 text-[11px] font-medium"
                    style={{
                      fontFamily: 'var(--font-body)',
                      color: 'rgba(255,255,255,0.72)',
                    }}
                  >
                    {workoutStreak > 0 ? 'ימי רצף' : 'החודש'}
                  </div>
                </div>
              </div>
            ) : (
              <div
                className="flex items-center gap-3 px-4 py-3 rounded-2xl lg:max-w-sm"
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
                    color: 'var(--fs-accent)',
                  }}
                >
                  <Sparkles size={17} aria-hidden="true" />
                </div>
                <div className="min-w-0 text-start">
                  <div
                    className="text-xs font-bold"
                    style={{
                      fontFamily: 'var(--font-body)',
                      color: 'var(--color-ink-on-dark)',
                    }}
                  >
                    האימון הראשון שלכם
                  </div>
                  <div
                    className="text-[11px] mt-0.5"
                    style={{
                      fontFamily: 'var(--font-body)',
                      color: 'rgba(255,255,255,0.72)',
                    }}
                  >
                    3 צעדים: תבנית ← סטים ← סיום
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── MAIN LAUNCHPAD BODY (12-col split on Desktop, smooth vertical stack on Mobile) ── */}
      <div className="relative z-10 flex-1 max-w-6xl mx-auto w-full px-5 sm:px-6 lg:px-8 pt-6 pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Column (8/12): Coach / Program banners + Quick-Start Templates Grid */}
          <div className="lg:col-span-8 flex flex-col gap-5 min-w-0">
            <AnimatePresence mode="sync">
              {/* Coach-assigned program */}
              {hasCoachProgram && onStartCoachProgram && (
                <m.div
                  key="coach-program"
                  variants={itemVariants}
                  initial="hidden"
                  animate="visible"
                >
                  <button
                    type="button"
                    onClick={onStartCoachProgram}
                    disabled={isStartingCoachProgram}
                    className="w-full relative focus-ring text-start group rounded-[20px] p-5 transition-[transform,box-shadow] duration-150 active:scale-[0.99] premium-dark-surface"
                    style={{
                      border: '1.5px solid var(--fs-accent)',
                      boxShadow: 'var(--shadow-card)',
                      cursor: isStartingCoachProgram ? 'wait' : 'pointer',
                      opacity: isStartingCoachProgram ? 0.72 : 1,
                    }}
                    aria-label={`התחלת האימון שהמאמן הקצה: ${coachProgramTitle || 'תוכנית אימון'}`}
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold mb-2"
                          style={{
                            background: 'var(--fs-accent)',
                            color: 'var(--color-ink-on-accent)',
                            fontFamily: 'var(--font-body)',
                          }}
                        >
                          מהמאמן
                        </span>
                        <p
                          className="truncate"
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontWeight: 700,
                            fontSize: 20,
                            color: 'var(--color-ink-on-dark)',
                            lineHeight: 1.15,
                            letterSpacing: '-0.015em',
                          }}
                        >
                          {isStartingCoachProgram
                            ? 'טוען אימון...'
                            : coachProgramTitle || 'תוכנית אימון'}
                        </p>
                      </div>
                      <span
                        className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5"
                        style={{
                          background: 'var(--fs-accent)',
                          color: 'var(--color-ink-on-accent)',
                        }}
                      >
                        <Play size={18} fill="currentColor" aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                </m.div>
              )}

              {/* Built-in 12-week program */}
              {hasProgram && onStartProgram && (
                <m.div key="program" variants={itemVariants} initial="hidden" animate="visible">
                  <button
                    type="button"
                    onClick={onStartProgram}
                    disabled={isStartingProgram}
                    className="w-full relative focus-ring fs-accent-rail text-start group p-5 transition-[transform,border-color,box-shadow] duration-150 active:scale-[0.99] hover:border-[var(--fs-accent)]"
                    style={{
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                      borderRadius: '20px 14px 20px 14px',
                      boxShadow: 'var(--shadow-card)',
                      cursor: isStartingProgram ? 'wait' : 'pointer',
                      opacity: isStartingProgram ? 0.72 : 1,
                    }}
                    aria-label={`התחלת היום הנוכחי בתוכנית האימון: ${programTitle || 'תוכנית אימון'}`}
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p
                          className="text-xs font-bold mb-1"
                          style={{
                            fontFamily: 'var(--font-body)',
                            color: 'var(--fs-accent-2)',
                          }}
                        >
                          תוכנית 12 השבועות · היום הבא
                        </p>
                        <p
                          className="truncate"
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontWeight: 700,
                            fontSize: 19,
                            color: 'var(--fs-heading)',
                            lineHeight: 1.15,
                            letterSpacing: '-0.015em',
                          }}
                        >
                          {isStartingProgram ? 'טוען אימון...' : programTitle || 'תוכנית אימון'}
                        </p>
                        {programSubtitle && !isStartingProgram && (
                          <p
                            className="mt-1 text-xs font-medium"
                            style={{
                              fontFamily: 'var(--font-body)',
                              color: 'var(--fs-muted)',
                            }}
                          >
                            {programSubtitle}
                          </p>
                        )}
                      </div>
                      <span
                        className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                        style={{
                          background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
                          color: 'var(--fs-accent-text)',
                        }}
                      >
                        <Play size={16} fill="currentColor" aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                </m.div>
              )}

              {/* Ready Templates Grid */}
              {favoriteTemplates.length > 0 && (
                <m.section
                  key="templates"
                  variants={itemVariants}
                  initial="hidden"
                  animate="visible"
                  aria-label="התבניות שלכם"
                >
                  <div className="flex items-center justify-between gap-3 mb-3.5">
                    <div>
                      <h2
                        className="text-base font-bold"
                        style={{
                          fontFamily: 'var(--font-display)',
                          color: 'var(--fs-heading)',
                          letterSpacing: '-0.015em',
                        }}
                      >
                        התחלה מהירה מתבנית
                      </h2>
                      <p
                        className="text-xs mt-0.5"
                        style={{
                          fontFamily: 'var(--font-body)',
                          color: 'var(--fs-muted)',
                        }}
                      >
                        לחיצה אחת ומתחילים את הסט הראשון
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        navigate('/templates');
                      }}
                      className="focus-ring inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition-colors hover:bg-[var(--fs-surface-2)] active:scale-95"
                      style={{
                        minHeight: 36,
                        color: 'var(--fs-link)',
                        fontFamily: 'var(--font-body)',
                        cursor: 'pointer',
                      }}
                    >
                      כל התבניות
                      <ArrowLeft size={14} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                    {favoriteTemplates.map((template) => {
                      const muscles = extractTemplateMuscles(template);
                      const estMin = estimateTemplateMinutes(template);
                      const exerciseCount = template.exercises?.length || 0;

                      return (
                        <button
                          key={template.id}
                          type="button"
                          onClick={() => handleTemplateSelect(template)}
                          className="group focus-ring text-start flex flex-col justify-between p-4 transition-[transform,border-color,box-shadow,background-color] duration-150 active:scale-[0.98] hover:border-[var(--fs-accent)]"
                          style={{
                            background: 'var(--fs-surface)',
                            border: '1px solid var(--color-border)',
                            borderRadius: '20px 14px 20px 14px',
                            boxShadow:
                              'var(--shadow-card), inset 0 1px 0 var(--fs-surface-shine-subtle)',
                            minHeight: 124,
                            cursor: 'pointer',
                          }}
                          aria-label={`התחלת תבנית ${template.name}`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2 mb-2">
                              <div
                                className="line-clamp-2 flex-1"
                                style={{
                                  fontFamily: 'var(--font-display)',
                                  fontWeight: 700,
                                  fontSize: 15,
                                  color: 'var(--fs-heading)',
                                  lineHeight: 1.25,
                                  letterSpacing: '-0.01em',
                                }}
                              >
                                {template.name}
                              </div>
                              <span
                                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors duration-150 group-hover:bg-[var(--fs-accent)] group-hover:text-[var(--color-ink-on-accent)]"
                                style={{
                                  background: template.isFavorite
                                    ? 'color-mix(in srgb, var(--fs-accent) 16%, transparent)'
                                    : 'var(--fs-surface-2)',
                                  color: template.isFavorite
                                    ? 'var(--fs-accent-text)'
                                    : 'var(--fs-muted)',
                                }}
                                aria-hidden="true"
                              >
                                {template.isFavorite ? (
                                  <Star size={14} fill="currentColor" />
                                ) : (
                                  <Play size={13} fill="currentColor" />
                                )}
                              </span>
                            </div>

                            {muscles.length > 0 && (
                              <div className="flex flex-wrap gap-1 mb-3">
                                {muscles.map((mLabel) => (
                                  <span
                                    key={mLabel}
                                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                                    style={{
                                      background: 'var(--fs-surface-2)',
                                      color: 'var(--fs-muted)',
                                      fontFamily: 'var(--font-body)',
                                    }}
                                  >
                                    {mLabel}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div
                            className="flex items-center justify-between gap-2 pt-2.5 text-xs font-medium"
                            style={{
                              borderTop: '1px solid var(--color-separator)',
                              color: 'var(--fs-muted)',
                              fontFamily: 'var(--font-body)',
                            }}
                          >
                            <span>{pluralizeHe(exerciseCount, HE_NOUNS.exercise)}</span>
                            <span
                              className="inline-flex items-center gap-1"
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                              <Clock size={12} aria-hidden="true" />
                              <span dir="ltr">~{estMin}</span> דק׳
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </m.section>
              )}
            </AnimatePresence>
          </div>

          {/* Action & Quick Modes Column (4/12): Primary Launch Card + Training Modes */}
          <div
            className="lg:col-span-4 flex flex-col gap-4 lg:sticky lg:top-6"
            style={{ paddingBottom: 'env(safe-area-inset-bottom, 16px)' }}
          >
            {/* Primary Launch Card */}
            <m.div
              variants={itemVariants}
              initial="hidden"
              animate="visible"
              className="p-5 flex flex-col gap-3"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, var(--color-border))',
                borderRadius: '22px 16px 22px 16px',
                boxShadow: 'var(--shadow-card), inset 0 1px 0 var(--fs-surface-shine-subtle)',
              }}
            >
              <div>
                <h2
                  className="text-base font-bold"
                  style={{
                    fontFamily: 'var(--font-display)',
                    color: 'var(--fs-heading)',
                    letterSpacing: '-0.015em',
                  }}
                >
                  אימון מותאם אישית
                </h2>
                <p
                  className="text-xs mt-1 leading-relaxed"
                  style={{
                    fontFamily: 'var(--font-body)',
                    color: 'var(--fs-muted)',
                  }}
                >
                  בחרו תרגילים מהספרייה, תכננו סטים מראש או קפצו ישר לתיעוד חי.
                </p>
              </div>

              <button
                type="button"
                onClick={handleStartWorkout}
                className="start-workout-btn focus-ring"
                aria-label={hasHistory ? 'אימון ריק — בחרו תרגילים' : 'התחילו בלי תבנית'}
              >
                <Plus size={19} strokeWidth={2.6} aria-hidden="true" />
                {hasHistory ? 'אימון ריק — בחרו תרגילים' : 'התחילו בלי תבנית'}
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  navigate('/templates');
                }}
                className="cta-secondary focus-ring"
                aria-label={favoriteTemplates.length > 0 ? 'עוד תבניות' : 'בחרו תבנית מוכנה'}
              >
                <DumbbellIcon size={17} aria-hidden="true" />
                {favoriteTemplates.length > 0 ? 'עוד תבניות' : 'בחרו תבנית מוכנה'}
              </button>
            </m.div>

            {/* Quick Training Modes Grid */}
            <m.div
              variants={itemVariants}
              initial="hidden"
              animate="visible"
              className="grid grid-cols-2 gap-2.5"
            >
              {[
                {
                  label: 'תוכנית 12 שבועות',
                  sub: 'מסלול מובנה',
                  to: '/program',
                  Icon: Calendar,
                },
                {
                  label: 'אירובי חי',
                  sub: 'ריצה ורכיבה',
                  to: '/cardio',
                  Icon: HeartPulse,
                },
                {
                  label: 'ספריית תבניות',
                  sub: 'ניהול ויצירה',
                  to: '/templates',
                  Icon: LayoutGrid,
                },
                {
                  label: 'היסטוריה ושיאים',
                  sub: 'גרפים ומעקב',
                  to: '/progress',
                  Icon: TrendingUp,
                },
              ].map(({ label, sub, to, Icon }) => (
                <button
                  key={to}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    navigate(to);
                  }}
                  className="focus-ring text-start p-3.5 rounded-2xl flex flex-col gap-2 transition-[transform,border-color,background-color] duration-150 active:scale-[0.97] hover:border-[var(--fs-accent)]"
                  style={{
                    background: 'var(--fs-surface)',
                    border: '1px solid var(--color-border)',
                    boxShadow: 'var(--elevation-1)',
                    minHeight: 86,
                    cursor: 'pointer',
                  }}
                >
                  <span
                    className="w-8 h-8 rounded-xl flex items-center justify-center"
                    style={{
                      background: 'var(--fs-surface-2)',
                      color: 'var(--fs-accent-text)',
                    }}
                    aria-hidden="true"
                  >
                    <Icon size={16} strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0">
                    <div
                      className="text-xs font-bold truncate"
                      style={{
                        fontFamily: 'var(--font-body)',
                        color: 'var(--fs-heading)',
                      }}
                    >
                      {label}
                    </div>
                    <div
                      className="text-[11px] truncate"
                      style={{
                        fontFamily: 'var(--font-body)',
                        color: 'var(--fs-muted)',
                      }}
                    >
                      {sub}
                    </div>
                  </div>
                </button>
              ))}
            </m.div>
          </div>
        </div>
      </div>
    </m.div>
  );
};

PreWorkoutScreen.displayName = 'PreWorkoutScreen';

export default PreWorkoutScreen;
