import { Suspense, lazy, memo } from 'react';
import { useMountWhileOpen } from '../../hooks/useMountWhileOpen';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type { WorkoutTemplate } from '../../types';

const SmartWorkoutBuilderSheet = lazy(() => import('../ai/SmartWorkoutBuilderSheet'));
const StartWorkoutSheet = lazy(() =>
  import('./StartWorkoutSheet').then((m) => ({ default: m.StartWorkoutSheet }))
);
const QuickReadinessSheet = lazy(() =>
  import('./QuickReadinessSheet').then((m) => ({ default: m.QuickReadinessSheet }))
);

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
  const startSheetMounted = useMountWhileOpen(isStartSheetOpen);

  return (
    <>
      {startSheetMounted && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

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
          <QuickReadinessSheet
            isOpen={isRecoveryModalOpen}
            openKey={recoveryModalOpenKey}
            initialLog={todayRecoveryLog}
            onSave={onSaveRecovery}
            onClose={onCloseRecoveryModal}
          />
        </Suspense>
      )}
    </>
  );
});
