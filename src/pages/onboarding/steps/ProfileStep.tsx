import { User } from 'lucide-react';
import { useState } from 'react';
import { StepFrame } from '../components/Choice';
import { MobileInput } from '../components/MobileInput';
import { StepHeader } from '../components/ProgressDots';
import type { OnboardingData } from '../types';

interface ProfileStepProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  direction?: number;
}

/**
 * About you: the name is the flow's only required answer; weight and height
 * are optional. Age is deliberately absent — the age gate asks for a date of
 * birth right after onboarding, and asking twice reads as a broken app.
 * Experience moved to the schedule step, next to days and session length.
 */
export function ProfileStep({ data, onChange, direction = 1 }: ProfileStepProps) {
  const [nameTouched, setNameTouched] = useState(false);

  // Inline errors mirror the wizard's advance-gate (useOnboardingWizard),
  // so invalid or missing required values show inline under the offending field.
  const nameError =
    nameTouched && data.name.trim().length === 0 ? 'הזינו שם כדי להמשיך' : undefined;
  const weightError =
    data.weight !== '' && (data.weight < 30 || data.weight > 300)
      ? 'משקל לא תקין (30–300)'
      : undefined;
  const heightError =
    data.height !== '' && (data.height < 100 || data.height > 250)
      ? 'גובה לא תקין (100–250)'
      : undefined;

  return (
    <StepFrame direction={direction}>
      <StepHeader
        title="בואו נכיר"
        subtitle="רק השם חובה. השאר עוזר לחשב קלוריות."
        icon={<User size={24} />}
      />

      <div className="flex-1 px-4 space-y-5 overflow-y-auto pb-4">
        <MobileInput
          type="text"
          dir="auto"
          value={data.name}
          onChange={(val) => onChange({ name: val as string })}
          onBlur={() => setNameTouched(true)}
          placeholder="איך לקרוא לכם?"
          label="שם"
          required
          autoComplete="name"
          error={nameError}
        />

        {/* Weight — the strongest consumer in the app: every workout save reads
            it for the calorie estimate. Ungated; the estimate accepts null. */}
        <div className="grid grid-cols-2 gap-3">
          <MobileInput
            type="number"
            value={data.weight}
            onChange={(val) => onChange({ weight: val as number })}
            placeholder="—"
            label="משקל"
            unit="ק״ג"
            min={30}
            max={300}
            inputMode="decimal"
            step="0.1"
            error={weightError}
          />
          <MobileInput
            type="number"
            value={data.height}
            onChange={(val) => onChange({ height: val as number })}
            placeholder="—"
            label="גובה"
            unit="ס״מ"
            min={100}
            max={250}
            inputMode="numeric"
            error={heightError}
          />
        </div>

        {/* Health disclaimer at the point of body-data collection (D28). The
            app computes training loads from these numbers; it does not diagnose
            or replace professional guidance. */}
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            lineHeight: 1.5,
            color: 'var(--fs-muted)',
            margin: 0,
            padding: '0 4px',
          }}
        >
          הנתונים משמשים לחישוב עומסי אימון ותזונה — האפליקציה אינה מהווה ייעוץ רפואי. עם מצב רפואי,
          היוועצו ברופא לפני פעילות גופנית.
        </p>
      </div>
    </StepFrame>
  );
}
