// HistorySessionRow — canonical, identical-across-modes expandable session card.

import { ChevronDown, ChevronUp, Clock } from 'lucide-react';
import { memo } from 'react';
import type { WorkoutSession } from '../../../types';
import {
  cardioEffortsOf,
  isCardioSession,
  sessionCardioTotals,
} from '../../../utils/cardio/session';
import { formatDate, formatDuration, formatVolume } from '../../../utils/workoutFormatters';
import { CardioEffortLine } from '../../cardio/CardioEffortLine';
import { Card } from '../../ui/Card';
import { HistoryExerciseLine } from './HistoryExerciseLine';
import { MAX_EXPANDED_EXERCISES, completedSetCount, sessionTitle } from './workoutHistoryHelpers';

interface HistorySessionRowProps {
  session: WorkoutSession;
  isExpanded: boolean;
  onToggle: (id: string) => void;
  onDetails: (session: WorkoutSession) => void;
}

export const HistorySessionRow = memo(function HistorySessionRow({
  session,
  isExpanded,
  onToggle,
  onDetails,
}: HistorySessionRowProps) {
  const exercises = session.exercises || [];
  const hasExercises = exercises.length > 0;
  const today = formatDate(session.date || session.startTime) === 'היום';
  const durationLabel = session.duration > 0 ? formatDuration(session.duration) : '--';
  const sets = completedSetCount(session);
  const visibleExercises = exercises.slice(0, MAX_EXPANDED_EXERCISES);
  const cardioOnly = isCardioSession(session);
  const cardioTotals = cardioOnly ? sessionCardioTotals(session) : null;
  const firstCardio = cardioOnly ? cardioEffortsOf(session)[0] : undefined;
  const detailsId = `workout-row-${session.id}`;

  return (
    <Card variant="elevated" asymmetric noPadding className="magnetic-card fs-accent-rail">
      {/* Expandable header — the primary row interaction */}
      <button
        type="button"
        onClick={() => onToggle(session.id)}
        aria-expanded={isExpanded}
        aria-controls={detailsId}
        className="focus-ring w-full text-start bg-transparent border-0 cursor-pointer px-4 py-3.5 min-h-11 flex items-center gap-2.5 text-inherit transition-colors hover:bg-[var(--fs-overlay-hover)]"
      >
        <div className="flex-1 min-w-0">
          <div
            className="text-xs font-medium tracking-[-0.01em] mb-0.5"
            style={{
              fontFamily: 'var(--font-body)',
              color: today ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
            }}
          >
            {formatDate(session.date || session.startTime)}
          </div>
          <div
            className="line-clamp-1 font-semibold text-[17px] leading-[1.15] tracking-[0.01em]"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
          >
            {sessionTitle(session)}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className="text-xs font-semibold tracking-[-0.01em] whitespace-nowrap"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
          >
            {cardioTotals && firstCardio ? (
              <CardioEffortLine
                effort={{
                  activity: firstCardio.activity,
                  distanceKm: cardioTotals.distanceKm,
                  durationSec: cardioTotals.durationSec,
                }}
                withPace={false}
              />
            ) : (
              <>
                {exercises.length} תרגילים
                <span className="mx-1" style={{ color: 'var(--fs-muted)' }}>
                  ·
                </span>
                <span
                  style={{ color: 'var(--fs-accent-text)' }}
                  className="kinetic-number"
                  dir="ltr"
                >
                  {formatVolume(session.totalVolume || 0)}
                </span>{' '}
                ק״ג
              </>
            )}
          </span>
          {hasExercises &&
            (isExpanded ? (
              <ChevronUp size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            ) : (
              <ChevronDown size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            ))}
        </div>
      </button>

      {/* Expanded body */}
      {isExpanded && (
        <div
          id={detailsId}
          className="px-4 pt-2.5 pb-3.5"
          style={{ borderTop: '1px solid var(--color-border)' }}
        >
          {/* Secondary stats strip */}
          <div
            className="flex items-center gap-3.5 mb-2 text-xs tracking-[-0.01em]"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
          >
            <span className="inline-flex items-center gap-1">
              <Clock size={12} aria-hidden="true" />
              {durationLabel}
            </span>
            {!cardioOnly && <span>{sets} סטים</span>}
          </div>

          {hasExercises &&
            visibleExercises.map((ex, i) => (
              <HistoryExerciseLine
                key={ex.id || `${session.id}-ex-${i}`}
                exercise={ex}
                withDivider={i < visibleExercises.length - 1}
              />
            ))}

          {exercises.length > MAX_EXPANDED_EXERCISES && (
            <div
              className="text-xs text-center py-1.5"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
            >
              +{exercises.length - MAX_EXPANDED_EXERCISES} תרגילים נוספים
            </div>
          )}

          <button
            type="button"
            onClick={() => onDetails(session)}
            className="focus-ring block w-full mt-2.5 p-2.5 min-h-11 text-[13px] font-semibold tracking-[-0.01em] cursor-pointer text-center transition-colors hover:bg-[var(--fs-surface-2)]"
            style={{
              background: 'var(--fs-bg)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-md, 8px)',
              fontFamily: 'var(--font-body)',
              color: 'var(--fs-link)',
            }}
          >
            לפרטים מלאים ←
          </button>
        </div>
      )}
    </Card>
  );
});
