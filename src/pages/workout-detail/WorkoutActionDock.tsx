import { m } from 'framer-motion';
import { BookmarkPlus, Check, Copy, Download, RotateCcw, Share2 } from 'lucide-react';
import './workoutDetail.css';

export interface WorkoutActionDockState {
  isRepeating: boolean;
  isSavingTemplate: boolean;
  templateSaved: boolean;
  isSharingCard: boolean;
  copiedSummary: boolean;
}

interface WorkoutActionDockProps {
  hasExercises: boolean;
  shareMode: 'native' | 'download';
  actionState: WorkoutActionDockState;
  reduceMotion: boolean;
  onRepeat: () => void;
  onSaveTemplate: () => void;
  onShareCard: () => void;
  onCopySummary: () => void;
}

export function WorkoutActionDock({
  hasExercises,
  shareMode,
  actionState,
  reduceMotion,
  onRepeat,
  onSaveTemplate,
  onShareCard,
  onCopySummary,
}: WorkoutActionDockProps) {
  const { isRepeating, isSavingTemplate, templateSaved, isSharingCard, copiedSummary } =
    actionState;
  const nativeCardShare = shareMode === 'native';

  return (
    <m.section
      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduceMotion ? { duration: 0 } : { delay: 0.05, duration: 0.22 }}
      className="fs-surface-card wd-action-dock"
      aria-label="פעולות אימון"
    >
      {hasExercises && (
        <button
          type="button"
          onClick={onRepeat}
          disabled={isRepeating}
          className="btn-primary focus-ring active:scale-[0.98] motion-reduce:active:scale-100 wd-repeat-btn"
        >
          <RotateCcw size={17} strokeWidth={2.25} aria-hidden="true" />
          <span>{isRepeating ? 'פותח אימון...' : 'חזרה על האימון'}</span>
        </button>
      )}

      <div className={hasExercises ? 'wd-action-grid' : 'wd-action-grid wd-action-grid--single'}>
        {hasExercises && (
          <button
            type="button"
            onClick={onSaveTemplate}
            disabled={isSavingTemplate || templateSaved}
            data-saved={templateSaved ? 'true' : undefined}
            className="wd-dock-btn wd-dock-btn--template focus-ring"
          >
            {templateSaved ? (
              <Check size={15} strokeWidth={2.4} aria-hidden="true" />
            ) : (
              <BookmarkPlus size={15} strokeWidth={2.1} aria-hidden="true" />
            )}
            <span>
              {templateSaved ? 'נשמר כתבנית' : isSavingTemplate ? 'שומר...' : 'שמירה כתבנית'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onShareCard}
          disabled={isSharingCard}
          aria-label={nativeCardShare ? 'שיתוף כרטיס אימון' : 'שמירת כרטיס אימון כתמונה'}
          className="wd-dock-btn wd-dock-btn--share focus-ring"
        >
          {nativeCardShare ? (
            <Share2 size={15} strokeWidth={2.2} aria-hidden="true" className="wd-icon-accent" />
          ) : (
            <Download size={15} strokeWidth={2.2} aria-hidden="true" className="wd-icon-accent" />
          )}
          <span>{isSharingCard ? 'מכין כרטיס...' : 'שיתוף כרטיס'}</span>
        </button>
      </div>

      <button
        type="button"
        onClick={onCopySummary}
        data-copied={copiedSummary ? 'true' : undefined}
        className="wd-dock-btn wd-dock-btn--copy focus-ring"
      >
        {copiedSummary ? (
          <Check size={14} strokeWidth={2.4} aria-hidden="true" />
        ) : (
          <Copy size={14} strokeWidth={2} aria-hidden="true" />
        )}
        <span>{copiedSummary ? 'הסיכום הועתק ללוח' : 'העתקת סיכום טקסט'}</span>
      </button>
    </m.section>
  );
}
