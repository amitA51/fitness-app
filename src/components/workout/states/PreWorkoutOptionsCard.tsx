// PreWorkoutOptionsCard — grouped settings card + fast template shortcut pills.

import { Activity, ChevronLeft, Clock, ListChecks, Plus, Star, Timer } from 'lucide-react';
import type React from 'react';
import type { WorkoutTemplate } from '../../../types';
import { triggerHaptic } from '../../../utils/haptics';
import { type LaunchMode, formatRestClock } from './preWorkoutHelpers';

export interface PreWorkoutOptionsCardProps {
  mode: LaunchMode;
  templates: WorkoutTemplate[];
  selectedTemplateIdx: number;
  activeTemplate: WorkoutTemplate | null;
  restSec: number;
  onTemplateRowClick: () => void;
  onCycleRestPreset: () => void;
  onSelectTemplateIdx: (idx: number) => void;
  onStartEmptyWorkout: () => void;
  onNavigateCardio: (route: '/cardio/live' | '/cardio/log') => void;
}

const rowBtnClass =
  'w-full min-h-[52px] flex items-center justify-between gap-3 px-4 py-3.5 bg-transparent border-0 cursor-pointer focus-ring text-start transition-colors hover:bg-[var(--fs-overlay-hover)]';

export const PreWorkoutOptionsCard: React.FC<PreWorkoutOptionsCardProps> = ({
  mode,
  templates,
  selectedTemplateIdx,
  activeTemplate,
  restSec,
  onTemplateRowClick,
  onCycleRestPreset,
  onSelectTemplateIdx,
  onStartEmptyWorkout,
  onNavigateCardio,
}) => (
  <>
    <div
      className="rounded-2xl overflow-hidden"
      style={{
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
      }}
    >
      {mode === 'strength' ? (
        <>
          <button
            type="button"
            onClick={onTemplateRowClick}
            className={rowBtnClass}
            style={{ borderBottom: '1px solid var(--color-separator)' }}
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <ListChecks size={17} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
              <span className="text-sm font-semibold text-[var(--fs-ink)]">תבנית אימון</span>
            </span>
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span className="truncate max-w-[165px] text-[13.5px] font-semibold text-[var(--fs-muted)]">
                {activeTemplate?.name || 'אימון חופשי'}
              </span>
              <ChevronLeft size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={onCycleRestPreset}
            aria-label={`טיימר מנוחה ברירת מחדל: ${formatRestClock(restSec)} — לחיצה להחלפה`}
            className={rowBtnClass}
          >
            <span className="inline-flex items-center gap-3">
              <Timer size={17} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
              <span className="text-sm font-semibold text-[var(--fs-ink)]">טיימר מנוחה</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                dir="ltr"
                className="kinetic-number text-[13.5px] font-semibold text-[var(--fs-muted)]"
              >
                {formatRestClock(restSec)}
              </span>
              <ChevronLeft size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            </span>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onNavigateCardio('/cardio/live')}
            className={rowBtnClass}
            style={{ borderBottom: '1px solid var(--color-separator)' }}
          >
            <span className="inline-flex items-center gap-3">
              <Activity size={17} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
              <span className="text-sm font-semibold text-[var(--fs-ink)]">מצב מעקב</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[13.5px] font-semibold text-[var(--fs-muted)]">
                GPS חי ושעון
              </span>
              <ChevronLeft size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateCardio('/cardio/log')}
            className={rowBtnClass}
          >
            <span className="inline-flex items-center gap-3">
              <Clock size={17} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
              <span className="text-sm font-semibold text-[var(--fs-ink)]">תיעוד ידני</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[13.5px] font-semibold text-[var(--fs-muted)]">
                פעילות שכבר בוצעה
              </span>
              <ChevronLeft size={16} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            </span>
          </button>
        </>
      )}
    </div>

    {/* Fast Template Shortcuts (strength mode, all >= 44px touch targets) */}
    {mode === 'strength' && (
      <section
        className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
        aria-label="קיצורי תבניות מהירים"
      >
        {templates.map((tpl, idx) => {
          const selected = idx === selectedTemplateIdx;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onSelectTemplateIdx(idx);
              }}
              aria-pressed={selected}
              data-atmo="strength"
              className="focus-ring shrink-0 inline-flex items-center gap-1.5 px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-transform active:scale-95 motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                background: selected ? 'rgba(var(--atmo-strength-rgb), 0.16)' : 'var(--fs-surface)',
                border: selected
                  ? '1px solid rgba(var(--atmo-strength-rgb), 0.5)'
                  : '1px solid var(--color-border)',
                color: selected ? 'var(--atmo-strength-text)' : 'var(--fs-ink)',
              }}
            >
              {tpl.isFavorite && (
                <Star size={12} fill="currentColor" aria-hidden="true" className="shrink-0" />
              )}
              <span>{tpl.name}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onStartEmptyWorkout}
          className="focus-ring shrink-0 inline-flex items-center gap-1.5 px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-transform active:scale-95 motion-reduce:active:scale-100"
          style={{
            minHeight: 44,
            background: 'var(--fs-surface)',
            border: '1px dashed var(--color-border)',
            color: 'var(--fs-ink)',
          }}
        >
          <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
          <span>אימון ריק</span>
        </button>
      </section>
    )}
  </>
);
