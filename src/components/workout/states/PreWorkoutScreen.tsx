/**
 * PreWorkoutScreen — Atmospheric Interactive Workout Launchpad.
 * Orchestrates the 4-mode switcher, atmospheric arc hero, readiness banner,
 * grouped options card, quick tiles, and pinned primary pill CTA dock.
 */

import { m } from 'framer-motion';
import { Activity, ChevronLeft, Play, SlidersHorizontal, X } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOptionalSettings } from '../../../contexts/SettingsContext';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { calculateStreak } from '../../../services/achievementService';
import { getLastWorkoutSummary, getMuscleGroupDaysSince } from '../../../services/analyticsService';
import { getBodyWeightKg } from '../../../services/bodyWeightReader';
import {
  getWorkoutSessions,
  initializeBuiltInWorkoutTemplates,
} from '../../../services/dataService';
import { rememberLastActivity } from '../../../services/running/cardioPrefs';
import { getWorkoutTemplateCount } from '../../../services/templateDb';
import { getWorkoutTemplates } from '../../../services/workoutDb';
import { triggerHaptic } from '../../../utils/haptics';
import { logger } from '../../../utils/logger';
import { InsightBanner } from '../../atmospheric/InsightBanner';
import { PreWorkoutCtaDock } from './PreWorkoutCtaDock';
import { PreWorkoutHeroCard } from './PreWorkoutHeroCard';
import { PreWorkoutModeGrid } from './PreWorkoutModeGrid';
import { PreWorkoutOptionsCard } from './PreWorkoutOptionsCard';
import { PreWorkoutQuickTiles } from './PreWorkoutQuickTiles';
import {
  type LaunchMode,
  MODE_CONFIGS,
  type RippleState,
  buildPreWorkoutSuggestion,
  clampDistance,
  computeCardioBaselines,
  computeHeroPreviewMetrics,
  createInitialPreWorkoutState,
  formatDaysAgoHe,
  nextRestPreset,
  persistDistanceGoals,
  preWorkoutReducer,
} from './preWorkoutHelpers';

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

const BANNER_PLAY_ICON = <Play size={16} fill="currentColor" />;
const BANNER_CHEVRON_ICON = <ChevronLeft size={16} aria-hidden="true" />;
const BANNER_ACTIVITY_ICON = <Activity size={18} strokeWidth={2.2} />;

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

  const [state, dispatch] = useReducer(preWorkoutReducer, undefined, createInitialPreWorkoutState);
  const {
    mode,
    ripple,
    templates,
    selectedTemplateIdx,
    restOverride,
    distanceGoals,
    recentMuscles,
    lastWorkout,
    workoutStreak,
    cardioBaselines,
    bodyWeightKg,
  } = state;

  const restSec =
    restOverride && restOverride.base === resolvedDefaultRest
      ? restOverride.value
      : resolvedDefaultRest;

  useEffect(() => {
    let cancelled = false;
    const loadData = async () => {
      try {
        const count = await getWorkoutTemplateCount().catch(() => 1);
        if (count === 0) await initializeBuiltInWorkoutTemplates().catch(() => {});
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

        dispatch({
          type: 'HYDRATE_HISTORY',
          templates: [...starred, ...rest].slice(0, 8),
          recentMuscles: getMuscleGroupDaysSince(sessions).sort(
            (a, b) => b.daysSince - a.daysSince
          ),
          lastWorkout: getLastWorkoutSummary(sessions),
          cardioBaselines: computeCardioBaselines(sessions),
          workoutStreak: calculateStreak(sessions.filter((s) => s.status === 'completed'))
            .currentStreak,
          bodyWeightKg: latestBodyWeight,
        });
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
      dispatch({ type: 'SET_REST_OVERRIDE', base: resolvedDefaultRest, value: nextSeconds });
      if (onChangeDefaultRestTime) onChangeDefaultRestTime(nextSeconds);
      else optionalSettings?.updateWorkoutSettings({ defaultRestTime: nextSeconds });
    },
    [resolvedDefaultRest, onChangeDefaultRestTime, optionalSettings]
  );

  const handleCycleRestPreset = useCallback(() => {
    triggerHaptic('light');
    commitRestTime(nextRestPreset(restSec));
  }, [restSec, commitRestTime]);

  const handleSelectMode = useCallback(
    (nextMode: LaunchMode, event: React.MouseEvent<HTMLButtonElement>) => {
      if (nextMode === mode) return;
      triggerHaptic('light');
      const cfg = MODE_CONFIGS.find((c) => c.id === nextMode);
      let nextRipple: RippleState | null = null;
      if (!reduced && surfaceRef.current && cfg) {
        const containerRect = surfaceRef.current.getBoundingClientRect();
        const btnRect = event.currentTarget.getBoundingClientRect();
        nextRipple = {
          key: Date.now(),
          x: `${Math.round(btnRect.left - containerRect.left + btnRect.width / 2)}px`,
          y: `${Math.round(btnRect.top - containerRect.top + btnRect.height / 2)}px`,
          tone: cfg.tone,
        };
      }
      dispatch({ type: 'SET_MODE', mode: nextMode, ripple: nextRipple });
    },
    [mode, reduced]
  );

  const handleDialStep = useCallback(
    (delta: -1 | 1) => {
      triggerHaptic('light');
      if (mode === 'strength') {
        dispatch({ type: 'STEP_TEMPLATE', delta });
        return;
      }
      const nextVal = clampDistance(distanceGoals[mode] + delta * modeCfg.stepKm, modeCfg);
      dispatch({ type: 'SET_DISTANCE_GOAL', mode, value: nextVal });
    },
    [mode, modeCfg, distanceGoals]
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

  const suggestion = useMemo(
    () =>
      buildPreWorkoutSuggestion({ mode, modeCfg, workoutStreak, recentMuscles, activeTemplate }),
    [mode, modeCfg, workoutStreak, recentMuscles, activeTemplate]
  );

  const heroMetrics = computeHeroPreviewMetrics({
    mode,
    modeCfg,
    activeTemplate,
    restSec,
    bodyWeightKg,
    distanceGoals,
    cardioBaselines,
  });

  const handleLaunchPrimary = () => {
    triggerHaptic('medium');
    if (mode === 'strength') {
      commitRestTime(restSec);
      if (activeTemplate && onSelectTemplate) onSelectTemplate(activeTemplate.id);
      else onStartWorkout();
      return;
    }
    navigateCardio('/cardio/live');
  };

  return (
    <m.div
      ref={surfaceRef}
      className="fixed inset-0 z-overlay flex flex-col overflow-hidden min-h-screen min-h-[100dvh]"
      style={{ background: oledMode ? '#000000' : 'var(--fs-bg)' }}
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      role="main"
      aria-label="מסך פתיחה לפני אימון"
    >
      {ripple && !reduced && (
        <div
          key={ripple.key}
          data-atmo={ripple.tone}
          className="atmo-ripple-wave"
          style={{ '--ripple-x': ripple.x, '--ripple-y': ripple.y } as React.CSSProperties}
          onAnimationEnd={() => dispatch({ type: 'CLEAR_RIPPLE' })}
          aria-hidden="true"
        />
      )}

      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div
          className="w-full max-w-[480px] mx-auto px-4 pb-4 flex flex-col gap-3.5"
          style={{ paddingTop: 'max(14px, var(--safe-block-start))' }}
        >
          <header className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onCancel();
              }}
              aria-label="סגירה וחזרה למסך הבית"
              className="atmo-dial-btn focus-ring min-w-11 min-h-11"
            >
              <X size={18} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <h1
              className="font-bold text-[16.5px] m-0"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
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
              className="atmo-dial-btn focus-ring min-w-11 min-h-11"
            >
              <SlidersHorizontal size={17} strokeWidth={2} aria-hidden="true" />
            </button>
          </header>

          {hasCoachProgram && onStartCoachProgram && (
            <InsightBanner
              tone="nutrition"
              icon={BANNER_PLAY_ICON}
              title={
                isStartingCoachProgram
                  ? 'טוען אימון מהמאמן...'
                  : `מהמאמן · ${coachProgramTitle || 'תוכנית אימון'}`
              }
              subtitle="לחיצה להתחלת האימון שהמאמן הקצה להיום"
              onClick={onStartCoachProgram}
              ariaLabel={`התחלת האימון שהמאמן הקצה: ${coachProgramTitle || 'תוכנית אימון'}`}
              trailing={BANNER_CHEVRON_ICON}
            />
          )}

          {hasProgram && onStartProgram && (
            <InsightBanner
              tone="readiness"
              icon={BANNER_PLAY_ICON}
              title={isStartingProgram ? 'טוען אימון...' : programTitle || 'תוכנית 12 השבועות'}
              subtitle={programSubtitle || 'היום הבא בתוכנית המובנית'}
              onClick={onStartProgram}
              ariaLabel={`התחלת היום הנוכחי בתוכנית האימון: ${programTitle || 'תוכנית אימון'}`}
              trailing={BANNER_CHEVRON_ICON}
            />
          )}

          <PreWorkoutHeroCard
            mode={mode}
            modeCfg={modeCfg}
            activeTemplate={activeTemplate}
            lastWorkoutTimeLabel={lastWorkoutTimeLabel}
            restSec={restSec}
            dialDecreaseDisabled={
              mode === 'strength' ? templates.length <= 1 : heroMetrics.currentKm <= modeCfg.minKm
            }
            dialIncreaseDisabled={
              mode === 'strength' ? templates.length <= 1 : heroMetrics.currentKm >= modeCfg.maxKm
            }
            onDialStep={handleDialStep}
            {...heroMetrics}
          />

          <PreWorkoutModeGrid mode={mode} onSelectMode={handleSelectMode} />

          <InsightBanner
            tone="readiness"
            icon={BANNER_ACTIVITY_ICON}
            title={suggestion.title}
            subtitle={suggestion.subtitle}
          />

          <PreWorkoutOptionsCard
            mode={mode}
            templates={templates}
            selectedTemplateIdx={selectedTemplateIdx}
            activeTemplate={activeTemplate}
            restSec={restSec}
            onTemplateRowClick={() => {
              if (templates.length > 1) handleDialStep(1);
              else navigate('/templates');
            }}
            onCycleRestPreset={handleCycleRestPreset}
            onSelectTemplateIdx={(idx) => dispatch({ type: 'SET_TEMPLATE_IDX', idx })}
            onStartEmptyWorkout={() => {
              triggerHaptic('light');
              commitRestTime(restSec);
              onStartWorkout();
            }}
            onNavigateCardio={navigateCardio}
          />

          <PreWorkoutQuickTiles onNavigate={navigate} />
        </div>
      </div>

      <PreWorkoutCtaDock
        oledMode={oledMode}
        mode={mode}
        modeCfg={modeCfg}
        activeTemplate={activeTemplate}
        currentKm={heroMetrics.currentKm}
        onLaunch={handleLaunchPrimary}
      />
    </m.div>
  );
};

PreWorkoutScreen.displayName = 'PreWorkoutScreen';

export default PreWorkoutScreen;
