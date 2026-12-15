// ConfirmExitOverlay - Confirmation dialog for finishing/canceling workout
// Uses Portal rendering via ModalOverlay for proper z-index stacking and focus management
// Fresh Steel / Obsidian: primary masthead + surface body, sharp corners, editorial typography

import { m } from 'framer-motion';
import { X as CloseIcon, Dumbbell as DumbbellIcon } from 'lucide-react';
import type React from 'react';
import { memo, useCallback } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHaptic } from '../../../utils/haptics';
import { ModalOverlay } from '../../ui/ModalOverlay';
import { useWorkoutState } from '../core/WorkoutContext';
import { useWorkoutTimer } from '../hooks/useWorkoutTimer';

interface ConfirmExitOverlayProps {
  isOpen: boolean;
  intent: 'finish' | 'cancel';
  workoutStats: {
    completedSets: number;
    totalVolume: number;
    /**
     * @deprecated IGNORED — the `זמן` box derives its own live elapsed from
     * workout state via useWorkoutTimer. Kept optional so callers compile unchanged.
     */
    duration?: string;
    /** Non-warmup sets with weight/reps entered but not checked — they will NOT be saved. */
    pendingSets?: number;
  };
  onConfirm: () => void;
  onCancel: () => void;
  onSaveAsTemplate?: () => void;
  onCooldown?: () => void;
  isSaving?: boolean;
  saveError?: string | null;
  /** Short-session gate (Apple HIG): started under a minute ago. */
  shortSessionAsk?: boolean;
  /** User answered the ask: true records the micro-session, false drops it. */
  onProceedWithSave?: (record: boolean) => void;
}

const statNumStyle: React.CSSProperties = {
  fontFamily: 'var(--font-display)',
  fontSize: '28px',
  fontWeight: 700,
  color: 'var(--fs-heading)',
  lineHeight: 1,
  letterSpacing: '-0.02em',
};

const statLabelStyle: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--fs-muted)',
};

const noticeBoxStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-warning-muted)',
  border: '1px solid var(--fs-warn)',
  borderRadius: 12,
};

const ConfirmExitMasthead = memo<{ isFinishing: boolean; shortSessionAsk: boolean }>(
  ({ isFinishing, shortSessionAsk }) => {
    const title = shortSessionAsk
      ? 'לרשום את האימון?'
      : isFinishing
        ? 'לסיים אימון?'
        : 'לבטל אימון?';

    return (
      <div
        className="premium-dark-surface px-6 py-5 flex items-center gap-4"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}
      >
        <div
          className="flex items-center justify-center shrink-0"
          style={{
            width: 48,
            height: 48,
            backgroundColor: isFinishing ? 'var(--fs-accent)' : 'var(--fs-warn)',
            color: 'var(--color-ink-on-accent)',
            borderRadius: 12,
          }}
        >
          {isFinishing ? (
            <DumbbellIcon className="size-6" aria-hidden="true" />
          ) : (
            <CloseIcon className="size-6" aria-hidden="true" />
          )}
        </div>
        <div className="flex-1 text-start">
          <div
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              letterSpacing: '-0.01em',
              color: 'var(--fs-accent)',
              fontWeight: 700,
            }}
          >
            {isFinishing ? 'סיום אימון' : 'ביטול אימון'}
          </div>
          <h3
            className="mt-1"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '22px',
              fontWeight: 700,
              letterSpacing: '-0.01em',
              color: 'var(--color-ink-on-dark)',
              lineHeight: 0.95,
            }}
          >
            {title}
          </h3>
        </div>
      </div>
    );
  }
);
ConfirmExitMasthead.displayName = 'ConfirmExitMasthead';

const ConfirmExitStatsGrid = memo<{
  completedSets: number;
  totalVolume: number;
  elapsedFormatted: string;
}>(({ completedSets, totalVolume, elapsedFormatted }) => (
  <div
    className="grid grid-cols-3 mb-4 rounded-2xl overflow-hidden"
    style={{
      border: '1px solid var(--color-border)',
      backgroundColor: 'var(--fs-surface-2)',
    }}
  >
    <div
      className="text-center p-3"
      style={{ borderInlineEnd: '1px solid var(--color-separator)' }}
    >
      <div dir="ltr" className="kinetic-number" style={statNumStyle}>
        {completedSets}
      </div>
      <div className="mt-1" style={statLabelStyle}>
        סטים
      </div>
    </div>
    <div
      className="text-center p-3"
      style={{ borderInlineEnd: '1px solid var(--color-separator)' }}
    >
      <div dir="ltr" className="kinetic-number" style={statNumStyle}>
        {totalVolume.toLocaleString()}
      </div>
      <div className="mt-1" style={statLabelStyle}>
        ק״ג
      </div>
    </div>
    <div className="text-center p-3">
      <div dir="ltr" className="kinetic-number" style={statNumStyle}>
        {elapsedFormatted}
      </div>
      <div className="mt-1" style={statLabelStyle}>
        זמן
      </div>
    </div>
  </div>
));
ConfirmExitStatsGrid.displayName = 'ConfirmExitStatsGrid';

const ConfirmExitNotices = memo<{
  isFinishing: boolean;
  pendingSets: number;
  saveError: string | null;
}>(({ isFinishing, pendingSets, saveError }) => (
  <>
    {isFinishing && pendingSets > 0 && (
      <div className="p-3 mb-4" style={noticeBoxStyle}>
        <p
          className="text-center font-semibold text-sm"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-warn)' }}
        >
          {pendingSets === 1 ? (
            'יש לכם סט אחד שמולא אך לא הושלם, והוא לא יישמר.'
          ) : (
            <>
              יש לכם <span dir="ltr">{pendingSets}</span> סטים שמולאו אך לא הושלמו, והם לא יישמרו.
            </>
          )}
        </p>
      </div>
    )}

    {saveError && (
      <div role="alert" className="p-3 mb-4" style={noticeBoxStyle}>
        <p
          className="text-center font-semibold text-sm"
          style={{
            fontFamily: 'var(--font-body)',
            letterSpacing: '-0.01em',
            color: 'var(--fs-warn)',
          }}
        >
          {saveError}
        </p>
      </div>
    )}
  </>
));
ConfirmExitNotices.displayName = 'ConfirmExitNotices';

const ConfirmExitActions = memo<{
  isFinishing: boolean;
  isSaving: boolean;
  shortSessionAsk: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onCooldown?: () => void;
  onSaveAsTemplate?: () => void;
  onRecordShortSession: () => void;
  onDropShortSession: () => void;
}>(
  ({
    isFinishing,
    isSaving,
    shortSessionAsk,
    onConfirm,
    onCancel,
    onCooldown,
    onSaveAsTemplate,
    onRecordShortSession,
    onDropShortSession,
  }) => {
    if (shortSessionAsk) {
      return (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-safe-action
            onClick={(e) => {
              e.stopPropagation();
              onRecordShortSession();
            }}
            className="start-workout-btn focus-ring flex items-center justify-center transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
            style={{ minHeight: 48 }}
          >
            כן, רשמו אותו
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDropShortSession();
            }}
            className="cta-secondary focus-ring transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
            style={{ minHeight: 46 }}
          >
            לא, בטלו אותו
          </button>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={(e) => {
            if (!isSaving) {
              e.stopPropagation();
              onConfirm();
            }
          }}
          disabled={isSaving}
          className="btn-primary focus-ring flex items-center justify-center gap-2 transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100"
          style={{
            backgroundColor: isFinishing ? 'var(--btn-primary-bg)' : 'var(--color-error)',
            color: isFinishing ? 'var(--btn-primary-text)' : 'var(--color-ink-on-error)',
            opacity: isSaving ? 0.7 : 1,
            cursor: isSaving ? 'not-allowed' : 'pointer',
            minHeight: 48,
          }}
        >
          {isSaving ? (
            <>
              <svg
                className="animate-spin motion-reduce:animate-none size-5"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                  fill="none"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
              <span>שומר...</span>
            </>
          ) : isFinishing ? (
            'סיום ושמירה'
          ) : (
            'ביטול אימון'
          )}
        </button>

        {isFinishing && onCooldown && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCooldown();
            }}
            className="btn-secondary focus-ring transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
            style={{ minHeight: 44 }}
          >
            צינון מודרך לפני סיום
          </button>
        )}

        {isFinishing && onSaveAsTemplate && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSaveAsTemplate();
            }}
            className="btn-secondary focus-ring transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
            style={{ minHeight: 44 }}
          >
            שמירה כתבנית
          </button>
        )}

        <button
          type="button"
          data-safe-action
          onClick={(e) => {
            e.stopPropagation();
            onCancel();
          }}
          className="focus-ring px-6 py-3.5 bg-transparent border-0 rounded-xl cursor-pointer font-semibold text-sm transition-[color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
          style={{
            fontFamily: 'var(--font-display)',
            letterSpacing: '-0.01em',
            color: 'var(--fs-muted)',
            minHeight: 48,
          }}
        >
          חזרה
        </button>
      </div>
    );
  }
);
ConfirmExitActions.displayName = 'ConfirmExitActions';

const ConfirmExitOverlay = memo<ConfirmExitOverlayProps>(
  ({
    isOpen,
    intent,
    workoutStats,
    onConfirm,
    onCancel,
    onSaveAsTemplate,
    onCooldown,
    isSaving = false,
    saveError = null,
    shortSessionAsk = false,
    onProceedWithSave,
  }) => {
    const reduced = useReducedMotion();
    const { startTimestamp, totalPausedTime, isPaused } = useWorkoutState();
    const { formatted: elapsedFormatted } = useWorkoutTimer({
      startTimestamp,
      totalPausedTime,
      isPaused,
    });

    const handleConfirm = useCallback(() => {
      if (isSaving) return;
      triggerHaptic();
      onConfirm();
    }, [onConfirm, isSaving]);

    const handleCancel = useCallback(() => {
      triggerHaptic();
      onCancel();
    }, [onCancel]);

    const handleCooldown = useCallback(() => {
      triggerHaptic();
      onCooldown?.();
    }, [onCooldown]);

    const handleRecordShortSession = useCallback(() => {
      triggerHaptic();
      onProceedWithSave?.(true);
    }, [onProceedWithSave]);

    const handleDropShortSession = useCallback(() => {
      triggerHaptic();
      onProceedWithSave?.(false);
    }, [onProceedWithSave]);

    const isFinishing = intent === 'finish';
    const description = shortSessionAsk
      ? 'האימון התחיל לפני פחות מדקה. לרשום אותו בהיסטוריה או לבטל?'
      : isFinishing
        ? 'האימון יישמר בהיסטוריה שלכם'
        : 'כל ההתקדמות תאבד';

    return (
      <ModalOverlay
        isOpen={isOpen}
        onClose={handleCancel}
        variant="modal"
        zLevel="extreme"
        backdropOpacity={80}
        blur="xl"
        trapFocus
        lockScroll
        closeOnBackdropClick
        closeOnEscape
        initialFocusSelector={shortSessionAsk || !isFinishing ? '[data-safe-action]' : undefined}
        ariaLabel={isFinishing ? 'סיום אימון' : 'ביטול אימון'}
      >
        <m.div
          initial={reduced ? { opacity: 1 } : { transform: 'scale(0.96)', opacity: 0 }}
          animate={{ transform: 'scale(1)', opacity: 1 }}
          exit={reduced ? { opacity: 0 } : { transform: 'scale(0.96)', opacity: 0 }}
          transition={reduced ? { duration: 0 } : { type: 'spring', damping: 25, stiffness: 300 }}
          className="w-full max-w-sm overflow-hidden glass-surface accent-glow"
          style={{
            backgroundColor: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 24,
            boxShadow: 'var(--shadow-deep)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <ConfirmExitMasthead isFinishing={isFinishing} shortSessionAsk={shortSessionAsk} />

          <div className="px-6 py-5">
            <p
              className="text-center mb-4 text-sm"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
            >
              {description}
            </p>

            {isFinishing && !shortSessionAsk && (
              <ConfirmExitStatsGrid
                completedSets={workoutStats.completedSets}
                totalVolume={workoutStats.totalVolume}
                elapsedFormatted={elapsedFormatted}
              />
            )}

            <ConfirmExitNotices
              isFinishing={isFinishing}
              pendingSets={workoutStats.pendingSets ?? 0}
              saveError={saveError}
            />

            <ConfirmExitActions
              isFinishing={isFinishing}
              isSaving={isSaving}
              shortSessionAsk={shortSessionAsk}
              onConfirm={handleConfirm}
              onCancel={handleCancel}
              {...(onCooldown ? { onCooldown: handleCooldown } : {})}
              {...(onSaveAsTemplate ? { onSaveAsTemplate } : {})}
              onRecordShortSession={handleRecordShortSession}
              onDropShortSession={handleDropShortSession}
            />
          </div>
        </m.div>
      </ModalOverlay>
    );
  }
);

ConfirmExitOverlay.displayName = 'ConfirmExitOverlay';

export default ConfirmExitOverlay;
