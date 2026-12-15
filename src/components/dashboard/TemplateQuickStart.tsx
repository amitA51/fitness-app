import { Dumbbell, Play } from 'lucide-react';
import { memo, useCallback } from 'react';
import { useIsRTL } from '../../hooks/useIsRTL';
import type { WorkoutTemplate } from '../../types';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';

interface TemplateItemProps {
  template: WorkoutTemplate;
  onClick: () => void;
}

function relativeLastUsed(lastUsed?: string | null): string {
  if (!lastUsed) return 'מוכן להתחלה';
  const ts = new Date(lastUsed).getTime();
  if (!Number.isFinite(ts)) return 'מוכן להתחלה';
  const days = Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
  if (days === 0) return 'בוצע היום';
  if (days === 1) return 'אתמול';
  if (days < 7) return `לפני ${days} ימים`;
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? 'לפני שבוע' : `לפני ${weeks} שבועות`;
}

export const TemplateItem = memo(function TemplateItem({ template, onClick }: TemplateItemProps) {
  const count = template.exercises?.length ?? 0;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${DASHBOARD_SURFACE_CARD} magnetic-card focus-ring group text-start ${TACTILE_PRESS}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '12px 14px',
        minWidth: 200,
        minHeight: 64,
        flexShrink: 0,
        scrollSnapAlign: 'start',
        cursor: 'pointer',
      }}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div
          className="truncate"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 14.5,
            lineHeight: 1.2,
            color: 'var(--fs-heading)',
            letterSpacing: '-0.01em',
          }}
        >
          <bdi>{template.name}</bdi>
        </div>
        <div
          className="flex items-center gap-1.5 text-xs truncate"
          style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
        >
          <Dumbbell size={11} aria-hidden="true" style={{ flexShrink: 0 }} />
          <span>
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
          <span aria-hidden="true">·</span>
          <span className="truncate">{relativeLastUsed(template.lastUsed)}</span>
        </div>
      </div>
      <span
        className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform duration-150 ease-out [@media(hover:hover)]:group-hover:scale-105 motion-reduce:group-hover:scale-100"
        style={{
          background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
          color: 'var(--fs-accent-text)',
        }}
        aria-hidden="true"
      >
        {/* Media play triangle always points right (timeline convention, never flipped in RTL). */}
        <Play size={13} fill="currentColor" style={{ transform: 'translateX(1px)' }} />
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
  onNavigate,
}: {
  template: WorkoutTemplate;
  onNavigate: (path: string) => void;
}) {
  const handleClick = useCallback(
    () => onNavigate(`/workout/${template.id}`),
    [onNavigate, template.id]
  );
  return <TemplateItem template={template} onClick={handleClick} />;
});

export const TemplateStrip = memo(function TemplateStrip({
  templates,
  onNavigate,
}: TemplateStripProps) {
  const isRTL = useIsRTL();
  const handleShowAll = useCallback(() => onNavigate('/templates'), [onNavigate]);

  if (templates.length === 0) return null;

  const extraCount = templates.length - 6;
  const edgeFadeClass = isRTL
    ? '[mask-image:linear-gradient(to_right,transparent_0,black_24px,black_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0,black_24px,black_100%)] lg:[mask-image:none] lg:[-webkit-mask-image:none]'
    : '[mask-image:linear-gradient(to_left,transparent_0,black_24px,black_100%)] [-webkit-mask-image:linear-gradient(to_left,transparent_0,black_24px,black_100%)] lg:[mask-image:none] lg:[-webkit-mask-image:none]';

  return (
    <div
      className={`no-scrollbar flex gap-2.5 overflow-x-auto py-1 -my-1 ps-0.5 pe-6 -mx-0.5 lg:pe-0.5 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:overflow-visible ${edgeFadeClass}`}
      style={{
        scrollbarWidth: 'none',
        scrollSnapType: 'x proximity',
      }}
    >
      {templates.slice(0, 6).map((t) => (
        <TemplateItemWithNav key={t.id} template={t} onNavigate={onNavigate} />
      ))}
      {extraCount > 0 && (
        <button
          type="button"
          onClick={handleShowAll}
          aria-label={`הצגת עוד ${extraCount} תבניות`}
          className={`focus-ring ${TACTILE_PRESS} [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '10px 16px',
            minWidth: 56,
            minHeight: 64,
            flexShrink: 0,
            scrollSnapAlign: 'start',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-2xl)',
            cursor: 'pointer',
            fontFamily: 'var(--font-display)',
            fontSize: 13.5,
            color: 'var(--fs-ink)',
            fontWeight: 700,
          }}
        >
          <span dir="ltr" className="kinetic-number">
            +{extraCount}
          </span>
        </button>
      )}
    </div>
  );
});
