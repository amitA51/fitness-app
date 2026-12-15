// ============================================================================
// SectionCard — the asymmetric, accent-railed surface every Progress section
// repeats.
// ============================================================================

import { ChevronDown } from 'lucide-react';
import type React from 'react';
import { memo, useEffect, useState } from 'react';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import '../progress.css';

interface SectionCardProps {
  children: React.ReactNode;
  /** Render the accent rail on the inline-start edge (default true). */
  rail?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const SectionCard = memo(function SectionCard({
  children,
  rail = true,
  className,
  style,
}: SectionCardProps) {
  return (
    <div className={className ? `pg-section-card ${className}` : 'pg-section-card'} style={style}>
      {rail && <div aria-hidden="true" className="pg-section-rail" />}
      {children}
    </div>
  );
});

export default SectionCard;

// ============================================================================
// AdvancedSection — the ONE progressive-disclosure idiom on Progress.
// ============================================================================

export const AdvancedSection = memo(function AdvancedSection({
  children,
  id,
  label = 'מתקדם',
  defaultOpen = false,
  defaultOpenOnDesktop = false,
  openSignal,
  contentClassName = 'flex flex-col gap-4',
}: {
  children: React.ReactNode;
  /** Unique id — the panel gets `${id}-panel` for aria-controls. */
  id: string;
  label?: string;
  /** Start expanded regardless of viewport (e.g. deep-linked via hash). */
  defaultOpen?: boolean;
  /** On desktop (>= 1024px), start expanded so wide monitors show full analytics immediately. */
  defaultOpenOnDesktop?: boolean;
  /** Incrementing signal that force-expands the panel even if previously collapsed. */
  openSignal?: number;
  /** Optional grid/layout classes for the expanded content container. */
  contentClassName?: string;
}) {
  const isDesktop = useIsDesktop();
  const [userToggle, setUserToggle] = useState<boolean | null>(null);

  useEffect(() => {
    if (defaultOpen || (openSignal !== undefined && openSignal > 0)) {
      setUserToggle(true);
    }
  }, [defaultOpen, openSignal]);

  const open =
    userToggle !== null ? userToggle : defaultOpen || (defaultOpenOnDesktop && isDesktop);

  return (
    <div>
      <button
        type="button"
        onClick={() => setUserToggle((prev) => !(prev !== null ? prev : open))}
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        className="pg-adv-trigger active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
        style={{ minHeight: 44 }}
      >
        {label}
        <ChevronDown
          size={16}
          aria-hidden="true"
          style={{
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.2s var(--ease-out, ease-out)',
          }}
        />
      </button>
      <div id={`${id}-panel`}>
        {open && <div className={`mt-4 ${contentClassName}`}>{children}</div>}
      </div>
    </div>
  );
});
