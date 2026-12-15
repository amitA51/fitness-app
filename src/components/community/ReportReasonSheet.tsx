// ============================================================================
// ReportReasonSheet — moderation report reason picker (Apple Guideline 1.2).
//
// Built on the canonical <Sheet>. Replaces the old fire-instantly report: the
// user first picks a reason chip (ספאם / תוכן פוגעני / הטרדה / אחר), and only
// then is the report filed by the parent. The parent owns the service call and
// the success / error toast — this component is presentation + selection only.
// FAIL-SAFE-INERT: never throws; closing or picking are the only exits.
// Fresh Steel / Obsidian design system. RTL Hebrew-first.
// ============================================================================

import { useCallback, useState } from 'react';
import { Sheet } from '../ui/Sheet';

// Stable reason set. `id` is the value persisted server-side (Hebrew is the
// label only) so reports stay queryable even if copy changes later.
const REASONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'spam', label: 'ספאם' },
  { id: 'offensive', label: 'תוכן פוגעני' },
  { id: 'harassment', label: 'הטרדה' },
  { id: 'other', label: 'אחר' },
];

interface ReportReasonSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Fires once the user picks a reason. Parent files the report + toasts. */
  onPick: (reason: string) => Promise<void>;
}

export function ReportReasonSheet({ isOpen, onClose, onPick }: ReportReasonSheetProps) {
  const [pendingId, setPendingId] = useState<string | null>(null);

  const handlePick = useCallback(
    async (reasonId: string) => {
      if (pendingId) return;
      setPendingId(reasonId);
      try {
        await onPick(reasonId);
        onClose();
      } finally {
        setPendingId(null);
      }
    },
    [pendingId, onPick, onClose]
  );

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title="דיווח על תוכן">
      <div dir="rtl" className="flex flex-col gap-3.5">
        <p className="m-0 font-sans text-[14px] leading-[1.55] text-fs-muted">
          בחרו את הסיבה לדיווח. הצוות יבדוק את התוכן בהתאם.
        </p>

        <ul aria-label="סיבות לדיווח" className="m-0 flex list-none flex-wrap gap-2.5 p-0">
          {REASONS.map((reason) => {
            const isPending = pendingId === reason.id;
            const isDisabled = pendingId !== null && !isPending;
            return (
              <li key={reason.id}>
                <button
                  type="button"
                  onClick={() => void handlePick(reason.id)}
                  disabled={pendingId !== null}
                  aria-busy={isPending}
                  className={[
                    'focus-ring inline-flex min-h-[44px] items-center justify-center rounded-full border px-[18px] py-2.5 font-sans text-[14px] font-semibold whitespace-nowrap transition-[background-color,color,opacity,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100',
                    isPending
                      ? 'cursor-default border-fs-accent bg-fs-accent text-[var(--color-ink-on-accent)]'
                      : 'border-[var(--color-border-strong)] bg-fs-bg text-fs-ink [@media(hover:hover)_and_(pointer:fine)]:hover:bg-surface-hover',
                    pendingId !== null ? 'cursor-default' : 'cursor-pointer',
                    isDisabled ? 'opacity-50' : 'opacity-100',
                  ].join(' ')}
                >
                  {isPending ? 'שולח…' : reason.label}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Sheet>
  );
}

export default ReportReasonSheet;
