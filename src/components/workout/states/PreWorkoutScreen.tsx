/**
 * PreWorkoutScreen — Atmospheric Interactive Workout Launchpad.
 * Features a 4-mode workout switcher (Strength / Run / Ride / Walk) with an
 * expanding radial color-morph ripple, interactive segmented arc dial,
 * recessed 3-column preview tray, coach/program cards, and 1-tap primary pill CTA.
 */

import { m } from 'framer-motion';
import {
  Activity,
  Bike,
  ChevronLeft,
  Clock,
  Dumbbell,
  Footprints,
  ListChecks,
  Minus,
  Play,
  Plus,
  SlidersHorizontal,
  Timer,
  X,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { translateMuscle } from '../../../constants/muscleNames';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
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
import type { CardioActivity, WorkoutTemplate } from '../../../types';
import { triggerHaptic } from '../../../utils/haptics';
import { logger } from '../../../utils/logger';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import { type AtmoTone, InsightBanner, SegmentedArcGauge } from '../../atmospheric';

type LaunchMode = 'strength' | 'run' | 'ride' | 'walk';

interface ModeConfig {
  id: LaunchMode;
  label: string;
  tone: AtmoTone;
  cardioActivity?: CardioActivity;
  defaultKm: number;
  minKm: number;
  maxKm: number;
  stepKm: number;
  paceMinPerKm: number;
  kcalPerKm: number;
  ctaVerb: string;
}

const MODE_CONFIGS: ModeConfig[] = [
  {
    id: 'strength',
    label: 'כוח',
    tone: 'strength',
    defaultKm: 0,
    minKm: 0,
    maxKm: 0,
    stepKm: 0,
    paceMinPerKm: 0,
    kcalPerKm: 0,
    ctaVerb: 'התחלת אימון',
  },
  {
    id: 'run',
    label: 'ריצה',
    tone: 'cardio',
    cardioActivity: 'run',
    defaultKm: 5,
    minKm: 1,
    maxKm: 21,
    stepKm: 0.5,
    paceMinPerKm: 5.58, // 5:35 /km
    kcalPerKm: 68,
    ctaVerb: 'התחלת ריצה',
  },
  {
    id: 'ride',
    label: 'רכיבה',
    tone: 'water',
    cardioActivity: 'cycle',
    defaultKm: 15,
    minKm: 5,
    maxKm: 60,
    stepKm: 2.5,
    paceMinPerKm: 2.6, // ~23 km/h
    kcalPerKm: 32,
    ctaVerb: 'התחלת רכיבה',
  },
  {
    id: 'walk',
    label: 'הליכה',
    tone: 'nutrition',
    cardioActivity: 'walk',
    defaultKm: 4,
    minKm: 1,
    maxKm: 15,
    stepKm: 0.5,
    paceMinPerKm: 10.5, // 10:30 /km
    kcalPerKm: 52,
    ctaVerb: 'התחלת הליכה',
  },
];

const REST_PRESETS = [60, 90, 120, 180] as const;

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

function formatPace(minPerKm: number): string {
  const mins = Math.floor(minPerKm);
  const secs = Math.round((minPerKm - mins) * 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatRestClock(sec: number): string {
  const mVal = Math.floor(sec / 60);
  const sVal = sec % 60;
  return `${mVal}:${String(sVal).padStart(2, '0')}`;
}

function countTemplateSets(template: WorkoutTemplate): number {
  return (template.exercises ?? []).reduce(
    (sum, ex) => sum + (ex.sets?.length || ex.targetSets || 3),
    0
  );
}

function estimateTemplateMinutes(template: WorkoutTemplate): number {
  const totalSets = countTemplateSets(template);
  if (totalSets === 0) return 35;
  return Math.max(15, Math.round((totalSets * 2.8) / 5) * 5);
}

interface PreWorkoutScreenProps {
  oledMode: boolean;
  onStartWorkout: () => void;
  onCancel: () => void;
  onSelectTemplate?: (templateId: string) => void;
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
  const surfaceRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<LaunchMode>('strength');
  const [ripple, setRipple] = useState<{
    key: number;
    x: string;
    y: string;
    tone: AtmoTone;
  } | null>(null);

  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [selectedTemplateIdx, setSelectedTemplateIdx] = useState(0);
  const [restPresetIdx, setRestPresetIdx] = useState(1); // default 1:30
  const [distanceGoals, setDistanceGoals] = useState<Record<'run' | 'ride' | 'walk', number>>({
    run: 5,
    ride: 15,
    walk: 4,
  });

  const [recentMuscles, setRecentMuscles] = useState<MuscleGroupLastTrained[]>([]);
  const [lastWorkout, setLastWorkout] = useState<LastWorkoutSummary | null>(null);
  const [workoutStreak, setWorkoutStreak] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const loadData = async () => {
      try {
        const count = await getWorkoutTemplateCount().catch(() => 1);
        if (count === 0) {
          await initializeBuiltInWorkoutTemplates().catch(() => {});
        }
        const [sessions, loadedTemplates] = await Promise.all([
          getWorkoutSessions(50),
          getWorkoutTemplates().catch(() => []),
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

        const completed = sessions.filter((s) => s.status === 'completed');
        setWorkoutStreak(calculateStreak(completed).currentStreak);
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

  // Dial controls: in strength mode cycles templates; in cardio modes adjusts distance goal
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
        const next = Math.min(
          modeCfg.maxKm,
          Math.max(modeCfg.minKm, Math.round((cur + delta * modeCfg.stepKm) * 10) / 10)
        );
        return { ...prev, [mode]: next };
      });
    },
    [mode, modeCfg.maxKm, modeCfg.minKm, modeCfg.stepKm, templates.length]
  );

  const lastWorkoutTimeLabel = useMemo(() => {
    if (!lastWorkout) return 'אימון ראשון';
    const diffDays = Math.floor(
      (Date.now() - new Date(lastWorkout.date).getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays === 0) return 'בוצע היום';
    if (diffDays === 1) return 'אימון אחרון אתמול';
    if (diffDays < 7) return `לפני ${diffDays} ימים`;
    return `לפני ${Math.floor(diffDays / 7)} שבועות`;
  }, [lastWorkout]);

  const suggestion = useMemo(() => {
    if (mode !== 'strength') {
      return {
        title: `מוכנים ל${modeCfg.label} בקצב נוח`,
        subtitle:
          workoutStreak > 0
            ? `רצף של ${workoutStreak} ימים · שמרו על דופק יציב.`
            : 'שעון GPS ומעקב קצב יהיו זמינים מיד עם ההתחלה.',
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
      if (activeTemplate && onSelectTemplate) {
        onSelectTemplate(activeTemplate.id);
      } else {
        onStartWorkout();
      }
      return;
    }
    navigate(`/cardio/live?activity=${modeCfg.cardioActivity ?? 'run'}`);
  };

  // Compute hero arc values by mode
  const strengthExCount = activeTemplate?.exercises?.length ?? 0;
  const strengthSetsCount = activeTemplate ? countTemplateSets(activeTemplate) : 0;
  const strengthEstMin = activeTemplate ? estimateTemplateMinutes(activeTemplate) : 45;
  const strengthEnergyKcal = Math.round(strengthEstMin * 6);
  const strengthProgress = Math.min(100, Math.max(20, Math.round((strengthEstMin / 75) * 100)));

  const currentKm = mode === 'strength' ? 0 : distanceGoals[mode];
  const cardioMinutes = Math.round(currentKm * modeCfg.paceMinPerKm);
  const cardioEnergy = Math.round(currentKm * modeCfg.kcalPerKm);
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

  const restSec = REST_PRESETS[restPresetIdx] ?? 90;

  return (
    <m.div
      ref={surfaceRef}
      className="fixed inset-0 z-overlay flex flex-col overflow-y-auto overscroll-contain"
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

      <div
        className="relative z-10 w-full mx-auto px-4 pt-3 pb-8 flex flex-col gap-4 flex-1"
        style={{
          maxWidth: 480,
          paddingTop: 'max(14px, var(--safe-block-start))',
          paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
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
        <section data-atmo={modeCfg.tone} className="atmo-hero-card" aria-label="תצוגת אימון נבחר">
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
              {mode === 'strength' ? lastWorkoutTimeLabel : `קצב ${modeCfg.label}`}
            </span>
          </div>

          <SegmentedArcGauge
            progress={mode === 'strength' ? strengthProgress : cardioProgress}
            ariaLabel={
              mode === 'strength'
                ? `${activeTemplate?.name || 'אימון כוח'}, כ-${strengthEstMin} דקות`
                : `יעד ${modeCfg.label} ${currentKm} קילומטר`
            }
            value={mode === 'strength' ? strengthEstMin : currentKm.toFixed(1)}
            sublabel={mode === 'strength' ? 'דק׳ משוערות' : 'ק״מ'}
            leftControl={
              <button
                type="button"
                onClick={() => handleDialStep(-1)}
                disabled={mode === 'strength' ? templates.length <= 1 : currentKm <= modeCfg.minKm}
                aria-label={mode === 'strength' ? 'תבנית קודמת' : 'הפחתת מרחק יעד'}
                className="atmo-dial-btn focus-ring"
              >
                <Minus size={17} strokeWidth={2.4} aria-hidden="true" />
              </button>
            }
            rightControl={
              <button
                type="button"
                onClick={() => handleDialStep(1)}
                disabled={mode === 'strength' ? templates.length <= 1 : currentKm >= modeCfg.maxKm}
                aria-label={mode === 'strength' ? 'תבנית הבאה' : 'הגדלת מרחק יעד'}
                className="atmo-dial-btn focus-ring"
              >
                <Plus size={17} strokeWidth={2.4} aria-hidden="true" />
              </button>
            }
          />

          {/* Recessed 3-Column Preview KPI Tray */}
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
                    אנרגיה
                  </span>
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
                      {strengthEnergyKcal}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>קק״ל</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="atmo-kpi-cell">
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    קצב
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
                      {formatPace(modeCfg.paceMinPerKm)}
                    </span>
                    <span style={{ fontSize: 10.5, color: 'var(--fs-muted)' }}>/ק״מ</span>
                  </div>
                </div>
                <div className="atmo-kpi-cell">
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    זמן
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
                      {cardioMinutes}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>דק׳</span>
                  </div>
                </div>
                <div className="atmo-kpi-cell">
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    אנרגיה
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
                      {cardioEnergy}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>קק״ל</span>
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
                  <ChevronLeft size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setRestPresetIdx((i) => (i + 1) % REST_PRESETS.length);
                }}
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
                  <ChevronLeft size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                </span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigate(`/cardio/live?activity=${modeCfg.cardioActivity ?? 'run'}`)}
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
                  <ChevronLeft size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate(`/cardio/log?activity=${modeCfg.cardioActivity ?? 'run'}`)}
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
                  <ChevronLeft size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                </span>
              </button>
            </>
          )}
        </div>

        {/* Quick-pick horizontal template pills (in strength mode when multiple templates exist) */}
        {mode === 'strength' && templates.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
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
                  data-atmo="strength"
                  className="focus-ring shrink-0 px-3.5 py-2 rounded-full text-xs font-semibold transition-transform active:scale-95"
                  style={{
                    minHeight: 38,
                    background: selected
                      ? 'rgba(var(--atmo-strength-rgb), 0.16)'
                      : 'var(--fs-surface)',
                    border: selected
                      ? '1px solid rgba(var(--atmo-strength-rgb), 0.5)'
                      : '1px solid var(--color-border)',
                    color: selected ? 'var(--atmo-strength-text)' : 'var(--fs-muted)',
                    cursor: 'pointer',
                  }}
                >
                  {tpl.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onStartWorkout();
              }}
              className="focus-ring shrink-0 px-3.5 py-2 rounded-full text-xs font-semibold transition-transform active:scale-95"
              style={{
                minHeight: 38,
                background: 'var(--fs-surface)',
                border: '1px dashed var(--color-border)',
                color: 'var(--fs-ink)',
                cursor: 'pointer',
              }}
            >
              + אימון ריק
            </button>
          </div>
        )}

        {/* Primary High-Contrast Pill CTA (Signature White/Obsidian Pill) */}
        <div className="mt-auto pt-2 flex flex-col gap-2">
          <button
            type="button"
            onClick={handleLaunchPrimary}
            className="atmo-primary-cta focus-ring"
          >
            <Play size={17} fill="currentColor" aria-hidden="true" />
            <span>
              {mode === 'strength'
                ? activeTemplate
                  ? `התחלת ${activeTemplate.name}`
                  : 'התחלת אימון חופשי'
                : modeCfg.ctaVerb}
            </span>
          </button>
        </div>
      </div>
    </m.div>
  );
};

PreWorkoutScreen.displayName = 'PreWorkoutScreen';

export default PreWorkoutScreen;
