import { Heart } from 'lucide-react';
import { type HrZone, hrZoneOf } from '../../../utils/cardio/math';

const ZONE_NAMES = ['', 'התאוששות', 'קל', 'בינוני', 'מאומץ', 'מקסימלי'] as const;

const ZONE_BAR_COLOR: Record<number, string> = {
  1: 'var(--fs-muted)',
  2: 'var(--fs-accent-2)',
  3: 'var(--fs-accent)',
  4: 'var(--fs-warn)',
  5: 'var(--color-error)',
};

interface CardioHrZonesCardProps {
  avgHr: number;
  maxHr: number | null;
  zones: readonly HrZone[];
}

export function CardioHrZonesCard({ avgHr, maxHr, zones }: CardioHrZonesCardProps) {
  if (zones.length === 0) return null;
  const avgZone = hrZoneOf(avgHr, zones);
  const peakZone = hrZoneOf(maxHr, zones);

  return (
    <section aria-labelledby="cardio-hr-zones-title" className="cardio-hr-zones">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Heart size={16} aria-hidden="true" style={{ color: 'var(--fs-accent-2)' }} />
          <h2 id="cardio-hr-zones-title" className="cardio-section-title m-0">
            אזורי דופק
          </h2>
        </div>
        {avgZone && (
          <span className="cardio-accent-pill">
            ממוצע: אזור{' '}
            <span dir="ltr" className="kinetic-number tabular-nums font-bold">
              {avgZone}
            </span>{' '}
            · {ZONE_NAMES[avgZone]}
          </span>
        )}
      </div>

      <ul className="cardio-hr-zone-list">
        {zones.map((z) => {
          const isAvg = avgZone === z.zone;
          const isPeak = peakZone === z.zone && peakZone !== avgZone;
          const isReached = avgZone !== null && z.zone <= (peakZone ?? avgZone);
          // Fill proportion inside the zone track: active avg zone fills proportionally
          // to where avgHr sits in the zone (min 48%), reached lower zones fill softly,
          // unreached zones show a quiet baseline sliver (12%).
          let fillRatio = 0.12;
          if (isAvg) {
            const span = Math.max(1, z.max - z.min);
            const pos = Math.min(1, Math.max(0, (avgHr - z.min) / span));
            fillRatio = 0.48 + pos * 0.52;
          } else if (isPeak) {
            fillRatio = 0.62;
          } else if (isReached && avgZone !== null && z.zone < avgZone) {
            fillRatio = 0.34;
          }

          return (
            <li
              key={z.zone}
              className="cardio-hr-zone-row"
              data-active={isAvg ? 'true' : undefined}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-xs font-bold min-w-[20px]"
                  style={{ color: isAvg ? 'var(--fs-accent-text)' : 'var(--fs-muted)' }}
                >
                  Z{z.zone}
                </span>
                <span
                  className="truncate"
                  style={{
                    fontWeight: isAvg ? 700 : 500,
                    color: isAvg ? 'var(--fs-ink)' : 'var(--fs-muted)',
                  }}
                >
                  {ZONE_NAMES[z.zone]}
                </span>
              </span>
              <span className="cardio-hr-zone-bar" aria-hidden="true">
                <span
                  className="cardio-hr-zone-fill"
                  style={{
                    background: ZONE_BAR_COLOR[z.zone] ?? 'var(--fs-accent)',
                    opacity: isAvg ? 1 : isPeak ? 0.72 : isReached ? 0.42 : 0.2,
                    transform: `scaleX(${fillRatio.toFixed(3)})`,
                  }}
                />
              </span>
              <span
                dir="ltr"
                className="kinetic-number tabular-nums text-xs whitespace-nowrap"
                style={{
                  fontWeight: isAvg ? 700 : 500,
                  color: isAvg ? 'var(--fs-ink)' : 'var(--fs-muted)',
                }}
              >
                {z.min}–{z.max}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
