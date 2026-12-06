import { ClipboardList, Ticket, UserRound } from 'lucide-react';
import { Input } from '../../../components/ui/Input';
import { ChoiceCard, StepFrame } from '../components/Choice';
import { StepHeader } from '../components/ProgressDots';
import type { OnboardingData } from '../types';

interface WhoStepProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  direction?: number;
}

const PERSONAS = [
  {
    value: 'solo' as const,
    title: 'מתאמן/ת לבד',
    description: 'נבנה לכם אימון ראשון לפי מה שתספרו',
    icon: <UserRound size={24} />,
  },
  {
    value: 'invited' as const,
    title: 'יש לי מאמן',
    description: 'יש לי קוד הזמנה מהמאמן',
    icon: <Ticket size={24} />,
  },
  {
    value: 'coach' as const,
    title: 'אני מאמן/ת',
    description: 'אני רוצה ללוות מתאמנים',
    icon: <ClipboardList size={24} />,
  },
];

/**
 * First question, and the only one that changes the route through the flow:
 * an invite code ends at /join, a coach-to-be skips the trainee questions.
 * Unanswered = trainee, same as "מתאמן/ת לבד".
 */
export function WhoStep({ data, onChange, direction = 1 }: WhoStepProps) {
  return (
    <StepFrame direction={direction}>
      <StepHeader title="ברוכים הבאים ל־SparkOS" subtitle="איך תשתמשו באפליקציה?" />

      <div className="flex-1 px-4 space-y-3 overflow-y-auto pb-4">
        {PERSONAS.map((p) => (
          <ChoiceCard
            key={p.value}
            title={p.title}
            description={p.description}
            icon={p.icon}
            selected={data.persona === p.value}
            onSelect={() => onChange({ persona: p.value })}
          />
        ))}

        {data.persona === 'invited' && (
          <div className="pt-2 space-y-2">
            <Input
              type="text"
              dir="ltr"
              value={data.inviteCode}
              onChange={(e) => onChange({ inviteCode: e.target.value.toUpperCase() })}
              placeholder="AB12CD"
              label="קוד ההזמנה"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
            />
            <p
              className="px-1"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                lineHeight: 1.5,
                color: 'var(--fs-muted)',
                margin: 0,
              }}
            >
              אין לכם קוד עדיין? המשיכו בלעדיו — אפשר להצטרף למאמן גם אחר כך מהקישור שישלח.
            </p>
          </div>
        )}

        {data.persona === 'coach' && (
          <p
            className="px-1 pt-1"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              lineHeight: 1.5,
              color: 'var(--fs-muted)',
              margin: 0,
            }}
          >
            חשבון מאמן נפתח באישור הצוות. נשאל רק איך לקרוא לכם, ואת הבקשה לחשבון מאמן תוכלו לשלוח
            מההגדרות.
          </p>
        )}
      </div>
    </StepFrame>
  );
}
