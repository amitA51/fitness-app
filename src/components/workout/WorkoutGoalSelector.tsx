import { ChevronLeft } from 'lucide-react';
import { useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { WorkoutGoal } from '../../types';

interface WorkoutGoalSelectorProps {
  onSelect: (goal: WorkoutGoal) => void;
  onClose: () => void;
}

const GOALS: Array<{ id: WorkoutGoal; label: string; description: string }> = [
  { id: 'strength', label: 'כוח', description: 'משקלים כבדים ומנוחות ארוכות יותר' },
  { id: 'hypertrophy', label: 'היפרטרופיה', description: 'התמקדות בבניית שריר ונפח' },
  { id: 'endurance', label: 'סיבולת', description: 'יותר חזרות וקצב עבודה גבוה' },
  { id: 'maintenance', label: 'שימור', description: 'אימון מאוזן לשמירה על הכוח' },
  { id: 'general', label: 'כללי', description: 'אימון חופשי שמתאים לרוב המשתמשים' },
];

export default function WorkoutGoalSelector({ onSelect, onClose }: WorkoutGoalSelectorProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Trap Tab focus within the dialog, close on Escape, lock background scroll —
  // previously Tab could walk out to the page behind this modal.
  useFocusTrap(panelRef, { isOpen: true, onClose, closeOnEscape: true, lockScroll: true });

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: modal backdrop dismiss; keyboard users use Close button or Escape
    <div
      className="glass-bar fixed inset-0 z-overlay flex items-center justify-center p-4"
      style={{ background: 'var(--color-scrim)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-selector-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="w-full max-w-md overflow-hidden"
        style={{
          background: 'var(--fs-surface)',
          border: '2px solid var(--fs-edge)',
          borderRadius: 'var(--radius-2xl)',
          boxShadow: 'var(--shadow-elevated)',
        }}
      >
        {/* Masthead */}
        <div className="masthead">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="kicker">בחרו מטרה</span>
              <h2
                id="goal-selector-title"
                className="mt-2 text-3xl font-black tracking-tight leading-none"
              >
                מה מטרת האימון?
              </h2>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="p-5">
          <p
            className="text-sm mb-5"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
          >
            הבחירה תתאים את הזרימה ותעזור לכם לעקוב אחר ההתקדמות.
          </p>

          <div className="space-y-2">
            {GOALS.map((goal, index) => (
              <button
                key={goal.id}
                type="button"
                onClick={() => onSelect(goal.id)}
                aria-label={`${goal.label}: ${goal.description}`}
                className="w-full group text-start transition-ui duration-150 ease-out"
                style={{
                  background: 'var(--fs-surface)',
                  border: '2px solid var(--fs-edge)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '16px 20px',
                  minHeight: 56,
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'var(--fs-surface-2)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'var(--fs-surface)';
                }}
              >
                <div className="flex items-center gap-4">
                  {/* Chapter number style index */}
                  <span
                    className="text-2xl font-black leading-none"
                    style={{
                      fontFamily: 'var(--font-display)',
                      letterSpacing: '-0.02em',
                      color: 'var(--fs-heading)',
                    }}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <div className="flex-1">
                    <div
                      className="text-lg font-bold"
                      style={{
                        fontFamily: 'var(--font-display)',
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {goal.label}
                    </div>
                    <div
                      className="text-xs mt-0.5"
                      style={{
                        fontFamily: 'var(--font-body)',
                        color: 'var(--fs-muted)',
                        letterSpacing: '-0.01em',
                      }}
                    >
                      {goal.description}
                    </div>
                  </div>
                  {/* Arrow */}
                  <span
                    className="opacity-0 group-hover:opacity-100 transition-opacity"
                    style={{ color: 'var(--fs-heading)' }}
                  >
                    <ChevronLeft
                      size={20}
                      strokeWidth={2.5}
                      aria-hidden="true"
                      className="ltr:rotate-180"
                    />
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Close button - editorial style */}
          <button
            type="button"
            onClick={onClose}
            className="mt-5 w-full text-center transition-colors duration-150 focus-ring"
            style={{
              background: 'transparent',
              border: 'none',
              minHeight: 44,
              padding: '12px',
              cursor: 'pointer',
              fontFamily: 'var(--font-body)',
              fontSize: '13px',
              fontWeight: 600,
              letterSpacing: '-0.01em',
              color: 'var(--fs-muted)',
            }}
          >
            סגירה
          </button>
        </div>
      </div>
    </div>
  );
}
