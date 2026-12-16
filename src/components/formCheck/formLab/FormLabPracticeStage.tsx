// FormLabPracticeStage — selected exercise header card, primary muscle pills,
// partial-body capability & variation modifier chips, Live Camera / Gallery
// Video launch CTAs, and 60 fps ExerciseFormGuide.
import { Camera, Film, Lightbulb, RotateCcw, Scan, SlidersHorizontal } from 'lucide-react';
import { type RefObject, memo, useCallback } from 'react';
import { MODIFIER_LABEL_HE } from '../../../services/formCheck/exerciseClassifier';
import { EXERCISE_GUIDES, type ExerciseGuide } from '../../../services/formCheck/exerciseGuides';
import type { PersonalCalibration } from '../../../services/formCheck/personalCalibration';
import type { MoveKind } from '../../../services/formCheck/rules';
import { ExerciseFormGuide } from '../ExerciseFormGuide';
import {
  type OverlayTab,
  PARTIAL_BODY_BADGE_HE,
  type SupportedExerciseItem,
  VIEW_TAG_HE,
} from './formLabCatalog';
import '../formCheck.css';

interface FormLabPracticeStageProps {
  stageRef: RefObject<HTMLElement | null>;
  selectedExercise: SupportedExerciseItem;
  selectedLatestScore: number | null;
  selectedCalibration?: PersonalCalibration | null;
  overlayOpen: boolean;
  onOpenOverlay: (tab: OverlayTab) => void;
  onResetCalibration?: (kind: MoveKind) => void;
}

export const FormLabPracticeStage = memo<FormLabPracticeStageProps>(
  ({
    stageRef,
    selectedExercise,
    selectedLatestScore,
    selectedCalibration = null,
    overlayOpen,
    onOpenOverlay,
    onResetCalibration,
  }) => {
    const selectedGuide = EXERCISE_GUIDES[selectedExercise.kind] as ExerciseGuide | undefined;
    const primaryMuscles = selectedGuide?.primaryMuscles ?? [];
    const visibleModifiers = selectedExercise.modifiers.slice(0, 3);
    const isScoreLow = selectedLatestScore !== null && selectedLatestScore < 70;
    const calibratedTempoText =
      selectedCalibration &&
      selectedCalibration.typicalEccentricMs > 0 &&
      selectedCalibration.typicalConcentricMs > 0
        ? `${(selectedCalibration.typicalEccentricMs / 1000).toFixed(1)}↓ · ${(selectedCalibration.typicalConcentricMs / 1000).toFixed(1)}↑`
        : null;

    const handleResetCalibration = useCallback(() => {
      onResetCalibration?.(selectedExercise.kind);
    }, [onResetCalibration, selectedExercise.kind]);

    return (
      <section
        ref={stageRef}
        aria-label="תרגיל נבחר לתרגול"
        className="flex flex-col gap-2.5 scroll-mt-4"
      >
        <div className="card p-3.5 sm:p-4 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex flex-col gap-0.5 min-w-0 text-start">
              <h2
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: '1.3125rem',
                  lineHeight: 1.2,
                  textWrap: 'balance',
                  color: 'var(--fs-ink)',
                }}
              >
                {selectedExercise.hebrewName}
              </h2>
              {selectedExercise.englishName && (
                <span
                  dir="ltr"
                  className="text-xs sm:text-sm font-medium truncate"
                  style={{ color: 'var(--fs-muted)' }}
                >
                  {selectedExercise.englishName}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
                style={{ background: 'var(--fs-surface-2)', color: 'var(--fs-ink)' }}
              >
                <Camera size={13} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
                <span>{VIEW_TAG_HE[selectedExercise.view]}</span>
              </span>

              <span
                aria-label={`טווח צילום נתמך: ${PARTIAL_BODY_BADGE_HE[selectedExercise.partialBody]}`}
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
                style={{ background: 'var(--fs-surface-2)', color: 'var(--fs-ink)' }}
              >
                <Scan size={13} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
                <span>{PARTIAL_BODY_BADGE_HE[selectedExercise.partialBody]}</span>
              </span>

              {visibleModifiers.map((mod) => (
                <span key={mod} className="fc-modifier-chip">
                  {MODIFIER_LABEL_HE[mod]}
                </span>
              ))}

              {selectedCalibration && selectedCalibration.samples >= 1 && (
                <span
                  aria-label={`מכויל אישית לפי ${selectedCalibration.samples === 1 ? 'סט אחד' : `${selectedCalibration.samples} סטים`}`}
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap"
                  style={{
                    background: 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 34%, transparent)',
                    color: 'var(--fs-accent-text)',
                  }}
                >
                  <SlidersHorizontal size={12} aria-hidden="true" />
                  <span>
                    {`מכויל אישית (${selectedCalibration.samples === 1 ? 'סט אחד' : `${selectedCalibration.samples} סטים`})`}
                  </span>
                </span>
              )}

              {selectedLatestScore !== null && (
                <span
                  aria-label={`ציון טכניקה אחרון: ${selectedLatestScore} אחוז`}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap"
                  style={{
                    background: isScoreLow
                      ? 'color-mix(in srgb, var(--fs-warn) 14%, transparent)'
                      : 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                    border: `1px solid ${
                      isScoreLow
                        ? 'color-mix(in srgb, var(--fs-warn) 34%, transparent)'
                        : 'color-mix(in srgb, var(--fs-accent) 34%, transparent)'
                    }`,
                    color: isScoreLow ? 'var(--atmo-strength-text)' : 'var(--fs-accent-text)',
                  }}
                >
                  <span>ציון אחרון</span>
                  <span dir="ltr" className="kinetic-number">
                    {selectedLatestScore}%
                  </span>
                </span>
              )}
            </div>
          </div>

          {(primaryMuscles.length > 0 || selectedExercise.hold) && (
            <div className="flex flex-wrap items-center gap-1.5" aria-label="שרירים עיקריים">
              {primaryMuscles.map((muscle) => (
                <span
                  key={muscle}
                  className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                  style={{ background: 'var(--fs-surface-2)', color: 'var(--fs-ink)' }}
                >
                  {muscle}
                </span>
              ))}
              {selectedExercise.hold && (
                <span
                  className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                  style={{
                    background: 'color-mix(in srgb, var(--atmo-readiness-accent) 14%, transparent)',
                    color: 'var(--atmo-readiness-text)',
                  }}
                >
                  מדידת החזקה בשניות
                </span>
              )}
            </div>
          )}

          {selectedCalibration && selectedCalibration.samples >= 1 && (
            <div className="fl-cal-strip" aria-label="פרטי כיול אישי">
              <div className="fl-cal-strip-info">
                <SlidersHorizontal
                  size={13}
                  aria-hidden="true"
                  style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                />
                {calibratedTempoText ? (
                  <span>
                    קצב אישי מכויל:{' '}
                    <span
                      dir="ltr"
                      className="kinetic-number font-bold"
                      style={{ color: 'var(--fs-ink)' }}
                    >
                      {calibratedTempoText}
                    </span>
                  </span>
                ) : (
                  <span>טווח תנועה מכויל לפי סטים נקיים</span>
                )}
              </div>
              {onResetCalibration && (
                <button
                  type="button"
                  onClick={handleResetCalibration}
                  aria-label={`איפוס כיול: ${selectedExercise.hebrewName}`}
                  className="fc-btn-press fl-cal-reset-btn fc-focus-ring"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>איפוס כיול</span>
                </button>
              )}
            </div>
          )}

          {selectedExercise.customCueHe && (
            <p className="fc-fix-drill fc-fix-drill--card">
              <Lightbulb
                size={13}
                strokeWidth={2.2}
                aria-hidden="true"
                className="fc-fix-drill-icon"
              />
              <span>{selectedExercise.customCueHe}</span>
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onOpenOverlay('live')}
              className="btn btn-primary w-full whitespace-nowrap fc-btn-press"
              style={{ minHeight: 48, fontSize: '0.9375rem', fontWeight: 700 }}
            >
              <Camera size={18} aria-hidden="true" />
              <span>הפעלת מצלמה חיה</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenOverlay('video')}
              className="btn btn-secondary w-full whitespace-nowrap fc-btn-press"
              style={{ minHeight: 48, fontSize: '0.9375rem', fontWeight: 700 }}
            >
              <Film size={18} aria-hidden="true" />
              <span>ניתוח סרטון מהגלריה</span>
            </button>
          </div>
        </div>

        {overlayOpen ? (
          <div aria-hidden="true" style={{ minHeight: 540 }} />
        ) : selectedGuide ? (
          <ExerciseFormGuide kind={selectedExercise.kind} hideHeader mode="full" surface="card" />
        ) : null}
      </section>
    );
  }
);

FormLabPracticeStage.displayName = 'FormLabPracticeStage';
