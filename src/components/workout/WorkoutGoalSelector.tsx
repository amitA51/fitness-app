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
  const panelRef = useRef<HTMLDialogElement>(null);
  // Trap Tab focus within the dialog, close on Escape, lock background scroll —
  // previously Tab could walk out to the page behind this modal.
  useFocusTrap(panelRef, { isOpen: true, onClose, closeOnEscape: true, lockScroll: true });

  return (
    <div className="fixed inset-0 z-overlay flex items-center justify-center p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-label="סגירת בחירת מטרה"
        onClick={onClose}
        className="glass-bar fixed inset-0 border-0 p-0 m-0 cursor-default"
        style={{ background: 'var(--color-scrim)' }}
      />
      <dialog
        open
        ref={panelRef}
        aria-modal="true"
        aria-labelledby="goal-selector-title"
        className="relative z-10 w-full max-w-md overflow-hidden m-0 p-0 text-inherit"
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
                className="w-full group text-start focus-ring min-h-14 px-5 py-4 cursor-pointer bg-[var(--fs-surface)] hover:bg-[var(--fs-surface-2)] active:scale-[0.985] transition-[background-color,transform] duration-150 ease-out"
                style={{
                  border: '2px solid var(--fs-edge)',
                  borderRadius: 'var(--radius-lg)',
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
                    className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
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
            className="mt-5 w-full min-h-11 p-3 text-center text-[13px] font-semibold tracking-[-0.01em] bg-transparent border-0 cursor-pointer transition-colors duration-150 focus-ring rounded-xl hover:bg-[var(--fs-overlay-hover)]"
            style={{
              fontFamily: 'var(--font-body)',
              color: 'var(--fs-muted)',
            }}
          >
            סגירה
          </button>
        </div>
      </dialog>
    </div>
  );
}
