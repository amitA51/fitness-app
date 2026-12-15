import { Trophy } from 'lucide-react';
import { memo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PersonalRecord } from '../../../types';
import { SectionCard } from '../components/SectionCard';
import '../progress.css';
import { isRecentPR } from '../progressMetrics';
import { exerciseLabel } from '../strengthFormat';

const EMPTY_STEPS = ['בחרו תבנית מוכנה', 'השלימו אימון אחד', 'חזרו לכאן לראות התקדמות'] as const;

export const OverviewEmptyState = memo(function OverviewEmptyState() {
  const navigate = useNavigate();

  return (
    <div className="page-stack pt-1">
      <div className="section-heading">
        <h2 className="section-heading-title">סקירה</h2>
      </div>
      <div className="fs-surface-card-soft border border-[var(--color-border)]">
        <div className="flex flex-col items-center py-8 text-center gap-5 px-2">
          <div className="pg-empty-icon">
            <Trophy size={26} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="grid gap-2 max-w-[300px]">
            <h3
              className="text-2xl font-semibold tracking-[-0.022em] text-[var(--fs-ink)] m-0"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              האימון הראשון פותח את המעקב
            </h3>
            <p className="text-[15px] text-[var(--fs-muted)] m-0 leading-normal tracking-[-0.01em]">
              אחרי האימון הראשון יופיעו כאן סיכום שבועי, רצף, נפח ושיאים.
            </p>
          </div>
          <ol className="pg-empty-steps">
            {EMPTY_STEPS.map((label, i) => (
              <li key={label} className="flex items-center gap-3">
                <span aria-hidden="true" dir="ltr" className="kinetic-number pg-step-badge">
                  {i + 1}
                </span>
                <span className="text-[15px] font-medium tracking-[-0.01em] text-[var(--fs-ink)]">
                  {label}
                </span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={() => navigate('/templates')}
            className="start-workout-btn focus-ring whitespace-nowrap max-w-[300px] motion-reduce:active:scale-100"
          >
            בחרו תבנית והתחילו
          </button>
          <button
            type="button"
            onClick={() => navigate('/workout')}
            className="cta-ghost focus-ring whitespace-nowrap motion-reduce:active:scale-100"
          >
            או אימון ריק
          </button>
        </div>
      </div>
    </div>
  );
});

export const OverviewRecentPRsCard = memo(function OverviewRecentPRsCard({
  latestPRs,
}: {
  latestPRs: PersonalRecord[];
}) {
  if (latestPRs.length === 0) return null;

  return (
    <div className="lg:col-span-5 min-w-0">
      <SectionCard style={{ border: '1px solid var(--color-border)' }}>
        <div className="flex items-center gap-2 mb-3">
          <Trophy size={15} className="text-[var(--fs-accent-text)]" aria-hidden="true" />
          <span className="pg-kicker">שיאים אחרונים</span>
        </div>
        <ul className="list-none m-0 p-0 grid gap-2">
          {latestPRs.map((pr) => {
            const fresh = isRecentPR(pr);
            const displayExercise = exerciseLabel(pr.exerciseName);
            return (
              <li key={pr.id} className={fresh ? 'pg-pr-item pg-pr-item--fresh' : 'pg-pr-item'}>
                <span className="pg-pr-name">
                  <bdi>{displayExercise}</bdi>
                </span>
                <div className="flex items-baseline gap-1.5 shrink-0">
                  {/* Lime dot ONLY when the PR was earned recently (celebration). */}
                  {fresh && (
                    <>
                      <span
                        aria-hidden="true"
                        title="שיא חדש"
                        className="self-center size-2 rounded-full me-0.5"
                        style={{
                          background: 'var(--fs-signal)',
                          border: '1px solid color-mix(in srgb, var(--fs-ink) 28%, transparent)',
                        }}
                      />
                      <span className="sr-only">שיא חדש</span>
                    </>
                  )}
                  <span
                    className="kinetic-number text-[22px] font-bold leading-none tracking-[-0.02em] text-[var(--fs-ink)]"
                    dir="ltr"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {pr.weight}
                  </span>
                  <span
                    className="text-xs font-bold text-[var(--fs-muted)] tracking-[-0.01em] whitespace-nowrap"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    ק״ג ×{' '}
                    <span dir="ltr" className="kinetic-number">
                      {pr.reps}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </SectionCard>
    </div>
  );
});
