// ============================================================================
// COACH CHAT — message bubble used by MessageThread (1:1) and GroupThread
// ============================================================================

import { m } from 'framer-motion';
import { Check, CheckCheck } from 'lucide-react';
import { EASE_OUT } from '../../components/motion/easings';
import { formatTime } from './messageTime';

export function ThreadBubble({
  body,
  createdAt,
  mine,
  reduced,
  ariaLabel,
  senderLabel,
  read,
}: {
  body: string;
  createdAt?: string | null;
  mine: boolean;
  reduced: boolean;
  ariaLabel: string;
  senderLabel?: string | null;
  /** Defined only for 1:1 messages; omit for group messages. */
  read?: boolean;
}) {
  const time = formatTime(createdAt);
  const alignCls = mine ? 'ms-auto me-0' : 'ms-0 me-auto';
  const bubbleCls = mine
    ? 'bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)] rounded-[var(--radius-xl)] rounded-ee-[var(--radius-sm)] shadow-none border border-[color-mix(in_srgb,var(--fs-accent)_34%,var(--color-border))]'
    : 'bg-[var(--fs-surface)] text-[var(--fs-ink)] border border-[var(--color-border)] rounded-[var(--radius-xl)] rounded-es-[var(--radius-sm)] shadow-[var(--elevation-1)]';

  const inner = (
    <>
      {senderLabel != null && (
        <span
          aria-hidden="true"
          className="block ps-1 font-body text-xs font-semibold text-[var(--fs-muted)]"
        >
          <bdi>{senderLabel}</bdi>
        </span>
      )}
      <div className={`px-[13px] py-[9px] font-body text-sm text-start ${bubbleCls}`}>
        <span dir="auto" className="block text-start">
          {body}
        </span>
        {(time || (mine && read !== undefined)) && (
          <span className="flex items-center gap-1 justify-start mt-1">
            {time && (
              <span
                dir="ltr"
                className={`font-mono text-xs ${
                  mine ? 'text-[var(--nav-pill-text)] opacity-80' : 'text-[var(--fs-muted)]'
                }`}
              >
                {time}
              </span>
            )}
            {mine &&
              read !== undefined &&
              (read ? (
                <CheckCheck
                  size={13}
                  strokeWidth={2.5}
                  aria-hidden="true"
                  className="text-[var(--nav-pill-text)]"
                />
              ) : (
                <Check
                  size={13}
                  strokeWidth={2.5}
                  aria-hidden="true"
                  className="text-[var(--nav-pill-text)] opacity-75"
                />
              ))}
          </span>
        )}
      </div>
    </>
  );

  if (reduced) {
    return (
      <article aria-label={ariaLabel} className={`max-w-[80%] flex flex-col gap-0.5 ${alignCls}`}>
        {inner}
      </article>
    );
  }

  return (
    <m.article
      aria-label={ariaLabel}
      className={`max-w-[80%] flex flex-col gap-0.5 ${alignCls}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE_OUT }}
    >
      {inner}
    </m.article>
  );
}
