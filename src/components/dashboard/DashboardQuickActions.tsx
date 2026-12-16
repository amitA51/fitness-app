import {
  Activity,
  BookOpen,
  Bot,
  Camera,
  Dumbbell,
  Heart,
  Play,
  Scale,
  Sparkles,
} from 'lucide-react';
import { memo, useMemo } from 'react';
import { useIsRTL } from '../../hooks/useIsRTL';
import type { WorkoutTemplate } from '../../types';
import './dashboard.css';
import { type LatestFormCheckBadge, readLatestFormCheckBadge } from './latestFormCheck';

function withHebrewIn(label: string): string {
  return `${/^[\u0590-\u05FF]/.test(label) ? 'ב' : 'ב-'}${label}`;
}

interface DashboardQuickActionsProps {
  lastUsedTemplate: WorkoutTemplate | null;
  onContinueLast: () => void;
  onEmptyWorkout: () => void;
  onCardio: () => void;
  onOpenBodyStats: () => void;
  onOpenRecovery: () => void;
  /** Quick entry to `/ai-coach`. */
  onOpenAiCoach?: () => void;
  /** Open the AI / offline Smart Workout Builder sheet. */
  onOpenSmartBuilder?: () => void;
  /** Quick entry to `/form-lab` (camera & video technique lab). */
  onOpenFormLab?: () => void;
  /** Quick entry to `/exercises` (searchable exercise library). */
  onOpenExercises?: () => void;
  /** Direct 1-tap recovery modal trigger when today's recovery log is empty. */
  onQuickLogRecovery?: () => void;
  /** Whether today's recovery check-in has already been logged. */
  hasRecoveryToday?: boolean;
  /** Optional override for the latest Form Lab check badge (defaults to reading local history). */
  latestFormCheck?: LatestFormCheckBadge | null;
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
  onOpenAiCoach,
  onOpenSmartBuilder,
  onOpenFormLab,
  onOpenExercises,
  onQuickLogRecovery,
  hasRecoveryToday = true,
  latestFormCheck: latestFormCheckProp,
}: DashboardQuickActionsProps) {
  const isRTL = useIsRTL();
  const hasQuickReadiness = Boolean(onQuickLogRecovery);
  const latestFormCheck = useMemo(
    () =>
      latestFormCheckProp !== undefined
        ? latestFormCheckProp
        : onOpenFormLab
          ? readLatestFormCheckBadge()
          : null,
    [latestFormCheckProp, onOpenFormLab]
  );

  const actions = [
    ...(lastUsedTemplate
      ? [
          {
            id: 'continue-last',
            label: `המשך: ${lastUsedTemplate.name}`,
            icon: Play,
            accent: true,
            onClick: onContinueLast,
          },
        ]
      : []),
    ...(onOpenSmartBuilder
      ? [
          {
            id: 'smart-builder',
            label: 'בנייה חכמה (AI)',
            icon: Sparkles,
            accent: !lastUsedTemplate,
            desktopHidden: false,
            onClick: onOpenSmartBuilder,
          },
        ]
      : []),
    ...(hasQuickReadiness && onQuickLogRecovery && !hasRecoveryToday
      ? [
          {
            id: 'quick-recovery',
            label: 'דיווח מוכנות',
            icon: Heart,
            accent: true,
            desktopHidden: false,
            onClick: onQuickLogRecovery,
          },
        ]
      : []),
    ...(onOpenFormLab
      ? [
          {
            id: 'form-lab',
            label: 'מעבדת טכניקה',
            icon: Camera,
            accent: false,
            // Surface on desktop too when a recent Form Score exists so it's glanceable in 1 tap.
            desktopHidden: !latestFormCheck,
            formBadge: latestFormCheck,
            ariaLabel: latestFormCheck
              ? `מעבדת טכניקה · ציון אחרון ${latestFormCheck.score}% ${withHebrewIn(latestFormCheck.exercise)}`
              : undefined,
            onClick: onOpenFormLab,
          },
        ]
      : []),
    ...(onOpenExercises
      ? [
          {
            id: 'exercises',
            label: 'ספריית תרגילים',
            icon: BookOpen,
            accent: false,
            desktopHidden: true,
            onClick: onOpenExercises,
          },
        ]
      : []),
    ...(onOpenAiCoach
      ? [
          {
            id: 'ai-coach',
            label: 'מאמן AI',
            icon: Bot,
            accent: false,
            desktopHidden: true,
            onClick: onOpenAiCoach,
          },
        ]
      : []),
    ...(hasQuickReadiness && onQuickLogRecovery && hasRecoveryToday
      ? [
          {
            id: 'quick-recovery',
            label: 'עדכון מוכנות',
            icon: Heart,
            accent: false,
            onClick: onQuickLogRecovery,
          },
        ]
      : []),
    {
      id: 'empty-workout',
      label: 'אימון ריק',
      icon: Dumbbell,
      accent: false,
      onClick: onEmptyWorkout,
    },
    {
      id: 'cardio',
      label: 'אירובי',
      icon: Activity,
      accent: false,
      onClick: onCardio,
    },
    {
      id: 'body-weight',
      label: 'משקל וגוף',
      icon: Scale,
      accent: false,
      onClick: onOpenBodyStats,
    },
    ...(!hasQuickReadiness
      ? [
          {
            id: 'recovery',
            label: 'התאוששות',
            icon: Heart,
            accent: false,
            onClick: onOpenRecovery,
          },
        ]
      : []),
  ];

  const edgeFadeClass = isRTL
    ? '[mask-image:linear-gradient(to_right,transparent_0,black_20px,black_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0,black_20px,black_100%)] lg:[mask-image:none] lg:[-webkit-mask-image:none]'
    : '[mask-image:linear-gradient(to_left,transparent_0,black_20px,black_100%)] [-webkit-mask-image:linear-gradient(to_left,transparent_0,black_20px,black_100%)] lg:[mask-image:none] lg:[-webkit-mask-image:none]';

  return (
    <section
      className={`no-scrollbar db-quick-actions-strip flex items-center gap-2 overflow-x-auto py-1 -my-1 ps-0.5 pe-8 -mx-0.5 lg:pe-0.5 lg:flex-wrap lg:overflow-visible ${edgeFadeClass}`}
      aria-label="פעולות מהירות"
    >
      {actions.map(({ id, label, icon: Icon, accent, onClick, ...rest }) => {
        const desktopHidden = 'desktopHidden' in rest && Boolean(rest.desktopHidden);
        const formBadge = 'formBadge' in rest ? rest.formBadge : null;
        const ariaLabel = 'ariaLabel' in rest ? rest.ariaLabel : undefined;
        return (
          <button
            key={id}
            type="button"
            onClick={onClick}
            aria-label={ariaLabel}
            className={`liquid-glass-pill ${accent ? 'liquid-glass-pill--accent db-quick-action-pill--accent' : ''} db-quick-action-pill ${desktopHidden ? 'inline-flex lg:hidden' : 'inline-flex'} items-center gap-2 shrink-0 px-3.5 rounded-full whitespace-nowrap focus-ring active:scale-[0.98] motion-reduce:active:scale-100`}
            style={{ minHeight: 44 }}
          >
            <Icon
              size={15}
              strokeWidth={2}
              aria-hidden="true"
              className="shrink-0"
              style={{ color: 'var(--fs-accent-text)' }}
            />
            <span className="truncate">
              {id === 'continue-last' && lastUsedTemplate ? (
                <>
                  המשך: <bdi>{lastUsedTemplate.name}</bdi>
                </>
              ) : (
                label
              )}
            </span>
            {formBadge ? (
              <span
                dir="ltr"
                className="kinetic-number db-quick-score-badge"
                data-grade={formBadge.grade}
              >
                {formBadge.score}%
              </span>
            ) : null}
          </button>
        );
      })}
    </section>
  );
});
