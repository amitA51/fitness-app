import { CheckCircle2, Clock, Gauge, Trophy } from 'lucide-react';
import { ActivityIcon } from '../../../components/cardio/ActivityIcon';
import { RUN_TYPE_LABELS } from '../../../utils/cardio/activities';
import {
  UNIT_KM,
  type ValueWithUnit,
  cardioDistance,
  formatClock,
} from '../../../utils/cardio/format';
import type { CardioEffort } from '../../../utils/cardio/session';
import type { RecordHit } from '../../../utils/cardio/stats';
import type { CardioSummary } from './detailModel';

interface CardioHeroSectionProps {
  primary: CardioEffort;
  summary: CardioSummary;
  title: string;
  mixed: boolean;
  multi: boolean;
  effortsCount: number;
  fromStrava: boolean;
  justSaved: boolean;
  records: readonly RecordHit[];
  dist: ValueWithUnit | null;
  pace: ValueWithUnit | null;
  paceLabel: string;
}

export function CardioHeroSection({
  primary,
  summary,
  title,
  mixed,
  multi,
  effortsCount,
  fromStrava,
  justSaved,
  records,
  dist,
  pace,
  paceLabel,
}: CardioHeroSectionProps) {
  const heroHasPrimaryTray = dist !== null || pace !== null;

  const prContent = (
    <>
      <span className="cardio-pr-badge">
        <Trophy size={15} strokeWidth={2.25} aria-hidden="true" className="shrink-0" />
        <strong>{justSaved ? 'שיא אישי חדש!' : 'שיא אישי'}</strong>
      </span>
      <div className="cardio-pr-list">
        {records.map((r) => {
          const longest = cardioDistance(primary.activity, r.distanceKm);
          return (
            <span key={`${r.kind}-${r.distanceKm}`} className="cardio-pr-item">
              {r.kind === 'longest' ? (
                <>
                  המרחק הארוך ביותר שלכם:{' '}
                  <span dir="ltr" className="kinetic-number tabular-nums font-bold">
                    {longest?.value}
                  </span>{' '}
                  {longest?.unit ?? UNIT_KM}
                </>
              ) : (
                <>
                  {r.label} ב־
                  <span dir="ltr" className="kinetic-number tabular-nums font-bold">
                    {formatClock(r.seconds)}
                  </span>
                </>
              )}
            </span>
          );
        })}
      </div>
    </>
  );

  return (
    <>
      {justSaved && records.length === 0 && (
        <output className="cardio-banner cardio-banner--saved">
          <div className="flex items-center gap-2">
            <CheckCircle2
              size={18}
              aria-hidden="true"
              className="shrink-0"
              style={{ color: 'var(--fs-accent-text)' }}
            />
            <strong>האימון נשמר.</strong>
          </div>
          <span className="text-sm" style={{ color: 'var(--fs-muted)' }}>
            האימון נכנס להיסטוריה, ללוח השנה ולספירת השבוע.
          </span>
        </output>
      )}

      {records.length > 0 &&
        (justSaved ? (
          <output className="cardio-banner" data-tone="record">
            {prContent}
          </output>
        ) : (
          <div className="cardio-banner" data-tone="record">
            {prContent}
          </div>
        ))}

      <section data-atmo="cardio" className="atmo-hero-card flex flex-col gap-4" aria-label="סיכום">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="atmo-pill">
            <ActivityIcon activity={primary.activity} size={15} />
            {title}
            {!mixed && primary.runType && ` · ${RUN_TYPE_LABELS[primary.runType]}`}
          </span>
          {fromStrava && (
            <span
              className="text-xs font-semibold px-2.5 py-1 rounded-full"
              style={{
                background: 'var(--fs-surface-2)',
                color: 'var(--fs-muted)',
                fontFamily: 'var(--font-body)',
              }}
            >
              מ־<bdi dir="ltr">Strava</bdi>
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <p className="cardio-detail-big">
            <span dir="ltr" className="cardio-detail-big-value kinetic-number tabular-nums">
              {dist ? dist.value : formatClock(summary.durationSec)}
            </span>
            {dist && <span className="cardio-detail-big-unit">{dist.unit}</span>}
          </p>
          {!dist && multi && (
            <p className="cardio-detail-sub">
              <span dir="ltr" className="kinetic-number tabular-nums font-bold">
                {effortsCount}
              </span>{' '}
              חלקים
            </p>
          )}
        </div>

        {heroHasPrimaryTray && (
          <ul
            className="atmo-kpi-tray list-none m-0 p-0"
            aria-label="מדדים עיקריים"
            style={{
              gridTemplateColumns:
                dist !== null && pace !== null ? 'repeat(2, minmax(0, 1fr))' : '1fr',
            }}
          >
            {dist !== null && (
              <li className="atmo-kpi-cell">
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
                >
                  <Clock size={13} aria-hidden="true" />
                  זמן
                </span>
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-2xl font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                >
                  {formatClock(summary.durationSec)}
                </span>
              </li>
            )}
            {pace !== null && (
              <li className="atmo-kpi-cell">
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
                >
                  <Gauge size={13} aria-hidden="true" />
                  {paceLabel}
                </span>
                <span className="inline-flex items-baseline gap-1.5 flex-wrap">
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums text-2xl font-bold"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--atmo-text)' }}
                  >
                    {pace.value}
                  </span>
                  <span className="text-xs font-medium" style={{ color: 'var(--fs-muted)' }}>
                    {pace.unit}
                  </span>
                </span>
              </li>
            )}
          </ul>
        )}
      </section>
    </>
  );
}
