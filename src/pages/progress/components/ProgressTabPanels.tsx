import { AnimatePresence, m } from 'framer-motion';
import { Suspense, lazy, memo } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type {
  BodyMeasurement,
  BodyWeightEntry,
  RecoveryLog,
  WeightTrend,
} from '../../../services/bodyStatsService';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';
import type { PersonalRecord, WorkoutSession } from '../../../types';
import { OverviewTab } from '../tabs/OverviewTab';
import type { ProgressTab, WorkoutsSubTab } from '../types';
import { ProgressSkeleton } from './ProgressSkeleton';

// Keep the default OverviewTab eager for instant first paint; lazy-load secondary
// tabs so Workouts (calendar + virtualized history + strength), Body (photos),
// and Recovery stay out of the initial Progress bundle until selected.
const WorkoutsTab = lazy(() =>
  import('../tabs/WorkoutsTab').then((mod) => ({ default: mod.WorkoutsTab }))
);
const BodyTab = lazy(() => import('../tabs/BodyTab').then((mod) => ({ default: mod.BodyTab })));
const RecoveryTab = lazy(() =>
  import('../tabs/RecoveryTab').then((mod) => ({ default: mod.RecoveryTab }))
);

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

interface ProgressTabPanelsProps {
  activeTab: ProgressTab;
  completedSessions: WorkoutSession[];
  prs: PersonalRecord[];
  isLoading: boolean;
  initialWorkoutsSub?: WorkoutsSubTab | undefined;
  initialStrengthSelection?: string | undefined;
  latestWeight: BodyWeightEntry | null;
  weightTrend: WeightTrend | null;
  bmi: number | null;
  bmiCategory: { label: string; color: string } | null;
  weightEntries: BodyWeightEntry[];
  latestMeasurement: BodyMeasurement | null;
  measurements: BodyMeasurement[];
  todayRecovery: RecoveryLog | null;
  recoveryScore: ReturnType<
    typeof import('../../../services/bodyStatsService').getLegacyRecoveryScore
  > | null;
  weeklyRecovery: import('../types').WeeklyRecoveryAverage;
  recoveryHistory: RecoveryLog[];
  trainingLoad: TrainingLoadResult;
  onAddWeight: () => void;
  onEditWeight: (entry: BodyWeightEntry) => void;
  onWeightChanged: () => void;
  onAddMeasurement: () => void;
  onAddRecovery: () => void;
}

export const ProgressTabPanels = memo(function ProgressTabPanels({
  activeTab,
  completedSessions,
  prs,
  isLoading,
  initialWorkoutsSub,
  initialStrengthSelection,
  latestWeight,
  weightTrend,
  bmi,
  bmiCategory,
  weightEntries,
  latestMeasurement,
  measurements,
  todayRecovery,
  recoveryScore,
  weeklyRecovery,
  recoveryHistory,
  trainingLoad,
  onAddWeight,
  onEditWeight,
  onWeightChanged,
  onAddMeasurement,
  onAddRecovery,
}: ProgressTabPanelsProps) {
  const reducedMotion = useReducedMotion();
  const tabMotionProps = reducedMotion ? REDUCED_MOTION_PROPS : MOTION_PROPS;

  return (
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
              initialSub={initialWorkoutsSub}
              initialStrengthSelection={initialStrengthSelection}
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
              onAddWeight={onAddWeight}
              onEditWeight={onEditWeight}
              onWeightChanged={onWeightChanged}
              onAddMeasurement={onAddMeasurement}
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
              onAdd={onAddRecovery}
            />
          </Suspense>
        </m.div>
      )}
    </AnimatePresence>
  );
});
