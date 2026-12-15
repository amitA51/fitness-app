import { m } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { memo } from 'react';
import { BottomNavBadge } from './BottomNavBadge';

export interface BottomNavTabVisualProps {
  icon: LucideIcon;
  label: string;
  isActive: boolean;
  reduced: boolean;
  badgeCount?: number;
}

/**
 * Shared inner visual — always-on icon/label cluster.
 * The active background uses a Framer Motion `layoutId` spring underlay so the
 * pill glides on the GPU compositor with zero width/height CSS transitions.
 */
export const BottomNavTabVisual = memo(function BottomNavTabVisual({
  icon: Icon,
  label,
  isActive,
  reduced,
  badgeCount = 0,
}: BottomNavTabVisualProps) {
  return (
    <span
      data-nav-slot
      data-active={isActive ? 'true' : undefined}
      className="relative z-10 inline-flex flex-col items-center justify-center gap-0.5 whitespace-nowrap"
      style={{ padding: '6px 12px', minWidth: 56, borderRadius: 999 }}
    >
      {isActive && (
        <m.span
          layoutId="bottom-nav-active-pill"
          aria-hidden="true"
          className="nav-liquid-pill"
          transition={reduced ? { duration: 0 } : { type: 'spring', bounce: 0, duration: 0.3 }}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 0,
            borderRadius: 999,
            background: 'var(--nav-pill-bg)',
            boxShadow: 'var(--nav-pill-shadow), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
            pointerEvents: 'none',
          }}
        />
      )}
      <span className="relative z-10 inline-flex">
        <Icon
          data-nav-icon
          size={20}
          strokeWidth={isActive ? 2.25 : 1.7}
          className="transition-colors duration-150"
          style={{ color: isActive ? 'var(--nav-pill-text)' : 'var(--nav-icon-inactive)' }}
          aria-hidden="true"
        />
        {badgeCount > 0 && <BottomNavBadge count={badgeCount} />}
      </span>
      <span
        className="relative z-10 text-[11px] leading-none transition-colors duration-150 inline-flex items-center gap-1"
        style={{
          fontFamily: 'var(--font-body)',
          color: isActive ? 'var(--nav-pill-text)' : 'var(--nav-label-inactive)',
          fontWeight: isActive ? 700 : 500,
          letterSpacing: 'normal',
        }}
      >
        {isActive && (
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: 4,
              height: 4,
              borderRadius: '50%',
              background: 'var(--nav-pill-text)',
            }}
          />
        )}
        {label}
      </span>
    </span>
  );
});
