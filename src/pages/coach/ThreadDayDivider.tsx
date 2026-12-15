// ============================================================================
// COACH CHAT — local calendar day divider between message bubbles
// ============================================================================

import { formatDayLabel } from './messageTime';

export function DayDivider({ iso }: { iso?: string }) {
  const label = formatDayLabel(iso);
  if (!label) return null;
  return (
    <div className="self-center my-1.5 px-2.5 py-0.5 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-full font-body text-xs font-medium text-[var(--fs-muted)]">
      {label}
    </div>
  );
}
