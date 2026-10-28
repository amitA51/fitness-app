import { Dumbbell, Flame, Target, TrendingUp, Zap } from 'lucide-react';
import { ChoiceCard, StepFrame } from '../components/Choice';
import { StepHeader } from '../components/ProgressDots';
import type { OnboardingData } from '../types';

interface GoalsStepProps {
  data: OnboardingData;
  /**
   * Answer and advance in one tap — a card tap is unambiguous, so it does not
   * wait for "הבא" (which is still there, to skip the question). The value is
   * passed up rather than written first, so the advance carries it.
   */
  onSelect: (goal: OnboardingData['primaryGoal']) => void;
  direction?: number;
}

const GOALS = [
  {
    value: 'strength' as const,
    title: 'בניית כוח',
    description: 'הגדלת הכוח והיכולות הפיזיות',
    icon: <Zap size={24} />,
  },
  {
    value: 'muscle' as const,
    title: 'בניית שריר',
    description: 'הגדלת מסת השריר והנפח',
    icon: <Dumbbell size={24} />,
  },
  {
    value: 'endurance' as const,
    title: 'סיבולת',
    description: 'שיפור הסיבולת והכושר הגופני',
    icon: <TrendingUp size={24} />,
  },
  {
    value: 'weight_loss' as const,
    title: 'ירידה במשקל',
    description: 'הורדת אחוזי השומן בגוף',
    icon: <Flame size={24} />,
  },
  {
    value: 'general' as const,
    title: 'כושר כללי',
    description: 'שמירה על אורח חיים בריא',
    icon: <Target size={24} />,
  },
];

export function GoalsStep({ data, onSelect, direction = 1 }: GoalsStepProps) {
  return (
    <StepFrame direction={direction}>
      {/* The title asks the question, so there is no subtitle restating it. */}
      <StepHeader title="מה המטרה שלכם?" icon={<Target size={24} />} />

      <div className="flex-1 px-4 space-y-3 overflow-y-auto pb-4">
        {GOALS.map((goal) => (
          <ChoiceCard
            key={goal.value}
            title={goal.title}
            description={goal.description}
            icon={goal.icon}
            selected={data.primaryGoal === goal.value}
            onSelect={() => onSelect(goal.value)}
          />
        ))}
      </div>
    </StepFrame>
  );
}
