import { memo } from 'react';

export interface BottomNavBadgeProps {
  count: number;
}

/** Unread-count pill, anchored to the top inline-end corner of its relative parent. */
export const BottomNavBadge = memo(function BottomNavBadge({ count }: BottomNavBadgeProps) {
  return (
    <span
      dir="ltr"
      className="js-nav-badge kinetic-number absolute -top-1.5 -end-2.5 z-20 min-w-[18px] h-[18px] px-1 rounded-full text-xs font-bold leading-[18px] justify-center"
      aria-hidden="true"
      style={{
        background: 'var(--fs-accent)',
        color: 'var(--color-ink-on-accent)',
        fontFamily: 'var(--font-mono)',
      }}
    >
      {count > 9 ? '9+' : count}
    </span>
  );
});
