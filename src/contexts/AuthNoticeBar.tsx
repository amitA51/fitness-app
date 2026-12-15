import { X } from 'lucide-react';
import { Z_INDEX } from '../constants/zIndex';

interface AuthNoticeBarProps {
  tone: 'accent' | 'neutral';
  message: string;
  onDismiss: () => void;
}

/**
 * The auth notice, pinned to the top of whatever screen is showing (Login,
 * onboarding or the app). Same surface as the app's toasts: mint edge for the
 * good news, ink edge for the information.
 */
export function AuthNoticeBar({ tone, message, onDismiss }: AuthNoticeBarProps) {
  const edge = tone === 'accent' ? 'var(--fs-accent)' : 'var(--fs-ink)';
  return (
    <output
      aria-live="polite"
      dir="rtl"
      lang="he"
      className="fixed inset-x-4 flex justify-center pointer-events-none"
      style={{ top: 'max(12px, env(safe-area-inset-top, 12px))', zIndex: Z_INDEX.toast }}
    >
      <div
        className="pointer-events-auto w-full max-w-sm flex items-center gap-2 ps-4 bg-[var(--fs-surface)]"
        style={{
          border: `1px solid ${edge}`,
          borderInlineStartWidth: '4px',
          borderRadius: 'var(--radius-card)',
          boxShadow: 'var(--shadow-elevated)',
        }}
      >
        <p
          className="flex-1 py-3 m-0 text-[14px] font-semibold leading-snug text-[var(--fs-ink)]"
          style={{ fontFamily: 'var(--font-body)' }}
        >
          {message}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="סגירת ההודעה"
          className="focus-ring flex items-center justify-center shrink-0 min-w-[44px] min-h-[44px] rounded-lg bg-transparent border-0 text-[var(--fs-muted)] cursor-pointer transition-colors hover:text-[var(--fs-ink)] active:scale-[0.95]"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </output>
  );
}
