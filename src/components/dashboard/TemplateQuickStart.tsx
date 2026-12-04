import { Dumbbell, Play } from 'lucide-react';
import { memo, useCallback } from 'react';
import type { WorkoutTemplate } from '../../types';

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
      className="template-card magnetic-card focus-ring group text-start"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '12px 14px',
        minWidth: 196,
        minHeight: 62,
        flexShrink: 0,
        scrollSnapAlign: 'start',
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-card)',
        cursor: 'pointer',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div
          className="truncate"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 14,
            color: 'var(--fs-heading)',
            letterSpacing: '-0.01em',
          }}
        >
          {template.name}
        </div>
        <div
          className="flex items-center gap-1.5 text-xs truncate"
          style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
        >
          <Dumbbell size={11} aria-hidden="true" style={{ flexShrink: 0 }} />
          <span>{count} תרגילים</span>
          <span aria-hidden="true">·</span>
          <span>{relativeLastUsed(template.lastUsed)}</span>
        </div>
      </div>
      <span
        className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
        style={{
          background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
          color: 'var(--fs-accent-text)',
        }}
        aria-hidden="true"
      >
        <Play size={13} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />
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
  const handleShowAll = useCallback(() => onNavigate('/templates'), [onNavigate]);

  if (templates.length === 0) return null;

  return (
    <div
      className="no-scrollbar flex gap-2.5 overflow-x-auto py-1 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:overflow-visible"
      style={{
        scrollbarWidth: 'none',
        scrollSnapType: 'x proximity',
      }}
    >
      {templates.slice(0, 6).map((t) => (
        <TemplateItemWithNav key={t.id} template={t} onNavigate={onNavigate} />
      ))}
      {templates.length > 6 && (
        <button
          type="button"
          onClick={handleShowAll}
          className="focus-ring"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '10px 14px',
            minHeight: 62,
            flexShrink: 0,
            scrollSnapAlign: 'start',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-card)',
            cursor: 'pointer',
            fontFamily: 'var(--font-mono)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            fontWeight: 600,
          }}
        >
          +{templates.length - 6}
        </button>
      )}
    </div>
  );
});
