import { AnimatePresence, m } from 'framer-motion';
import { Activity, CloudOff, Heart, LayoutGrid, User } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { FadeIn } from '../components/motion/FadeIn';
import { showToast } from '../components/ui/GlobalToast';
import PageHeader from '../components/ui/PageHeader';
import { useIsRTL } from '../hooks/useIsRTL';
import {
  addBodyMeasurement,
  addBodyWeight,
  addRecoveryLog,
  calculateBMI,
  getBMICategory,
  updateBodyWeight,
} from '../services/bodyStatsService';
import type { BodyMeasurement, BodyWeightEntry, RecoveryLog } from '../services/bodyStatsService';
import { todayStr } from '../utils/dateUtils';
import { triggerHapticEffect } from '../utils/haptics';
import { safeJsonParse } from '../utils/safeJson';
import { ProgressSkeleton } from './progress/components/ProgressSkeleton';
import { arrowKeyTargetIndex } from './progress/components/SegmentedControl';
import { AddMeasurementModal } from './progress/modals/AddMeasurementModal';
import { AddRecoveryModal } from './progress/modals/AddRecoveryModal';
import { AddWeightModal } from './progress/modals/AddWeightModal';
import { onlyCompleted } from './progress/progressMetrics';
import { BodyTab } from './progress/tabs/BodyTab';
import { OverviewTab } from './progress/tabs/OverviewTab';
import { RecoveryTab } from './progress/tabs/RecoveryTab';
import { WorkoutsTab } from './progress/tabs/WorkoutsTab';
import type { ProgressTab, WorkoutsSubTab } from './progress/types';
import { useProgressData } from './progress/useProgressData';

// Four grouped sections (was six). Strength folds into Workouts; Weight +
// Measurements merge into Body. Each tab now owns a secondary segmented control
// where it needs one, so no single tab is an undifferentiated long scroll.
const TABS: { key: ProgressTab; label: string; icon: React.ReactNode }[] = [
  { key: 'overview', label: 'סקירה', icon: <LayoutGrid size={15} aria-hidden="true" /> },
  { key: 'workouts', label: 'אימונים', icon: <Activity size={15} aria-hidden="true" /> },
  { key: 'body', label: 'גוף', icon: <User size={15} aria-hidden="true" /> },
  { key: 'recovery', label: 'התאוששות', icon: <Heart size={15} aria-hidden="true" /> },
];

const motionProps = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.2 },
};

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

export default function ProgressPage() {
  // A forward navigation (e.g. finishing a workout) can request a starting tab
  // via location state; fall back to the overview for a normal visit.
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isRTL = useIsRTL();
  const [activeTab, setActiveTabState] = useState<ProgressTab>(() => {
    const requested =
      (location.state as { tab?: string } | null)?.tab ?? searchParams.get('tab') ?? undefined;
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
    const requested = (location.state as { tab?: string } | null)?.tab;
    if (requested && TABS.some((t) => t.key === requested)) {
      setActiveTab(requested as ProgressTab);
    }
  }, [location.state, setActiveTab]);
  // Dashboard "כל ההיסטוריה" deep link: land on the workouts tab with the
  // history sub-tab preselected (WorkoutsTab owns the history|strength split).
  const locationState = location.state as { subTab?: string } | null;
  const initialSub = useMemo(
    () => (locationState?.subTab === 'history' ? ('history' as const) : undefined),
    [locationState?.subTab]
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
      <PageHeader title="התקדמות" eyebrow={<span dir="ltr">{todayLabel}</span>} size="large" />

      {/* `.page-shell` (components.css) is the house content container: 480px
          max-width + margin-inline auto + 20px padding-inline + the fixed-nav
          bottom clearance. The tab bar and the tab panels are ONE column, so
          they share a single shell — putting it on each would pay the bottom
          clearance twice, once in the middle of the page. It replaces the two
          `px-5` (identical 20px) and the hand-rolled `pb-[max(7rem,…)]` that
          used to sit on the wash. */}
      <div className="page-shell page-shell--wide">
        {/* Editorial Tab Bar — four primary sections */}
        <FadeIn className="pt-4 pb-2">
          <div
            className="flex gap-1 overflow-x-auto lg:gap-2"
            style={{
              borderBottom: '1px solid var(--fs-surface-2)',
              scrollbarWidth: 'none',
            }}
            role="tablist"
            aria-label="התקדמות"
          >
            {TABS.map((tab, idx) => (
              <button
                type="button"
                key={tab.key}
                role="tab"
                id={`progress-tab-${tab.key}`}
                aria-selected={activeTab === tab.key}
                aria-controls={`progress-panel-${tab.key}`}
                tabIndex={activeTab === tab.key ? 0 : -1}
                onClick={() => setActiveTab(tab.key)}
                className="flex-1 lg:flex-none lg:px-5 lg:text-sm active:scale-[0.97] motion-reduce:active:scale-100"
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '10px 14px',
                  minHeight: 44,
                  justifyContent: 'center',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  letterSpacing: '-0.01em',
                  fontWeight: activeTab === tab.key ? 600 : 500,
                  color: activeTab === tab.key ? 'var(--fs-ink)' : 'var(--fs-muted)',
                  background: 'none',
                  border: 'none',
                  borderBottom:
                    activeTab === tab.key ? '2px solid var(--fs-accent)' : '2px solid transparent',
                  cursor: 'pointer',
                  transition: 'color 0.15s, border-color 0.15s, transform 0.1s',
                  marginBottom: -1,
                  whiteSpace: 'nowrap',
                }}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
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
                border: '1px solid var(--fs-surface-2)',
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
            <AnimatePresence mode="wait">
              {activeTab === 'overview' && (
                <m.div
                  key="overview"
                  id="progress-panel-overview"
                  role="tabpanel"
                  aria-labelledby="progress-tab-overview"
                  {...motionProps}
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
                  {...motionProps}
                >
                  <WorkoutsTab
                    sessions={completedSessions}
                    prs={prs}
                    isLoading={isLoading}
                    initialSub={
                      (location.state?.subTab as WorkoutsSubTab | undefined) ?? initialSub
                    }
                    initialStrengthSelection={location.state?.exercise}
                  />
                </m.div>
              )}
              {activeTab === 'body' && (
                <m.div
                  key="body"
                  id="progress-panel-body"
                  role="tabpanel"
                  aria-labelledby="progress-tab-body"
                  {...motionProps}
                >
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
                </m.div>
              )}
              {activeTab === 'recovery' && (
                <m.div
                  key="recovery"
                  id="progress-panel-recovery"
                  role="tabpanel"
                  aria-labelledby="progress-tab-recovery"
                  {...motionProps}
                >
                  <RecoveryTab
                    todayRecovery={todayRecovery}
                    recoveryScore={recoveryScore}
                    weeklyRecovery={weeklyRecovery}
                    history={recoveryHistory}
                    trainingLoad={trainingLoad}
                    sessions={completedSessions}
                    onAdd={handleShowAddRecovery}
                  />
                </m.div>
              )}
            </AnimatePresence>
          )}
        </div>
      </div>

      {/* Add sheets — always mounted; <Sheet> owns open/close animation.
          Deliberately OUTSIDE the capped column: they are overlays, not page
          content, and must not inherit the 480px cap. */}
      <AddWeightModal
        isOpen={showAddWeight}
        onSave={handleSaveWeight}
        onClose={handleCloseAddWeight}
        initialEntry={editingWeight}
      />
      <AddMeasurementModal
        isOpen={showAddMeasurement}
        onSave={handleSaveMeasurement}
        onClose={handleCloseAddMeasurement}
        latest={latestMeasurement}
      />
      <AddRecoveryModal
        isOpen={showAddRecovery}
        onSave={handleSaveRecovery}
        onClose={handleCloseAddRecovery}
      />
    </div>
  );
}
