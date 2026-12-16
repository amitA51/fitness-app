import React from 'react';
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
  /** Manual rest-timer launcher when !restTimerActive. */
  onStartRestTimer?: () => void;
  /** Mobile live session volume + working-sets telemetry strip. */
  showVolumePreview?: boolean;
  totalVolume?: number;
  completedWorkingSets?: number;
  totalWorkingSets?: number;
  currentExerciseVolume?: number;
  /** Optional inline rest timer slot rendered beneath the header on mobile viewports. */
  restTimerSlot?: React.ReactNode;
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
  onStartRestTimer,
  showVolumePreview,
  totalVolume,
  completedWorkingSets,
  totalWorkingSets,
  currentExerciseVolume,
  restTimerSlot,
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
    {restTimerSlot}
  </div>
);

export default React.memo(WorkoutHeaderSection);
