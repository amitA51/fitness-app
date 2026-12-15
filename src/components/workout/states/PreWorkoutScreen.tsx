/**
 * PreWorkoutScreen — Atmospheric Interactive Workout Launchpad.
 * Features a 4-mode workout switcher (Strength / Run / Ride / Walk) with an
 * expanding radial color-morph ripple, interactive segmented arc dial,
 * recessed 3-column preview tray backed by real history & body weight,
 * persisted rest-timer & cardio distance controls, fast template shortcuts,
 * quick-start tiles, and 1-tap primary pill CTA.
 */

import { m } from 'framer-motion';
import {
  Activity,
  Bike,
  Calendar,
  ChevronLeft,
  Clock,
  Dumbbell,
  Footprints,
  HeartPulse,
  LayoutGrid,
  ListChecks,
  Minus,
  Play,
  Plus,
  SlidersHorizontal,
  Star,
  Timer,
  TrendingUp,
  X,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { translateMuscle } from '../../../constants/muscleNames';
import { useOptionalSettings } from '../../../contexts/SettingsContext';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { calculateStreak } from '../../../services/achievementService';
import {
  type LastWorkoutSummary,
  type MuscleGroupLastTrained,
  getLastWorkoutSummary,
  getMuscleGroupDaysSince,
} from '../../../services/analyticsService';
import { getBodyWeightKg } from '../../../services/bodyWeightReader';
import {
  getWorkoutSessions,
  initializeBuiltInWorkoutTemplates,
} from '../../../services/dataService';
import { readAthleteProfile } from '../../../services/intelligence/profile';
import { rememberLastActivity } from '../../../services/running/cardioPrefs';
import { readRunningGoal } from '../../../services/running/goals';
import { getWorkoutTemplateCount } from '../../../services/templateDb';
import { getWorkoutTemplates } from '../../../services/workoutDb';
import type { CardioActivity, WorkoutSession, WorkoutTemplate } from '../../../types';
import {
  type CardioDiscipline,
  UNIT_KM,
  cardioPace,
  datedEfforts,
  estimateCardioCalories,
  formatKm,
} from '../../../utils/cardio';
import { triggerHaptic } from '../../../utils/haptics';
import { logger } from '../../../utils/logger';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import { type AtmoTone, InsightBanner, SegmentedArcGauge } from '../../atmospheric';

type LaunchMode = 'strength' | 'run' | 'ride' | 'walk';
type CardioLaunchMode = Exclude<LaunchMode, 'strength'>;

interface ModeConfig {
  id: LaunchMode;
  label: string;
  tone: AtmoTone;
  cardioActivity?: CardioActivity;
  discipline?: CardioDiscipline;
  defaultKm: number;
  minKm: number;
  maxKm: number;
  stepKm: number;
  ctaVerb: string;
}

const MODE_CONFIGS: readonly ModeConfig[] = [
  {
    id: 'strength',
    label: 'כוח',
    tone: 'strength',
    defaultKm: 0,
    minKm: 0,
    maxKm: 0,
    stepKm: 0,
    ctaVerb: 'התחלת אימון',
  },
  {
    id: 'run',
    label: 'ריצה',
    tone: 'cardio',
    cardioActivity: 'run',
    discipline: 'running',
    defaultKm: 5,
    minKm: 1,
    maxKm: 21,
    stepKm: 0.5,
    ctaVerb: 'התחלת ריצה',
  },
  {
    id: 'ride',
    label: 'רכיבה',
    tone: 'water',
    cardioActivity: 'cycle',
    discipline: 'cycling',
    defaultKm: 15,
    minKm: 5,
    maxKm: 60,
    stepKm: 2.5,
    ctaVerb: 'התחלת רכיבה',
  },
  {
    id: 'walk',
    label: 'הליכה',
    tone: 'nutrition',
    cardioActivity: 'walk',
    discipline: 'walking',
    defaultKm: 4,
    minKm: 1,
    maxKm: 15,
    stepKm: 0.5,
    ctaVerb: 'התחלת הליכה',
  },
] as const;

const REST_PRESETS = [60, 90, 120, 180] as const;
const CARDIO_TARGET_STORAGE_KEY = 'cardio_target_distance_v1';
/** Compendium of Physical Activities (code 02050): moderate-to-vigorous resistance training. */
const STRENGTH_MET = 5.0;

const QUICK_TILES = [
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
] as const;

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

function formatRestClock(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const mVal = Math.floor(safe / 60);
  const sVal = safe % 60;
  return `${mVal}:${String(sVal).padStart(2, '0')}`;
}

function nextRestPreset(currentSec: number): number {
  const next = REST_PRESETS.find((preset) => preset > currentSec);
  return next ?? REST_PRESETS[0];
}

function clampDistance(value: number, cfg: ModeConfig): number {
  const clamped = Math.min(cfg.maxKm, Math.max(cfg.minKm, value));
  if (cfg.stepKm <= 0) return clamped;
  const snapped = Math.round(clamped / cfg.stepKm) * cfg.stepKm;
  return Math.round(Math.min(cfg.maxKm, Math.max(cfg.minKm, snapped)) * 10) / 10;
}

function loadSavedDistanceGoals(): Record<CardioLaunchMode, number> {
  const runCfg = MODE_CONFIGS.find((c) => c.id === 'run')!;
  const rideCfg = MODE_CONFIGS.find((c) => c.id === 'ride')!;
  const walkCfg = MODE_CONFIGS.find((c) => c.id === 'walk')!;

  const goalKm = readRunningGoal()?.distanceKm;
  const defaults: Record<CardioLaunchMode, number> = {
    run: goalKm && Number.isFinite(goalKm) ? clampDistance(goalKm, runCfg) : runCfg.defaultKm,
    ride: rideCfg.defaultKm,
    walk: walkCfg.defaultKm,
  };

  try {
    const raw = localStorage.getItem(CARDIO_TARGET_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<CardioLaunchMode, unknown>>;
    return {
      run:
        typeof parsed.run === 'number' && Number.isFinite(parsed.run)
          ? clampDistance(parsed.run, runCfg)
          : defaults.run,
      ride:
        typeof parsed.ride === 'number' && Number.isFinite(parsed.ride)
          ? clampDistance(parsed.ride, rideCfg)
          : defaults.ride,
      walk:
        typeof parsed.walk === 'number' && Number.isFinite(parsed.walk)
          ? clampDistance(parsed.walk, walkCfg)
          : defaults.walk,
    };
  } catch {
    return defaults;
  }
}

function persistDistanceGoals(goals: Record<CardioLaunchMode, number>): void {
  try {
    localStorage.setItem(CARDIO_TARGET_STORAGE_KEY, JSON.stringify(goals));
  } catch {
    // Storage unavailable or full — keep in-memory selection.
  }
}

function countTemplateSets(template: WorkoutTemplate): number {
  return (template.exercises ?? []).reduce(
    (sum, ex) => sum + (ex.sets?.length || ex.targetSets || 3),
    0
  );
}

function estimateTemplateMinutes(template: WorkoutTemplate, restSec: number): number {
  const totalSets = countTemplateSets(template);
  if (totalSets === 0) return 35;
  // ~45s working set execution + configured rest interval between sets.
  const secPerSet = 45 + Math.max(30, restSec);
  return Math.max(15, Math.round((totalSets * secPerSet) / 60 / 5) * 5);
}

interface CardioBaseline {
  avgSecPerKm: number;
  sampleCount: number;
}

function computeCardioBaselines(
  sessions: readonly WorkoutSession[]
): Record<CardioLaunchMode, CardioBaseline | null> {
  const efforts = datedEfforts(sessions);
  const forDiscipline = (discipline: CardioDiscipline, minKm: number): CardioBaseline | null => {
    const matching = efforts
      .filter((e) => e.discipline === discipline && e.distanceKm >= minKm && e.durationSec > 0)
      .slice(-5);
    if (matching.length === 0) return null;
    const totalSec = matching.reduce((sum, e) => sum + e.durationSec, 0);
    const totalKm = matching.reduce((sum, e) => sum + e.distanceKm, 0);
    if (totalKm <= 0 || totalSec <= 0) return null;
    return {
      avgSecPerKm: totalSec / totalKm,
      sampleCount: matching.length,
    };
  };

  return {
    run: forDiscipline('running', 0.5),
    ride: forDiscipline('cycling', 1),
    walk: forDiscipline('walking', 0.5),
  };
}

function formatDaysAgoHe(diffDays: number): string {
  if (diffDays <= 0) return 'בוצע היום';
  if (diffDays === 1) return 'אימון אחרון אתמול';
  if (diffDays === 2) return 'לפני יומיים';
  if (diffDays < 7) return `לפני ${diffDays} ימים`;
  const weeks = Math.floor(diffDays / 7);
  if (weeks === 1) return 'לפני שבוע';
  if (weeks === 2) return 'לפני שבועיים';
  return `לפני ${weeks} שבועות`;
}

export interface PreWorkoutScreenProps {
  oledMode: boolean;
  onStartWorkout: () => void;
  onCancel: () => void;
  onSelectTemplate?: (templateId: string) => void;
  /** Default rest time (seconds) from workout settings. */
  defaultRestTime?: number;
  /** Persists default rest time into workout settings / active session. */
  onChangeDefaultRestTime?: (seconds: number) => void;
  hasCoachProgram?: boolean;
  coachProgramTitle?: string | null;
  isStartingCoachProgram?: boolean;
  onStartCoachProgram?: () => void;
  hasProgram?: boolean;
  programTitle?: string | null;
  programSubtitle?: string | null;
  isStartingProgram?: boolean;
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
  defaultRestTime,
  onChangeDefaultRestTime,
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
  const reduced = useReducedMotion();
  const optionalSettings = useOptionalSettings();
  const surfaceRef = useRef<HTMLDivElement>(null);

  const resolvedDefaultRest =
    defaultRestTime ?? optionalSettings?.settings.workoutSettings.defaultRestTime ?? 90;

  const [mode, setMode] = useState<LaunchMode>('strength');
  const [ripple, setRipple] = useState<{
    key: number;
    x: string;
    y: string;
    tone: AtmoTone;
  } | null>(null);

  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [selectedTemplateIdx, setSelectedTemplateIdx] = useState(0);
  const [restOverride, setRestOverride] = useState<{ base: number; value: number } | null>(null);
  const restSec =
    restOverride && restOverride.base === resolvedDefaultRest
      ? restOverride.value
      : resolvedDefaultRest;
  const [distanceGoals, setDistanceGoals] =
    useState<Record<CardioLaunchMode, number>>(loadSavedDistanceGoals);

  const [recentMuscles, setRecentMuscles] = useState<MuscleGroupLastTrained[]>([]);
  const [lastWorkout, setLastWorkout] = useState<LastWorkoutSummary | null>(null);
  const [workoutStreak, setWorkoutStreak] = useState(0);
  const [cardioBaselines, setCardioBaselines] = useState<
    Record<CardioLaunchMode, CardioBaseline | null>
  >({
    run: null,
    ride: null,
    walk: null,
  });
  const [bodyWeightKg, setBodyWeightKg] = useState<number | null>(
    () => readAthleteProfile().weightKg
  );

  useEffect(() => {
    let cancelled = false;
    const loadData = async () => {
      try {
        const count = await getWorkoutTemplateCount().catch(() => 1);
        if (count === 0) {
          await initializeBuiltInWorkoutTemplates().catch(() => {});
        }
        const [sessions, loadedTemplates, latestBodyWeight] = await Promise.all([
          getWorkoutSessions(50),
          getWorkoutTemplates().catch(() => []),
          getBodyWeightKg().catch(() => null),
        ]);
        if (cancelled) return;

        const starred = loadedTemplates.filter((t) => t.isFavorite);
        const rest = loadedTemplates
          .filter((t) => !t.isFavorite)
          .sort((a, b) => {
            const ta = a.lastUsed ? new Date(a.lastUsed).getTime() : 0;
            const tb = b.lastUsed ? new Date(b.lastUsed).getTime() : 0;
            return tb - ta;
          });
        setTemplates([...starred, ...rest].slice(0, 8));

        const muscleData = getMuscleGroupDaysSince(sessions);
        setRecentMuscles(muscleData.sort((a, b) => b.daysSince - a.daysSince));
        setLastWorkout(getLastWorkoutSummary(sessions));
        setCardioBaselines(computeCardioBaselines(sessions));

        const completed = sessions.filter((s) => s.status === 'completed');
        setWorkoutStreak(calculateStreak(completed).currentStreak);

        if (latestBodyWeight !== null) {
          setBodyWeightKg(latestBodyWeight);
        }
      } catch (err) {
        logger.workout?.warn?.('PreWorkoutScreen: failed to load history stats', err);
      }
    };
    void loadData();
    return () => {
      cancelled = true;
    };
  }, []);

  const modeCfg = MODE_CONFIGS.find((c) => c.id === mode) ?? MODE_CONFIGS[0]!;
  const activeTemplate = templates[selectedTemplateIdx] ?? null;

  const commitRestTime = useCallback(
    (nextSeconds: number) => {
      setRestOverride({ base: resolvedDefaultRest, value: nextSeconds });
      if (onChangeDefaultRestTime) {
        onChangeDefaultRestTime(nextSeconds);
      } else {
        optionalSettings?.updateWorkoutSettings({ defaultRestTime: nextSeconds });
      }
    },
    [resolvedDefaultRest, onChangeDefaultRestTime, optionalSettings]
  );

  const handleCycleRestPreset = useCallback(() => {
    triggerHaptic('light');
    const next = nextRestPreset(restSec);
    commitRestTime(next);
  }, [restSec, commitRestTime]);

  const handleSelectMode = useCallback(
    (nextMode: LaunchMode, event: React.MouseEvent<HTMLButtonElement>) => {
      if (nextMode === mode) return;
      triggerHaptic('light');
      const cfg = MODE_CONFIGS.find((c) => c.id === nextMode);
      if (!reduced && surfaceRef.current && cfg) {
        const containerRect = surfaceRef.current.getBoundingClientRect();
        const btnRect = event.currentTarget.getBoundingClientRect();
        const x = `${Math.round(btnRect.left - containerRect.left + btnRect.width / 2)}px`;
        const y = `${Math.round(btnRect.top - containerRect.top + btnRect.height / 2)}px`;
        setRipple({ key: Date.now(), x, y, tone: cfg.tone });
      }
      setMode(nextMode);
    },
    [mode, reduced]
  );

  // Dial controls: in strength mode cycles templates; in cardio modes adjusts & persists target distance
  const handleDialStep = useCallback(
    (delta: -1 | 1) => {
      triggerHaptic('light');
      if (mode === 'strength') {
        if (templates.length <= 1) return;
        setSelectedTemplateIdx((prev) => (prev + delta + templates.length) % templates.length);
        return;
      }
      setDistanceGoals((prev) => {
        const cur = prev[mode];
        const nextVal = clampDistance(cur + delta * modeCfg.stepKm, modeCfg);
        const updated = { ...prev, [mode]: nextVal };
        persistDistanceGoals(updated);
        return updated;
      });
    },
    [mode, modeCfg, templates.length]
  );

  const navigateCardio = useCallback(
    (route: '/cardio/live' | '/cardio/log') => {
      const activity = modeCfg.cardioActivity ?? 'run';
      const targetKm = mode === 'strength' ? 5 : distanceGoals[mode];
      rememberLastActivity(activity);
      persistDistanceGoals(distanceGoals);
      navigate(`${route}?activity=${activity}&targetKm=${targetKm}`, {
        state: { targetDistanceKm: targetKm, activity },
      });
    },
    [distanceGoals, mode, modeCfg.cardioActivity, navigate]
  );

  const lastWorkoutTimeLabel = useMemo(() => {
    if (!lastWorkout) return 'אימון ראשון';
    const diffDays = Math.floor(
      (Date.now() - new Date(lastWorkout.date).getTime()) / (1000 * 60 * 60 * 24)
    );
    return formatDaysAgoHe(diffDays);
  }, [lastWorkout]);

  const suggestion = useMemo(() => {
    if (mode !== 'strength') {
      const streakCopy =
        workoutStreak === 1
          ? 'יום אחד ברצף · שמרו על קצב יציב.'
          : workoutStreak > 1
            ? `רצף של ${workoutStreak} ימים · שמרו על קצב יציב.`
            : 'שעון ומעקב מרחק יהיו זמינים מיד עם ההתחלה.';
      return {
        title: `מוכנים ל${modeCfg.label}`,
        subtitle: streakCopy,
      };
    }
    const neglected = recentMuscles.find((rm) => rm.daysSince >= 3);
    if (neglected) {
      const heName = muscleHe(neglected.muscle);
      return {
        title: `מוכנים לאימון ${heName}`,
        subtitle: `עברו ${neglected.daysSince} ימים מאז האימון האחרון — השרירים התאוששו.`,
      };
    }
    return {
      title: 'מוכנים לאימון כוח',
      subtitle: activeTemplate
        ? `${activeTemplate.name} · ${pluralizeHe(activeTemplate.exercises?.length || 0, HE_NOUNS.exercise)} מוכנים לדרך.`
        : 'בחרו תבנית מוכנה או התחילו אימון חופשי.',
    };
  }, [mode, modeCfg.label, workoutStreak, recentMuscles, activeTemplate]);

  const handleLaunchPrimary = () => {
    triggerHaptic('medium');
    if (mode === 'strength') {
      commitRestTime(restSec);
      if (activeTemplate && onSelectTemplate) {
        onSelectTemplate(activeTemplate.id);
      } else {
        onStartWorkout();
      }
      return;
    }
    navigateCardio('/cardio/live');
  };

  // Compute honest hero arc & KPI tray values by mode
  const strengthExCount = activeTemplate?.exercises?.length ?? 0;
  const strengthSetsCount = activeTemplate ? countTemplateSets(activeTemplate) : 0;
  const strengthEstMin = activeTemplate ? estimateTemplateMinutes(activeTemplate, restSec) : 45;
  const strengthEstKcal =
    bodyWeightKg && activeTemplate
      ? Math.round(STRENGTH_MET * bodyWeightKg * (strengthEstMin / 60))
      : null;
  const strengthProgress = Math.min(100, Math.max(20, Math.round((strengthEstMin / 75) * 100)));

  const currentKm = mode === 'strength' ? 0 : distanceGoals[mode];
  const currentCardioBaseline = mode === 'strength' ? null : cardioBaselines[mode];
  const cardioEstSec =
    mode !== 'strength' && currentCardioBaseline
      ? Math.round(currentKm * currentCardioBaseline.avgSecPerKm)
      : null;
  const cardioEstMinutes =
    cardioEstSec !== null ? Math.max(1, Math.round(cardioEstSec / 60)) : null;
  const cardioPaceDisplay =
    mode !== 'strength' && cardioEstSec !== null && modeCfg.cardioActivity
      ? cardioPace(modeCfg.cardioActivity, currentKm, cardioEstSec)
      : null;
  const cardioEstKcal =
    mode !== 'strength' && cardioEstSec !== null && modeCfg.cardioActivity
      ? estimateCardioCalories({
          activity: modeCfg.cardioActivity,
          durationSec: cardioEstSec,
          distanceKm: currentKm,
          weightKg: bodyWeightKg,
        })
      : null;

  const cardioProgress =
    mode === 'strength'
      ? 0
      : Math.min(
          100,
          Math.max(
            12,
            Math.round(((currentKm - modeCfg.minKm) / (modeCfg.maxKm - modeCfg.minKm || 1)) * 100)
          )
        );

  const dialDecreaseDisabled =
    mode === 'strength' ? templates.length <= 1 : currentKm <= modeCfg.minKm;
  const dialIncreaseDisabled =
    mode === 'strength' ? templates.length <= 1 : currentKm >= modeCfg.maxKm;

  return (
    <m.div
      ref={surfaceRef}
      className="fixed inset-0 z-overlay flex flex-col overflow-hidden min-h-screen min-h-[100dvh]"
      style={{
        position: 'fixed',
        background: oledMode ? '#000000' : 'var(--fs-bg)',
      }}
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      role="main"
      aria-label="מסך פתיחה לפני אימון"
    >
      {/* Expanding radial color-morph ripple overlay */}
      {ripple && !reduced && (
        <div
          key={ripple.key}
          data-atmo={ripple.tone}
          className="atmo-ripple-wave"
          style={
            {
              '--ripple-x': ripple.x,
              '--ripple-y': ripple.y,
            } as React.CSSProperties
          }
          onAnimationEnd={() => setRipple(null)}
          aria-hidden="true"
        />
      )}

      {/* Scrollable launchpad body — keeps the primary CTA dock permanently visible above the fold */}
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div
          className="w-full mx-auto px-4 pt-3 pb-4 flex flex-col gap-3.5"
          style={{
            maxWidth: 480,
            paddingTop: 'max(14px, var(--safe-block-start))',
          }}
        >
          {/* Minimalist Top Bar: Close circle | Title | Templates/Settings circle */}
          <header className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onCancel();
              }}
              aria-label="סגירה וחזרה למסך הבית"
              className="atmo-dial-btn focus-ring"
              style={{ minWidth: 44, minHeight: 44 }}
            >
              <X size={18} strokeWidth={2.2} aria-hidden="true" />
            </button>

            <h1
              style={{
                fontFamily: 'var(--font-body)',
                fontWeight: 700,
                fontSize: 16.5,
                color: 'var(--fs-ink)',
                margin: 0,
              }}
            >
              אימון חדש
            </h1>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                navigate('/templates');
              }}
              aria-label="כל התבניות"
              title="כל התבניות"
              className="atmo-dial-btn focus-ring"
              style={{ minWidth: 44, minHeight: 44 }}
            >
              <SlidersHorizontal size={17} strokeWidth={2} aria-hidden="true" />
            </button>
          </header>

          {/* Coach / Built-in Program priority banners (if enrolled) */}
          {hasCoachProgram && onStartCoachProgram && (
            <InsightBanner
              tone="nutrition"
              icon={<Play size={16} fill="currentColor" />}
              title={
                isStartingCoachProgram
                  ? 'טוען אימון מהמאמן...'
                  : `מהמאמן · ${coachProgramTitle || 'תוכנית אימון'}`
              }
              subtitle="לחיצה להתחלת האימון שהמאמן הקצה להיום"
              onClick={onStartCoachProgram}
              ariaLabel={`התחלת האימון שהמאמן הקצה: ${coachProgramTitle || 'תוכנית אימון'}`}
              trailing={<ChevronLeft size={16} aria-hidden="true" />}
            />
          )}

          {hasProgram && onStartProgram && (
            <InsightBanner
              tone="readiness"
              icon={<Play size={16} fill="currentColor" />}
              title={isStartingProgram ? 'טוען אימון...' : programTitle || 'תוכנית 12 השבועות'}
              subtitle={programSubtitle || 'היום הבא בתוכנית המובנית'}
              onClick={onStartProgram}
              ariaLabel={`התחלת היום הנוכחי בתוכנית האימון: ${programTitle || 'תוכנית אימון'}`}
              trailing={<ChevronLeft size={16} aria-hidden="true" />}
            />
          )}

          {/* Signature Interactive Atmospheric Dial Hero Card */}
          <section
            data-atmo={modeCfg.tone}
            className="atmo-hero-card"
            aria-label="תצוגת אימון נבחר"
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="atmo-pill">
                {mode === 'strength' ? activeTemplate?.name || 'אימון חופשי' : 'יעד מרחק'}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--atmo-text)',
                }}
              >
                {mode === 'strength'
                  ? lastWorkoutTimeLabel
                  : currentCardioBaseline
                    ? 'מבוסס היסטוריה'
                    : 'ללא היסטוריה עדיין'}
              </span>
            </div>

            {/* Flanking dial controls live as siblings OUTSIDE SegmentedArcGauge's role="img" */}
            <div
              dir="ltr"
              className="relative flex items-center justify-center w-full mx-auto"
              style={{ maxWidth: 320 }}
            >
              <button
                type="button"
                onClick={() => handleDialStep(-1)}
                disabled={dialDecreaseDisabled}
                aria-label={mode === 'strength' ? 'תבנית קודמת' : 'הפחתת מרחק יעד'}
                className="atmo-dial-btn focus-ring"
                style={{
                  position: 'absolute',
                  insetInlineStart: 2,
                  insetBlockEnd: 16,
                  zIndex: 3,
                  minWidth: 44,
                  minHeight: 44,
                }}
              >
                <Minus size={17} strokeWidth={2.4} aria-hidden="true" />
              </button>

              <SegmentedArcGauge
                progress={mode === 'strength' ? strengthProgress : cardioProgress}
                ariaLabel={
                  mode === 'strength'
                    ? `${activeTemplate?.name || 'אימון כוח'}, כ-${strengthEstMin} דקות משוערות`
                    : `יעד ${modeCfg.label} ${formatKm(currentKm)} ${UNIT_KM}`
                }
                value={mode === 'strength' ? strengthEstMin : currentKm.toFixed(1)}
                sublabel={mode === 'strength' ? 'דק׳ משוערות' : UNIT_KM}
              />

              <button
                type="button"
                onClick={() => handleDialStep(1)}
                disabled={dialIncreaseDisabled}
                aria-label={mode === 'strength' ? 'תבנית הבאה' : 'הגדלת מרחק יעד'}
                className="atmo-dial-btn focus-ring"
                style={{
                  position: 'absolute',
                  insetInlineEnd: 2,
                  insetBlockEnd: 16,
                  zIndex: 3,
                  minWidth: 44,
                  minHeight: 44,
                }}
              >
                <Plus size={17} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>

            {/* Recessed 3-Column Preview KPI Tray — real data or honest "משוער" / "—" fallback */}
            <div className="atmo-kpi-tray mt-3">
              {mode === 'strength' ? (
                <>
                  <div className="atmo-kpi-cell">
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      תרגילים
                    </span>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 19,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {strengthExCount || '—'}
                    </span>
                  </div>
                  <div className="atmo-kpi-cell">
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      סטים
                    </span>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 19,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {strengthSetsCount || '—'}
                    </span>
                  </div>
                  <div className="atmo-kpi-cell">
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      {strengthEstKcal !== null ? 'אנרגיה משוערת' : 'מנוחה'}
                    </span>
                    {strengthEstKcal !== null ? (
                      <div className="flex items-baseline gap-1">
                        <span
                          dir="ltr"
                          className="kinetic-number"
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontWeight: 700,
                            fontSize: 19,
                            color: 'var(--fs-ink)',
                          }}
                        >
                          {strengthEstKcal}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>קק״ל</span>
                      </div>
                    ) : (
                      <span
                        dir="ltr"
                        className="kinetic-number"
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: 19,
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {formatRestClock(restSec)}
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="atmo-kpi-cell">
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      {mode === 'ride'
                        ? cardioPaceDisplay
                          ? 'מהירות ממוצעת'
                          : 'מהירות'
                        : cardioPaceDisplay
                          ? 'קצב ממוצע'
                          : 'קצב'}
                    </span>
                    <div className="flex items-baseline gap-1">
                      <span
                        dir="ltr"
                        className="kinetic-number"
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: 18,
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {cardioPaceDisplay ? cardioPaceDisplay.value : '—'}
                      </span>
                      {cardioPaceDisplay && (
                        <span style={{ fontSize: 10.5, color: 'var(--fs-muted)' }}>
                          {cardioPaceDisplay.unit}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="atmo-kpi-cell">
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      {cardioEstMinutes !== null ? 'זמן משוער' : 'זמן'}
                    </span>
                    <div className="flex items-baseline gap-1">
                      <span
                        dir="ltr"
                        className="kinetic-number"
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: 18,
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {cardioEstMinutes ?? '—'}
                      </span>
                      {cardioEstMinutes !== null && (
                        <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>דק׳</span>
                      )}
                    </div>
                  </div>
                  <div className="atmo-kpi-cell">
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      {cardioEstKcal !== null ? 'אנרגיה משוערת' : 'אנרגיה'}
                    </span>
                    <div className="flex items-baseline gap-1">
                      <span
                        dir="ltr"
                        className="kinetic-number"
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: 18,
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {cardioEstKcal ?? '—'}
                      </span>
                      {cardioEstKcal !== null && (
                        <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>קק״ל</span>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* 4 Square Mode Selector Tiles (Strength / Run / Ride / Walk) */}
          <div className="grid grid-cols-4 gap-2.5" role="radiogroup" aria-label="בחירת סוג אימון">
            {MODE_CONFIGS.map((cfg) => {
              const isActive = cfg.id === mode;
              const Icon =
                cfg.id === 'strength'
                  ? Dumbbell
                  : cfg.id === 'run'
                    ? Footprints
                    : cfg.id === 'ride'
                      ? Bike
                      : Activity;

              return (
                <button
                  key={cfg.id}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  data-atmo={cfg.tone}
                  data-active={isActive ? 'true' : undefined}
                  onClick={(e) => handleSelectMode(cfg.id, e)}
                  className="atmo-mode-tile focus-ring"
                >
                  <Icon size={21} strokeWidth={1.9} aria-hidden="true" />
                  <span>{cfg.label}</span>
                </button>
              );
            })}
          </div>

          {/* Readiness / Smart Suggestion Insight Banner */}
          <InsightBanner
            tone="readiness"
            icon={<Activity size={18} strokeWidth={2.2} />}
            title={suggestion.title}
            subtitle={suggestion.subtitle}
          />

          {/* Clean Grouped Options Card (Template & Rest Timer OR Cardio Mode) */}
          <div
            className="rounded-2xl overflow-hidden"
            style={{
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
            }}
          >
            {mode === 'strength' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (templates.length > 1) {
                      handleDialStep(1);
                    } else {
                      navigate('/templates');
                    }
                  }}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 focus-ring text-start transition-colors hover:bg-[var(--fs-overlay-hover)]"
                  style={{
                    minHeight: 52,
                    background: 'transparent',
                    border: 'none',
                    borderBottom: '1px solid var(--color-separator)',
                    cursor: 'pointer',
                  }}
                >
                  <span className="inline-flex items-center gap-3 min-w-0">
                    <ListChecks size={17} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--fs-ink)' }}>
                      תבנית אימון
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <span
                      className="truncate max-w-[165px]"
                      style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--fs-muted)' }}
                    >
                      {activeTemplate?.name || 'אימון חופשי'}
                    </span>
                    <ChevronLeft
                      size={16}
                      style={{ color: 'var(--fs-muted)' }}
                      aria-hidden="true"
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleCycleRestPreset}
                  aria-label={`טיימר מנוחה ברירת מחדל: ${formatRestClock(restSec)} — לחיצה להחלפה`}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 focus-ring text-start transition-colors hover:bg-[var(--fs-overlay-hover)]"
                  style={{
                    minHeight: 52,
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <span className="inline-flex items-center gap-3">
                    <Timer size={17} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--fs-ink)' }}>
                      טיימר מנוחה
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--fs-muted)' }}
                    >
                      {formatRestClock(restSec)}
                    </span>
                    <ChevronLeft
                      size={16}
                      style={{ color: 'var(--fs-muted)' }}
                      aria-hidden="true"
                    />
                  </span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigateCardio('/cardio/live')}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 focus-ring text-start transition-colors hover:bg-[var(--fs-overlay-hover)]"
                  style={{
                    minHeight: 52,
                    background: 'transparent',
                    border: 'none',
                    borderBottom: '1px solid var(--color-separator)',
                    cursor: 'pointer',
                  }}
                >
                  <span className="inline-flex items-center gap-3">
                    <Activity size={17} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--fs-ink)' }}>
                      מצב מעקב
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      GPS חי ושעון
                    </span>
                    <ChevronLeft
                      size={16}
                      style={{ color: 'var(--fs-muted)' }}
                      aria-hidden="true"
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateCardio('/cardio/log')}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 focus-ring text-start transition-colors hover:bg-[var(--fs-overlay-hover)]"
                  style={{
                    minHeight: 52,
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <span className="inline-flex items-center gap-3">
                    <Clock size={17} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--fs-ink)' }}>
                      תיעוד ידני
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      פעילות שכבר בוצעה
                    </span>
                    <ChevronLeft
                      size={16}
                      style={{ color: 'var(--fs-muted)' }}
                      aria-hidden="true"
                    />
                  </span>
                </button>
              </>
            )}
          </div>

          {/* Fast Template Shortcuts (strength mode, all >= 44px touch targets) */}
          {mode === 'strength' && (
            <div
              className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
              role="region"
              aria-label="קיצורי תבניות מהירים"
            >
              {templates.map((tpl, idx) => {
                const selected = idx === selectedTemplateIdx;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedTemplateIdx(idx);
                    }}
                    aria-pressed={selected}
                    data-atmo="strength"
                    className="focus-ring shrink-0 inline-flex items-center gap-1.5 px-3.5 rounded-full text-xs font-semibold transition-transform active:scale-95 motion-reduce:active:scale-100"
                    style={{
                      minHeight: 44,
                      background: selected
                        ? 'rgba(var(--atmo-strength-rgb), 0.16)'
                        : 'var(--fs-surface)',
                      border: selected
                        ? '1px solid rgba(var(--atmo-strength-rgb), 0.5)'
                        : '1px solid var(--color-border)',
                      color: selected ? 'var(--atmo-strength-text)' : 'var(--fs-ink)',
                      cursor: 'pointer',
                    }}
                  >
                    {tpl.isFavorite && (
                      <Star size={12} fill="currentColor" aria-hidden="true" className="shrink-0" />
                    )}
                    <span>{tpl.name}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  commitRestTime(restSec);
                  onStartWorkout();
                }}
                className="focus-ring shrink-0 inline-flex items-center gap-1.5 px-3.5 rounded-full text-xs font-semibold transition-transform active:scale-95 motion-reduce:active:scale-100"
                style={{
                  minHeight: 44,
                  background: 'var(--fs-surface)',
                  border: '1px dashed var(--color-border)',
                  color: 'var(--fs-ink)',
                  cursor: 'pointer',
                }}
              >
                <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
                <span>אימון ריק</span>
              </button>
            </div>
          )}

          {/* Quick-Start Navigation Tiles (clean 2x2 grid below the hero) */}
          <nav aria-label="גישה מהירה" className="grid grid-cols-2 gap-2.5">
            {QUICK_TILES.map(({ label, sub, to, Icon }) => (
              <button
                key={to}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  navigate(to);
                }}
                className="focus-ring text-start px-3.5 py-3 rounded-2xl flex items-center gap-3 transition-[transform,border-color] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 hover:border-[var(--fs-accent)]"
                style={{
                  background: 'var(--fs-surface)',
                  border: '1px solid var(--color-border)',
                  minHeight: 62,
                  cursor: 'pointer',
                }}
              >
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    background: 'var(--fs-surface-2)',
                    color: 'var(--fs-accent-text)',
                  }}
                  aria-hidden="true"
                >
                  <Icon size={17} strokeWidth={2.1} />
                </span>
                <span className="min-w-0 flex flex-col">
                  <span
                    className="text-xs font-bold truncate"
                    style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
                  >
                    {label}
                  </span>
                  <span
                    className="text-[11px] truncate"
                    style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
                  >
                    {sub}
                  </span>
                </span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      {/* Pinned Primary High-Contrast Pill CTA Dock — always above the fold on 390x844 & 1440x900 */}
      <div
        className="relative z-20 flex-shrink-0 w-full px-4 pt-3"
        style={{
          background: oledMode ? '#000000' : 'var(--fs-bg)',
          borderTop: '0.5px solid var(--color-separator)',
          paddingBottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="w-full mx-auto" style={{ maxWidth: 480 }}>
          <button
            type="button"
            onClick={handleLaunchPrimary}
            className="atmo-primary-cta focus-ring whitespace-nowrap"
          >
            <Play size={17} fill="currentColor" aria-hidden="true" className="shrink-0" />
            <span className="truncate">
              {mode === 'strength' ? (
                activeTemplate ? (
                  `התחלת ${activeTemplate.name}`
                ) : (
                  'התחלת אימון חופשי'
                )
              ) : (
                <>
                  {modeCfg.ctaVerb} ·{' '}
                  <span dir="ltr" className="kinetic-number">
                    {formatKm(currentKm)}
                  </span>{' '}
                  {UNIT_KM}
                </>
              )}
            </span>
          </button>
        </div>
      </div>
    </m.div>
  );
};

PreWorkoutScreen.displayName = 'PreWorkoutScreen';

export default PreWorkoutScreen;
