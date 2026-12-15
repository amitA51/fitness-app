// FormCheckOverlay — full-screen camera form check for the exercise on screen.
// Two ways in: the live camera during the set, or a clip from the gallery.
// Opened from the active-workout exercise card; it writes the counted reps
// (or hold seconds) into the current set and can finish the set. It follows
// the workout: when the workout moves on, the open camera moves on with it.
//
// Credits: the movement rules, thresholds and flow are ported from IronM
// (github.com/thetahealth/ironm, Apache-2.0); per-rep replay/timing is an idea
// from KineticAI (github.com/omkute101/KineticAI). Pose detection: Google
// MediaPipe (Apache-2.0). See NOTICE.md.
import { X } from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MoveKind } from '../../services/formCheck/rules';
import { ModalOverlay } from '../ui/ModalOverlay';
import { useOptionalRestControls } from '../workout/core/WorkoutContext';
import { CameraWeight, type CameraWeightControl } from './CameraWeight';
import { LiveCameraPanel } from './LiveCameraPanel';
import { VideoAnalysisPanel } from './VideoAnalysisPanel';
import { INK, STAGE_BG, Segmented } from './formCheckUi';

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

const hebrewOf = (name: string) => {
  const idx = name.indexOf('|');
  return (idx >= 0 ? name.slice(0, idx) : name).trim();
};

export const FormCheckOverlay = memo<FormCheckOverlayProps>(
  ({
    isOpen,
    onClose,
    exerciseName,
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
    initialTab = 'live',
  }) => {
    const navigate = useNavigate();
    const [tab, setTab] = useState<Tab>(initialTab);
    const [prevOpen, setPrevOpen] = useState(isOpen);
    const [prevInitialTab, setPrevInitialTab] = useState(initialTab);
    // A clip belongs to the exercise it was checked for: when the workout
    // moves on, go back to the live camera (which follows it).
    const [tabExercise, setTabExercise] = useState(exerciseId);

    if (isOpen !== prevOpen || initialTab !== prevInitialTab) {
      setPrevOpen(isOpen);
      setPrevInitialTab(initialTab);
      if (isOpen) setTab(initialTab);
      if (tabExercise !== exerciseId) setTabExercise(exerciseId);
    } else if (tabExercise !== exerciseId) {
      setTabExercise(exerciseId);
      setTab('live');
    }

    const handleAskCoach = useCallback(
      (report: string) => {
        onClose();
        navigate('/ai-coach', { state: { prefill: `מה דעתך על הסט הזה?\n${report}` } });
      },
      [navigate, onClose]
    );

    // The rest timer lives behind this full-screen view: show it here too.
    const rest = useOptionalRestControls();
    const title = hebrewOf(exerciseName);

    return (
      <ModalOverlay
        isOpen={isOpen}
        onClose={onClose}
        variant="fullscreen"
        zLevel="extreme"
        closeOnBackdropClick={false}
        ariaLabel={`בדיקת תנועה במצלמה: ${title}`}
      >
        <div
          dir="rtl"
          className="min-h-screen min-h-[100dvh]"
          style={{
            width: '100%',
            height: '100dvh',
            maxWidth: 720,
            marginInline: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding:
              'calc(env(safe-area-inset-top, 0px) + 12px) 16px calc(env(safe-area-inset-bottom, 0px) + 16px)',
            background: STAGE_BG,
            color: INK,
            overflow: 'hidden',
          }}
        >
          <header style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={onClose}
              aria-label="סגירת בדיקת התנועה"
              className="active:scale-[0.98] transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
              style={{
                width: 44,
                height: 44,
                borderRadius: 'var(--radius-full)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255,255,255,0.1)',
                color: INK,
              }}
            >
              <X size={20} aria-hidden />
            </button>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              {setLabel ? (
                <span
                  style={{ fontSize: 14, fontWeight: 600, opacity: 0.85, whiteSpace: 'nowrap' }}
                >
                  {setLabel}
                </span>
              ) : (
                <span style={{ fontSize: 12, opacity: 0.7 }}>בדיקת תנועה</span>
              )}
              <h2
                style={{
                  margin: 0,
                  color: INK,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 18,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {title}
              </h2>
            </div>
            {weight && <CameraWeight {...weight} />}
          </header>

          {kind && <Segmented label="מקור הווידאו" value={tab} options={TABS} onChange={setTab} />}

          {tab === 'live' || !kind ? (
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
      </ModalOverlay>
    );
  }
);

FormCheckOverlay.displayName = 'FormCheckOverlay';

export default FormCheckOverlay;
