import { Activity, Battery, Dumbbell, Moon, Wind } from 'lucide-react';
import { memo } from 'react';
import { parseLocalDate } from '../../../services/analytics/shared';
import { type RecoveryLog, getLegacyRecoveryScore } from '../../../services/bodyStatsService';
import { zoneColor } from '../../../utils/zoneColor';
import { SectionCard } from '../components/SectionCard';
import '../progress.css';
import type { WeeklyRecoveryAverage } from '../types';
import { recoveryGaugeLabel } from './recoveryHelpers';

export const RecoveryWeeklyAvgCard = memo(function RecoveryWeeklyAvgCard({
  weeklyRecovery,
}: {
  weeklyRecovery: WeeklyRecoveryAverage;
}) {
  if (weeklyRecovery.avgScore <= 0) return null;

  return (
    <SectionCard style={{ padding: 20 }}>
      <h3 className="pg-kicker section-title mb-4 flex items-center gap-2">
        <Activity size={14} className="text-[var(--fs-accent-text)]" aria-hidden="true" />
        ממוצע שבועי
      </h3>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="min-w-0 rounded-xl p-3 bg-[var(--fs-surface-2)] border border-[var(--color-border)]">
          <div className="flex items-center gap-1.5 mb-1.5">
            <Moon size={12} className="text-[var(--fs-accent-text)]" aria-hidden="true" />
            <span className="pg-readiness-label">שינה</span>
          </div>
          <div dir="rtl" className="inline-flex items-baseline gap-1">
            <span
              dir="ltr"
              className="kinetic-number text-2xl font-bold leading-[1.05] text-[var(--fs-ink)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {weeklyRecovery.avgSleep}
            </span>
            <span className="text-xs font-semibold text-[var(--fs-muted)]">שע׳</span>
          </div>
          <div className="text-xs text-[var(--fs-muted)] mt-0.5">שינה ממוצעת</div>
        </div>

        <div className="min-w-0 rounded-xl p-3 bg-[var(--fs-surface-2)] border border-[var(--color-border)]">
          <div className="flex items-center gap-1.5 mb-1.5">
            <Battery size={12} style={{ color: zoneColor('neutral') }} aria-hidden="true" />
            <span className="pg-readiness-label">אנרגיה</span>
          </div>
          <div dir="ltr" className="inline-flex items-baseline">
            <span
              className="kinetic-number text-2xl font-bold leading-[1.05] text-[var(--fs-ink)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {weeklyRecovery.avgEnergy}
            </span>
            <span className="text-xs font-semibold text-[var(--fs-muted)]">/5</span>
          </div>
          <div className="text-xs text-[var(--fs-muted)] mt-0.5">אנרגיה ממוצעת</div>
        </div>

        <div className="min-w-0 rounded-xl p-3 bg-[var(--fs-surface-2)] border border-[var(--color-border)]">
          <div className="flex items-center gap-1.5 mb-1.5">
            <Dumbbell size={12} className="text-[var(--atmo-strength-text)]" aria-hidden="true" />
            <span className="pg-readiness-label">כאבי שרירים</span>
          </div>
          <div dir="ltr" className="inline-flex items-baseline">
            <span
              className="kinetic-number text-2xl font-bold leading-[1.05] text-[var(--fs-ink)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {weeklyRecovery.avgSoreness}
            </span>
            <span className="text-xs font-semibold text-[var(--fs-muted)]">/5</span>
          </div>
          <div className="text-xs text-[var(--fs-muted)] mt-0.5">תחושת כאב</div>
        </div>

        <div className="min-w-0 rounded-xl p-3 bg-[var(--fs-surface-2)] border border-[var(--color-border)]">
          <div className="flex items-center gap-1.5 mb-1.5">
            <Wind size={12} style={{ color: zoneColor('neutral') }} aria-hidden="true" />
            <span className="pg-readiness-label">לחץ</span>
          </div>
          <div dir="ltr" className="inline-flex items-baseline">
            <span
              className="kinetic-number text-2xl font-bold leading-[1.05] text-[var(--fs-ink)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {weeklyRecovery.avgStress}
            </span>
            <span className="text-xs font-semibold text-[var(--fs-muted)]">/5</span>
          </div>
          <div className="text-xs text-[var(--fs-muted)] mt-0.5">רמת לחץ</div>
        </div>
      </div>
    </SectionCard>
  );
});

export const RecoveryHistoryCard = memo(function RecoveryHistoryCard({
  sortedHistory,
}: {
  sortedHistory: RecoveryLog[];
}) {
  if (sortedHistory.length === 0) return null;

  return (
    <SectionCard style={{ padding: 20 }}>
      <h3 className="pg-kicker section-title mb-3">היסטוריית התאוששות</h3>
      <div className="flex flex-col gap-2">
        {sortedHistory.slice(0, 7).map((log) => {
          const score = getLegacyRecoveryScore(log);
          return (
            <div
              key={log.id}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[var(--fs-surface-2)] border border-[var(--color-border)]"
            >
              <span className="text-[13px] font-semibold text-[var(--fs-ink)]">
                {parseLocalDate(log.date.slice(0, 10)).toLocaleDateString('he-IL', {
                  day: 'numeric',
                  month: 'short',
                })}
              </span>
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-semibold text-[var(--fs-muted)]">
                  {recoveryGaugeLabel(score.score)}
                </span>
                <div
                  className="size-8 rounded-full flex items-center justify-center font-bold text-[13px] kinetic-number text-[var(--fs-ink)]"
                  dir="ltr"
                  style={{
                    backgroundColor: `color-mix(in srgb, ${score.color} 18%, var(--fs-surface))`,
                    border: `1.5px solid color-mix(in srgb, ${score.color} 55%, var(--color-border))`,
                  }}
                >
                  {score.score}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
});
