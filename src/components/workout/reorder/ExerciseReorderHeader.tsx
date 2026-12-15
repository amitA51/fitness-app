// ExerciseReorderHeader — drag handle + dark masthead header for ExerciseReorder sheet.

import { X as CloseIcon, Link2 } from 'lucide-react';
import type React from 'react';

interface ExerciseReorderHeaderProps {
  supersetMode: boolean;
  selectedCount: number;
  canCreateSuperset: boolean;
  onConfirmSuperset: () => void;
  onToggleSupersetMode: () => void;
  onSave: (e: React.MouseEvent) => void;
  onClose: (e?: React.MouseEvent) => void;
}

export const ExerciseReorderHeader: React.FC<ExerciseReorderHeaderProps> = ({
  supersetMode,
  selectedCount,
  canCreateSuperset,
  onConfirmSuperset,
  onToggleSupersetMode,
  onSave,
  onClose,
}) => (
  <>
    {/* Drag Handle */}
    <div
      data-sheet-drag-handle
      className="flex justify-center pt-3 pb-2 cursor-grab"
      style={{ touchAction: 'none' }}
      aria-hidden="true"
    >
      <div className="w-12 h-1 rounded-full" style={{ background: 'var(--color-drag-handle)' }} />
    </div>

    {/* Dark Header — also a drag handle. Its buttons stay tappable: a
        pointer-down on a control never starts a sheet drag. */}
    <div
      data-sheet-drag-handle
      className="premium-dark-surface flex items-center justify-between gap-3 px-5 py-3"
      style={{
        borderBottom: '1px solid var(--fs-border-on-dark)',
        touchAction: 'none',
      }}
    >
      <div className="min-w-0">
        <h3
          className="font-semibold text-lg tracking-[-0.01em] truncate"
          style={{ fontFamily: 'var(--font-display)', color: 'var(--color-ink-on-dark)' }}
        >
          {supersetMode ? 'בחרו תרגילים לסופרסט' : 'סדר תרגילים'}
        </h3>
        <p
          className="text-xs tracking-[-0.01em]"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-text-on-dark)' }}
        >
          {supersetMode ? `נבחרו ${selectedCount} · מינימום 2` : 'גררו כדי לשנות סדר'}
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {supersetMode ? (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onConfirmSuperset();
            }}
            disabled={selectedCount < 2}
            className="min-h-11 px-4 rounded-xl border-0 text-[13px] font-semibold tracking-[-0.01em] focus-ring transition-transform active:scale-95 disabled:cursor-not-allowed cursor-pointer"
            style={{
              background:
                selectedCount < 2 ? 'rgba(var(--text-on-navy-rgb),0.15)' : 'var(--fs-accent)',
              color:
                selectedCount < 2
                  ? 'rgba(var(--text-on-navy-rgb),0.6)'
                  : 'var(--color-ink-on-accent)',
              fontFamily: 'var(--font-display)',
            }}
          >
            יצירת סופרסט
          </button>
        ) : (
          <>
            {canCreateSuperset && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleSupersetMode();
                }}
                aria-label="יצירת סופרסט"
                className="min-h-11 px-3 flex items-center gap-1.5 rounded-xl text-xs font-semibold tracking-[-0.01em] focus-ring cursor-pointer transition-[background-color,transform] duration-150 hover:bg-white/15 active:scale-95"
                style={{
                  background: 'rgba(var(--text-on-navy-rgb),0.1)',
                  color: 'var(--color-ink-on-dark)',
                  border: '1px solid var(--fs-border-on-dark)',
                  fontFamily: 'var(--font-body)',
                }}
              >
                <Link2 size={14} strokeWidth={2.25} aria-hidden="true" />
                סופרסט
              </button>
            )}
            <button
              type="button"
              onClick={onSave}
              className="min-h-11 px-4 rounded-xl border-0 text-[13px] font-semibold tracking-[-0.01em] focus-ring cursor-pointer transition-transform active:scale-95"
              style={{
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                fontFamily: 'var(--font-display)',
              }}
            >
              שמירה
            </button>
          </>
        )}

        <button
          type="button"
          onClick={
            supersetMode
              ? (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleSupersetMode();
                }
              : onClose
          }
          aria-label={supersetMode ? 'ביטול' : 'סגירה'}
          className="size-11 flex items-center justify-center rounded-xl border-0 cursor-pointer focus-ring transition-[background-color,transform] duration-150 hover:bg-white/20 active:scale-95"
          style={{ background: 'rgba(var(--text-on-navy-rgb),0.1)' }}
        >
          <CloseIcon
            aria-hidden="true"
            className="size-[18px]"
            style={{ color: 'var(--color-ink-on-dark)' }}
          />
        </button>
      </div>
    </div>
  </>
);
