// ExerciseGuidePip — floating Picture-in-Picture mini demonstration card for live camera sets.
import { X } from 'lucide-react';
import { memo } from 'react';
import type {
  ExerciseGuide,
  ExercisePhase,
  StickJointKey,
} from '../../services/formCheck/exerciseGuides';
import { KinematicFigure } from './KinematicFigure';
import type { FramePose } from './exerciseGuideKinematics';

interface ExerciseGuidePipProps {
  guide: ExerciseGuide;
  pose: FramePose;
  currentPhase: ExercisePhase;
  floorY?: number;
  benchRect?: ExercisePhase['benchRect'];
  guideFocusJoint?: StickJointKey;
  reducedMotion: boolean;
  onTogglePlay: () => void;
  onClose?: () => void;
  className?: string;
}

export const ExerciseGuidePip = memo<ExerciseGuidePipProps>(
  ({
    guide,
    pose,
    currentPhase,
    floorY,
    benchRect,
    guideFocusJoint,
    reducedMotion,
    onTogglePlay,
    onClose,
    className,
  }) => {
    const figure = (
      <KinematicFigure
        guide={guide}
        joints={pose.joints}
        barLine={pose.barLine}
        floorY={floorY}
        benchRect={benchRect}
        guideFocusJoint={guideFocusJoint}
        activeFocusPhase={pose.focusPhase}
        focusOpacity={pose.focusOpacity}
        mini
      />
    );

    return (
      <aside
        aria-label={`הדגמת תנועה: ${guide.titleHe}`}
        className={`fc-guide-pip ${className ?? ''}`.trim()}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירת תצוגת ההדגמה"
            className="fc-btn-press fc-guide-pip-close"
            style={{ width: 44, height: 44 }}
          >
            <span aria-hidden className="fc-guide-pip-close-disc">
              <X size={13} strokeWidth={2.5} />
            </span>
          </button>
        )}

        {reducedMotion ? (
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={`לשלב הבא בהדגמת ${guide.titleHe}`}
            className="fc-btn-press"
            style={{
              width: 84,
              height: 84,
              flexShrink: 0,
              padding: 0,
              background: 'transparent',
              border: 'none',
              borderRadius: 'var(--radius-md)',
            }}
          >
            {figure}
          </button>
        ) : (
          <div style={{ width: 84, height: 84, flexShrink: 0 }}>{figure}</div>
        )}

        <span
          className={`fc-guide-pip-label ${pose.focusPhase ? 'fc-guide-pip-label--focus' : ''}`}
        >
          {currentPhase.labelHe}
        </span>
      </aside>
    );
  }
);

ExerciseGuidePip.displayName = 'ExerciseGuidePip';
