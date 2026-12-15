import { Repeat2, Sparkles } from 'lucide-react';
import { memo } from 'react';
import type { MacroNutrients } from '../../../../types';
import { GoalNumberField } from './GoalNumberField';
import { MACRO_FIELDS, type MacroFieldKey } from './goalsUtils';

interface MacroCyclingSectionProps {
  isRTL: boolean;
  coachTarget: boolean;
  cyclingEnabled: boolean;
  restDraft: MacroNutrients;
  onToggleCycling: () => void;
  onApplyRestSuggestion: () => void;
  onRestFieldChange: (key: MacroFieldKey, value: number) => void;
}

export const MacroCyclingSection = memo(function MacroCyclingSection({
  isRTL,
  coachTarget,
  cyclingEnabled,
  restDraft,
  onToggleCycling,
  onApplyRestSuggestion,
  onRestFieldChange,
}: MacroCyclingSectionProps) {
  return (
    <div className="pt-4 mt-2 space-y-3" style={{ borderTop: '1px solid var(--color-border)' }}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div
            className="flex items-center gap-2"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 14,
              fontWeight: 600,
              color: 'var(--fs-ink)',
            }}
          >
            <Repeat2 size={15} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
            מחזור ימי אימון / מנוחה
          </div>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              color: 'var(--fs-muted)',
              margin: '2px 0 0',
            }}
          >
            התאמת פחמימות וקלוריות אוטומטית ביום ללא אימון
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={cyclingEnabled}
          aria-label="מחזור ימי אימון ומנוחה"
          disabled={coachTarget}
          onClick={onToggleCycling}
          className="focus-ring flex items-center justify-center shrink-0"
          style={{
            minWidth: 48,
            minHeight: 44,
            background: 'transparent',
            border: 'none',
            padding: 0,
            cursor: coachTarget ? 'not-allowed' : 'pointer',
            opacity: coachTarget ? 0.5 : 1,
          }}
        >
          <span
            aria-hidden="true"
            className={`nut-switch-track${cyclingEnabled ? ' nut-switch-track--on' : ''}`}
          >
            <span
              className="nut-switch-knob"
              style={{
                transform: cyclingEnabled ? `translateX(${isRTL ? -20 : 20}px)` : 'translateX(0)',
              }}
            />
          </span>
        </button>
      </div>

      {cyclingEnabled ? (
        <div
          className="space-y-3"
          style={{
            padding: 14,
            borderRadius: 'var(--radius-lg)',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--fs-ink)',
              }}
            >
              יעדי יום מנוחה
            </span>
            {!coachTarget ? (
              <button
                type="button"
                onClick={onApplyRestSuggestion}
                className="nut-rest-suggest-btn focus-ring inline-flex items-center gap-1.5"
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>
                  הצעה אוטומטית (<span dir="ltr">−15%</span>)
                </span>
              </button>
            ) : null}
          </div>

          {MACRO_FIELDS.map((f) => (
            <GoalNumberField
              key={`rest-${f.key}`}
              label={f.restLabel}
              unit={f.unit}
              value={restDraft[f.key]}
              disabled={coachTarget}
              onChange={(v) => onRestFieldChange(f.key, v)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
});
