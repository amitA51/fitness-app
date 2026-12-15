import { memo } from 'react';
import type { MealTotalsSummary } from './aiMealParserUtils';

interface AiMealTotalsCardProps {
  totals: MealTotalsSummary;
}

const MACRO_TILES = [
  { key: 'protein', label: 'חלבון', color: 'var(--fs-accent-text)' },
  { key: 'carbs', label: 'פחמימות', color: 'var(--fs-link)' },
  { key: 'fat', label: 'שומן', color: 'var(--fs-ink)' },
] as const;

export const AiMealTotalsCard = memo(function AiMealTotalsCard({ totals }: AiMealTotalsCardProps) {
  return (
    <section aria-label="סיכום ערכים לארוחה" className="nut-ai-totals-card">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12.5,
            fontWeight: 700,
            color: 'var(--fs-muted)',
          }}
        >
          סה״כ לארוחה
        </span>
        <div className="flex items-baseline gap-1">
          <span
            className="kinetic-number"
            dir="ltr"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 20,
              fontWeight: 700,
              color: 'var(--fs-ink)',
            }}
          >
            {totals.calories}
          </span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--fs-muted)',
            }}
          >
            קק״ל
          </span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {MACRO_TILES.map((tile) => (
          <div key={tile.key} className="nut-ai-totals-tile">
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 15,
                fontWeight: 700,
                color: tile.color,
              }}
            >
              <span className="kinetic-number" dir="ltr">
                {totals[tile.key]}
              </span>{' '}
              <span className="nut-macro-unit">ג׳</span>
            </div>
            <div className="nut-ai-totals-tile-label">{tile.label}</div>
          </div>
        ))}
      </div>
    </section>
  );
});
