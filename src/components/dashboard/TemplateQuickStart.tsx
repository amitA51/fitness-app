import { Dumbbell, Play } from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';
import { useIsRTL } from '../../hooks/useIsRTL';
import type { WorkoutTemplate } from '../../types';
import { prefetchRoute } from '../../utils/routePrefetch';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';
import {
  estimateTemplateMinutes,
  orderTemplatesForStrip,
  pickRecommendedTemplateId,
  relativeLastUsed,
} from './templateQuickStartUtils';

const warmWorkoutRoute = () => prefetchRoute('/workout');

interface TemplateItemProps {
  template: WorkoutTemplate;
  onClick: () => void;
  recommended?: boolean;
}

export const TemplateItem = memo(function TemplateItem({
  template,
  onClick,
  recommended = false,
}: TemplateItemProps) {
  const count = template.exercises?.length ?? 0;
  const estimatedMinutes = estimateTemplateMinutes(template);

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={warmWorkoutRoute}
      onTouchStart={warmWorkoutRoute}
      onFocus={warmWorkoutRoute}
      data-recommended={recommended ? 'true' : undefined}
      className={`${DASHBOARD_SURFACE_CARD} db-template-item ${recommended ? 'db-template-item--recommended' : ''} magnetic-card focus-ring group text-start ${TACTILE_PRESS}`}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="truncate db-template-title min-w-0">
            <bdi>{template.name}</bdi>
          </div>
          {recommended && <span className="db-template-recommended-badge">מומלץ להיום</span>}
        </div>
        <div className="flex items-center gap-1.5 text-xs min-w-0 db-template-meta">
          <Dumbbell size={12} aria-hidden="true" className="shrink-0" />
          <span className="shrink-0">
            {count === 1 ? (
              'תרגיל אחד'
            ) : (
              <>
                <span dir="ltr" className="kinetic-number">
                  {count}
                </span>{' '}
                תרגילים
              </>
            )}
          </span>
          <span aria-hidden="true" className="shrink-0">
            ·
          </span>
          <span className="shrink-0">
            <span dir="ltr" className="kinetic-number">
              ~{estimatedMinutes}
            </span>{' '}
            דק׳
          </span>
          <span aria-hidden="true" className="shrink-0">
            ·
          </span>
          <span className="truncate">{relativeLastUsed(template.lastUsed)}</span>
        </div>
      </div>
      <span
        className="size-9 rounded-full flex items-center justify-center shrink-0 db-template-play-orb transition-transform duration-150 ease-out [@media(hover:hover)]:group-hover:scale-105 motion-reduce:group-hover:scale-100"
        aria-hidden="true"
      >
        {/* Media play triangle always points right (timeline convention, never flipped in RTL). */}
        <Play size={13} fill="currentColor" className="db-play-nudge-sm" />
      </span>
    </button>
  );
});

interface TemplateStripProps {
  templates: WorkoutTemplate[];
  onNavigate: (path: string) => void;
}

/** Wrapper that creates a stable onClick for each TemplateItem */
const TemplateItemWithNav = memo(function TemplateItemWithNav({
  template,
  recommended,
  onNavigate,
}: {
  template: WorkoutTemplate;
  recommended: boolean;
  onNavigate: (path: string) => void;
}) {
  const handleOpenTemplate = useCallback(
    () => onNavigate(`/workout/${template.id}`),
    [onNavigate, template.id]
  );
  return (
    <TemplateItem template={template} recommended={recommended} onClick={handleOpenTemplate} />
  );
});

export const TemplateStrip = memo(function TemplateStrip({
  templates,
  onNavigate,
}: TemplateStripProps) {
  const isRTL = useIsRTL();
  const handleShowAll = useCallback(() => onNavigate('/templates'), [onNavigate]);

  const { recommendedId, orderedTemplates } = useMemo(() => {
    const recId = pickRecommendedTemplateId(templates);
    return {
      recommendedId: recId,
      orderedTemplates: orderTemplatesForStrip(templates, recId),
    };
  }, [templates]);

  if (orderedTemplates.length === 0) return null;

  const extraCount = orderedTemplates.length - 6;
  const edgeFadeClass = isRTL
    ? '[mask-image:linear-gradient(to_right,transparent_0,black_24px,black_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0,black_24px,black_100%)] lg:[mask-image:none] lg:[-webkit-mask-image:none]'
    : '[mask-image:linear-gradient(to_left,transparent_0,black_24px,black_100%)] [-webkit-mask-image:linear-gradient(to_left,transparent_0,black_24px,black_100%)] lg:[mask-image:none] lg:[-webkit-mask-image:none]';

  return (
    <div
      className={`no-scrollbar db-template-strip flex gap-2.5 overflow-x-auto py-1 -my-1 ps-0.5 pe-6 -mx-0.5 lg:pe-0.5 lg:grid lg:grid-cols-2 2xl:grid-cols-3 lg:gap-3 lg:overflow-visible ${edgeFadeClass}`}
    >
      {orderedTemplates.slice(0, 6).map((t) => (
        <TemplateItemWithNav
          key={t.id}
          template={t}
          recommended={t.id === recommendedId}
          onNavigate={onNavigate}
        />
      ))}
      {extraCount > 0 && (
        <button
          type="button"
          onClick={handleShowAll}
          aria-label={`הצגת עוד ${extraCount} תבניות`}
          className={`db-template-more-btn focus-ring ${TACTILE_PRESS} [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
        >
          <span dir="ltr" className="kinetic-number">
            +{extraCount}
          </span>
        </button>
      )}
    </div>
  );
});
