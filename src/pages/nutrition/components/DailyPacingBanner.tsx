import { AlertCircle, Check, Utensils } from 'lucide-react';
import { memo, useMemo } from 'react';
import { InsightBanner } from '../../../components/atmospheric/InsightBanner';
import { formatThousands } from '../../../utils/formatThousands';

interface DailyPacingBannerProps {
  calories: number;
  calorieGoal: number;
  protein?: number;
  proteinGoal?: number;
  isToday: boolean;
}

const UTENSILS_ICON = <Utensils size={17} strokeWidth={2.2} aria-hidden="true" />;
const ALERT_ICON = <AlertCircle size={18} strokeWidth={2.2} aria-hidden="true" />;
const CHECK_ICON = <Check size={18} strokeWidth={2.5} aria-hidden="true" />;

export const DailyPacingBanner = memo(function DailyPacingBanner({
  calories,
  calorieGoal,
  protein,
  proteinGoal,
  isToday,
}: DailyPacingBannerProps) {
  const consumed = Math.round(calories || 0);
  const remaining = calorieGoal - consumed;
  const isOver = remaining < 0;
  const hasProteinGoal = typeof proteinGoal === 'number' && proteinGoal > 0;
  const remainingProtein = hasProteinGoal
    ? Math.max(0, Math.round(proteinGoal) - Math.round(protein || 0))
    : null;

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

  const onTrackSubtitle = useMemo(() => {
    const proteinPart =
      remainingProtein === null ? null : remainingProtein === 0 ? (
        'יעד החלבון הושג'
      ) : (
        <>
          <span dir="ltr" className="kinetic-number font-bold">
            {remainingProtein}
          </span>{' '}
          ג׳ חלבון
        </>
      );

    if (remaining <= 150) {
      return proteinPart ? (
        <>כמעט בדיוק על היעד הקלורי · {proteinPart}</>
      ) : (
        'כמעט בדיוק על היעד היומי.'
      );
    }

    return (
      <>
        נותרו{' '}
        <span dir="ltr" className="kinetic-number font-bold">
          {formatThousands(remaining)}
        </span>{' '}
        קק״ל
        {proteinPart ? <> · {proteinPart}</> : null} {isToday ? 'להמשך היום' : 'ליום זה'}.
      </>
    );
  }, [remaining, remainingProtein, isToday]);

  const overSubtitle = useMemo(() => {
    if (remainingProtein !== null && remainingProtein > 0) {
      return (
        <>
          עברתם את יעד הקלוריות · נותרו עוד{' '}
          <span dir="ltr" className="kinetic-number font-bold">
            {remainingProtein}
          </span>{' '}
          ג׳ חלבון.
        </>
      );
    }
    return 'עברתם את היעד. אפשר לאזן בארוחה הבאה או מחר.';
  }, [remainingProtein]);

  if (consumed === 0) {
    return (
      <InsightBanner
        tone="nutrition"
        icon={UTENSILS_ICON}
        title={isToday ? 'מוכנים ליום תזונה מדויק' : 'לא נרשמו ארוחות ביום זה'}
        subtitle={
          calorieGoal > 0 ? (
            <>
              יעד היום:{' '}
              <span dir="ltr" className="kinetic-number font-bold">
                {formatThousands(calorieGoal)}
              </span>{' '}
              קק״ל
              {hasProteinGoal ? (
                <>
                  {' · '}
                  <span dir="ltr" className="kinetic-number font-bold">
                    {Math.round(proteinGoal)}
                  </span>{' '}
                  ג׳ חלבון
                </>
              ) : null}
              .
            </>
          ) : (
            'הוסיפו ארוחה ראשונה כדי לעקוב אחרי הקלוריות והחלבון.'
          )
        }
      />
    );
  }

  if (isOver) {
    return (
      <InsightBanner tone="strength" icon={ALERT_ICON} title={overTitle} subtitle={overSubtitle} />
    );
  }

  return (
    <InsightBanner
      tone="nutrition"
      icon={CHECK_ICON}
      title={isToday ? 'במסלול היום' : 'במסגרת היעד'}
      subtitle={onTrackSubtitle}
    />
  );
});
