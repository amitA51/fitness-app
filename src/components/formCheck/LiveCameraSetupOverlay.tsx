// LiveCameraSetupOverlay — preflight setup, loading, error, and unsupported
// exercise screen displayed inside the camera Stage before filming starts.
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Lightbulb,
  Scan,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
} from 'lucide-react';
import { memo, useMemo } from 'react';
import { MODIFIER_LABEL_HE, classifyExercise } from '../../services/formCheck/exerciseClassifier';
import { EXERCISE_GUIDES } from '../../services/formCheck/exerciseGuides';
import type { KindSetup } from '../../services/formCheck/moves';
import { readPersonalCalibration } from '../../services/formCheck/personalCalibration';
import {
  POSE_DOWNLOAD_MB_BY_QUALITY,
  type PoseModelQuality,
} from '../../services/formCheck/poseModel';
import type { MoveKind } from '../../services/formCheck/rules';
import { ExerciseFormGuide } from './ExerciseFormGuide';
import { VIEW_LABEL } from './formCheckHelpers';
import { type LivePhase, PARTIAL_BODY_SETUP_HE } from './liveCameraUtils';
import './formCheck.css';

interface LiveCameraSetupOverlayProps {
  phase: LivePhase;
  status: string;
  error: string;
  kind: MoveKind | null;
  setup: KindSetup | null;
  exerciseName?: string;
  handsFree?: boolean;
  onToggleHandsFree?: () => void;
  poseQuality?: PoseModelQuality;
  onTogglePoseQuality?: () => void;
  guideExpanded: boolean;
  onToggleGuide: () => void;
}

export const LiveCameraSetupOverlay = memo<LiveCameraSetupOverlayProps>(
  ({
    phase,
    status,
    error,
    kind,
    setup,
    exerciseName,
    handsFree = false,
    onToggleHandsFree,
    poseQuality = 'accurate',
    onTogglePoseQuality,
    guideExpanded,
    onToggleGuide,
  }) => {
    const guided = Boolean(setup && kind);
    const hasGuide = Boolean(kind && EXERCISE_GUIDES[kind]);
    const isAccurate = poseQuality === 'accurate';
    const downloadMb = POSE_DOWNLOAD_MB_BY_QUALITY[poseQuality];
    const classification = useMemo(
      () => (exerciseName ? classifyExercise(exerciseName) : null),
      [exerciseName]
    );
    const calibration = useMemo(() => (kind ? readPersonalCalibration(kind) : null), [kind]);
    const visibleModifiers = classification?.modifiers.slice(0, 3) ?? [];
    const customCueHe = classification?.customCueHe ?? null;

    return (
      <div className={`fc-live-setup ${guided ? 'fc-live-setup--guided' : ''}`.trim()}>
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
              <ExerciseFormGuide kind={kind} mode="full" compact={!guideExpanded} surface="stage" />
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, paddingInline: 2 }}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <p className="fc-live-view-line">
                  <Camera
                    size={14}
                    strokeWidth={2.2}
                    aria-hidden
                    style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                  />
                  <span>{VIEW_LABEL[setup.view]}</span>
                </p>

                <p className="fc-partial-body-chip">
                  <Scan
                    size={13}
                    strokeWidth={2.2}
                    aria-hidden
                    style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                  />
                  <span>{PARTIAL_BODY_SETUP_HE[setup.partialBody]}</span>
                </p>

                {calibration && calibration.samples >= 1 && (
                  <p className="fc-calibration-chip">
                    <SlidersHorizontal
                      size={13}
                      strokeWidth={2.2}
                      aria-hidden
                      style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                    />
                    <span>
                      {`מכויל אישית (${calibration.samples === 1 ? 'סט אחד' : `${calibration.samples} סטים`})`}
                    </span>
                  </p>
                )}

                {visibleModifiers.length > 0 && (
                  <div
                    aria-label="מאפייני התרגיל שזוהו"
                    style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 5 }}
                  >
                    {visibleModifiers.map((mod) => (
                      <span key={mod} className="fc-modifier-chip fc-modifier-chip--stage">
                        {MODIFIER_LABEL_HE[mod]}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.35, opacity: 0.9 }}>
                {setup.tip}
              </p>

              {customCueHe && (
                <p className="fc-variation-cue">
                  <Lightbulb
                    size={13}
                    strokeWidth={2.2}
                    aria-hidden
                    style={{ color: 'var(--fs-accent)', flexShrink: 0, marginTop: 2 }}
                  />
                  <span>{customCueHe}</span>
                </p>
              )}
            </div>

            {onToggleHandsFree && (
              <button
                type="button"
                aria-pressed={handsFree}
                onClick={onToggleHandsFree}
                className={`fc-btn-press fc-handsfree-toggle ${handsFree ? 'fc-handsfree-toggle--on' : ''}`.trim()}
              >
                <Timer
                  size={15}
                  strokeWidth={2.2}
                  aria-hidden
                  style={{ color: handsFree ? 'var(--fs-accent)' : undefined, flexShrink: 0 }}
                />
                <span>
                  התחלה אוטומטית (ספירה לאחור{' '}
                  <span dir="ltr" className="kinetic-number">
                    3–2–1
                  </span>
                  )
                </span>
                {handsFree && (
                  <Check
                    size={15}
                    strokeWidth={2.8}
                    aria-hidden
                    style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                  />
                )}
              </button>
            )}

            {onTogglePoseQuality && (
              <button
                type="button"
                aria-pressed={isAccurate}
                onClick={onTogglePoseQuality}
                className={`fc-btn-press fc-handsfree-toggle ${isAccurate ? 'fc-handsfree-toggle--on' : ''}`.trim()}
              >
                <Crosshair
                  size={15}
                  strokeWidth={2.2}
                  aria-hidden
                  style={{ color: isAccurate ? 'var(--fs-accent)' : undefined, flexShrink: 0 }}
                />
                <span>דיוק גבוה (זיהוי משופר עם משקולות)</span>
                {isAccurate && (
                  <Check
                    size={15}
                    strokeWidth={2.8}
                    aria-hidden
                    style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                  />
                )}
              </button>
            )}

            {hasGuide && (
              <button
                type="button"
                aria-expanded={guideExpanded}
                onClick={onToggleGuide}
                className="fc-btn-press fc-live-guide-toggle"
              >
                <span>{guideExpanded ? 'הסתרת ההוראות המלאות' : 'איך לבצע ומה המצלמה בודקת'}</span>
                {guideExpanded ? (
                  <ChevronUp size={16} aria-hidden />
                ) : (
                  <ChevronDown size={16} aria-hidden />
                )}
              </button>
            )}

            <p className="fc-live-privacy">
              <ShieldCheck
                size={14}
                aria-hidden
                style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
              />
              <span>
                הווידאו נשאר בטלפון, לא נשמר ולא נשלח. בפעם הראשונה נטענים בערך{' '}
                <span dir="ltr" className="kinetic-number">
                  {downloadMb}
                </span>{' '}
                מגה.
              </span>
            </p>
          </>
        ) : (
          <>
            <Camera
              size={40}
              strokeWidth={1.6}
              aria-hidden
              style={{ alignSelf: 'center', opacity: 0.9 }}
            />
            <p
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 18,
              }}
            >
              את התרגיל הזה המצלמה לא סופרת
            </p>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, opacity: 0.9 }}>
              היא תציג את המנוחה ותתחיל לספור לבד בתרגיל הבא שהיא מכירה.
            </p>
            <p style={{ margin: 0, fontSize: 13, opacity: 0.74 }}>
              הווידאו נשאר בטלפון, לא נשמר ולא נשלח. בפעם הראשונה נטענים בערך{' '}
              <span dir="ltr" className="kinetic-number">
                {downloadMb}
              </span>{' '}
              מגה.
            </p>
          </>
        )}
      </div>
    );
  }
);

LiveCameraSetupOverlay.displayName = 'LiveCameraSetupOverlay';
