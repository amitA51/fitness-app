// ============================================================================
// BodyTab — grouped "גוף" section (weight + measurements + photos).
// ============================================================================

import { Scale } from 'lucide-react';
import { memo, useState } from 'react';
import type {
  BodyMeasurement,
  BodyWeightEntry,
  WeightTrend,
} from '../../../services/bodyStatsService';
import { SectionCard } from '../components/SectionCard';
import { type SegmentOption, SegmentedControl } from '../components/SegmentedControl';
import '../progress.css';
import type { BodySubTab } from '../types';
import { BodyPhotoSection } from './BodyPhotoSection';
import { MeasurementsSection } from './MeasurementsSection';
import { WeightSection } from './WeightSection';

const SUB_TABS: readonly SegmentOption<BodySubTab>[] = [
  { key: 'weight', label: 'משקל' },
  { key: 'measurements', label: 'מידות' },
  { key: 'photos', label: 'תמונות' },
];

export const BodyTab = memo(function BodyTab({
  latestWeight,
  weightTrend,
  bmi,
  bmiCategory,
  weightEntries,
  latestMeasurement,
  measurements,
  onAddWeight,
  onEditWeight,
  onWeightChanged,
  onAddMeasurement,
}: {
  latestWeight: BodyWeightEntry | null;
  weightTrend: WeightTrend | null;
  bmi: number | null;
  bmiCategory: { label: string; color: string } | null;
  weightEntries: BodyWeightEntry[];
  latestMeasurement: BodyMeasurement | null;
  measurements: BodyMeasurement[];
  onAddWeight: () => void;
  onEditWeight?: (entry: BodyWeightEntry) => void;
  onWeightChanged?: () => void;
  onAddMeasurement: () => void;
}) {
  const [sub, setSub] = useState<BodySubTab>('weight');

  const hasNoBodyData =
    !latestWeight && weightEntries.length === 0 && !latestMeasurement && measurements.length === 0;

  if (hasNoBodyData && sub !== 'photos') {
    return (
      <div className="flex flex-col gap-4">
        <SegmentedControl
          options={SUB_TABS}
          value={sub}
          onChange={setSub}
          ariaLabel="תצוגת גוף"
          idPrefix="body-sub"
        />
        <SectionCard rail={false}>
          <div className="flex flex-col items-center py-10 text-center gap-3">
            <Scale size={32} className="text-[var(--fs-muted)]" aria-hidden="true" />
            <p className="text-sm text-[var(--fs-muted)] m-0">
              עדיין אין נתוני גוף. תיעוד המשקל הראשון יתחיל את המעקב.
            </p>
            <button
              type="button"
              onClick={onAddWeight}
              className="btn-primary focus-ring min-h-[48px] active:scale-[0.98] motion-reduce:active:scale-100"
            >
              הוסיפו משקל
            </button>
          </div>
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        options={SUB_TABS}
        value={sub}
        onChange={setSub}
        ariaLabel="תצוגת גוף"
        idPrefix="body-sub"
      />

      {sub === 'weight' && (
        <div id="body-sub-panel-weight" role="tabpanel" aria-labelledby="body-sub-tab-weight">
          <WeightSection
            latestWeight={latestWeight}
            weightTrend={weightTrend}
            bmi={bmi}
            bmiCategory={bmiCategory}
            weightEntries={weightEntries}
            onAdd={onAddWeight}
            onEditEntry={onEditWeight}
            onDataChanged={onWeightChanged}
          />
        </div>
      )}
      {sub === 'measurements' && (
        <div
          id="body-sub-panel-measurements"
          role="tabpanel"
          aria-labelledby="body-sub-tab-measurements"
        >
          <MeasurementsSection
            latestMeasurement={latestMeasurement}
            measurements={measurements}
            onAdd={onAddMeasurement}
          />
        </div>
      )}
      {sub === 'photos' && (
        <div id="body-sub-panel-photos" role="tabpanel" aria-labelledby="body-sub-tab-photos">
          <BodyPhotoSection />
        </div>
      )}
    </div>
  );
});

export default BodyTab;
