import { CalendarDays } from 'lucide-react';
import { useId } from 'react';
import { DAYS_PER_WEEK_OPTIONS, SESSION_MINUTES_OPTIONS } from '../../../services/trainingProfile';
import { ChoiceChip, GroupLabel, StepFrame } from '../components/Choice';
import { StepHeader } from '../components/ProgressDots';
import type { OnboardingData } from '../types';

const EXPERIENCE_OPTIONS = [
  { value: 'beginner', label: 'מתחילים' },
  { value: 'intermediate', label: 'בינוני' },
  { value: 'advanced', label: 'מנוסים' },
] as const;

interface ScheduleStepProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  direction?: number;
}

/**
 * Experience + days per week + session length, one screen, every row optional.
 * All three feed the first-workout matcher; days per week is also the declared
 * weekly target (services/trainingProfile getDeclaredDaysPerWeek). Tapping a
 * selected chip again clears it, so an accidental answer can be taken back.
 */
export function ScheduleStep({ data, onChange, direction = 1 }: ScheduleStepProps) {
  const expId = useId();
  const daysId = useId();
  const minutesId = useId();

  return (
    <StepFrame direction={direction}>
      <StepHeader
        title="איך נראה שבוע אימונים?"
        subtitle="לפי זה נבחר את האימון הראשון ואת היעד השבועי."
        icon={<CalendarDays size={24} />}
      />
      <div className="flex-1 px-4 space-y-6 overflow-y-auto pb-4">
        <section>
          <GroupLabel id={expId}>ניסיון באימונים</GroupLabel>
          <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby={expId}>
            {EXPERIENCE_OPTIONS.map((o) => (
              <ChoiceChip
                key={o.value}
                label={o.label}
                selected={data.experienceLevel === o.value}
                onToggle={() =>
                  onChange({ experienceLevel: data.experienceLevel === o.value ? '' : o.value })
                }
              />
            ))}
          </div>
        </section>

        <section>
          <GroupLabel id={daysId}>ימי אימון בשבוע</GroupLabel>
          <div className="grid grid-cols-5 gap-2" role="group" aria-labelledby={daysId}>
            {DAYS_PER_WEEK_OPTIONS.map((n) => (
              <ChoiceChip
                key={n}
                label={String(n)}
                numeric
                selected={data.daysPerWeek === n}
                onToggle={() => onChange({ daysPerWeek: data.daysPerWeek === n ? '' : n })}
              />
            ))}
          </div>
        </section>

        <section>
          <GroupLabel id={minutesId}>אורך אימון (דקות)</GroupLabel>
          <div className="grid grid-cols-4 gap-2" role="group" aria-labelledby={minutesId}>
            {SESSION_MINUTES_OPTIONS.map((n) => (
              <ChoiceChip
                key={n}
                // 75 is the open-ended top bucket.
                label={n === 75 ? '75+' : String(n)}
                numeric
                selected={data.sessionMinutes === n}
                onToggle={() => onChange({ sessionMinutes: data.sessionMinutes === n ? '' : n })}
              />
            ))}
          </div>
        </section>
      </div>
    </StepFrame>
  );
}
