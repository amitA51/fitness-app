import { Check, Crown, Lock } from 'lucide-react';
import type { PremiumFeature } from '../../../services/billing/types';

interface FeatureRow {
  key: PremiumFeature;
  label: string;
  description: string;
  freeValue: string | null;
  proValue: string;
}

// Every row here must be a free/pro difference the product can actually deliver
// today. Two rows were removed for being false, not for being unpolished:
//
//   • ai_coach ("מאמן AI · בקרוב") — the coach surface it advertised was deleted
//     from the app. Of the eight coach surfaces that once existed exactly one was
//     ever a real model call; the hardcoded ones were removed deliberately. So
//     "בקרוב" promised a feature with nothing behind it, not a delayed one.
//
//   • unlimited_templates ("עד 3" on free) — the free cap of 3 templates stopped
//     being enforced on 2026-08-24, when the DB trigger enforcing it was dropped.
//     Free is unlimited today, so the row had no difference left to show: keeping
//     it meant advertising a limit we do not impose, and rewording it to
//     "ללא הגבלה / ללא הגבלה" would be a comparison row that compares nothing.
//
// Do not backfill this list to keep it looking long. A short true table beats a
// padded one, and a row that overstates the product costs more than a short list.
const FEATURE_ROWS: readonly FeatureRow[] = [
  {
    key: 'advanced_progress',
    label: 'מעקב התקדמות מתקדם',
    description: 'גרפים, מגמות וניתוח ביצועים לאורך זמן',
    freeValue: 'בסיסי',
    proValue: 'מלא',
  },
  {
    key: 'cloud_sync',
    label: 'סנכרון ענן',
    description: 'גיבוי אוטומטי ורב-מכשיר',
    freeValue: null,
    proValue: 'כל המכשירים',
  },
  {
    key: 'data_export',
    label: 'ייצוא נתונים',
    description: 'ייצוא האימונים שלכם ל-CSV ו-JSON',
    freeValue: null,
    proValue: 'CSV ו-JSON',
  },
  {
    key: 'progress_photos',
    label: 'תמונות התקדמות',
    description: 'תיעוד חזותי של השינוי הגופני',
    freeValue: null,
    proValue: 'ללא הגבלה',
  },
];

function PlanBadge({ variant }: { variant: 'free' | 'pro' }) {
  const isPro = variant === 'pro';
  return (
    <div
      className={`paywall-plan-badge inline-flex items-center gap-1.5 px-3 py-1 mb-1 ${
        isPro ? 'paywall-plan-badge--pro' : 'paywall-plan-badge--free'
      }`}
    >
      {isPro ? <Crown size={12} aria-hidden="true" /> : <Lock size={12} aria-hidden="true" />}
      {isPro ? 'פרו' : 'חינם'}
    </div>
  );
}

function FeatureCheck({ value, isPro }: { value: string | null; isPro: boolean }) {
  if (value === null) {
    return (
      // An aria-label on a generic div is not a reliable accessible name inside
      // a data cell. A visually-hidden text node is, and the dash stays purely
      // decorative.
      <div className="size-5 flex items-center justify-center paywall-feature-empty">
        <span className="sr-only">לא זמין</span>
        <span aria-hidden="true">-</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <Check
        size={15}
        strokeWidth={2.5}
        className={isPro ? 'paywall-feature-check-icon--pro' : 'paywall-feature-check-icon--free'}
        aria-hidden="true"
      />
      <span
        className={`paywall-feature-check-text ${
          isPro ? 'paywall-feature-check-text--pro' : 'paywall-feature-check-text--free'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

export function PaywallComparisonTable() {
  return (
    <section className="pb-6" aria-label="השוואת מסלולים">
      <div className="paywall-table-wrap">
        <table dir="rtl" className="paywall-table">
          <caption className="sr-only">השוואת תכונות בין המסלול החינמי למסלול פרו</caption>
          <thead>
            <tr className="paywall-table-head-row">
              <th scope="col" className="paywall-table-th-feature">
                תכונה
              </th>
              <th scope="col" className="paywall-table-th-plan">
                <div className="flex flex-col items-center">
                  <PlanBadge variant="free" />
                </div>
              </th>
              <th scope="col" className="paywall-table-th-plan">
                <div className="flex flex-col items-center">
                  <PlanBadge variant="pro" />
                </div>
              </th>
            </tr>
          </thead>

          <tbody>
            {FEATURE_ROWS.map((row) => (
              <tr key={row.key} className="paywall-table-row">
                <td className="paywall-table-td-feature">
                  <div className="flex flex-col gap-0.5">
                    <span className="paywall-feature-label">{row.label}</span>
                    <span className="paywall-feature-desc">{row.description}</span>
                  </div>
                </td>
                <td className="paywall-table-td-plan">
                  <div className="flex items-center justify-center">
                    <FeatureCheck value={row.freeValue} isPro={false} />
                  </div>
                </td>
                <td className="paywall-table-td-plan">
                  <div className="flex items-center justify-center">
                    <FeatureCheck value={row.proValue} isPro={true} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
