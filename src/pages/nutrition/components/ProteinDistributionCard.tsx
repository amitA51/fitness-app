import { CheckCircle2, Dumbbell, Info } from 'lucide-react';
import { memo, useMemo } from 'react';
import { Card } from '../../../components/ui/Card';
import { MEAL_TYPE_ORDER, normalizeMealType } from '../../../constants/nutrition';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { DUR, FRAMER_EASE } from '../../../lib/motionTokens';
import { MEAL_TYPE_ICONS, MEAL_TYPE_LABELS } from '../../../services/nutritionService';
import type { MealEntry, MealType } from '../../../types';

interface ProteinDistributionCardProps {
  entries: MealEntry[];
  proteinGoal: number;
  /** Optional latest body weight in kg to compute 0.35 g/kg MPS target. */
  bodyWeightKg?: number | null;
}

const MPS_BAND_MIN = 25;
const MPS_BAND_MAX = 40;
const CORE_SLOTS: readonly MealType[] = ['breakfast', 'lunch', 'dinner'];

const fmt1 = (value: number): string => String(Math.round(value * 10) / 10);

/**
 * Compact Fresh Steel visualizer for per-meal protein distribution against the
 * 25–40g muscle protein synthesis (MPS) threshold band.
 */
export const ProteinDistributionCard = memo(function ProteinDistributionCard({
  entries,
  proteinGoal,
  bodyWeightKg,
}: ProteinDistributionCardProps) {
  const reduced = useReducedMotion();

  const { targetPerMeal, rows, hitCount, tip, isBalanced } = useMemo(() => {
    const rawTarget =
      typeof bodyWeightKg === 'number' && Number.isFinite(bodyWeightKg) && bodyWeightKg > 0
        ? Math.round(bodyWeightKg * 0.35)
        : Math.round((proteinGoal > 0 ? proteinGoal : 120) / 4);
    const target = Math.min(MPS_BAND_MAX, Math.max(MPS_BAND_MIN, rawTarget));

    const proteinBySlot = new Map<MealType, number>();
    for (const entry of entries) {
      const slot = normalizeMealType(entry.meals[0]?.name);
      const prev = proteinBySlot.get(slot) ?? 0;
      proteinBySlot.set(slot, Math.round((prev + (entry.totalMacros?.protein ?? 0)) * 10) / 10);
    }

    // Show the 3 core meal slots plus any additional slots logged today.
    const visibleSlots = MEAL_TYPE_ORDER.filter(
      (slot) => CORE_SLOTS.includes(slot) || (proteinBySlot.get(slot) ?? 0) > 0
    );

    const slotRows = visibleSlots.map((slot) => ({
      slot,
      grams: proteinBySlot.get(slot) ?? 0,
    }));

    const loggedRows = slotRows.filter((r) => r.grams > 0);
    const totalProtein = loggedRows.reduce((sum, r) => sum + r.grams, 0);
    const maxSlotProtein = loggedRows.reduce((best, r) => Math.max(best, r.grams), 0);
    const hits = loggedRows.filter((r) => r.grams >= MPS_BAND_MIN).length;
    const underDosed = loggedRows.filter((r) => r.grams > 0 && r.grams < MPS_BAND_MIN);

    let nextTip: string;
    let balanced = false;

    if (loggedRows.length === 0) {
      nextTip = `פיזור של 25–40 ג׳ חלבון בכל ארוחה (יעד אישי כ-${target} ג׳ למנה) ממקסם סינתזת חלבון שרירית.`;
    } else if (
      totalProtein >= 40 &&
      maxSlotProtein / totalProtein >= 0.55 &&
      loggedRows.length <= 2
    ) {
      nextTip =
        'רוב החלבון מרוכז בארוחה אחת — כדאי לפזר 25–40 ג׳ גם לארוחות מוקדמות יותר לאורך היום.';
    } else if (underDosed.length > 0) {
      const firstUnder = underDosed[0];
      const slotName = firstUnder ? MEAL_TYPE_LABELS[firstUnder.slot] : 'אחת הארוחות';
      nextTip = `${slotName} מתחת לסף של 25 ג׳ חלבון — תוספת של ביצים, קוטג׳ או שייק תעזור להגיע לטווח.`;
    } else if (hits >= 3) {
      nextTip = 'פיזור חלבון מאוזן — הארוחות עומדות בטווח היעיל לסינתזת חלבון לאורך היום.';
      balanced = true;
    } else {
      nextTip = `הארוחות שתועדו עומדות בסף ה-25 ג׳ — המשיכו לפזר כ-${target} ג׳ חלבון גם בארוחה הבאה.`;
      balanced = true;
    }

    return {
      targetPerMeal: target,
      rows: slotRows,
      hitCount: hits,
      tip: nextTip,
      isBalanced: balanced,
    };
  }, [entries, proteinGoal, bodyWeightKg]);

  // Scale bars cleanly so the 25–40g band sits clearly in the upper half.
  const barMax = useMemo(() => {
    const peak = rows.reduce((best, r) => Math.max(best, r.grams), 0);
    return Math.max(50, Math.ceil(peak / 10) * 10);
  }, [rows]);

  const bandStartPct = (MPS_BAND_MIN / barMax) * 100;
  const bandWidthPct = ((MPS_BAND_MAX - MPS_BAND_MIN) / barMax) * 100;

  return (
    <Card
      variant="elevated"
      asymmetric
      role="region"
      aria-label="פיזור חלבון לפי ארוחות"
      style={{ padding: '18px 16px' }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Dumbbell
            size={15}
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            aria-hidden="true"
          />
          <h3
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 15,
              fontWeight: 600,
              color: 'var(--fs-ink)',
              margin: 0,
            }}
          >
            פיזור חלבון לפי ארוחה
          </h3>
        </div>
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--fs-muted)',
          }}
        >
          טווח יעד:{' '}
          <span dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-accent-text)' }}>
            {MPS_BAND_MIN}–{MPS_BAND_MAX}
          </span>{' '}
          ג׳ · אישי{' '}
          <span dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-ink)' }}>
            ~{targetPerMeal}
          </span>{' '}
          ג׳
        </span>
      </div>

      <div className="space-y-2.5">
        {rows.map((row) => {
          const Icon = MEAL_TYPE_ICONS[row.slot];
          const inBandOrAbove = row.grams >= MPS_BAND_MIN;
          const isUnder = row.grams > 0 && row.grams < MPS_BAND_MIN;
          const fillRatio = Math.min(1, Math.max(0, row.grams / barMax));
          const fillColor = inBandOrAbove
            ? 'var(--fs-accent)'
            : isUnder
              ? 'var(--fs-warn)'
              : 'transparent';
          const valueColor = inBandOrAbove
            ? 'var(--fs-accent-text)'
            : isUnder
              ? 'var(--fs-warn)'
              : 'var(--fs-muted)';

          return (
            <div key={row.slot} className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5"
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: row.grams > 0 ? 'var(--fs-ink)' : 'var(--fs-muted)',
                  }}
                >
                  <Icon size={13} aria-hidden="true" />
                  {MEAL_TYPE_LABELS[row.slot]}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    fontWeight: 700,
                    color: valueColor,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <span dir="ltr" className="kinetic-number">
                    {fmt1(row.grams)}
                  </span>{' '}
                  ג׳
                </span>
              </div>

              <div
                className="fs-progress-track"
                role="progressbar"
                tabIndex={-1}
                aria-label={`${MEAL_TYPE_LABELS[row.slot]}: ${fmt1(row.grams)} גרם חלבון`}
                aria-valuenow={Math.round(row.grams)}
                aria-valuemin={0}
                aria-valuemax={barMax}
                style={{
                  position: 'relative',
                  height: 8,
                  borderRadius: 'var(--radius-full)',
                  overflow: 'hidden',
                }}
              >
                {/* 25–40g MPS target band marker (logical inline-start for RTL/LTR) */}
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    insetBlock: 0,
                    insetInlineStart: `${bandStartPct}%`,
                    width: `${bandWidthPct}%`,
                    background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
                    borderInlineStart: '1px dashed var(--fs-accent-text)',
                    borderInlineEnd: '1px dashed var(--fs-accent-text)',
                    pointerEvents: 'none',
                  }}
                />
                <div
                  style={{
                    height: '100%',
                    width: '100%',
                    borderRadius: 'var(--radius-full)',
                    background: fillColor,
                    transformOrigin: 'var(--progress-fill-origin-inline-start)',
                    transform: `scaleX(${fillRatio})`,
                    transition: reduced
                      ? 'none'
                      : `transform ${DUR.base}s cubic-bezier(${FRAMER_EASE.reveal.join(', ')})`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Actionable coaching tip */}
      <div
        className="flex items-start gap-2 mt-3.5"
        style={{
          padding: '10px 12px',
          borderRadius: 'var(--radius-lg)',
          background: 'var(--fs-surface-2)',
          border: '1px solid var(--color-border)',
        }}
      >
        {isBalanced ? (
          <CheckCircle2
            size={15}
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0, marginTop: 2 }}
            aria-hidden="true"
          />
        ) : (
          <Info
            size={15}
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0, marginTop: 2 }}
            aria-hidden="true"
          />
        )}
        <p
          style={{
            margin: 0,
            fontFamily: 'var(--font-body)',
            fontSize: 12.5,
            lineHeight: 1.45,
            color: 'var(--fs-ink)',
            textAlign: 'start',
          }}
        >
          {tip}
          {hitCount > 0 && (
            <span style={{ color: 'var(--fs-muted)' }}>
              {' '}
              (
              <span dir="ltr" className="kinetic-number">
                {hitCount}
              </span>{' '}
              {hitCount === 1 ? 'ארוחה בסף' : 'ארוחות בסף'})
            </span>
          )}
        </p>
      </div>
    </Card>
  );
});
