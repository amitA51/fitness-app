import { X } from 'lucide-react';
import { memo, useMemo } from 'react';
import { MuscleMap } from '../../components/fitness/MuscleMap';
import { type MuscleRegion, REGION_LABEL_HE } from '../../components/fitness/muscleMapData';
import { translateMuscle } from '../../constants/muscleNames';
import './exercisesPage.css';

const EMPTY_MUSCLES: ReadonlyArray<string> = [];

interface InteractiveBodyFilterCardProps {
  panelId: string;
  selectedMuscle: string;
  selectedBodyRegion: MuscleRegion | null;
  filteredCount: number;
  onSelectRegion: (region: MuscleRegion) => void;
  onClose: () => void;
}

export const InteractiveBodyFilterCard = memo(function InteractiveBodyFilterCard({
  panelId,
  selectedMuscle,
  selectedBodyRegion,
  filteredCount,
  onSelectRegion,
  onClose,
}: InteractiveBodyFilterCardProps) {
  const primaryMuscles = useMemo(
    () => (selectedMuscle !== 'all' ? [selectedMuscle] : EMPTY_MUSCLES),
    [selectedMuscle]
  );

  const coarseLabel = selectedMuscle !== 'all' ? translateMuscle(selectedMuscle) : null;
  const regionLabel = selectedBodyRegion ? REGION_LABEL_HE[selectedBodyRegion] : null;

  const subtitle = coarseLabel
    ? regionLabel && regionLabel !== coarseLabel
      ? `סינון פעיל: ${coarseLabel} · ${regionLabel}`
      : `סינון פעיל: ${coarseLabel}`
    : 'לחיצה על שריר במפה מסננת את הספרייה';

  return (
    <section
      id={panelId}
      aria-label="סינון תרגילים לפי מפת שרירים"
      dir="rtl"
      className="ex-bodymap-card flex flex-col gap-3 p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex flex-col gap-0.5">
          <h2 className="ex-bodymap-title m-0 text-sm font-bold">סינון לפי אזור בגוף</h2>
          <p className="ex-bodymap-subtitle m-0 text-xs">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            data-testid="bodymap-match-count"
            className="ex-bodymap-count inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
          >
            <span dir="ltr" className="kinetic-number font-bold">
              {filteredCount}
            </span>
            <span>{filteredCount === 1 ? 'תרגיל' : 'תרגילים'}</span>
          </span>

          <button
            type="button"
            onClick={onClose}
            aria-label="סגירת מפת שרירים"
            className="ex-bodymap-close inline-flex items-center justify-center focus-ring"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="ex-bodymap-stage py-3 px-2">
        <MuscleMap
          primary={primaryMuscles}
          selectedRegion={selectedBodyRegion}
          onSelectRegion={onSelectRegion}
          size="interactive"
        />
      </div>

      {coarseLabel && (
        <p className="ex-bodymap-hint m-0 text-center text-xs">
          לחיצה חוזרת על השריר המסומן מבטלת את הסינון
        </p>
      )}
    </section>
  );
});
