import { Suspense, lazy, memo } from 'react';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type { WorkoutTemplate } from '../../types';
import { StartWorkoutSheet } from './StartWorkoutSheet';

const SmartWorkoutBuilderSheet = lazy(() => import('../ai/SmartWorkoutBuilderSheet'));
const AddRecoveryModal = lazy(() => import('../../pages/progress/modals/AddRecoveryModal'));

export interface DashboardOverlaySheetsProps {
  isStartSheetOpen: boolean;
  onCloseStartSheet: () => void;
  lastUsedTemplate: WorkoutTemplate | null;
  onContinueLast: () => void;
  onPickTemplate: () => void;
  onEmptyWorkout: () => void;
  onCardio: () => void;
  onSmartBuilder: () => void;
  onAiCoach: () => void;
  smartBuilderMounted: boolean;
  isSmartBuilderOpen: boolean;
  onCloseSmartBuilder: () => void;
  onTemplateSaved: () => void;
  recoveryModalMounted: boolean;
  isRecoveryModalOpen: boolean;
  onSaveRecovery: (entry: Omit<RecoveryLog, 'id' | 'createdAt'>) => Promise<void>;
  onCloseRecoveryModal: () => void;
}

export const DashboardOverlaySheets = memo(function DashboardOverlaySheets({
  isStartSheetOpen,
  onCloseStartSheet,
  lastUsedTemplate,
  onContinueLast,
  onPickTemplate,
  onEmptyWorkout,
  onCardio,
  onSmartBuilder,
  onAiCoach,
  smartBuilderMounted,
  isSmartBuilderOpen,
  onCloseSmartBuilder,
  onTemplateSaved,
  recoveryModalMounted,
  isRecoveryModalOpen,
  onSaveRecovery,
  onCloseRecoveryModal,
}: DashboardOverlaySheetsProps) {
  return (
    <>
      <StartWorkoutSheet
        isOpen={isStartSheetOpen}
        onClose={onCloseStartSheet}
        lastUsedTemplate={lastUsedTemplate}
        onContinueLast={onContinueLast}
        onPickTemplate={onPickTemplate}
        onEmptyWorkout={onEmptyWorkout}
        onCardio={onCardio}
        onSmartBuilder={onSmartBuilder}
        onAiCoach={onAiCoach}
      />

      {smartBuilderMounted && (
        <Suspense fallback={null}>
          <SmartWorkoutBuilderSheet
            isOpen={isSmartBuilderOpen}
            onClose={onCloseSmartBuilder}
            onTemplateSaved={onTemplateSaved}
          />
        </Suspense>
      )}

      {recoveryModalMounted && (
        <Suspense fallback={null}>
          <AddRecoveryModal
            isOpen={isRecoveryModalOpen}
            onSave={onSaveRecovery}
            onClose={onCloseRecoveryModal}
          />
        </Suspense>
      )}
    </>
  );
});
