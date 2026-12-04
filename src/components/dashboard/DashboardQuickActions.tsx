import { Activity, Dumbbell, Heart, Play, Scale } from 'lucide-react';
import { memo } from 'react';
import type { WorkoutTemplate } from '../../types';

interface DashboardQuickActionsProps {
  lastUsedTemplate: WorkoutTemplate | null;
  onContinueLast: () => void;
  onEmptyWorkout: () => void;
  onCardio: () => void;
  onOpenBodyStats: () => void;
  onOpenRecovery: () => void;
}

/**
 * Compact 1-click quick-action strip right below the primary Home CTA.
 * Eliminates the extra sheet hop on both desktop and mobile for the most
 * frequent daily actions.
 */
export const DashboardQuickActions = memo(function DashboardQuickActions({
  lastUsedTemplate,
  onContinueLast,
  onEmptyWorkout,
  onCardio,
  onOpenBodyStats,
  onOpenRecovery,
}: DashboardQuickActionsProps) {
  const actions = [
    ...(lastUsedTemplate
      ? [
          {
            id: 'continue-last',
            label: `המשך: ${lastUsedTemplate.name}`,
            icon: Play,
            flipRtl: true,
            accent: true,
            onClick: onContinueLast,
          },
        ]
      : []),
    {
      id: 'empty-workout',
      label: 'אימון ריק',
      icon: Dumbbell,
      flipRtl: false,
      accent: false,
      onClick: onEmptyWorkout,
    },
    {
      id: 'cardio',
      label: 'אירובי',
      icon: Activity,
      flipRtl: false,
      accent: false,
      onClick: onCardio,
    },
    {
      id: 'body-weight',
      label: 'משקל וגוף',
      icon: Scale,
      flipRtl: false,
      accent: false,
      onClick: onOpenBodyStats,
    },
    {
      id: 'recovery',
      label: 'התאוששות',
      icon: Heart,
      flipRtl: false,
      accent: false,
      onClick: onOpenRecovery,
    },
  ];

  return (
    <div
      className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 lg:flex-wrap lg:overflow-visible"
      style={{ scrollbarWidth: 'none' }}
      aria-label="פעולות מהירות"
    >
      {actions.map(({ id, label, icon: Icon, flipRtl, accent, onClick }) => (
        <button
          key={id}
          type="button"
          onClick={onClick}
          className="inline-flex items-center gap-2 shrink-0 px-3.5 rounded-xl transition-colors hover:bg-[var(--fs-surface-2)] active:scale-[0.98] focus-ring"
          style={{
            minHeight: 44,
            background: accent
              ? 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))'
              : 'var(--fs-surface)',
            border: accent
              ? '1px solid color-mix(in srgb, var(--fs-accent) 40%, var(--color-border))'
              : '1px solid var(--color-border)',
            color: accent ? 'var(--fs-heading)' : 'var(--fs-ink)',
            fontFamily: 'var(--font-body)',
            fontSize: 13.5,
            fontWeight: accent ? 700 : 500,
            cursor: 'pointer',
            maxWidth: 240,
          }}
        >
          <Icon
            size={15}
            aria-hidden="true"
            style={{
              color: 'var(--fs-accent-text)',
              flexShrink: 0,
              transform: flipRtl ? 'scaleX(-1)' : undefined,
            }}
          />
          <span className="truncate">{label}</span>
        </button>
      ))}
    </div>
  );
});
