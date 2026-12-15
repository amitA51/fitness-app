import { AlertCircle, Check, Utensils } from 'lucide-react';
import { memo, useMemo } from 'react';
import { InsightBanner } from '../../../components/atmospheric/InsightBanner';
import { formatThousands } from '../../../utils/formatThousands';

interface DailyPacingBannerProps {
  calories: number;
  calorieGoal: number;
  isToday: boolean;
}

const UTENSILS_ICON = <Utensils size={17} strokeWidth={2.2} aria-hidden="true" />;
const ALERT_ICON = <AlertCircle size={18} strokeWidth={2.2} aria-hidden="true" />;
const CHECK_ICON = <Check size={18} strokeWidth={2.5} aria-hidden="true" />;

export const DailyPacingBanner = memo(function DailyPacingBanner({
  calories,
  calorieGoal,
  isToday,
}: DailyPacingBannerProps) {
  const consumed = Math.round(calories || 0);
  const remaining = calorieGoal - consumed;
  const isOver = remaining < 0;

  const overTitle = useMemo(
    () => (
      <>
        חריגה של{' '}
        <span dir="ltr" className="kinetic-number">
          {formatThousands(Math.abs(remaining))}
        </span>{' '}
        קק״ל
      </>
    ),
    [remaining]
  );

  if (consumed === 0) {
    return (
      <InsightBanner
        tone="nutrition"
        icon={UTENSILS_ICON}
        title={isToday ? 'מוכנים ליום תזונה מדויק' : 'לא נרשמו ארוחות ביום זה'}
        subtitle="הוסיפו ארוחה ראשונה כדי לעקוב אחרי הקלוריות והחלבון."
      />
    );
  }

  if (isOver) {
    return (
      <InsightBanner
        tone="strength"
        icon={ALERT_ICON}
        title={overTitle}
        subtitle="עברתם את היעד. אפשר לאזן בארוחה הבאה או מחר."
      />
    );
  }

  return (
    <InsightBanner
      tone="nutrition"
      icon={CHECK_ICON}
      title={isToday ? 'במסלול היום' : 'במסגרת היעד'}
      subtitle={
        remaining <= 150
          ? 'כמעט בדיוק על היעד היומי שלכם.'
          : `נותרו כ-${formatThousands(remaining)} קק״ל להמשך היום לשמירה על היעד.`
      }
    />
  );
});
