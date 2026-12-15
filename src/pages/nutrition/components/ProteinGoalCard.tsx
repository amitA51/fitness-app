import { memo, useMemo } from 'react';
import { BentoCurveVisual, BentoMetricCard } from '../../../components/atmospheric/BentoMetricCard';

interface ProteinGoalCardProps {
  protein: number;
  proteinGoal: number;
  proteinPct: number;
  isToday: boolean;
}

export const ProteinGoalCard = memo(function ProteinGoalCard({
  protein,
  proteinGoal,
  proteinPct,
  isToday,
}: ProteinGoalCardProps) {
  const proteinCur = Math.round(protein || 0);
  const goalRounded = Math.round(proteinGoal || 0);
  const proteinLeft = Math.max(0, goalRounded - proteinCur);
  const statusBadge = proteinPct >= 95 ? 'הושג' : proteinPct >= 55 ? 'בדרך' : 'נמוך';

  const topEnd = useMemo(
    () => <span className="atmo-pill nut-badge-compact">{statusBadge}</span>,
    [statusBadge]
  );

  const visual = useMemo(() => <BentoCurveVisual percent={proteinPct} />, [proteinPct]);

  const footer = useMemo(
    () =>
      proteinLeft === 0 ? (
        'יעד החלבון הושג!'
      ) : (
        <>
          נותרו{' '}
          <span dir="ltr" className="kinetic-number">
            {proteinLeft}
          </span>{' '}
          ג׳ {isToday ? 'היום' : ''}
        </>
      ),
    [proteinLeft, isToday]
  );

  return (
    <BentoMetricCard
      tone="amber"
      label="חלבון"
      topEnd={topEnd}
      value={proteinCur}
      unit="ג׳"
      visual={visual}
      footer={footer}
      ariaLabel={`חלבון: ${proteinCur} מתוך ${goalRounded} גרם`}
    />
  );
});
