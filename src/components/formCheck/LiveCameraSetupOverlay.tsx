// LiveCameraSetupOverlay — serene optical studio preflight stage displayed inside
// the camera Stage before filming starts (guided setup, loading, error, or unsupported).
import { Camera, ChevronDown, ChevronUp, Lightbulb, SlidersHorizontal } from 'lucide-react';
import { memo, useMemo } from 'react';
import { MODIFIER_LABEL_HE, classifyExercise } from '../../services/formCheck/exerciseClassifier';
import { EXERCISE_GUIDES } from '../../services/formCheck/exerciseGuides';
import type { KindSetup } from '../../services/formCheck/moves';
import { readPersonalCalibration } from '../../services/formCheck/personalCalibration';
import type { MoveKind } from '../../services/formCheck/rules';
import type { PartialBodyPreference } from '../../services/formCheck/visibilityScope';
import { ExerciseFormGuide } from './ExerciseFormGuide';
import { VIEW_LABEL } from './formCheckHelpers';
import type { LivePhase } from './liveCameraUtils';
import './formCheck.css';

const PARTIAL_BODY_SHORT_HE: Readonly<Record<PartialBodyPreference, string>> = {
  upper: 'פלג עליון מספיק',
  lower: 'פלג תחתון מספיק',
  full: 'גוף מלא',
};

interface LiveCameraSetupOverlayProps {
  phase: LivePhase;
  status: string;
  error: string;
  kind: MoveKind | null;
  setup: KindSetup | null;
  exerciseName?: string;
  guideExpanded: boolean;
  onToggleGuide: () => void;
}

export const LiveCameraSetupOverlay = memo<LiveCameraSetupOverlayProps>(
  ({ phase, status, error, kind, setup, exerciseName, guideExpanded, onToggleGuide }) => {
    const guided = Boolean(setup && kind);
    const hasGuide = Boolean(kind && EXERCISE_GUIDES[kind]);
    const classification = useMemo(
      () => (exerciseName ? classifyExercise(exerciseName) : null),
      [exerciseName]
    );
    const calibration = useMemo(() => (kind ? readPersonalCalibration(kind) : null), [kind]);
    const hasCalibration = Boolean(calibration && calibration.samples >= 1);
    const visibleModifiers = classification?.modifiers.slice(0, hasCalibration ? 1 : 2) ?? [];
    const hasStatusPills = hasCalibration || visibleModifiers.length > 0;
    const customCueHe = classification?.customCueHe ?? null;

    const rootCls = [
      'fc-live-setup',
      guided ? 'fc-live-setup--guided' : '',
      guided && guideExpanded ? 'fc-live-setup--expanded' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div className={rootCls}>
        <div className={guided ? 'fc-studio-stage-inner' : 'fc-studio-empty-inner'}>
          {phase === 'loading' && (
            <p role="status" className="fc-live-banner fc-live-banner--loading">
              {status || 'טוען…'}
            </p>
          )}
          {phase === 'error' && (
            <p role="alert" className="fc-live-banner fc-live-banner--error">
              {error}
            </p>
          )}

          {setup && kind ? (
            <>
              {hasGuide && (
                <div className="fc-studio-frame">
                  <div aria-hidden="true" className="fc-studio-corners">
                    <span className="fc-studio-corner fc-studio-corner--ts" />
                    <span className="fc-studio-corner fc-studio-corner--te" />
                    <span className="fc-studio-corner fc-studio-corner--bs" />
                    <span className="fc-studio-corner fc-studio-corner--be" />
                  </div>
                  <ExerciseFormGuide
                    kind={kind}
                    mode="full"
                    compact={!guideExpanded}
                    surface="stage"
                  />
                </div>
              )}

              <div className="fc-studio-caption">
                <p className="fc-studio-caption-head">
                  <Camera
                    size={13}
                    strokeWidth={2.2}
                    aria-hidden
                    className="fc-studio-accent-icon"
                  />
                  <span>{VIEW_LABEL[setup.view]}</span>
                  <span aria-hidden className="fc-studio-sep">
                    ·
                  </span>
                  <span className="fc-studio-caption-scope">
                    {PARTIAL_BODY_SHORT_HE[setup.partialBody]}
                  </span>
                </p>

                <p className="fc-studio-caption-tip">{setup.tip}</p>

                {customCueHe && (
                  <p className="fc-variation-cue">
                    <Lightbulb
                      size={13}
                      strokeWidth={2.2}
                      aria-hidden
                      className="fc-studio-cue-icon"
                    />
                    <span>{customCueHe}</span>
                  </p>
                )}

                {hasStatusPills && (
                  <div aria-label="סטטוס ומאפייני התרגיל" className="fc-studio-status-row">
                    {hasCalibration && calibration && (
                      <span className="fc-studio-status-pill fc-studio-status-pill--calibrated">
                        <SlidersHorizontal
                          size={11}
                          strokeWidth={2.2}
                          aria-hidden
                          className="fc-studio-accent-icon"
                        />
                        <span>
                          {`מכויל אישית (${calibration.samples === 1 ? 'סט אחד' : `${calibration.samples} סטים`})`}
                        </span>
                      </span>
                    )}
                    {visibleModifiers.map((mod) => (
                      <span key={mod} className="fc-studio-status-pill">
                        {MODIFIER_LABEL_HE[mod]}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {hasGuide && (
                <button
                  type="button"
                  aria-expanded={guideExpanded}
                  onClick={onToggleGuide}
                  className="fc-btn-press fc-live-guide-toggle"
                >
                  <span>
                    {guideExpanded ? 'הסתרת ההוראות המלאות' : 'איך לבצע ומה המצלמה בודקת'}
                  </span>
                  {guideExpanded ? (
                    <ChevronUp size={15} aria-hidden />
                  ) : (
                    <ChevronDown size={15} aria-hidden />
                  )}
                </button>
              )}
            </>
          ) : (
            <>
              <Camera
                size={38}
                strokeWidth={1.6}
                aria-hidden
                style={{ alignSelf: 'center', opacity: 0.85 }}
              />
              <p className="fc-studio-empty-title">את התרגיל הזה המצלמה לא סופרת</p>
              <p className="fc-studio-empty-body">
                היא תציג את המנוחה ותתחיל לספור לבד בתרגיל הבא שהיא מכירה.
              </p>
            </>
          )}
        </div>
      </div>
    );
  }
);

LiveCameraSetupOverlay.displayName = 'LiveCameraSetupOverlay';
