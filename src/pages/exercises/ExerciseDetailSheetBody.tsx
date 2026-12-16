import { Clock3, SlidersHorizontal } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { MuscleMap } from '../../components/fitness/MuscleMap';
import { ExerciseFormGuide } from '../../components/formCheck/ExerciseFormGuide';
import { splitInstructionSteps } from '../../components/workout/instructionSteps';
import {
  translateForce,
  translateLevel,
  translateMechanic,
} from '../../constants/exerciseClassification';
import { translateMuscle } from '../../constants/muscleNames';
import { readPersonalCalibration } from '../../services/formCheck/personalCalibration';
import { ExerciseCueNoteCard } from './ExerciseCueNoteCard';
import { ExerciseHistorySection } from './ExerciseHistorySection';
import { ExerciseProgressionChart } from './ExerciseProgressionChart';
import {
  type CatalogItem,
  type ExerciseHistorySummary,
  resolvePrimaryMusclesForMap,
} from './catalogIndex';
import './exercisesPage.css';

const EMPTY_MUSCLES: string[] = [];

/** Normalize spaced ASCII hyphen separators (" - ") into crisp typographic em-dashes (" — "). */
function normalizeDashCopy(text: string): string {
  return text.replace(/ - /g, ' — ');
}

interface ExerciseDetailSheetBodyProps {
  item: CatalogItem;
  history?: ExerciseHistorySummary | undefined;
  sessionsError: string | null;
  onRetrySessions: () => void;
}

export const ExerciseDetailSheetBody = memo(function ExerciseDetailSheetBody({
  item,
  history,
  sessionsError,
  onRetrySessions,
}: ExerciseDetailSheetBodyProps) {
  const [failedImages, setFailedImages] = useState<ReadonlySet<number>>(() => new Set());

  const visibleImages = useMemo(() => {
    const out: Array<{ src: string; idx: number }> = [];
    const limit = Math.min(item.images.length, 2);
    for (let idx = 0; idx < limit; idx++) {
      const src = item.images[idx];
      if (src && !failedImages.has(idx)) {
        out.push({ src, idx });
      }
    }
    return out;
  }, [item.images, failedImages]);

  const instructionSteps = useMemo(() => {
    const steps = splitInstructionSteps(item.raw.tutorialText);
    const rawSteps = steps.length > 0 ? steps : item.raw.notes ? [item.raw.notes] : [];
    return rawSteps.map(normalizeDashCopy);
  }, [item.raw.tutorialText, item.raw.notes]);

  const normalizedNotes = useMemo(
    () => (item.raw.notes ? normalizeDashCopy(item.raw.notes) : null),
    [item.raw.notes]
  );

  const primaryMapMuscles = useMemo(() => resolvePrimaryMusclesForMap(item.raw), [item.raw]);
  const secondaryMuscles = item.raw.secondaryMuscles ?? EMPTY_MUSCLES;

  const secondaryLabels = useMemo(() => {
    const seen = new Set<string>([item.primaryMuscleLabel]);
    const list: string[] = [];
    for (const muscle of item.raw.secondaryMuscles ?? EMPTY_MUSCLES) {
      const translated = translateMuscle(muscle);
      if (translated && translated !== 'אחר' && !seen.has(translated)) {
        seen.add(translated);
        list.push(translated);
      }
    }
    return list;
  }, [item.raw.secondaryMuscles, item.primaryMuscleLabel]);

  const mechanicLabel = translateMechanic(item.raw.mechanic);
  const forceLabel = translateForce(item.raw.force);
  const levelLabel = translateLevel(item.raw.level);
  const restSeconds = item.raw.defaultRestTime;
  const personalCalibration = useMemo(
    () => (item.formCheckKind !== null ? readPersonalCalibration(item.formCheckKind) : null),
    [item.formCheckKind]
  );
  const isCameraCalibrated = Boolean(personalCalibration && personalCalibration.samples >= 1);

  return (
    <div className="ex-detail-body flex flex-col gap-4" dir="rtl">
      {/* Subtitle & concise classification bar */}
      <div className="flex flex-col gap-2">
        {item.englishName && (
          <p className="ex-detail-en m-0 text-sm leading-snug">
            <bdi dir="ltr" lang="en">
              {item.englishName}
            </bdi>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="ex-chip-primary inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold">
            {item.primaryMuscleLabel}
          </span>
          {item.equipmentLabel && (
            <span className="ex-chip-primary inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold">
              {item.equipmentLabel}
            </span>
          )}
          {mechanicLabel && (
            <span className="ex-chip-outline inline-flex items-center rounded-full px-3 py-1 text-xs font-medium">
              {mechanicLabel}
            </span>
          )}
          {forceLabel && (
            <span className="ex-chip-outline inline-flex items-center rounded-full px-3 py-1 text-xs font-medium">
              {forceLabel}
            </span>
          )}
          {levelLabel && (
            <span className="ex-chip-outline inline-flex items-center rounded-full px-3 py-1 text-xs font-medium">
              {levelLabel}
            </span>
          )}
          {typeof restSeconds === 'number' && restSeconds > 0 && (
            <span className="ex-chip-outline inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium">
              <Clock3 size={12} aria-hidden="true" />
              <span>
                מנוחה{' '}
                <span dir="ltr" className="kinetic-number">
                  {restSeconds}
                </span>{' '}
                שנ׳
              </span>
            </span>
          )}
          {isCameraCalibrated && (
            <span className="ex-chip-camera inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold">
              <SlidersHorizontal size={12} strokeWidth={2.25} aria-hidden="true" />
              <span>מכויל אישית במצלמה</span>
            </span>
          )}
        </div>

        {normalizedNotes && (
          <p className="ex-detail-notes m-0 text-sm leading-relaxed">{normalizedNotes}</p>
        )}
      </div>

      {/* Visual How-To Guide: Live 60fps kinematic guide for camera-supported moves */}
      {item.formCheckKind !== null ? (
        <ExerciseFormGuide kind={item.formCheckKind} mode="full" surface="card" hideHeader />
      ) : (
        instructionSteps.length > 0 && (
          <section
            aria-label="הנחיות ביצוע"
            className="ex-detail-steps-card flex flex-col gap-3 p-4"
          >
            <h3 className="ex-detail-section-title m-0 text-sm font-bold">איך לבצע נכון</h3>
            <ol className="m-0 p-0 list-none flex flex-col gap-2.5">
              {instructionSteps.map((step, i) => (
                <li
                  key={step}
                  className="ex-detail-step-item flex items-start gap-2.5 text-sm leading-relaxed"
                >
                  <span
                    dir="ltr"
                    className="ex-detail-step-badge kinetic-number inline-flex items-center justify-center shrink-0 rounded-full text-xs font-bold mt-0.5"
                    aria-hidden="true"
                  >
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>
        )
      )}

      {/* Progressive-enhancement demonstration photos (when mapped and loaded) */}
      {visibleImages.length > 0 && (
        <section aria-label="תמונות הדגמה" className="flex flex-col gap-2.5">
          <h3 className="ex-detail-section-title--muted m-0 text-sm font-bold">תמונות הדגמה</h3>
          <div className="grid grid-cols-2 gap-2.5">
            {visibleImages.map(({ src, idx }) => (
              <div key={src} className="ex-detail-image-frame overflow-hidden">
                <img
                  src={src}
                  alt={
                    idx === 0 ? `${item.hebrewName}: תנוחת התחלה` : `${item.hebrewName}: תנוחת סיום`
                  }
                  loading="lazy"
                  onError={() => setFailedImages((prev) => new Set(prev).add(idx))}
                  className="ex-detail-image block w-full object-cover"
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Muscle Map section */}
      <section aria-label="שרירים בעבודה" className="ex-detail-muscle-card flex flex-col gap-3 p-4">
        <h3 className="ex-detail-section-title m-0 text-sm font-bold">שרירים בעבודה</h3>

        <MuscleMap primary={primaryMapMuscles} secondary={secondaryMuscles} />

        <div className="ex-detail-muscle-legend flex flex-col gap-1.5 pt-2">
          <div className="ex-detail-legend-row flex items-center gap-2 text-xs">
            <span
              aria-hidden="true"
              className="ex-detail-dot-primary inline-block rounded-full shrink-0"
            />
            <span className="ex-detail-legend-label">שריר עיקרי:</span>
            <span className="font-semibold">{item.primaryMuscleLabel}</span>
          </div>

          {secondaryLabels.length > 0 && (
            <div className="ex-detail-legend-row flex items-start gap-2 text-xs">
              <span
                aria-hidden="true"
                className="ex-detail-dot-secondary inline-block rounded-full shrink-0 mt-1"
              />
              <span className="ex-detail-legend-label">שרירים משניים:</span>
              <span className="font-medium">{secondaryLabels.join(', ')}</span>
            </div>
          )}
        </div>
      </section>

      {/* Personal Equipment & Form Cue Note (localStorage-backed) */}
      <ExerciseCueNoteCard exerciseKey={item.name} exerciseLabel={item.hebrewName} />

      {/* Personal History, KPI Strip & e1RM Progression Sparkline */}
      <ExerciseHistorySection
        history={history}
        sessionsError={sessionsError}
        onRetrySessions={onRetrySessions}
        progressionSlot={
          history ? (
            <ExerciseProgressionChart history={history} exerciseName={item.hebrewName} />
          ) : undefined
        }
      />
    </div>
  );
});
