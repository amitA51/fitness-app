import { AnimatePresence, m } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { memo, useState } from 'react';
import { SectionCard } from '../components/SectionCard';
import '../progress.css';
import type { PRBoardEntry } from '../progressMetrics';
import { exerciseLabel } from '../strengthFormat';

const PR_BOARD_COLLAPSED = 5;

interface StrengthPRBoardCardProps {
  prBoard: PRBoardEntry[];
  reduced: boolean;
  transition: { duration: number; ease?: [number, number, number, number] };
}

export const StrengthPRBoardCard = memo(function StrengthPRBoardCard({
  prBoard,
  reduced,
  transition,
}: StrengthPRBoardCardProps) {
  const [isPRBoardOpen, setIsPRBoardOpen] = useState(false);
  const [showAllPRs, setShowAllPRs] = useState(false);

  if (prBoard.length === 0) return null;

  return (
    <SectionCard rail={false} style={{ padding: '16px 20px' }}>
      <button
        type="button"
        onClick={() => setIsPRBoardOpen((o) => !o)}
        aria-expanded={isPRBoardOpen}
        className="pg-pr-board-trigger focus-ring"
        style={{ marginBottom: isPRBoardOpen ? 12 : 0 }}
      >
        <div className="flex items-baseline gap-2">
          <h3 className="pg-kicker">שיאים אישיים · PR</h3>
          <span
            className="kinetic-number text-xs font-bold text-[var(--fs-muted)]"
            style={{ fontFamily: 'var(--font-mono)' }}
            dir="ltr"
          >
            {prBoard.length}
          </span>
        </div>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className="text-[var(--fs-muted)]"
          style={{
            transform: isPRBoardOpen ? 'rotate(180deg)' : 'none',
            transition: reduced ? 'none' : 'transform 180ms var(--ease-out)',
          }}
        />
      </button>

      <AnimatePresence>
        {isPRBoardOpen && (
          <m.div
            initial={{ gridTemplateRows: '0fr', opacity: 0 }}
            animate={{ gridTemplateRows: '1fr', opacity: 1 }}
            exit={{ gridTemplateRows: '0fr', opacity: 0 }}
            transition={transition}
            className="grid overflow-hidden"
          >
            <div className="min-h-0 overflow-hidden">
              <div className="grid gap-1.5">
                {(showAllPRs ? prBoard : prBoard.slice(0, PR_BOARD_COLLAPSED)).map((entry, i) => (
                  <div
                    key={entry.exerciseName}
                    className={`pg-pr-board-row${i === 0 ? ' pg-pr-board-row--top' : ''}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="kinetic-number text-xs font-bold w-6 shrink-0"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          color: i === 0 ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                        }}
                        dir="ltr"
                      >
                        #{i + 1}
                      </span>
                      <span className="line-clamp-1 text-[13px] font-semibold text-[var(--fs-ink)]">
                        {exerciseLabel(entry.exerciseName)}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5 shrink-0">
                      <span
                        className="kinetic-number text-lg font-semibold text-[var(--fs-ink)]"
                        dir="ltr"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {entry.e1RM}
                      </span>
                      <span
                        dir="ltr"
                        className="text-xs font-bold text-[var(--fs-muted)]"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        1RM
                      </span>
                      <span
                        dir="ltr"
                        className="kinetic-number text-xs font-semibold text-[var(--fs-muted)] ms-1"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        {entry.weight}×{entry.reps}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {prBoard.length > PR_BOARD_COLLAPSED && (
                <button
                  type="button"
                  onClick={() => setShowAllPRs((v) => !v)}
                  aria-expanded={showAllPRs}
                  className="pg-pr-expand-btn focus-ring"
                >
                  {showAllPRs ? (
                    'הצגת פחות'
                  ) : (
                    <>
                      הצגת הכל ·{' '}
                      <span dir="ltr" className="kinetic-number">
                        +{prBoard.length - PR_BOARD_COLLAPSED}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </SectionCard>
  );
});
