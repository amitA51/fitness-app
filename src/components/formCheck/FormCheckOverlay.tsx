// FormCheckOverlay — full-screen camera form check for the exercise on screen.
// Two ways in: the live camera during the set, or a clip from the gallery.
// Opened from the active-workout exercise card; it writes the counted reps
// (or hold seconds) into the current set and can finish the set.
//
// Credits: the movement rules, thresholds and flow are ported from IronM
// (github.com/thetahealth/ironm, Apache-2.0); per-rep replay/timing is an idea
// from KineticAI (github.com/omkute101/KineticAI). Pose detection: Google
// MediaPipe (Apache-2.0). See NOTICE.md.
import { X } from 'lucide-react';
import { memo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MoveKind } from '../../services/formCheck/rules';
import { ModalOverlay } from '../ui/ModalOverlay';
import { LiveCameraPanel } from './LiveCameraPanel';
import { VideoAnalysisPanel } from './VideoAnalysisPanel';
import { INK, STAGE_BG, Segmented } from './formCheckUi';

interface FormCheckOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  /** Catalog name ("עברית | English"); the Hebrew half is shown. */
  exerciseName: string;
  kind: MoveKind;
  /** False once every set of the exercise is done: counts are not written. */
  canLog: boolean;
  /** Write the counted reps (or seconds, for holds) into the current set. */
  onCount: (value: number) => void;
  /** Finish the current set (rest starts as usual). */
  onCompleteSet: () => void;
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
  ({ isOpen, onClose, exerciseName, kind, canLog, onCount, onCompleteSet }) => {
    const navigate = useNavigate();
    const [tab, setTab] = useState<Tab>('live');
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
          style={{
            width: '100%',
            height: '100dvh',
            maxWidth: 720,
            marginInline: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding:
              'calc(env(safe-area-inset-top) + 12px) 16px calc(env(safe-area-inset-bottom) + 16px)',
            background: STAGE_BG,
            color: INK,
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
              <span style={{ fontSize: 12, opacity: 0.7 }}>בדיקת תנועה</span>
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
          </header>

          <Segmented label="מקור הווידאו" value={tab} options={TABS} onChange={setTab} />

          {tab === 'live' ? (
            <LiveCameraPanel
              key="live"
              exerciseName={title}
              kind={kind}
              canLog={canLog}
              onCount={onCount}
              onCompleteSet={onCompleteSet}
              onClose={onClose}
            />
          ) : (
            <VideoAnalysisPanel
              key="video"
              exerciseName={title}
              kind={kind}
              canLog={canLog}
              onCount={onCount}
              onAskCoach={(report) => {
                onClose();
                navigate('/ai-coach', { state: { prefill: `מה דעתך על הסט הזה?\n${report}` } });
              }}
            />
          )}
        </div>
      </ModalOverlay>
    );
  }
);

FormCheckOverlay.displayName = 'FormCheckOverlay';

export default FormCheckOverlay;
