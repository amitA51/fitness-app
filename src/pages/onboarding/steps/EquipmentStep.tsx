import { Dumbbell, House, MapPin, PersonStanding, Weight } from 'lucide-react';
import type React from 'react';
import type { EquipmentAccess } from '../../../services/intelligence/profile';
import { ChoiceCard, StepFrame } from '../components/Choice';
import { StepHeader } from '../components/ProgressDots';
import type { OnboardingData } from '../types';

const OPTIONS: readonly {
  value: EquipmentAccess;
  title: string;
  description: string;
  icon: React.ReactNode;
}[] = [
  {
    value: 'gym',
    title: 'חדר כושר',
    description: 'מוטות, משקולות, כבלים ומכונות',
    icon: <Dumbbell size={24} />,
  },
  {
    value: 'home_full',
    title: 'בבית, עם ספסל ומשקולות',
    description: 'ספסל ומשקולות יד',
    icon: <House size={24} />,
  },
  {
    value: 'home_minimal',
    title: 'בבית, עם משקולות',
    description: 'משקולות יד או קטלבל, בלי ספסל',
    icon: <Weight size={24} />,
  },
  {
    value: 'bodyweight',
    title: 'משקל גוף בלבד',
    description: 'בלי ציוד בכלל',
    icon: <PersonStanding size={24} />,
  },
];

interface EquipmentStepProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  direction?: number;
}

/**
 * Where you train → `EquipmentAccess` (read back by normalizeProfile). The
 * first-workout matcher never offers a gym-only template to a home or
 * bodyweight trainee. Tapping the selected card again clears the answer.
 */
export function EquipmentStep({ data, onChange, direction = 1 }: EquipmentStepProps) {
  return (
    <StepFrame direction={direction}>
      <StepHeader title="איפה אתם מתאמנים?" icon={<MapPin size={24} />} />
      <div className="flex-1 px-4 space-y-3 overflow-y-auto pb-4">
        {OPTIONS.map((o) => (
          <ChoiceCard
            key={o.value}
            title={o.title}
            description={o.description}
            icon={o.icon}
            selected={data.equipment === o.value}
            onSelect={() => onChange({ equipment: data.equipment === o.value ? '' : o.value })}
          />
        ))}
      </div>
    </StepFrame>
  );
}
