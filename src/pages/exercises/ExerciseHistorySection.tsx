import { AlertCircle, Dumbbell, Trophy } from 'lucide-react';
import { memo } from 'react';
import { fmtDate } from '../../utils/dateUtils';
import { type ExerciseHistorySummary, formatWeight } from './catalogIndex';
import './exercisesPage.css';

interface ExerciseHistorySectionProps {
  history?: ExerciseHistorySummary | undefined;
  sessionsError: string | null;
  onRetrySessions: () => void;
}

export const ExerciseHistorySection = memo(function ExerciseHistorySection({
  history,
  sessionsError,
  onRetrySessions,
}: ExerciseHistorySectionProps) {
  const hasPersonalBest = Boolean(
    history && (history.bestWeighted || history.bestReps || history.bestDuration)
  );

  return (
    <section aria-label="ההיסטוריה שלכם בתרגיל" className="flex flex-col gap-3">
      <h3 className="ex-detail-section-title m-0 text-sm font-bold">ההיסטוריה שלכם בתרגיל</h3>

      {sessionsError && !history ? (
        <div
          role="alert"
          className="ex-history-error flex items-center justify-between gap-3 p-3.5"
        >
          <span className="inline-flex items-center gap-2 text-sm">
            <AlertCircle size={16} aria-hidden="true" className="ex-history-error-icon" />
            <span>לא הצלחנו לטעון את ההיסטוריה כרגע.</span>
          </span>
          <button
            type="button"
            onClick={onRetrySessions}
            className="ex-history-retry-btn shrink-0 px-3 text-xs font-semibold rounded-full active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
          >
            נסו שוב
          </button>
        </div>
      ) : hasPersonalBest && history ? (
        <div className="flex flex-col gap-3">
          {/* Compact 2-column KPI strip */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="ex-history-kpi flex flex-col gap-1 p-3.5">
              <span className="ex-history-kpi-label inline-flex items-center gap-1.5 text-xs font-semibold">
                <Trophy size={13} aria-hidden="true" className="ex-card-pr-icon" />
                <span>שיא אישי</span>
              </span>
              <strong className="ex-history-kpi-val text-lg font-bold leading-tight">
                {history.bestWeighted ? (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {formatWeight(history.bestWeighted.weight)}×{history.bestWeighted.reps}
                    </span>{' '}
                    <span className="ex-muted-unit text-xs">ק״ג</span>
                  </>
                ) : history.bestReps ? (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {history.bestReps.reps}
                    </span>{' '}
                    <span className="ex-muted-unit text-xs">חזרות</span>
                  </>
                ) : history.bestDuration ? (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {history.bestDuration.duration}
                    </span>{' '}
                    <span className="ex-muted-unit text-xs">שנ׳</span>
                  </>
                ) : null}
              </strong>
            </div>

            <div className="ex-history-kpi flex flex-col gap-1 p-3.5">
              <span className="ex-history-kpi-label text-xs font-semibold">
                {history.bestWeighted ? 'משוער 1RM' : 'אימונים שבוצעו'}
              </span>
              <strong className="ex-history-kpi-val--accent text-lg font-bold leading-tight">
                {history.bestWeighted ? (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {Math.round(history.bestWeighted.e1RM)}
                    </span>{' '}
                    <span className="ex-muted-unit text-xs">ק״ג</span>
                  </>
                ) : (
                  <span dir="ltr" className="kinetic-number">
                    {history.sessionCount}
                  </span>
                )}
              </strong>
            </div>
          </div>

          {/* Last 3 logged sets */}
          {history.recentSets.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="ex-history-kpi-label text-xs font-semibold">הסטים האחרונים</span>
              <ul className="m-0 p-0 list-none flex flex-col gap-1.5">
                {history.recentSets.map((set) => (
                  <li
                    key={set.id}
                    className="ex-history-set-row flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
                  >
                    <span className="ex-history-set-date">{fmtDate(set.date) || set.date}</span>
                    <div className="flex items-center gap-2">
                      <span className="ex-history-set-val font-bold">
                        {set.weight > 0 && set.reps > 0 ? (
                          <>
                            <span dir="ltr" className="kinetic-number">
                              {formatWeight(set.weight)}×{set.reps}
                            </span>{' '}
                            <span className="ex-muted-unit text-xs">ק״ג</span>
                          </>
                        ) : set.reps > 0 ? (
                          <>
                            <span dir="ltr" className="kinetic-number">
                              {set.reps}
                            </span>{' '}
                            <span className="ex-muted-unit text-xs">חזרות</span>
                          </>
                        ) : (
                          <>
                            <span dir="ltr" className="kinetic-number">
                              {set.duration}
                            </span>{' '}
                            <span className="ex-muted-unit text-xs">שנ׳</span>
                          </>
                        )}
                      </span>
                      {set.rpe !== null && (
                        <span
                          dir="ltr"
                          className="ex-history-rpe kinetic-number rounded-full px-2 py-0.5 text-xs font-semibold"
                        >
                          RPE {set.rpe}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="ex-history-empty flex items-center gap-3 p-4">
          <span
            aria-hidden="true"
            className="ex-history-empty-icon size-9 inline-flex items-center justify-center shrink-0 rounded-full"
          >
            <Dumbbell size={18} strokeWidth={2} />
          </span>
          <p className="ex-history-empty-copy m-0 text-sm leading-relaxed">
            עדיין לא ביצעתם את התרגיל הזה, בואו נתחיל!
          </p>
        </div>
      )}
    </section>
  );
});
