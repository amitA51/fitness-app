// FormComparisonCard — sleek Obsidian / Fresh Steel session-to-session form
// comparison inside FormLabHistoryView when an exercise has >= 2 saved checks.
// Displays Latest vs Previous (or Best) Form Score delta, Clean Rep Rate delta,
// Tempo consistency, and Resolved vs Recurring Faults.
import { AlertTriangle, CheckCircle2, GitCompareArrows } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import type { FormCheckEntry } from '../../../services/formCheck/history';
import { RULE } from '../../../services/formCheck/rules';
import { type ComparisonBaselineMode, compareFormSessions } from './formComparisonUtils';
import { formatCheckDate } from './formLabCatalog';
import '../formCheck.css';

export interface FormComparisonCardProps {
  /** All saved checks for one exercise (unsorted or sorted). */
  entries: readonly FormCheckEntry[];
  /** Optional Hebrew exercise title for accessible region labeling. */
  exerciseTitleHe?: string;
}

function DeltaPill({
  delta,
  unit,
}: {
  delta: number;
  unit: 'pts' | 'pct';
}) {
  const toneCls =
    delta > 0 ? 'fl-cmp-delta--up' : delta < 0 ? 'fl-cmp-delta--down' : 'fl-cmp-delta--flat';

  if (delta === 0) {
    return <span className={`fl-cmp-delta ${toneCls}`}>ללא שינוי</span>;
  }

  const signed = delta > 0 ? `+${delta}` : `${delta}`;
  return (
    <span className={`fl-cmp-delta ${toneCls}`}>
      <span dir="ltr" className="kinetic-number">
        {unit === 'pct' ? `${signed}%` : signed}
      </span>
      {unit === 'pts' && <span> נק׳</span>}
    </span>
  );
}

export const FormComparisonCard = memo<FormComparisonCardProps>(({ entries, exerciseTitleHe }) => {
  const [mode, setMode] = useState<ComparisonBaselineMode>('previous');

  const comparison = useMemo(() => compareFormSessions(entries, mode), [entries, mode]);

  if (!comparison) return null;

  const {
    canToggleBest,
    latest,
    baseline,
    scoreDelta,
    cleanRateDeltaPct,
    tempoConsistency,
    tempoConsistencyDelta,
    resolvedFaults,
    recurringFaults,
    newFaults,
  } = comparison;

  const baseDate = formatCheckDate(baseline.at);
  const latestDate = formatCheckDate(latest.at);
  const hasAnyFaultDiff =
    resolvedFaults.length > 0 || recurringFaults.length > 0 || newFaults.length > 0;
  const regionLabel = exerciseTitleHe ? `השוואת סטים ב${exerciseTitleHe}` : 'השוואת סטים';

  return (
    <section dir="rtl" aria-label={regionLabel} className="fl-cmp-card">
      <div className="fl-cmp-header">
        <div className="fl-cmp-title-col">
          <span className="fl-cmp-kicker">
            <GitCompareArrows
              size={14}
              aria-hidden="true"
              style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            />
            <span>{comparison.mode === 'best' ? 'אחרון מול שיא קודם' : 'אחרון מול קודם'}</span>
          </span>
          {baseDate && latestDate && (
            <span className="fl-cmp-dates">
              <span dir="ltr" className="kinetic-number">
                {baseDate}
              </span>
              <span aria-hidden="true"> ← </span>
              <span dir="ltr" className="kinetic-number">
                {latestDate}
              </span>
            </span>
          )}
        </div>

        {canToggleBest && (
          <fieldset aria-label="בחירת בסיס להשוואה" className="fl-cmp-toggle">
            <button
              type="button"
              aria-pressed={comparison.mode === 'previous'}
              onClick={() => setMode('previous')}
              className={`fc-btn-press fl-cmp-toggle-btn ${
                comparison.mode === 'previous' ? 'fl-cmp-toggle-btn--active' : ''
              }`.trim()}
            >
              קודם
            </button>
            <button
              type="button"
              aria-pressed={comparison.mode === 'best'}
              onClick={() => setMode('best')}
              className={`fc-btn-press fl-cmp-toggle-btn ${
                comparison.mode === 'best' ? 'fl-cmp-toggle-btn--active' : ''
              }`.trim()}
            >
              שיא
            </button>
          </fieldset>
        )}
      </div>

      <div className="fl-cmp-grid">
        <div className="fl-cmp-metric">
          <span className="fl-cmp-metric-lbl">ציון טכניקה</span>
          <span dir="ltr" className="kinetic-number fl-cmp-metric-val">
            {latest.score}%
          </span>
          <DeltaPill delta={scoreDelta} unit="pts" />
        </div>

        <div className="fl-cmp-metric">
          <span className="fl-cmp-metric-lbl">חזרות נקיות</span>
          <span dir="ltr" className="kinetic-number fl-cmp-metric-val">
            {latest.cleanPct}%
          </span>
          <DeltaPill delta={cleanRateDeltaPct} unit="pct" />
        </div>

        <div className="fl-cmp-metric">
          <span className="fl-cmp-metric-lbl">עקביות קצב</span>
          <span dir="ltr" className="kinetic-number fl-cmp-metric-val">
            {tempoConsistency !== null ? `${tempoConsistency}%` : '—'}
          </span>
          {tempoConsistencyDelta !== null ? (
            <DeltaPill delta={tempoConsistencyDelta} unit="pct" />
          ) : (
            <span className="fl-cmp-delta fl-cmp-delta--flat">
              {latest.tempoAvgS !== null ? (
                <span dir="ltr" className="kinetic-number">
                  {latest.tempoAvgS.toFixed(1)}″
                </span>
              ) : (
                'ללא מדידת קצב'
              )}
            </span>
          )}
        </div>
      </div>

      <div className="fl-cmp-faults">
        {!hasAnyFaultDiff ? (
          <span className="fl-cmp-chip fl-cmp-chip--resolved">
            <CheckCircle2 size={13} aria-hidden="true" />
            <span>שני הסטים נקיים מתקלות</span>
          </span>
        ) : (
          <>
            {resolvedFaults.map((id) => (
              <span key={`res-${id}`} className="fl-cmp-chip fl-cmp-chip--resolved">
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>נפתר: {RULE[id].short}</span>
              </span>
            ))}
            {recurringFaults.map((id) => (
              <span key={`rec-${id}`} className="fl-cmp-chip fl-cmp-chip--recurring">
                <AlertTriangle size={13} aria-hidden="true" />
                <span>חוזר: {RULE[id].short}</span>
              </span>
            ))}
            {newFaults.map((id) => (
              <span key={`new-${id}`} className="fl-cmp-chip fl-cmp-chip--recurring">
                <AlertTriangle size={13} aria-hidden="true" />
                <span>חדש: {RULE[id].short}</span>
              </span>
            ))}
          </>
        )}
      </div>
    </section>
  );
});

FormComparisonCard.displayName = 'FormComparisonCard';
