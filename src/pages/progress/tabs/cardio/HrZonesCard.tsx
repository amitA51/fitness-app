// The five heart-rate zones, from a measured or age-estimated max HR (and the
// resting HR when there is one), paired with 28-day empirical time-in-zone
// distribution and 80/20 polarization coaching feedback when sessions include HR.

import { HeartPulse, Pencil } from 'lucide-react';
import { useMemo } from 'react';
import { readAthleteProfile } from '../../../../services/intelligence/profile';
import { type CardioPrefs, effectiveHrMax } from '../../../../services/running/cardioPrefs';
import { computeHrZoneDistribution } from '../../../../services/running/hrAnalytics';
import type { WorkoutSession } from '../../../../types';
import { hrZones } from '../../../../utils/cardio/math';
import { SectionCard } from '../../components/SectionCard';
import './progress-cardio.css';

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
      <div className="pc-card-header pc-card-header--spaced">
        <h3 className="pc-title pc-title-row">
          <HeartPulse size={16} aria-hidden="true" className="pc-accent-icon" />
          אזורי דופק
        </h3>
        <button
          type="button"
          className="cta-ghost focus-ring pc-edit-btn"
          aria-label="עריכת אזורי דופק"
          onClick={onEdit}
        >
          <Pencil size={14} aria-hidden="true" className="pc-edit-icon" />
          עריכה
        </button>
      </div>
      {zones.length > 0 && hrMax ? (
        <>
          <ul className="pc-list">
            {zones.map((z, i) => {
              const bucket = distribution?.zones[i];
              const meta = ZONES[i];
              return (
                <li key={z.zone} className="pc-hr-row">
                  <div className="pc-hr-top">
                    <span>
                      אזור{' '}
                      <span dir="ltr" className="kinetic-number">
                        {z.zone}
                      </span>{' '}
                      · {meta?.name}
                      <span className="pc-hr-hint">{meta?.hint}</span>
                    </span>
                    <div className="pc-hr-metrics">
                      <span className="kinetic-number pc-hr-range" dir="ltr">
                        {z.min}–{z.zone < 5 ? z.max - 1 : z.max}
                      </span>
                      {hasEmpirical && bucket && (
                        <span className="pc-hr-sub">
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
                    <div aria-hidden="true" className="pc-hr-track">
                      <div
                        className="pc-hr-fill"
                        style={{
                          background: meta?.color ?? 'var(--fs-accent)',
                          transform: `scaleX(${Math.min(1, Math.max(0, bucket.share))})`,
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
            <div className="pc-pol-panel">
              <div className="pc-pol-header">
                <span className="pc-pol-title">חלוקת מאמץ 80/20 · 28 ימים</span>
                <span className="pc-pol-count">
                  <span className="kinetic-number" dir="ltr">
                    {distribution.runsWithHr}
                  </span>{' '}
                  {distribution.runsWithHr === 1 ? 'ריצה עם דופק' : 'ריצות עם דופק'}
                </span>
              </div>

              {/* Stacked 3-segment polarization bar */}
              <figure className="pc-pol-figure">
                <figcaption className="sr-only">
                  חלוקת מאמץ: קל {distribution.easyPct}%, אזור אפור {distribution.greyZonePct}%,
                  מאומץ {distribution.hardPct}%
                </figcaption>
                <div className="pc-pol-bar" aria-hidden="true">
                  {distribution.easyPct > 0 && (
                    <div
                      className="pc-pol-seg--easy"
                      style={{ width: `${distribution.easyPct}%` }}
                    />
                  )}
                  {distribution.greyZonePct > 0 && (
                    <div
                      className="pc-pol-seg--grey"
                      style={{ width: `${distribution.greyZonePct}%` }}
                    />
                  )}
                  {distribution.hardPct > 0 && (
                    <div
                      className="pc-pol-seg--hard"
                      style={{ width: `${distribution.hardPct}%` }}
                    />
                  )}
                </div>
              </figure>

              <div className="pc-pol-legend">
                <span>
                  קל <span dir="ltr">(Z1–2)</span>:{' '}
                  <strong className="kinetic-number pc-pol-val--easy" dir="ltr">
                    {distribution.easyPct}%
                  </strong>
                </span>
                <span>
                  בינוני <span dir="ltr">(Z3)</span>:{' '}
                  <strong className="kinetic-number pc-pol-val--grey" dir="ltr">
                    {distribution.greyZonePct}%
                  </strong>
                </span>
                <span>
                  מאומץ <span dir="ltr">(Z4–5)</span>:{' '}
                  <strong className="kinetic-number pc-pol-val--hard" dir="ltr">
                    {distribution.hardPct}%
                  </strong>
                </span>
              </div>

              <p className="pc-body-note">{distribution.feedbackHe}</p>
            </div>
          )}

          <p className="pc-muted pc-muted--spaced">
            {hrMax.measured
              ? `לפי דופק מרבי ${hrMax.hrMax} שהזנתם`
              : `לפי דופק מרבי משוער ${hrMax.hrMax} לגיל ${age} (נוסחת Tanaka). אם מדדתם דופק מרבי, הזינו אותו לדיוק.`}
            {prefs.restingHr ? ` ודופק מנוחה ${prefs.restingHr}.` : ''}
          </p>
        </>
      ) : (
        <p className="pc-muted">הוסיפו גיל בפרופיל או הזינו דופק מרבי, ונציג את חמשת האזורים.</p>
      )}
    </SectionCard>
  );
}
