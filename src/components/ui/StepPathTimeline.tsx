// ============================================================================
// StepPathTimeline — faithful Fresh Steel / Obsidian replication of
// Scrolltide's "Step Path": ordered milestones joined by an animated dashed
// SVG path with a traveling mint pulse gliding from node to node.
// Supports both vertical (onboarding steps) and horizontal (mesocycle blocks).
// ============================================================================

import { m } from 'framer-motion';
import { Check } from 'lucide-react';
import { memo } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface StepPathItem {
  id: string;
  badge: string;
  label: string;
  sublabel?: string;
  status?: 'done' | 'current' | 'upcoming';
}

export interface StepPathTimelineProps {
  items: readonly StepPathItem[];
  orientation?: 'vertical' | 'horizontal';
  ariaLabel?: string;
}

export const StepPathTimeline = memo(function StepPathTimeline({
  items,
  orientation = 'vertical',
  ariaLabel,
}: StepPathTimelineProps) {
  const reduced = useReducedMotion();

  if (orientation === 'horizontal') {
    const halfColPct = items.length > 0 ? 50 / items.length : 25;
    return (
      <ol
        aria-label={ariaLabel}
        style={{
          position: 'relative',
          listStyle: 'none',
          margin: 0,
          padding: '8px 0 4px',
          display: 'grid',
          gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
          gap: 8,
        }}
      >
        {/* Connecting animated dashed path behind milestone nodes */}
        {items.length > 1 && (
          <svg
            aria-hidden="true"
            className="rtl:-scale-x-100"
            viewBox="0 0 200 12"
            preserveAspectRatio="none"
            style={{
              position: 'absolute',
              top: 17,
              insetInline: `${halfColPct}%`,
              width: `${100 - halfColPct * 2}%`,
              height: 12,
              pointerEvents: 'none',
              zIndex: 0,
            }}
          >
            <line
              x1="0"
              y1="6"
              x2="200"
              y2="6"
              stroke="var(--fs-surface-2)"
              strokeWidth="2.5"
              strokeDasharray="6 6"
              strokeLinecap="round"
            />
            <line
              className="step-path-dash"
              x1="0"
              y1="6"
              x2="200"
              y2="6"
              stroke="var(--fs-accent)"
              strokeWidth="2.5"
              strokeDasharray="8 24"
              strokeLinecap="round"
              opacity={0.9}
            />
          </svg>
        )}

        {items.map((item, idx) => {
          const isDone = item.status === 'done';
          const isCurrent = item.status === 'current';
          return (
            <m.li
              key={item.id}
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                reduced
                  ? { duration: 0 }
                  : { duration: 0.28, delay: idx * 0.08, ease: [0.16, 1, 0.3, 1] }
              }
              style={{
                position: 'relative',
                zIndex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 5,
                minWidth: 0,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9999,
                  display: 'grid',
                  placeItems: 'center',
                  background: isDone
                    ? 'var(--fs-accent)'
                    : isCurrent
                      ? 'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))'
                      : 'var(--fs-surface)',
                  border:
                    isDone || isCurrent
                      ? '2px solid var(--fs-accent)'
                      : '1.5px solid var(--color-border-strong)',
                  color: isDone
                    ? 'var(--color-ink-on-accent)'
                    : isCurrent
                      ? 'var(--fs-accent-text)'
                      : 'var(--fs-muted)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  fontWeight: 700,
                  boxShadow: isCurrent
                    ? '0 0 14px color-mix(in srgb, var(--fs-accent) 36%, transparent)'
                    : 'none',
                }}
              >
                {isDone ? <Check size={14} strokeWidth={2.8} /> : item.badge}
              </span>
              <span
                className="truncate max-w-full"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: isCurrent || isDone ? 700 : 500,
                  color: isCurrent || isDone ? 'var(--fs-ink)' : 'var(--fs-muted)',
                }}
              >
                {item.label}
              </span>
              {item.sublabel && (
                <span
                  dir="ltr"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 10,
                    color: 'var(--fs-muted)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {item.sublabel}
                </span>
              )}
            </m.li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol
      aria-label={ariaLabel}
      style={{
        position: 'relative',
        listStyle: 'none',
        margin: 0,
        padding: 0,
        display: 'grid',
        gap: 14,
      }}
    >
      {/* Vertical animated dashed path running through the center of the step nodes */}
      {items.length > 1 && (
        <svg
          aria-hidden="true"
          viewBox="0 0 12 100"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            insetInlineStart: 9,
            top: 16,
            bottom: 16,
            width: 12,
            height: 'calc(100% - 32px)',
            pointerEvents: 'none',
            zIndex: 0,
          }}
        >
          <line
            x1="6"
            y1="0"
            x2="6"
            y2="100"
            stroke="color-mix(in srgb, var(--fs-accent) 24%, var(--fs-surface-2))"
            strokeWidth="2"
            strokeDasharray="5 5"
            strokeLinecap="round"
          />
          <line
            className="step-path-dash"
            x1="6"
            y1="0"
            x2="6"
            y2="100"
            stroke="var(--fs-accent)"
            strokeWidth="2.2"
            strokeDasharray="8 24"
            strokeLinecap="round"
          />
        </svg>
      )}

      {items.map((step, idx) => (
        <m.li
          key={step.id}
          initial={reduced ? false : { opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={
            reduced
              ? { duration: 0 }
              : { duration: 0.28, delay: idx * 0.08, ease: [0.16, 1, 0.3, 1] }
          }
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 30,
              height: 30,
              flexShrink: 0,
              borderRadius: 999,
              background:
                step.status === 'current'
                  ? 'color-mix(in srgb, var(--fs-accent) 20%, var(--fs-surface))'
                  : 'var(--fs-surface)',
              border:
                step.status === 'current'
                  ? '1.5px solid var(--fs-accent)'
                  : '1.5px solid color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
              color: 'var(--fs-accent-text)',
              fontFamily: 'var(--font-mono)',
              fontSize: 12.5,
              fontWeight: 700,
              boxShadow:
                step.status === 'current'
                  ? '0 0 12px color-mix(in srgb, var(--fs-accent) 30%, transparent)'
                  : 'none',
            }}
          >
            {step.badge}
          </span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              fontWeight: 500,
              color: 'var(--fs-ink)',
              lineHeight: 1.35,
              letterSpacing: '-0.01em',
            }}
          >
            {step.label}
          </span>
        </m.li>
      ))}
    </ol>
  );
});

export default StepPathTimeline;
