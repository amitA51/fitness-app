// The five heart-rate zones, from a measured or age-estimated max HR (and the
// resting HR when there is one), paired with 28-day empirical time-in-zone
// distribution and 80/20 polarization coaching feedback when sessions include HR.

import { HeartPulse, Pencil } from 'lucide-react';
import { useMemo } from 'react';
import { readAthleteProfile } from '../../../../services/intelligence/profile';
import { type CardioPrefs, effectiveHrMax } from '../../../../services/running/cardioPrefs';
import { computeHrZoneDistribution } from '../../../../services/running/hrAnalytics';
import type { WorkoutSession } from '../../../../types';
import { hrZones } from '../../../../utils/cardio';
import { SectionCard } from '../../components/SectionCard';
import { mutedStyle, rowStyle, titleStyle } from './styles';

const ZONES = [
  { name: 'התאוששות', hint: 'הליכה, חימום', color: 'var(--fs-muted)' },
  { name: 'קל', hint: 'אפשר לנהל שיחה', color: 'var(--fs-accent)' },
  { name: 'בינוני', hint: 'מדברים במשפטים קצרים', color: 'var(--fs-warn)' },
  { name: 'מאומץ', hint: 'טמפו, קשה לדבר', color: 'var(--fs-accent-2)' },
  { name: 'מקסימלי', hint: 'ספרינטים קצרים', color: 'var(--color-error)' },
] as const;

export function HrZonesCard({
  prefs,
  onEdit,
  sessions,
}: {
  prefs: CardioPrefs;
  onEdit: () => void;
  /** Optional sessions used to compute 28-day empirical time-in-zone & 80/20 polarization. */
  sessions?: WorkoutSession[];
}) {
  const age = readAthleteProfile().age;
  const hrMax = effectiveHrMax(prefs, age);
  const zones = useMemo(
    () => (hrMax ? hrZones(hrMax.hrMax, prefs.restingHr) : []),
    [hrMax, prefs.restingHr]
  );

  const distribution = useMemo(
    () =>
      sessions && hrMax
        ? computeHrZoneDistribution(sessions, {
            hrMax: hrMax.hrMax,
            restingHr: prefs.restingHr,
          })
        : null,
    [sessions, hrMax, prefs.restingHr]
  );

  const hasEmpirical = Boolean(distribution && distribution.totalClassifiedSec > 0);

  return (
    <SectionCard>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          marginBottom: 6,
        }}
      >
        <h3 style={{ ...titleStyle, display: 'flex', alignItems: 'center', gap: 8 }}>
          <HeartPulse size={16} aria-hidden="true" style={{ color: 'var(--fs-accent-2)' }} />
          אזורי דופק
        </h3>
        <button
          type="button"
          className="cta-ghost focus-ring"
          style={{ minHeight: 44, paddingInline: 8 }}
          onClick={onEdit}
        >
          <Pencil size={14} aria-hidden="true" style={{ marginInlineEnd: 6 }} />
          עריכה
        </button>
      </div>
      {zones.length > 0 && hrMax ? (
        <>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {zones.map((z, i) => {
              const bucket = distribution?.zones[i];
              const meta = ZONES[i];
              return (
                <li
                  key={z.zone}
                  style={{
                    ...rowStyle,
                    display: 'grid',
                    gap: 6,
                    alignItems: 'stretch',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <span>
                      אזור <span className="kinetic-number">{z.zone}</span> · {meta?.name}
                      <span style={{ display: 'block', fontSize: 13, color: 'var(--fs-muted)' }}>
                        {meta?.hint}
                      </span>
                    </span>
                    <div style={{ textAlign: 'end', flexShrink: 0 }}>
                      <span className="kinetic-number" dir="ltr" style={{ fontWeight: 600 }}>
                        {z.min}–{z.zone < 5 ? z.max - 1 : z.max}
                      </span>
                      {hasEmpirical && bucket && (
                        <span
                          style={{
                            display: 'block',
                            fontSize: 12,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          <span className="kinetic-number" dir="ltr">
                            {bucket.pct}%
                          </span>{' '}
                          ·{' '}
                          <span className="kinetic-number" dir="ltr">
                            {bucket.minutes}
                          </span>{' '}
                          דק׳
                        </span>
                      )}
                    </div>
                  </div>
                  {hasEmpirical && bucket && (
                    <div
                      aria-hidden="true"
                      style={{
                        height: 6,
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--fs-surface-2)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: '100%',
                          borderRadius: 'inherit',
                          background: meta?.color ?? 'var(--fs-accent)',
                          transform: `scaleX(${Math.min(1, Math.max(0, bucket.share))})`,
                          transformOrigin: '100% 50%',
                          transition: 'transform 0.35s var(--ease-out, ease-out)',
                        }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {/* 80/20 polarization breakdown over 28 days */}
          {hasEmpirical && distribution && (
            <div
              style={{
                marginTop: 12,
                padding: '12px 14px',
                borderRadius: 'var(--radius-lg)',
                background: 'var(--fs-surface-2)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--fs-heading)',
                  }}
                >
                  חלוקת מאמץ 80/20 · 28 ימים
                </span>
                <span
                  style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--fs-muted)' }}
                >
                  <span className="kinetic-number" dir="ltr">
                    {distribution.runsWithHr}
                  </span>{' '}
                  {distribution.runsWithHr === 1 ? 'ריצה עם דופק' : 'ריצות עם דופק'}
                </span>
              </div>

              {/* Stacked 3-segment polarization bar */}
              <div
                role="img"
                aria-label={`קל ${distribution.easyPct}%, אזור אפור ${distribution.greyZonePct}%, מאומץ ${distribution.hardPct}%`}
                style={{
                  display: 'flex',
                  height: 8,
                  borderRadius: 'var(--radius-full)',
                  overflow: 'hidden',
                  background: 'var(--fs-surface)',
                }}
              >
                {distribution.easyPct > 0 && (
                  <div
                    style={{
                      width: `${distribution.easyPct}%`,
                      background: 'var(--fs-accent)',
                    }}
                  />
                )}
                {distribution.greyZonePct > 0 && (
                  <div
                    style={{
                      width: `${distribution.greyZonePct}%`,
                      background: 'var(--fs-warn)',
                    }}
                  />
                )}
                {distribution.hardPct > 0 && (
                  <div
                    style={{
                      width: `${distribution.hardPct}%`,
                      background: 'var(--color-error)',
                    }}
                  />
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  color: 'var(--fs-muted)',
                }}
              >
                <span>
                  קל (Z1–2):{' '}
                  <strong
                    className="kinetic-number"
                    dir="ltr"
                    style={{ color: 'var(--fs-accent-text)' }}
                  >
                    {distribution.easyPct}%
                  </strong>
                </span>
                <span>
                  בינוני (Z3):{' '}
                  <strong className="kinetic-number" dir="ltr" style={{ color: 'var(--fs-warn)' }}>
                    {distribution.greyZonePct}%
                  </strong>
                </span>
                <span>
                  מאומץ (Z4–5):{' '}
                  <strong
                    className="kinetic-number"
                    dir="ltr"
                    style={{ color: 'var(--color-error-fg)' }}
                  >
                    {distribution.hardPct}%
                  </strong>
                </span>
              </div>

              <p style={{ ...mutedStyle, color: 'var(--fs-ink)' }}>{distribution.feedbackHe}</p>
            </div>
          )}

          <p style={{ ...mutedStyle, marginTop: 8 }}>
            {hrMax.measured
              ? `לפי דופק מרבי ${hrMax.hrMax} שהזנתם`
              : `לפי דופק מרבי משוער ${hrMax.hrMax} לגיל ${age} (נוסחת Tanaka). אם מדדתם דופק מרבי, הזינו אותו לדיוק.`}
            {prefs.restingHr ? ` ודופק מנוחה ${prefs.restingHr}.` : ''}
          </p>
        </>
      ) : (
        <p style={mutedStyle}>הוסיפו גיל בפרופיל או הזינו דופק מרבי, ונציג את חמשת האזורים.</p>
      )}
    </SectionCard>
  );
}
