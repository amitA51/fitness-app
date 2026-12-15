// ============================================================================
// EmbeddedTemplatePicker — read-only template list for embedding inside other
// surfaces (e.g. the exercise selector's "templates" tab).
// ============================================================================
// Part of the template-manager consolidation: the former duplicate manager
// (components/workout/WorkoutTemplates.tsx) was removed. Its full CRUD lives in
// the canonical Templates page (pages/Templates.tsx + useTemplates). This picker
// is the lightweight, pick-only slice for "choose a template to pull exercises
// from" — it owns NO CRUD, just loads templates and reports the chosen one.
// Built on the canonical Card primitive, token colors, RTL-correct, >=44px rows.

import { ChevronLeft, Dumbbell } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onTemplatesChanged } from '../../services/dataEvents';
import { getWorkoutTemplates } from '../../services/workoutDb';
import type { WorkoutTemplate } from '../../types';
import { logger } from '../../utils/logger';
import { Card } from '../ui/Card';
import { SkeletonBox } from '../ui/SkeletonLoader';
import './embeddedTemplatePicker.css';

interface EmbeddedTemplatePickerProps {
  /** Called with the chosen template (favorites are surfaced first). */
  onSelectTemplate: (template: WorkoutTemplate) => void;
}

const SKELETON_KEYS = ['tpl-sk-1', 'tpl-sk-2', 'tpl-sk-3'] as const;

interface DurationEstimate {
  readonly value: number | null;
  readonly unit: string;
}

function estimateDuration(template: WorkoutTemplate): DurationEstimate {
  const totalSets = template.exercises.reduce(
    (sum, ex) => sum + (ex.sets?.length || ex.targetSets || 3),
    0
  );
  const mins = totalSets * 3;
  if (mins < 60) return { value: mins, unit: 'דק׳' };
  const hours = Math.round(mins / 60);
  if (hours === 1) return { value: null, unit: 'שעה' };
  return { value: hours, unit: 'שעות' };
}

const TemplateRow = memo(function TemplateRow({
  template,
  onSelect,
}: {
  template: WorkoutTemplate;
  onSelect: (template: WorkoutTemplate) => void;
}) {
  const duration = estimateDuration(template);

  return (
    <li>
      <Card variant="elevated" asymmetric noPadding interactive className="fs-accent-rail">
        <button
          type="button"
          onClick={() => onSelect(template)}
          className="embedded-tpl-row-btn focus-ring"
          aria-label={`בחירת תבנית ${template.name}`}
        >
          <span aria-hidden="true" className="embedded-tpl-icon">
            <Dumbbell size={20} aria-hidden="true" />
          </span>
          <span className="embedded-tpl-body">
            <span className="embedded-tpl-title line-clamp-1">
              <bdi>{template.name}</bdi>
            </span>
            <span className="embedded-tpl-meta">
              <span>
                <span dir="ltr" className="kinetic-number">
                  {template.exercises.length}
                </span>{' '}
                תרגילים
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {duration.value !== null ? (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {duration.value}
                    </span>{' '}
                    {duration.unit}
                  </>
                ) : (
                  duration.unit
                )}
              </span>
            </span>
          </span>
          <ChevronLeft size={18} aria-hidden="true" className="embedded-tpl-chevron" />
        </button>
      </Card>
    </li>
  );
});

export const EmbeddedTemplatePicker = memo(function EmbeddedTemplatePicker({
  onSelectTemplate,
}: EmbeddedTemplatePickerProps) {
  const [state, setState] = useState<{ templates: WorkoutTemplate[]; isLoading: boolean }>({
    templates: [],
    isLoading: true,
  });
  const mountedRef = useRef(true);

  const loadTemplates = useCallback(async () => {
    try {
      const data = await getWorkoutTemplates();
      if (mountedRef.current) {
        setState({ templates: data, isLoading: false });
      }
    } catch (err) {
      logger.workout.warn('Failed to load templates in picker', err);
      if (mountedRef.current) {
        setState((prev) => ({ ...prev, isLoading: false }));
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadTemplates();
    const off = onTemplatesChanged(() => {
      void loadTemplates();
    });
    return () => {
      mountedRef.current = false;
      off();
    };
  }, [loadTemplates]);

  const sorted = useMemo(() => {
    const favorites: WorkoutTemplate[] = [];
    const regular: WorkoutTemplate[] = [];
    for (const template of state.templates) {
      if (template.isFavorite) {
        favorites.push(template);
      } else {
        regular.push(template);
      }
    }
    return [...favorites, ...regular];
  }, [state.templates]);

  if (state.isLoading && state.templates.length === 0) {
    return (
      <output aria-live="polite" aria-label="טוען תבניות" className="embedded-tpl-skeleton-list">
        {SKELETON_KEYS.map((key) => (
          <SkeletonBox key={key} height={64} borderRadius="var(--radius-asymmetric)" />
        ))}
      </output>
    );
  }

  if (sorted.length === 0) {
    return (
      <Card variant="sunken" asymmetric className="embedded-tpl-empty">
        <p className="embedded-tpl-empty-title">אין תבניות עדיין</p>
        <p className="embedded-tpl-empty-desc">צרו תבנית במסך התבניות והיא תופיע כאן.</p>
      </Card>
    );
  }

  return (
    <ul className="embedded-tpl-list" aria-label="רשימת תבניות אימון">
      {sorted.map((template) => (
        <TemplateRow key={template.id} template={template} onSelect={onSelectTemplate} />
      ))}
    </ul>
  );
});

export default EmbeddedTemplatePicker;
