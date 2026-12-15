// TutorialGuideTab — execution cues, demo frames, muscle map, classification, and step carousel.

import { m } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import { translateEquipment } from '../../../constants/equipmentNames';
import {
  translateForce,
  translateLevel,
  translateMechanic,
} from '../../../constants/exerciseClassification';
import { getExerciseImages } from '../../../data/exerciseImages';
import { MuscleMap } from '../../fitness/MuscleMap';
import { TutorialSectionTitle } from './TutorialSectionTitle';
import {
  TUTORIAL_ACCENT_CARD_STYLE,
  TUTORIAL_CARD_STYLE,
  type TutorialStep,
} from './tutorialTypes';

export interface TutorialGuideTabProps {
  exerciseName: string;
  hebrewName: string;
  customNotes?: string;
  primaryMuscle?: string;
  secondaryMuscles?: string[];
  equipment?: string;
  mechanic?: string;
  force?: string;
  level?: string;
  steps: readonly TutorialStep[];
  activeStep: number;
  failedImgs: ReadonlySet<number>;
  onImageError: (index: number) => void;
  onStepChange: (nextStep: number) => void;
}

export function TutorialGuideTab({
  exerciseName,
  hebrewName,
  customNotes,
  primaryMuscle,
  secondaryMuscles,
  equipment,
  mechanic,
  force,
  level,
  steps,
  activeStep,
  failedImgs,
  onImageError,
  onStepChange,
}: TutorialGuideTabProps) {
  const equipmentLabel = translateEquipment(equipment);
  const classificationFacts = [
    { label: 'סוג', value: translateMechanic(mechanic) },
    { label: 'כיוון', value: translateForce(force) },
    { label: 'רמה', value: translateLevel(level) },
  ].filter((fact) => Boolean(fact.value));

  const hasMuscleData = Boolean(primaryMuscle || (secondaryMuscles?.length ?? 0) > 0);
  const demoImages = useMemo(() => getExerciseImages(exerciseName), [exerciseName]);

  const visibleDemoImages: Array<{ src: string; i: number }> = [];
  const limit = Math.min(2, demoImages.length);
  for (let i = 0; i < limit; i++) {
    const src = demoImages[i];
    if (src && !failedImgs.has(i)) {
      visibleDemoImages.push({ src, i });
    }
  }

  const lastStep = steps.length - 1;
  const currentStep = steps[activeStep];

  return (
    <div
      role="tabpanel"
      id="coach-panel-guide"
      aria-labelledby="coach-tab-guide"
      className="flex flex-col gap-[18px]"
    >
      {/* The program's own coaching cue for this movement. */}
      {customNotes && (
        <div style={TUTORIAL_ACCENT_CARD_STYLE}>
          <TutorialSectionTitle>הנחיית התוכנית</TutorialSectionTitle>
          <p
            dir="auto"
            className="m-0 text-[15px] leading-[1.6]"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
          >
            {customNotes}
          </p>
        </div>
      )}

      {visibleDemoImages.length > 0 && (
        <div>
          <TutorialSectionTitle>הדגמת התרגיל</TutorialSectionTitle>
          <div className="flex gap-2.5">
            {visibleDemoImages.map(({ src, i }) => (
              <div
                key={src}
                className="flex-1 overflow-hidden"
                style={{
                  border: '1px solid var(--color-border)',
                  background: 'var(--fs-surface)',
                  borderRadius: 'var(--radius-lg)',
                }}
              >
                <img
                  src={src}
                  alt={i === 0 ? `${hebrewName} — תנוחת התחלה` : `${hebrewName} — תנוחת סיום`}
                  loading="lazy"
                  onError={() => onImageError(i)}
                  className="block w-full object-cover"
                  style={{ aspectRatio: '850 / 567' }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {(hasMuscleData || equipmentLabel || classificationFacts.length > 0) && (
        <div style={TUTORIAL_CARD_STYLE}>
          {hasMuscleData && (
            <>
              <TutorialSectionTitle>שרירים בעבודה</TutorialSectionTitle>
              <MuscleMap
                primary={primaryMuscle ? [primaryMuscle] : []}
                secondary={secondaryMuscles ?? []}
              />
            </>
          )}
          {equipmentLabel && (
            <div className={`flex items-center gap-2.5 ${hasMuscleData ? 'mt-4' : ''}`}>
              <span
                className="text-sm"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                ציוד
              </span>
              <span
                className="font-semibold text-[13px] rounded-full px-3 py-1"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: 'var(--fs-link)',
                  background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
                  border: '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)',
                }}
              >
                {equipmentLabel}
              </span>
            </div>
          )}

          {classificationFacts.length > 0 && (
            <dl
              className={`flex flex-wrap gap-x-4 gap-y-1 mb-0 ${hasMuscleData || equipmentLabel ? 'mt-3.5' : 'mt-0'}`}
            >
              {classificationFacts.map((fact) => (
                <div key={fact.label} className="flex items-center gap-1.5">
                  <dt
                    className="text-[13px]"
                    style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
                  >
                    {fact.label}
                  </dt>
                  <dd
                    className="m-0 text-[13px] font-semibold"
                    style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
                  >
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}

      {/* Persistent live region — announces each step on navigation. */}
      <output className="sr-only" aria-live="polite" aria-atomic="true">
        {currentStep
          ? `שלב ${activeStep + 1} מתוך ${steps.length}${
              currentStep.title ? `: ${currentStep.title}` : ''
            }. ${currentStep.description}`
          : ''}
      </output>

      {currentStep && (
        <div>
          <TutorialSectionTitle>שלבי הביצוע</TutorialSectionTitle>

          {/* Segmented step spine */}
          <div className="flex gap-1 mb-3.5" aria-hidden="true">
            {steps.map((s, index) => (
              <div
                key={`${s.title}-${s.description.slice(0, 12)}`}
                className="flex-1 h-1 rounded-full transition-colors duration-250"
                style={{
                  background:
                    index <= activeStep
                      ? 'var(--fs-accent)'
                      : 'color-mix(in srgb, var(--fs-steel) 70%, transparent)',
                }}
              />
            ))}
          </div>

          <m.div
            key={activeStep}
            initial={{ y: 8 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.18 }}
            style={TUTORIAL_CARD_STYLE}
          >
            <div className="flex items-baseline gap-3">
              <span
                dir="ltr"
                className="tabular-nums font-bold text-[30px] leading-none shrink-0"
                style={{ fontFamily: 'var(--font-mono)', color: 'var(--fs-link)' }}
              >
                {String(activeStep + 1).padStart(2, '0')}
              </span>
              <div className="min-w-0">
                {currentStep.title && (
                  <h4
                    className="font-semibold text-lg tracking-[-0.01em] mt-0 mb-1.5"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
                  >
                    {currentStep.title}
                  </h4>
                )}
                <p
                  dir="auto"
                  className="m-0 text-[15px] leading-[1.6]"
                  style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
                >
                  {currentStep.description}
                </p>
              </div>
            </div>

            {currentStep.tip && (
              <div className="mt-3.5" style={TUTORIAL_ACCENT_CARD_STYLE}>
                <p
                  className="text-[13px] font-semibold mt-0 mb-1"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-link)' }}
                >
                  טיפ
                </p>
                <p
                  dir="auto"
                  className="m-0 text-sm leading-[1.55]"
                  style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
                >
                  {currentStep.tip}
                </p>
              </div>
            )}
          </m.div>

          {/* Step navigation */}
          {steps.length > 1 && (
            <div className="flex items-center gap-2.5 mt-3">
              <button
                type="button"
                onClick={() => onStepChange(Math.max(activeStep - 1, 0))}
                disabled={activeStep === 0}
                className="flex-1 min-h-11 flex items-center justify-center gap-1 bg-transparent border-0 rounded-xl font-semibold text-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-ring active:scale-[0.98] transition-transform"
                style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-display)' }}
              >
                <ChevronRight size={16} strokeWidth={2.5} aria-hidden="true" />
                הקודם
              </button>
              <span
                dir="ltr"
                className="tabular-nums text-[13px] shrink-0 min-w-11 text-center"
                style={{ fontFamily: 'var(--font-mono)', color: 'var(--fs-muted)' }}
              >
                {activeStep + 1}/{steps.length}
              </span>
              <button
                type="button"
                onClick={() => onStepChange(Math.min(activeStep + 1, lastStep))}
                disabled={activeStep === lastStep}
                className="flex-1 min-h-11 flex items-center justify-center gap-1 border-0 rounded-xl font-semibold text-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-ring active:scale-[0.98] transition-transform"
                style={{
                  background: 'var(--fs-accent)',
                  color: 'var(--color-ink-on-accent)',
                  fontFamily: 'var(--font-display)',
                }}
              >
                הבא
                <ChevronLeft size={16} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
