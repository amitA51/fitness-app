import { LogIn, WifiOff } from 'lucide-react';
import { memo } from 'react';
import type { AiAvailability } from '../../../../services/ai/useAiAvailability';

interface AiAvailabilityGateProps {
  uid: string;
  availability: AiAvailability;
  consented: boolean;
  onClearGuest: () => void;
  onGrantConsent: () => void;
}

export const AiAvailabilityGate = memo(function AiAvailabilityGate({
  uid,
  availability,
  consented,
  onClearGuest,
  onGrantConsent,
}: AiAvailabilityGateProps) {
  if (!availability.available) {
    const message =
      availability.reason === 'guest'
        ? 'פירוק ארוחות ב-AI זמין בחשבון מחובר. אפשר להתחבר או להמשיך לחפש מזון ולסרוק ברקוד למטה.'
        : availability.reason === 'offline'
          ? 'אין חיבור לאינטרנט כרגע. אפשר להמשיך לחפש מזון מהספרייה המקומית למטה.'
          : 'ניתוח ארוחות ב-AI אינו זמין כרגע. אפשר להמשיך לחפש מזון או לסרוק ברקוד למטה.';

    return (
      <div className="space-y-3">
        <div className="flex items-start gap-2.5">
          {availability.reason === 'offline' ? (
            <WifiOff
              size={16}
              aria-hidden="true"
              style={{ color: 'var(--fs-muted)', marginTop: 2, flexShrink: 0 }}
            />
          ) : null}
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
              color: 'var(--fs-muted)',
              margin: 0,
              lineHeight: 1.55,
              textAlign: 'start',
            }}
          >
            {message}
          </p>
        </div>
        {availability.reason === 'guest' ? (
          <button
            type="button"
            onClick={onClearGuest}
            className="nut-ai-primary-btn focus-ring flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <LogIn size={16} className="rtl:-scale-x-100" aria-hidden="true" />
            התחברות או הרשמה
          </button>
        ) : null}
      </div>
    );
  }

  if (!consented) {
    return (
      <div className="space-y-3">
        <p
          id={`${uid}-consent`}
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13.5,
            color: 'var(--fs-ink)',
            margin: 0,
            lineHeight: 1.55,
            textAlign: 'start',
          }}
        >
          הטקסט שתקלידו יישלח לשירות AI חיצוני לצורך הערכת קלוריות ומאקרו. לא נשלחים פרטים מזהים.
        </p>
        <button
          type="button"
          onClick={onGrantConsent}
          aria-describedby={`${uid}-consent`}
          className="nut-ai-primary-btn focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
        >
          אישור והמשך
        </button>
      </div>
    );
  }

  return null;
});
