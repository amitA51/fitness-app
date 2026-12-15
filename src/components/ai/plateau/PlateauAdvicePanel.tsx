// ============================================================================
// PlateauAdvicePanel — Streaming AI plateau intervention panel
// ============================================================================

import { LogIn, RefreshCw, RotateCcw, Sparkles, Square, WifiOff } from 'lucide-react';
import { memo } from 'react';
import type { PlateauAdviceResult } from '../../../services/ai/plateauAnalyzer';
import type { AiAvailability } from '../../../services/ai/useAiAvailability';
import type { PlateauAlert } from '../../../services/intelligence/plateauDetector';
import { AiAnswerFooter } from '../AiAnswerFooter';
import type { DebriefPhase } from '../debriefShared';
import { AdviceFormattedBody } from './AdviceFormattedBody';

interface PlateauAdvicePanelProps {
  uid: string;
  alert: PlateauAlert;
  availability: AiAvailability;
  phase: DebriefPhase;
  advice: PlateauAdviceResult | null;
  displayText: string;
  error: string | null;
  onClearGuest: () => void;
  onConfirmConsent: () => void;
  onRunAdvice: () => void;
  onStop: () => void;
}

export const PlateauAdvicePanel = memo(function PlateauAdvicePanel({
  uid,
  alert,
  availability,
  phase,
  advice,
  displayText,
  error,
  onClearGuest,
  onConfirmConsent,
  onRunAdvice,
  onStop,
}: PlateauAdvicePanelProps) {
  return (
    <div className="ai-card--panel">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles
            size={15}
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            aria-hidden="true"
          />
          <h4 className="ai-heading-xs">תוכנית התערבות ממאמן AI</h4>
        </div>
        {phase === 'done' && availability.available && (
          <button
            type="button"
            onClick={onRunAdvice}
            aria-label="יצירת תוכנית מחדש"
            className="ai-btn-refresh focus-ring"
          >
            <RefreshCw size={13} aria-hidden="true" />
            ניתוח מחדש
          </button>
        )}
      </div>

      {!availability.available ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2">
            {availability.reason === 'offline' && (
              <WifiOff
                size={15}
                aria-hidden="true"
                style={{ color: 'var(--fs-muted)', marginTop: 2, flexShrink: 0 }}
              />
            )}
            <p className="ai-body-muted">
              {availability.reason === 'guest'
                ? 'תוכנית התערבות מותאמת ב-AI זמינה בחשבון מחובר. הנתונים למעלה ושמירת תבנית הדלואד זמינים גם בלי.'
                : 'אין חיבור לאינטרנט כרגע. אפשר לשמור את תבנית הדלואד המקומית למטה ולהפיק ניתוח AI כשהחיבור יחזור.'}
            </p>
          </div>
          {availability.reason === 'guest' && (
            <button
              type="button"
              onClick={onClearGuest}
              className="ai-btn-secondary w-full focus-ring"
            >
              <LogIn size={16} className="rtl:-scale-x-100" aria-hidden="true" />
              התחברות או הרשמה
            </button>
          )}
        </div>
      ) : phase === 'consent' ? (
        <div className="space-y-3">
          <p id={`${uid}-consent`} className="ai-body-consent">
            כדי לבנות תוכנית פעולה, מדדי העומס, היסטוריית התרגיל וציוני ההתאוששות נשלחים לשירות AI
            חיצוני. השם והמייל שלכם לא נשלחים.
          </p>
          <button
            type="button"
            onClick={onConfirmConsent}
            aria-describedby={`${uid}-consent`}
            className="ai-btn-primary w-full focus-ring"
          >
            <Sparkles size={15} aria-hidden="true" />
            אישור והפקת תוכנית
          </button>
        </div>
      ) : phase === 'idle' ? (
        <button type="button" onClick={onRunAdvice} className="ai-btn-primary w-full focus-ring">
          <Sparkles size={15} aria-hidden="true" />
          הפקת תוכנית התערבות (AI)
        </button>
      ) : (
        <div className="space-y-3">
          <div aria-live="polite" aria-busy={phase === 'streaming'}>
            {phase === 'streaming' && !displayText ? (
              <output className="block space-y-2 py-1">
                <div
                  className="ai-skeleton-bar animate-pulse motion-reduce:animate-none"
                  style={{ width: '65%' }}
                />
                <div
                  className="ai-skeleton-bar animate-pulse motion-reduce:animate-none"
                  style={{ width: '92%' }}
                />
                <div
                  className="ai-skeleton-bar animate-pulse motion-reduce:animate-none"
                  style={{ width: '80%' }}
                />
                <span className="sr-only">מאמן ה-AI מנתח את הנתונים ובונה תוכנית…</span>
              </output>
            ) : displayText ? (
              <AdviceFormattedBody text={displayText} streaming={phase === 'streaming'} />
            ) : null}
          </div>

          {phase === 'streaming' && (
            <button type="button" onClick={onStop} className="ai-btn-stop w-full focus-ring">
              <Square size={13} aria-hidden="true" />
              עצירה
            </button>
          )}

          {phase === 'error' && error && (
            <div className="space-y-2.5">
              <p role="alert" className="ai-error-text">
                {error}
              </p>
              <button
                type="button"
                onClick={onRunAdvice}
                className="ai-btn-secondary w-full focus-ring"
              >
                <RotateCcw size={15} aria-hidden="true" />
                נסו שוב
              </button>
            </div>
          )}

          {phase === 'done' && advice && (
            <AiAnswerFooter
              key={advice.text}
              surface="plateau_advisor"
              subject={alert.exerciseName ?? alert.kind}
              question={advice.prompt}
              answer={advice.text}
            />
          )}
        </div>
      )}
    </div>
  );
});
