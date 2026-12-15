// FormCheckOverlay — full-screen camera form check for the exercise on screen.
// Two ways in: live camera during the set, or a clip from the gallery.
// Follows the active workout when the exercise moves on.
import { X } from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MoveKind } from '../../services/formCheck/rules';
import { ModalOverlay } from '../ui/ModalOverlay';
import { useOptionalRestControls } from '../workout/core/WorkoutContext';
import { CameraWeight, type CameraWeightControl } from './CameraWeight';
import { LiveCameraPanel } from './LiveCameraPanel';
import { VideoAnalysisPanel } from './VideoAnalysisPanel';
import { hebrewOf } from './formCheckHelpers';
import { Segmented } from './formCheckUi';
import './formCheck.css';

interface FormCheckOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  /** Catalog name ("עברית | English"); the Hebrew half is shown. */
  exerciseName: string;
  /** Identity of the exercise on screen: a change moves the camera on to it. */
  exerciseId?: string;
  /** The set being logged (it can be finished outside the camera). */
  setIndex?: number;
  /** Working-set number of that set (1-based), and whether it is a warm-up. */
  setNumber?: number;
  warmup?: boolean;
  /** "סט 2 מתוך 4" — readable from where the phone stands. */
  setLabel?: string;
  /** The set's load, steppable here (absent for bodyweight / cardio). */
  weight?: CameraWeightControl;
  /** null = the camera can't count this exercise (it shows the picture and the rest). */
  kind: MoveKind | null;
  /** False once every set of the exercise is done: counts are not written. */
  canLog: boolean;
  /** Write the counted reps (or seconds, for holds) into the current set. */
  onCount: (value: number) => void;
  /** Finish the current set (rest starts as usual). */
  onCompleteSet: () => void;
  /** Go to the next exercise (offered once every set here is done). */
  onNext?: () => void;
  /** Which tab opens first ('live' camera by default; 'video' for direct gallery analysis). */
  initialTab?: 'live' | 'video';
}

type Tab = 'live' | 'video';
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'live', label: 'מצלמה חיה' },
  { id: 'video', label: 'סרטון מהגלריה' },
];

type OverlayBodyProps = Omit<FormCheckOverlayProps, 'isOpen'> & {
  title: string;
  initialTab: Tab;
};

const FormCheckOverlayBody = memo<OverlayBodyProps>(
  ({
    onClose,
    title,
    exerciseId,
    setIndex,
    setNumber,
    warmup,
    setLabel,
    weight,
    kind,
    canLog,
    onCount,
    onCompleteSet,
    onNext,
    initialTab,
  }) => {
    const navigate = useNavigate();
    // User's manual tab override scoped to the active exerciseId; automatically
    // reverts to initialTab / 'live' when the workout moves on to a new exercise.
    const [selection, setSelection] = useState<{
      exerciseId: string | undefined;
      tab: Tab;
    } | null>(null);

    const activeTab: Tab =
      selection && selection.exerciseId === exerciseId ? selection.tab : initialTab;

    const handleSelectTab = useCallback(
      (next: Tab) => {
        setSelection({ exerciseId, tab: next });
      },
      [exerciseId]
    );

    const handleAskCoach = useCallback(
      (report: string) => {
        onClose();
        navigate('/ai-coach', { state: { prefill: `מה דעתך על הסט הזה?\n${report}` } });
      },
      [navigate, onClose]
    );

    const rest = useOptionalRestControls();

    return (
      <div dir="rtl" className="min-h-screen min-h-[100dvh] fc-overlay-shell">
        <header className="fc-overlay-header">
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירת בדיקת התנועה"
            className="fc-btn-press fc-icon-circle-btn"
          >
            <X size={20} aria-hidden />
          </button>
          <div className="fc-overlay-title-col">
            {setLabel ? (
              <span className="fc-overlay-set-label">{setLabel}</span>
            ) : (
              <span className="fc-overlay-subtitle">בדיקת תנועה</span>
            )}
            <h2 className="fc-overlay-heading">{title}</h2>
          </div>
          {weight && <CameraWeight {...weight} />}
        </header>

        {kind && (
          <Segmented
            label="מקור הווידאו"
            value={activeTab}
            options={TABS}
            onChange={handleSelectTab}
          />
        )}

        {activeTab === 'live' || !kind ? (
          <LiveCameraPanel
            key="live"
            exerciseId={exerciseId}
            setIndex={setIndex}
            setNumber={setNumber}
            warmup={warmup}
            exerciseName={title}
            kind={kind}
            canLog={canLog}
            onCount={onCount}
            onCompleteSet={onCompleteSet}
            onClose={onClose}
            onNext={onNext}
            rest={rest}
            onAskCoach={handleAskCoach}
          />
        ) : (
          <VideoAnalysisPanel
            key={`video-${exerciseId ?? ''}`}
            exerciseName={title}
            kind={kind}
            canLog={canLog}
            onCount={onCount}
            onAskCoach={handleAskCoach}
          />
        )}
      </div>
    );
  }
);

FormCheckOverlayBody.displayName = 'FormCheckOverlayBody';

export const FormCheckOverlay = memo<FormCheckOverlayProps>(
  ({ isOpen, initialTab = 'live', exerciseName, ...rest }) => {
    const title = hebrewOf(exerciseName);
    return (
      <ModalOverlay
        isOpen={isOpen}
        onClose={rest.onClose}
        variant="fullscreen"
        zLevel="extreme"
        closeOnBackdropClick={false}
        ariaLabel={`בדיקת תנועה במצלמה: ${title}`}
      >
        {isOpen && (
          <FormCheckOverlayBody
            key={`open-${initialTab}`}
            {...rest}
            exerciseName={exerciseName}
            title={title}
            initialTab={initialTab}
          />
        )}
      </ModalOverlay>
    );
  }
);

FormCheckOverlay.displayName = 'FormCheckOverlay';

export default FormCheckOverlay;
