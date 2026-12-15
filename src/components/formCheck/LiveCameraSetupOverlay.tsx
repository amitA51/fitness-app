// LiveCameraSetupOverlay — preflight setup, loading, error, and unsupported
// exercise screen displayed inside the camera Stage before filming starts.
import { Camera, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import { memo } from 'react';
import type { KindSetup } from '../../services/formCheck/moves';
import { POSE_DOWNLOAD_MB } from '../../services/formCheck/poseModel';
import type { MoveKind } from '../../services/formCheck/rules';
import { ExerciseFormGuide } from './ExerciseFormGuide';
import { VIEW_LABEL } from './formCheckHelpers';
import type { LivePhase } from './liveCameraUtils';
import './formCheck.css';

interface LiveCameraSetupOverlayProps {
  phase: LivePhase;
  status: string;
  error: string;
  kind: MoveKind | null;
  setup: KindSetup | null;
  guideExpanded: boolean;
  onToggleGuide: () => void;
}

export const LiveCameraSetupOverlay = memo<LiveCameraSetupOverlayProps>(
  ({ phase, status, error, kind, setup, guideExpanded, onToggleGuide }) => {
    const guided = Boolean(setup && kind);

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
            <ExerciseFormGuide kind={kind} mode="full" compact={!guideExpanded} surface="stage" />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingInline: 2 }}>
              <p className="fc-live-view-line">
                <Camera
                  size={15}
                  strokeWidth={2.2}
                  aria-hidden
                  style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                />
                <span>{VIEW_LABEL[setup.view]}</span>
              </p>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.4, opacity: 0.9 }}>{setup.tip}</p>
            </div>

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

            <p className="fc-live-privacy">
              <ShieldCheck
                size={14}
                aria-hidden
                style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
              />
              <span>
                הווידאו נשאר בטלפון, לא נשמר ולא נשלח. בפעם הראשונה נטענים בערך{' '}
                <span dir="ltr" className="kinetic-number">
                  {POSE_DOWNLOAD_MB}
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
                {POSE_DOWNLOAD_MB}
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
