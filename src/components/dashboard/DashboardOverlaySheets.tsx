import { Suspense, lazy, memo } from 'react';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type { WorkoutTemplate } from '../../types';
import { QuickReadinessSheet } from './QuickReadinessSheet';
import { StartWorkoutSheet } from './StartWorkoutSheet';

const SmartWorkoutBuilderSheet = lazy(() => import('../ai/SmartWorkoutBuilderSheet'));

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
  recoveryModalOpenKey: number;
  todayRecoveryLog: RecoveryLog | null;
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
  recoveryModalOpenKey,
  todayRecoveryLog,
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
        <QuickReadinessSheet
          isOpen={isRecoveryModalOpen}
          openKey={recoveryModalOpenKey}
          initialLog={todayRecoveryLog}
          onSave={onSaveRecovery}
          onClose={onCloseRecoveryModal}
        />
      )}
    </>
  );
});
