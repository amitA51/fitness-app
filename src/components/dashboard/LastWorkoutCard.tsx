// ============================================================================
// LastWorkoutCard — "what did I last do", one tap from its full detail.
// ============================================================================
// The whole card is the link to `/detail/:id` (44px+ target, one obvious tap).
// Chevron points toward the reading direction (left in RTL = forward), matching
// the other dashboard rows. Lime --fs-signal appears ONLY on the PR chip, paired
// with its documented ink token so it reads in all theme modes.

import { Activity, ChevronLeft, Dumbbell, Trophy } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router-dom';
import { UNIT_KM, formatKm } from '../../utils/cardio';
import { formatThousandsDecimal } from '../../utils/formatThousands';
import { formatDuration } from '../../utils/workoutFormatters';
import type { LastWorkoutRecap } from './homeStats';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';

interface LastWorkoutCardProps {
  recap: LastWorkoutRecap;
}

const statStyle: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  fontWeight: 500,
  color: 'var(--fs-muted)',
};

export const LastWorkoutCard = memo(function LastWorkoutCard({ recap }: LastWorkoutCardProps) {
  const isCardioOnly = recap.distanceKm > 0 && recap.volume === 0;

  return (
    <Link
      to={`/detail/${recap.id}`}
      className={`${DASHBOARD_SURFACE_CARD} magnetic-card focus-ring ${TACTILE_PRESS}`}
      aria-label={`האימון האחרון: ${recap.name}, ${recap.dateLabel}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '16px 18px',
        textDecoration: 'none',
        color: 'inherit',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 40,
          height: 40,
          borderRadius: 9999,
          background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface-2))',
          color: 'var(--fs-accent-text)',
          flexShrink: 0,
        }}
      >
        {isCardioOnly ? (
          <Activity size={18} strokeWidth={2} />
        ) : (
          <Dumbbell size={18} strokeWidth={2} />
        )}
      </span>

      <span style={{ minWidth: 0, flex: 1, display: 'grid', gap: 4 }}>
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--fs-muted)',
            lineHeight: 1.25,
          }}
        >
          האימון האחרון · {recap.dateLabel}
        </span>

        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 17,
            lineHeight: 1.2,
            letterSpacing: '-0.015em',
            color: 'var(--fs-ink)',
            overflowWrap: 'anywhere',
          }}
        >
          <bdi>{recap.name}</bdi>
        </span>

        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginBlockStart: 2,
          }}
        >
          {recap.durationSec > 0 && (
            <span style={statStyle}>{formatDuration(recap.durationSec)}</span>
          )}
          {recap.durationSec > 0 && recap.volume > 0 && (
            <span aria-hidden="true" style={statStyle}>
              ·
            </span>
          )}
          {recap.volume > 0 && (
            <span style={statStyle}>
              <span
                dir="ltr"
                className="kinetic-number"
                style={{ fontWeight: 700, color: 'var(--fs-ink)' }}
              >
                {formatThousandsDecimal(Math.round(recap.volume))}
              </span>{' '}
              ק״ג
            </span>
          )}
          {recap.distanceKm > 0 && (
            <span style={statStyle}>
              {(recap.durationSec > 0 || recap.volume > 0) && (
                <span aria-hidden="true" style={{ marginInlineEnd: 8 }}>
                  ·
                </span>
              )}
              <span
                dir="ltr"
                className="kinetic-number"
                style={{ fontWeight: 700, color: 'var(--fs-ink)' }}
              >
                {formatKm(recap.distanceKm)}
              </span>{' '}
              {UNIT_KM}
            </span>
          )}
          {recap.prCount > 0 && (
            <span
              className="inline-flex items-center gap-1"
              style={{
                padding: '2px 8px',
                borderRadius: 'var(--radius-full)',
                background: 'var(--fs-signal)',
                color: 'var(--color-on-mustard)',
                fontFamily: 'var(--font-body)',
                fontSize: 11.5,
                fontWeight: 700,
                lineHeight: 1.3,
              }}
            >
              <Trophy size={11} strokeWidth={2.3} aria-hidden="true" />
              {recap.prCount === 1 ? (
                'שיא חדש'
              ) : (
                <>
                  <span dir="ltr" className="kinetic-number">
                    {recap.prCount}
                  </span>{' '}
                  שיאים חדשים
                </>
              )}
            </span>
          )}
        </span>
      </span>

      <ChevronLeft
        size={18}
        aria-hidden="true"
        className="ltr:rotate-180"
        style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
      />
    </Link>
  );
});

export default LastWorkoutCard;
