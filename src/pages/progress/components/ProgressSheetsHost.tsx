import { Suspense, lazy, memo } from 'react';
import { useMountWhileOpen } from '../../../hooks/useMountWhileOpen';
import type {
  BodyMeasurement,
  BodyWeightEntry,
  RecoveryLog,
} from '../../../services/bodyStatsService';

// Lazy-load the three add/edit sheets and gate them with useMountWhileOpen so
// closed sheets (including AddWeightModal's GlassDateReel -> liquid-glass engine)
// are never evaluated, bundled into initial Progress, or mounted until opened.
const AddWeightModal = lazy(() => import('../modals/AddWeightModal'));
const AddMeasurementModal = lazy(() => import('../modals/AddMeasurementModal'));
const AddRecoveryModal = lazy(() => import('../modals/AddRecoveryModal'));

interface ProgressSheetsHostProps {
  showAddWeight: boolean;
  editingWeight: BodyWeightEntry | null;
  suggestedWeight: number | null;
  onSaveWeight: (weight: number, notes: string, date?: string) => Promise<void>;
  onCloseAddWeight: () => void;
  showAddMeasurement: boolean;
  latestMeasurement: BodyMeasurement | null;
  onSaveMeasurement: (m: Omit<BodyMeasurement, 'id' | 'createdAt'>) => Promise<void>;
  onCloseAddMeasurement: () => void;
  showAddRecovery: boolean;
  onSaveRecovery: (r: Omit<RecoveryLog, 'id' | 'createdAt'>) => Promise<void>;
  onCloseAddRecovery: () => void;
}

export const ProgressSheetsHost = memo(function ProgressSheetsHost({
  showAddWeight,
  editingWeight,
  suggestedWeight,
  onSaveWeight,
  onCloseAddWeight,
  showAddMeasurement,
  latestMeasurement,
  onSaveMeasurement,
  onCloseAddMeasurement,
  showAddRecovery,
  onSaveRecovery,
  onCloseAddRecovery,
}: ProgressSheetsHostProps) {
  const weightModalMounted = useMountWhileOpen(showAddWeight);
  const measurementModalMounted = useMountWhileOpen(showAddMeasurement);
  const recoveryModalMounted = useMountWhileOpen(showAddRecovery);

  return (
    <>
      {weightModalMounted && (
        <Suspense fallback={null}>
          <AddWeightModal
            isOpen={showAddWeight}
            onSave={onSaveWeight}
            onClose={onCloseAddWeight}
            initialEntry={editingWeight}
            suggestedWeight={suggestedWeight}
          />
        </Suspense>
      )}
      {measurementModalMounted && (
        <Suspense fallback={null}>
          <AddMeasurementModal
            isOpen={showAddMeasurement}
            onSave={onSaveMeasurement}
            onClose={onCloseAddMeasurement}
            latest={latestMeasurement}
          />
        </Suspense>
      )}
      {recoveryModalMounted && (
        <Suspense fallback={null}>
          <AddRecoveryModal
            isOpen={showAddRecovery}
            onSave={onSaveRecovery}
            onClose={onCloseAddRecovery}
          />
        </Suspense>
      )}
    </>
  );
});
