import type { CSSProperties } from 'react';
import type { ProgramExtras } from '../../../types';

const coachPillBase: CSSProperties = {
  padding: '5px 11px',
  borderRadius: 9999,
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: '-0.01em',
  background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
  border: '1px solid color-mix(in srgb, var(--fs-accent) 22%, transparent)',
  color: 'var(--fs-accent-2)',
};

const coachPillStrong: CSSProperties = {
  ...coachPillBase,
  background: 'color-mix(in srgb, var(--fs-accent) 20%, var(--fs-surface))',
  border: '1px solid color-mix(in srgb, var(--fs-accent) 36%, transparent)',
};

function PrescPill({
  label,
  value,
  strong = false,
}: {
  label?: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <span style={strong ? coachPillStrong : coachPillBase}>
      {label ? `${label} ` : ''}
      <bdi dir="ltr">{value}</bdi>
    </span>
  );
}

/**
 * Surfaces the structured program prescription under the exercise title
 * (rep range, RPE arrow, rest range, sets, warmup count, intensity technique).
 */
export function PrescriptionBlock({ extras }: { extras: ProgramExtras }) {
  const {
    repRange,
    earlyRpe,
    lastRpe,
    rpeTarget,
    restRange,
    warmupSets,
    warmupRange,
    workingSets,
    intensityTechnique,
  } = extras;

  const rpeText =
    earlyRpe && lastRpe
      ? `RPE ${earlyRpe}→${lastRpe}`
      : typeof rpeTarget === 'number'
        ? `RPE ${rpeTarget}`
        : null;

  const hasWarmup = typeof warmupSets === 'number' && warmupSets > 0;
  const warmupValue = warmupRange && warmupRange.length > 0 ? warmupRange : `×${warmupSets}`;
  const hasWorkingSets = typeof workingSets === 'number' && workingSets > 0;
  const hasPills = Boolean(
    repRange || rpeText || restRange || hasWarmup || hasWorkingSets || intensityTechnique
  );
  if (!hasPills) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {repRange && <PrescPill label="חזרות" value={repRange} />}
        {rpeText && <PrescPill value={rpeText} />}
        {restRange && <PrescPill label="מנוחה" value={restRange} />}
        {hasWorkingSets && <PrescPill label="סטים" value={`×${workingSets}`} />}
        {hasWarmup && <PrescPill label="חימום" value={warmupValue} />}
        {intensityTechnique && (
          <span style={coachPillStrong}>
            סט אחרון · <bdi dir="auto">{intensityTechnique}</bdi>
          </span>
        )}
      </div>
    </div>
  );
}
