import { Activity } from 'lucide-react';
import { useId } from 'react';
import { TRAINING_INTERESTS, type TrainingInterest } from '../../../services/trainingProfile';
import { ChoiceChip, StepFrame } from '../components/Choice';
import { StepHeader } from '../components/ProgressDots';
import type { OnboardingData } from '../types';

const INTEREST_LABELS: Record<TrainingInterest, string> = {
  strength: 'כוח / חדר כושר',
  running: 'ריצה',
  walking: 'הליכה',
  cycling: 'אופניים',
  swimming: 'שחייה',
  hiit: 'HIIT / פונקציונלי',
  yoga: 'יוגה / פילאטיס',
  ball: 'משחקי כדור / פאדל',
};

interface InterestsStepProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  direction?: number;
}

/**
 * Multi-select. Read by home (cardio-only users see the running row first) and
 * by the first-workout matcher (cardio-only users start with a cardio session).
 */
export function InterestsStep({ data, onChange, direction = 1 }: InterestsStepProps) {
  const groupId = useId();

  const toggle = (id: TrainingInterest) => {
    const has = data.trainingInterests.includes(id);
    const next = has
      ? data.trainingInterests.filter((i) => i !== id)
      : TRAINING_INTERESTS.filter((i) => i === id || data.trainingInterests.includes(i));
    onChange({ trainingInterests: next });
  };

  return (
    <StepFrame direction={direction}>
      <StepHeader
        title="במה אתם מתאמנים?"
        subtitle="אפשר לבחור כמה. לפי זה נתאים לכם את האימון הראשון."
        icon={<Activity size={24} />}
      />
      <div className="flex-1 px-4 overflow-y-auto pb-4">
        <h3 id={groupId} className="sr-only">
          סוגי אימון
        </h3>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby={groupId}>
          {TRAINING_INTERESTS.map((id) => (
            <ChoiceChip
              key={id}
              label={INTEREST_LABELS[id]}
              selected={data.trainingInterests.includes(id)}
              onToggle={() => toggle(id)}
            />
          ))}
        </div>
      </div>
    </StepFrame>
  );
}
