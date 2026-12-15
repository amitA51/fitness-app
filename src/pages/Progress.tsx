import { AnimatePresence, m } from 'framer-motion';
import { Activity, CloudOff, Heart, LayoutGrid, User } from 'lucide-react';
import type React from 'react';
import { Suspense, createContext, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { FadeIn } from '../components/motion/FadeIn';
import { showToast } from '../components/ui/GlobalToast';
import PageHeader from '../components/ui/PageHeader';
import { useIsRTL } from '../hooks/useIsRTL';
import { useMountWhileOpen } from '../hooks/useMountWhileOpen';
import { useReducedMotion } from '../hooks/useReducedMotion';
import {
  addBodyMeasurement,
  addBodyWeight,
  addRecoveryLog,
  calculateBMI,
  getBMICategory,
  updateBodyWeight,
} from '../services/bodyStatsService';
import type { BodyMeasurement, BodyWeightEntry, RecoveryLog } from '../services/bodyStatsService';
import {
  type PlateauDetectionResult,
  detectPlateausAndDeload,
} from '../services/intelligence/plateauDetector';
import type { TrainingLoadResult } from '../services/trainingLoadService';
import type { WorkoutSession } from '../types';
import { todayStr } from '../utils/dateUtils';
import { triggerHapticEffect } from '../utils/haptics';
import { safeJsonParse } from '../utils/safeJson';
import { ProgressSkeleton } from './progress/components/ProgressSkeleton';
import { onlyCompleted } from './progress/progressMetrics';
import { OverviewTab } from './progress/tabs/OverviewTab';
import type { ProgressTab, WorkoutsSubTab } from './progress/types';
import { useProgressData } from './progress/useProgressData';

// Lazy-load the WebGL2 glass lens only when motion is enabled so visitors with
// reduced motion (and the initial Progress chunk) never download engine.ts.
const LazyGlassLens = lazy(() => import('../components/liquid-glass/glass-lens'));

// Keep the default OverviewTab eager for instant first paint; lazy-load secondary
// tabs so Workouts (calendar + virtualized history + strength), Body (photos),
// and Recovery stay out of the initial Progress bundle until selected.
const WorkoutsTab = lazy(() =>
  import('./progress/tabs/WorkoutsTab').then((mod) => ({ default: mod.WorkoutsTab }))
);
const BodyTab = lazy(() =>
  import('./progress/tabs/BodyTab').then((mod) => ({ default: mod.BodyTab }))
);
const RecoveryTab = lazy(() =>
  import('./progress/tabs/RecoveryTab').then((mod) => ({ default: mod.RecoveryTab }))
);

// Lazy-load the three add/edit sheets and gate them with useMountWhileOpen so
// closed sheets (including AddWeightModal's GlassDateReel -> liquid-glass engine)
// are never evaluated, bundled into initial Progress, or mounted until opened.
const AddWeightModal = lazy(() => import('./progress/modals/AddWeightModal'));
const AddMeasurementModal = lazy(() => import('./progress/modals/AddMeasurementModal'));
const AddRecoveryModal = lazy(() => import('./progress/modals/AddRecoveryModal'));

/**
 * Shared precomputed training-load and plateau analysis provided by ProgressPage
 * so deep drill-down views (e.g. ExerciseDetail) read cached results in O(1)
 * instead of rescanning up to 400 sessions on every exercise tap.
 */
export interface ProgressAnalysisContextValue {
  sessions: WorkoutSession[];
  trainingLoad: TrainingLoadResult;
  plateauReport: PlateauDetectionResult;
}

export const ProgressAnalysisContext = createContext<ProgressAnalysisContextValue | null>(null);

// Four grouped sections (was six). Strength folds into Workouts; Weight +
// Measurements merge into Body. Each tab now owns a secondary segmented control
// where it needs one, so no single tab is an undifferentiated long scroll.
const TABS: { key: ProgressTab; label: string; icon: React.ReactNode }[] = [
  { key: 'overview', label: 'סקירה', icon: <LayoutGrid size={14} aria-hidden="true" /> },
  { key: 'workouts', label: 'אימונים', icon: <Activity size={14} aria-hidden="true" /> },
  { key: 'body', label: 'גוף', icon: <User size={14} aria-hidden="true" /> },
  { key: 'recovery', label: 'התאוששות', icon: <Heart size={14} aria-hidden="true" /> },
];

const MOTION_PROPS = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.2 },
};

const REDUCED_MOTION_PROPS = {
  initial: { opacity: 1, y: 0 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 1, y: 0 },
  transition: { duration: 0 },
};

/**
 * Pure RTL-aware roving-tabindex stepper (inlined instead of importing from
 * SegmentedControl, which statically imports GlassLens -> liquid-glass/engine).
 */
function arrowKeyTargetIndex(
  key: string,
  isRTL: boolean,
  currentIndex: number,
  count: number
): number | null {
  if (key !== 'ArrowRight' && key !== 'ArrowLeft') return null;
  if (count <= 0) return null;
  const forward = isRTL ? key === 'ArrowLeft' : key === 'ArrowRight';
  return (currentIndex + (forward ? 1 : -1) + count) % count;
}

function readUserHeightCm(): number | null {
  try {
    const raw = localStorage.getItem('user_profile');
    if (!raw) return null;
    const parsed = safeJsonParse<{ height?: number | string }>(raw);
    const height = typeof parsed?.height === 'string' ? Number(parsed.height) : parsed?.height;
    if (typeof height !== 'number' || !Number.isFinite(height)) return null;
    return height >= 100 && height <= 250 ? height : null;
  } catch {
    return null;
  }
}

/**
 * Viewport gate for the refractive WebGL GlassLens (>= 640px). On narrow phones
 * (< 640px) the 4-tab Hebrew bar renders a crisp solid elevated pill instead so
 * refraction never clips or overlaps adjacent tab labels.
 */
function useWideViewport(minWidthPx = 640): boolean {
  const [isWide, setIsWide] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia(`(min-width: ${minWidthPx}px)`).matches;
    }
    return window.innerWidth >= minWidthPx;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia(`(min-width: ${minWidthPx}px)`);
    const sync = () => setIsWide(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, [minWidthPx]);

  return isWide;
}

export default function ProgressPage() {
  // A forward navigation (e.g. finishing a workout) can request a starting tab
  // via location state; fall back to the overview for a normal visit.
  const { state: routeState } = useLocation();
  const navState = routeState as { tab?: string; subTab?: string; exercise?: string } | null;
  const [searchParams, setSearchParams] = useSearchParams();
  const isRTL = useIsRTL();
  const reducedMotion = useReducedMotion();
  const isWideViewport = useWideViewport(640);
  const useGlassLens = !reducedMotion && isWideViewport;
  const [activeTab, setActiveTabState] = useState<ProgressTab>(() => {
    const requested = navState?.tab ?? searchParams.get('tab') ?? undefined;
    return TABS.some((t) => t.key === requested) ? (requested as ProgressTab) : 'overview';
  });

  const setActiveTab = useCallback(
    (next: ProgressTab) => {
      setActiveTabState(next);
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (next === 'overview') updated.delete('tab');
          else updated.set('tab', next);
          return updated;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  // Roving-tabindex arrow stepping, delegated to the shared SegmentedControl
  // helper so this tablist moves by VISUAL direction like every other one in the
  // app: in Hebrew ArrowLeft advances and ArrowRight goes back. This used to be a
  // hand-rolled ArrowRight = +1 / ArrowLeft = -1 pair, which is inverted in RTL.
  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent, idx: number) => {
      const targetIdx = arrowKeyTargetIndex(e.key, isRTL, idx, TABS.length);
      if (targetIdx === null) return;
      e.preventDefault();
      const next = TABS[targetIdx];
      if (!next) return;
      setActiveTab(next.key);
      document.getElementById(`progress-tab-${next.key}`)?.focus();
    },
    [isRTL, setActiveTab]
  );
  // Same-page deep links (the big-three widget lives ON this page) arrive as a
  // new location.state while already mounted — the useState initializer above
  // never re-runs for those, so react to state changes here too.
  useEffect(() => {
    const requested = navState?.tab;
    if (requested && TABS.some((t) => t.key === requested)) {
      setActiveTab(requested as ProgressTab);
    }
  }, [navState?.tab, setActiveTab]);
  // Dashboard "כל ההיסטוריה" deep link: land on the workouts tab with the
  // history sub-tab preselected (WorkoutsTab owns the history|strength split).
  const initialSub = useMemo(
    () => (navState?.subTab === 'history' ? ('history' as const) : undefined),
    [navState?.subTab]
  );
  const {
    sessions,
    prs,
    weightEntries,
    latestWeight,
    weightTrend,
    measurements,
    latestMeasurement,
    todayRecovery,
    recoveryScore,
    recoveryHistory,
    weeklyRecovery,
    trainingLoad,
    isLoading,
    loadError,
    reload,
  } = useProgressData();
  const [isRetrying, setIsRetrying] = useState(false);

  const handleRetry = useCallback(async () => {
    setIsRetrying(true);
    try {
      await reload();
    } finally {
      setIsRetrying(false);
    }
  }, [reload]);

  const [showAddWeight, setShowAddWeight] = useState(false);
  const [editingWeight, setEditingWeight] = useState<BodyWeightEntry | null>(null);
  const [showAddMeasurement, setShowAddMeasurement] = useState(false);
  const [showAddRecovery, setShowAddRecovery] = useState(false);

  const weightModalMounted = useMountWhileOpen(showAddWeight);
  const measurementModalMounted = useMountWhileOpen(showAddMeasurement);
  const recoveryModalMounted = useMountWhileOpen(showAddRecovery);
  // Height is OPTIONAL in onboarding (useOnboardingWizard.ts:75-77 — the wizard
  // stores '' when skipped), so it is genuinely unknown for many users. There is
  // NO default: BMI and its category are a health claim, and a claim derived from
  // an assumed height is worse than no claim — a wrong height flips the category
  // label, not just a digit. null here means "do not show BMI at all".
  // The accepted band matches the app's own profile validation (100-250 cm).
  const [userHeight, setUserHeight] = useState<number | null>(readUserHeightCm);

  useEffect(() => {
    const syncHeight = () => setUserHeight(readUserHeightCm());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'user_profile') syncHeight();
    };
    window.addEventListener('settings-updated', syncHeight);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('settings-updated', syncHeight);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Single status filter feeding every session-derived metric across the tabs.
  const completedSessions = useMemo(() => onlyCompleted(sessions), [sessions]);

  // Precompute plateau/deload diagnostics once per data snapshot and share
  // alongside trainingLoad so tapping any exercise in ExerciseDetail is instant.
  const plateauReport = useMemo(
    () => detectPlateausAndDeload(completedSessions, trainingLoad),
    [completedSessions, trainingLoad]
  );

  const progressAnalysis = useMemo<ProgressAnalysisContextValue>(
    () => ({ sessions: completedSessions, trainingLoad, plateauReport }),
    [completedSessions, trainingLoad, plateauReport]
  );

  const tabMotionProps = reducedMotion ? REDUCED_MOTION_PROPS : MOTION_PROPS;

  const bmi = useMemo(
    () => (latestWeight && userHeight ? calculateBMI(latestWeight.weight, userHeight) : null),
    [latestWeight, userHeight]
  );
  const bmiCategory = useMemo(() => (bmi ? getBMICategory(bmi) : null), [bmi]);

  const handleShowAddWeight = useCallback(() => {
    setEditingWeight(null);
    setShowAddWeight(true);
  }, []);
  const handleEditWeight = useCallback((entry: BodyWeightEntry) => {
    setEditingWeight(entry);
    setShowAddWeight(true);
  }, []);
  const handleShowAddMeasurement = useCallback(() => setShowAddMeasurement(true), []);
  const handleShowAddRecovery = useCallback(() => setShowAddRecovery(true), []);
  const handleCloseAddWeight = useCallback(() => {
    setShowAddWeight(false);
    setEditingWeight(null);
  }, []);
  const handleCloseAddMeasurement = useCallback(() => setShowAddMeasurement(false), []);
  const handleCloseAddRecovery = useCallback(() => setShowAddRecovery(false), []);

  const handleSaveWeight = useCallback(
    async (weight: number, notes: string, date?: string) => {
      const targetDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayStr();
      if (editingWeight) {
        await updateBodyWeight({ ...editingWeight, date: targetDate, weight, notes });
      } else {
        await addBodyWeight({ date: targetDate, weight, notes });
      }
      triggerHapticEffect('success');
      setShowAddWeight(false);
      setEditingWeight(null);
      void reload();
    },
    [editingWeight, reload]
  );
  const handleSaveMeasurement = useCallback(
    async (m: Omit<BodyMeasurement, 'id' | 'createdAt'>) => {
      // Catch here (not in the modal): a thrown save previously surfaced as an
      // unhandled rejection with a stuck-open sheet and zero user feedback.
      try {
        await addBodyMeasurement(m);
        triggerHapticEffect('success');
        setShowAddMeasurement(false);
        reload();
      } catch {
        showToast('שמירת ההיקפים נכשלה. נסו שוב.', { variant: 'error' });
      }
    },
    [reload]
  );
  const handleSaveRecovery = useCallback(
    async (r: Omit<RecoveryLog, 'id' | 'createdAt'>) => {
      try {
        await addRecoveryLog(r);
        triggerHapticEffect('success');
        setShowAddRecovery(false);
        reload();
      } catch {
        showToast('שמירת דיווח ההתאוששות נכשלה. נסו שוב.', { variant: 'error' });
      }
    },
    [reload]
  );

  const todayLabel = useMemo(
    () =>
      new Date().toLocaleDateString('he-IL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
    []
  );

  return (
    // The wash stays FULL-BLEED: capping the element that paints the
    // background/ambient mesh would shrink it to a 480px strip down the middle
    // of a wide screen. The cap belongs on the content column below.
    <div
      className="ambient-mesh ambient-mesh-soft"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
    >
      {/* Header — shared PageHeader SSOT (flattens the old bespoke masthead to the
          standard 26px title + 2px accent divider for cross-tab consistency). The
          date kicker becomes the eyebrow; its numbers render dir="ltr". */}
      <PageHeader title="התקדמות" eyebrow={<span dir="rtl">{todayLabel}</span>} size="large" />

      {/* `.page-shell` (components.css) is the house content container: 480px
          max-width + margin-inline auto + 20px padding-inline + the fixed-nav
          bottom clearance. The tab bar and the tab panels are ONE column, so
          they share a single shell — putting it on each would pay the bottom
          clearance twice, once in the middle of the page. It replaces the two
          `px-5` (identical 20px) and the hand-rolled `pb-[max(7rem,…)]` that
          used to sit on the wash. */}
      <div className="page-shell page-shell--wide">
        {/* Tab Bar — crisp elevated pill on < 640px mobile; WebGL2 GlassLens on sm+ */}
        <FadeIn className="pt-4 pb-2">
          <div
            data-glass-host={useGlassLens ? '' : undefined}
            className="liquid-glass-rail relative isolate flex w-full sm:inline-flex sm:w-auto items-center gap-0.5 sm:gap-1 p-1 rounded-full"
            role="tablist"
            aria-label="התקדמות"
          >
            {useGlassLens && (
              <Suspense fallback={null}>
                <LazyGlassLens value={activeTab} />
              </Suspense>
            )}
            {TABS.map((tab, idx) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  type="button"
                  key={tab.key}
                  role="tab"
                  id={`progress-tab-${tab.key}`}
                  aria-selected={isActive}
                  aria-controls={`progress-panel-${tab.key}`}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => {
                    if (!isActive) triggerHapticEffect('selection', 'light');
                    setActiveTab(tab.key);
                  }}
                  className="relative flex-auto sm:flex-none px-2 sm:px-4 lg:px-5 py-2.5 text-[12.5px] sm:text-[13.5px] lg:text-sm whitespace-nowrap rounded-full focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    minHeight: 44,
                    justifyContent: 'center',
                    fontFamily: 'var(--font-body)',
                    letterSpacing: '-0.01em',
                    fontWeight: isActive ? 700 : 500,
                    color: isActive ? 'var(--fs-ink)' : 'var(--fs-muted)',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'color 150ms ease, transform 100ms ease',
                  }}
                >
                  {isActive &&
                    (useGlassLens ? (
                      <span
                        data-glass-highlight
                        aria-hidden="true"
                        className="liquid-glass-active-pill absolute inset-0 rounded-full"
                      />
                    ) : (
                      <m.span
                        layoutId={reducedMotion ? undefined : 'progress-tab-active-pill'}
                        transition={
                          reducedMotion
                            ? { duration: 0 }
                            : { type: 'spring', stiffness: 460, damping: 36 }
                        }
                        aria-hidden="true"
                        className="liquid-glass-active-pill absolute inset-0 rounded-full"
                        style={{ boxShadow: 'var(--shadow-card)' }}
                      />
                    ))}
                  <span className="relative z-20 inline-flex items-center gap-1 sm:gap-1.5">
                    {tab.icon}
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </FadeIn>

        {/* Tab Content — exactly ONE logical section visible at a time */}
        <div>
          {isLoading ? (
            <ProgressSkeleton />
          ) : loadError ? (
            // Explicit load-failure state. Without it, users WITH data saw the
            // "complete your first workout" empty state after a failed load.
            <div
              style={{
                background: 'var(--fs-surface)',
                borderRadius: 'var(--radius-card)',
                border: '1px solid var(--color-border)',
                padding: 16,
                marginTop: 16,
              }}
            >
              <div className="flex flex-col items-center py-10 text-center gap-3">
                <CloudOff size={32} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                <p style={{ fontSize: 14, color: 'var(--fs-muted)', margin: 0 }}>
                  טעינת נתוני ההתקדמות נכשלה
                </p>
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={isRetrying}
                  className="btn-primary"
                  style={{ minHeight: 44, opacity: isRetrying ? 0.6 : 1 }}
                >
                  {isRetrying ? 'טוען…' : 'נסו שוב'}
                </button>
              </div>
            </div>
          ) : (
            <ProgressAnalysisContext.Provider value={progressAnalysis}>
              <AnimatePresence mode="wait">
                {activeTab === 'overview' && (
                  <m.div
                    key="overview"
                    id="progress-panel-overview"
                    role="tabpanel"
                    aria-labelledby="progress-tab-overview"
                    {...tabMotionProps}
                  >
                    <OverviewTab
                      sessions={completedSessions}
                      prs={prs}
                      recoveryHistory={recoveryHistory}
                      trainingLoad={trainingLoad}
                    />
                  </m.div>
                )}
                {activeTab === 'workouts' && (
                  <m.div
                    key="workouts"
                    id="progress-panel-workouts"
                    role="tabpanel"
                    aria-labelledby="progress-tab-workouts"
                    {...tabMotionProps}
                  >
                    <Suspense fallback={<ProgressSkeleton />}>
                      <WorkoutsTab
                        sessions={completedSessions}
                        prs={prs}
                        isLoading={isLoading}
                        initialSub={(navState?.subTab as WorkoutsSubTab | undefined) ?? initialSub}
                        initialStrengthSelection={navState?.exercise}
                      />
                    </Suspense>
                  </m.div>
                )}
                {activeTab === 'body' && (
                  <m.div
                    key="body"
                    id="progress-panel-body"
                    role="tabpanel"
                    aria-labelledby="progress-tab-body"
                    {...tabMotionProps}
                  >
                    <Suspense fallback={<ProgressSkeleton />}>
                      <BodyTab
                        latestWeight={latestWeight}
                        weightTrend={weightTrend}
                        bmi={bmi}
                        bmiCategory={bmiCategory}
                        weightEntries={weightEntries}
                        latestMeasurement={latestMeasurement}
                        measurements={measurements}
                        onAddWeight={handleShowAddWeight}
                        onEditWeight={handleEditWeight}
                        onWeightChanged={reload}
                        onAddMeasurement={handleShowAddMeasurement}
                      />
                    </Suspense>
                  </m.div>
                )}
                {activeTab === 'recovery' && (
                  <m.div
                    key="recovery"
                    id="progress-panel-recovery"
                    role="tabpanel"
                    aria-labelledby="progress-tab-recovery"
                    {...tabMotionProps}
                  >
                    <Suspense fallback={<ProgressSkeleton />}>
                      <RecoveryTab
                        todayRecovery={todayRecovery}
                        recoveryScore={recoveryScore}
                        weeklyRecovery={weeklyRecovery}
                        history={recoveryHistory}
                        trainingLoad={trainingLoad}
                        sessions={completedSessions}
                        onAdd={handleShowAddRecovery}
                      />
                    </Suspense>
                  </m.div>
                )}
              </AnimatePresence>
            </ProgressAnalysisContext.Provider>
          )}
        </div>
      </div>

      {/* Add sheets — gated by useMountWhileOpen + React.lazy so closed sheets
          never evaluate or pull into the initial Progress chunk, while still
          staying mounted long enough for Sheet's exit animation to finish.
          Deliberately OUTSIDE the capped column: they are overlays, not page
          content, and must not inherit the 480px cap. */}
      {weightModalMounted && (
        <Suspense fallback={null}>
          <AddWeightModal
            isOpen={showAddWeight}
            onSave={handleSaveWeight}
            onClose={handleCloseAddWeight}
            initialEntry={editingWeight}
            suggestedWeight={latestWeight?.weight ?? null}
          />
        </Suspense>
      )}
      {measurementModalMounted && (
        <Suspense fallback={null}>
          <AddMeasurementModal
            isOpen={showAddMeasurement}
            onSave={handleSaveMeasurement}
            onClose={handleCloseAddMeasurement}
            latest={latestMeasurement}
          />
        </Suspense>
      )}
      {recoveryModalMounted && (
        <Suspense fallback={null}>
          <AddRecoveryModal
            isOpen={showAddRecovery}
            onSave={handleSaveRecovery}
            onClose={handleCloseAddRecovery}
          />
        </Suspense>
      )}
    </div>
  );
}
