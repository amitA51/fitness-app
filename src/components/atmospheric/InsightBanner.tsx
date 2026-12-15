import { memo } from 'react';
import type { ReactNode } from 'react';
import type { AtmoTone } from './types';

export interface InsightBannerProps {
  tone: AtmoTone;
  icon: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Sleek single-row Coach Insight Banner strip inspired by the reference video's
 * "On track today" / "Training load is balanced" / "Ready for a strength day" card.
 */
export const InsightBanner = memo(function InsightBanner({
  tone,
  icon,
  title,
  subtitle,
  trailing,
  onClick,
  ariaLabel,
  className = '',
}: InsightBannerProps) {
  const inner = (
    <>
      <span className="atmo-insight-ring" aria-hidden="true">
        {icon}
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5 text-start">
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 14.5,
            fontWeight: 700,
            lineHeight: 1.3,
            color: 'var(--fs-ink)',
          }}
        >
          {title}
        </span>
        {subtitle && (
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              fontWeight: 500,
              lineHeight: 1.4,
              color: 'var(--fs-muted)',
            }}
          >
            {subtitle}
          </span>
        )}
      </span>
      {trailing && <span className="shrink-0">{trailing}</span>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        data-atmo={tone}
        aria-label={ariaLabel}
        className={`atmo-insight-banner focus-ring active:scale-[0.985] motion-reduce:active:scale-100 ${className}`}
        style={{ cursor: 'pointer' }}
      >
        {inner}
      </button>
    );
  }

  return (
    <div
      data-atmo={tone}
      role="note"
      aria-label={ariaLabel}
      className={`atmo-insight-banner ${className}`}
    >
      {inner}
    </div>
  );
});

export default InsightBanner;
