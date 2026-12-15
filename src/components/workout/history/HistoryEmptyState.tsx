// HistoryEmptyState — composed empty state for compact & full WorkoutHistory modes.

import { Dumbbell } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Card } from '../../ui/Card';

interface HistoryEmptyStateProps {
  compact: boolean;
}

export function HistoryEmptyState({ compact }: HistoryEmptyStateProps) {
  const navigate = useNavigate();

  if (compact) {
    return (
      <Card variant="elevated" asymmetric className="px-5 py-10 text-center">
        <div className="eyebrow mb-3">אין אימונים עדיין</div>
        <p
          className="font-bold text-[26px] leading-[0.95] tracking-[-0.01em] mb-4"
          style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
        >
          התחילו את האימון הראשון
        </p>
        <button
          type="button"
          onClick={() => navigate('/workout')}
          className="btn-primary focus-ring w-full min-h-11"
        >
          התחילו עכשיו
        </button>
      </Card>
    );
  }

  return (
    <Card variant="elevated" asymmetric className="px-5 py-10 text-center">
      <Dumbbell
        size={28}
        className="mx-auto mb-2.5"
        style={{ color: 'var(--fs-muted)' }}
        aria-hidden="true"
      />
      <div
        className="font-semibold text-lg mb-1.5"
        style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
      >
        אין נתונים עדיין
      </div>
      <div
        className="text-[13px] tracking-[-0.01em] mb-4"
        style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
      >
        התחילו להתאמן כדי לרשום את האימון הראשון שלכם
      </div>
      <button
        type="button"
        onClick={() => navigate('/workout')}
        className="btn-primary focus-ring w-full min-h-11"
      >
        התחלת אימון
      </button>
    </Card>
  );
}
