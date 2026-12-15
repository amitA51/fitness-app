import React from 'react';
import InlineRestTimer from '../components/InlineRestTimer';
import WorkoutHeader from '../components/WorkoutHeader';

interface WorkoutHeaderSectionProps {
  startTimestamp: number;
  totalPausedTime: number;
  isPaused: boolean;
  onFinish: () => void;
  onDiscard: () => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
  /** Pause/resume the workout (freezes the duration + rest timers). */
  onTogglePause: () => void;
  isSaving: boolean;
  restTimerActive: boolean;
  restTimerEndTime: number | null;
  /** Configured rest duration (seconds) from reducer state for accurate ring progress. */
  restTimerTotalTime?: number;
  onSkipRest: () => void;
  onAddRestTime: (seconds: number) => void;
  /** Direct SET_REST_TIME dispatch for preset buttons. */
  onSetRestTime?: (seconds: number) => void;
  /** Manual rest-timer launcher when !restTimerActive. */
  onStartRestTimer?: () => void;
  /** Skip rest AND jump to entering the next set's weight. */
  onStartNextSet?: () => void;
  nextSetHint: string | undefined;
  /** Planned weight (kg) for the upcoming set — shown as a dir="ltr" chip. 0/undefined hides it. */
  nextSetWeight?: number;
  /** Planned reps for the upcoming set — shown as a dir="ltr" chip. 0/undefined hides it. */
  nextSetReps?: number;
  /** Next exercise name in an active superset/circuit. */
  supersetNextExerciseName?: string;
  /** Current RPE on the most recently completed set (for post-set quick rating). */
  lastCompletedSetRpe?: number | null;
  /** 1-tap post-set RPE/RIR quick-rate callback during rest. */
  onRateLastSet?: (rpe: number | null) => void;
  /** Mobile live session volume + working-sets telemetry strip. */
  showVolumePreview?: boolean;
  totalVolume?: number;
  completedWorkingSets?: number;
  totalWorkingSets?: number;
  currentExerciseVolume?: number;
}

const WorkoutHeaderSection: React.FC<WorkoutHeaderSectionProps> = ({
  startTimestamp,
  totalPausedTime,
  isPaused,
  onFinish,
  onDiscard,
  onOpenSettings,
  onOpenTutorial,
  onTogglePause,
  isSaving,
  restTimerActive,
  restTimerEndTime,
  restTimerTotalTime,
  onSkipRest,
  onAddRestTime,
  onSetRestTime,
  onStartRestTimer,
  onStartNextSet,
  nextSetHint,
  nextSetWeight,
  nextSetReps,
  supersetNextExerciseName,
  lastCompletedSetRpe,
  onRateLastSet,
  showVolumePreview,
  totalVolume,
  completedWorkingSets,
  totalWorkingSets,
  currentExerciseVolume,
}) => (
  <div className="flex-shrink-0">
    <WorkoutHeader
      startTimestamp={startTimestamp}
      totalPausedTime={totalPausedTime}
      isPaused={isPaused}
      onFinish={onFinish}
      onDiscard={onDiscard}
      onOpenSettings={onOpenSettings}
      onOpenTutorial={onOpenTutorial}
      onTogglePause={onTogglePause}
      isSaving={isSaving}
      restTimerActive={restTimerActive}
      onStartRestTimer={onStartRestTimer}
      showVolumePreview={showVolumePreview}
      totalVolume={totalVolume}
      completedWorkingSets={completedWorkingSets}
      totalWorkingSets={totalWorkingSets}
      currentExerciseVolume={currentExerciseVolume}
    />

    {/* Inline Rest Timer */}
    {restTimerActive && (
      <InlineRestTimer
        active={restTimerActive}
        endTime={restTimerEndTime}
        totalTime={restTimerTotalTime}
        onSkip={onSkipRest}
        onAddTime={onAddRestTime}
        onSetRestTime={onSetRestTime}
        onStartNextSet={onStartNextSet}
        nextSetHint={nextSetHint}
        nextSetWeight={nextSetWeight}
        nextSetReps={nextSetReps}
        supersetNextExerciseName={supersetNextExerciseName}
        lastCompletedSetRpe={lastCompletedSetRpe}
        onRateLastSet={onRateLastSet}
        isPaused={isPaused}
        totalVolume={totalVolume}
        completedWorkingSets={completedWorkingSets}
        totalWorkingSets={totalWorkingSets}
      />
    )}
  </div>
);

export default React.memo(WorkoutHeaderSection);
