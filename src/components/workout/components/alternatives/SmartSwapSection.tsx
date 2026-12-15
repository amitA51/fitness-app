// Collapsible Smart Swapper section (1-tap reason chips, joint selector, consent & results).

import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
  Feather,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
} from 'lucide-react';
import type React from 'react';
import { memo, useId } from 'react';
import {
  JOINT_PAIN_SAFETY_NOTICE,
  PAIN_JOINT_LABELS,
  type PainJoint,
  type SmartSwapResult,
  type SwapReason,
} from '../../../../services/ai/exerciseSwapper';
import type { PersonalExercise } from '../../../../types';
import { SmartSwapSuggestions } from './SmartSwapSuggestions';
import { PAIN_JOINTS, SWAP_REASONS } from './alternativesTypes';

const sectionShellStyle: React.CSSProperties = {
  marginBottom: 16,
  background: 'var(--fs-surface-2)',
  borderRadius: 'var(--radius-lg)',
  border: '1px solid var(--color-border)',
};

const safetyNoteStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--radius-md)',
  background: 'var(--color-warning-muted)',
  border: '1px solid color-mix(in srgb, var(--fs-warn) 46%, var(--color-border))',
  color: 'var(--fs-ink)',
  fontFamily: 'var(--font-body)',
  fontSize: 12.5,
  lineHeight: 1.45,
};

const stopBtnStyle: React.CSSProperties = {
  borderRadius: 'var(--radius-full)',
  background: 'var(--color-error-muted)',
  color: 'var(--color-error-fg)',
  border: '1px solid var(--color-error)',
  fontFamily: 'var(--font-body)',
  fontSize: 12.5,
};

const consentCardStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--radius-md)',
  background: 'var(--fs-surface)',
  border: '1px solid var(--color-border)',
};

const consentCtaStyle: React.CSSProperties = {
  borderRadius: 'var(--radius-full)',
  background: 'var(--btn-primary-bg)',
  color: 'var(--btn-primary-text)',
  fontFamily: 'var(--font-body)',
  fontSize: 13,
};

const errorBannerStyle: React.CSSProperties = {
  padding: '8px 12px',
  borderRadius: 'var(--radius-md)',
  background: 'var(--color-error-muted)',
  border: '1px solid var(--color-error)',
  fontFamily: 'var(--font-body)',
  fontSize: 12.5,
  color: 'var(--color-error-fg)',
};

function ReasonIcon({ reason }: { reason: SwapReason }) {
  switch (reason) {
    case 'machine_busy':
      return <Clock size={14} aria-hidden="true" />;
    case 'joint_pain':
      return <ShieldAlert size={14} aria-hidden="true" />;
    case 'no_equipment':
      return <Dumbbell size={14} aria-hidden="true" />;
    case 'lighter_load':
      return <Feather size={14} aria-hidden="true" />;
  }
}

export interface SmartSwapSectionProps {
  smartOpen: boolean;
  selectedReason: SwapReason | null;
  selectedJoint: PainJoint | null;
  swapResult: SmartSwapResult | null;
  swapLoading: boolean;
  swapError: string | null;
  canUseOnlineAi: boolean;
  showSmartAiConsentPrompt: boolean;
  exerciseName: string;
  isRTL: boolean;
  onToggleOpen: () => void;
  onReasonClick: (reason: SwapReason) => void;
  onJointClick: (joint: PainJoint) => void;
  onStopSwap: () => void;
  onGrantConsent: () => void;
  onRetrySwap: () => void;
  onPickExercise: (exercise: PersonalExercise) => void;
}

export const SmartSwapSection = memo<SmartSwapSectionProps>(
  ({
    smartOpen,
    selectedReason,
    selectedJoint,
    swapResult,
    swapLoading,
    swapError,
    canUseOnlineAi,
    showSmartAiConsentPrompt,
    exerciseName,
    isRTL,
    onToggleOpen,
    onReasonClick,
    onJointClick,
    onStopSwap,
    onGrantConsent,
    onRetrySwap,
    onPickExercise,
  }) => {
    const smartSectionId = useId();
    const consentId = useId();

    return (
      <section aria-label="החלפה חכמה" className="overflow-hidden" style={sectionShellStyle}>
        <button
          type="button"
          aria-expanded={smartOpen}
          aria-controls={smartSectionId}
          onClick={onToggleOpen}
          className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 bg-transparent border-0 text-start cursor-pointer focus-ring"
        >
          <span className="inline-flex items-center gap-2">
            <Sparkles size={15} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
            <span
              className="text-sm font-bold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
            >
              החלפה חכמה
            </span>
          </span>
          <span style={{ color: 'var(--fs-muted)' }} aria-hidden="true">
            {smartOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </span>
        </button>

        {smartOpen && (
          <div id={smartSectionId} className="px-3.5 pb-3.5 space-y-3">
            <fieldset aria-label="סיבת ההחלפה" className="grid grid-cols-2 gap-2 border-0 p-0 m-0">
              {SWAP_REASONS.map(({ id, label }) => {
                const active = selectedReason === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onReasonClick(id)}
                    className="min-h-[44px] px-3 py-2 inline-flex items-center justify-center gap-1.5 cursor-pointer focus-ring transition-ui"
                    style={{
                      borderRadius: 'var(--radius-md)',
                      background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
                      color: active ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                      border: active ? '1px solid var(--fs-edge)' : '1px solid var(--color-border)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 13,
                      fontWeight: active ? 700 : 600,
                    }}
                  >
                    <ReasonIcon reason={id} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </fieldset>

            {selectedReason === 'joint_pain' && (
              <div className="space-y-2.5">
                <aside className="flex items-start gap-2 text-start" style={safetyNoteStyle}>
                  <AlertTriangle
                    size={15}
                    aria-hidden="true"
                    className="shrink-0 mt-0.5"
                    style={{ color: 'var(--fs-warn)' }}
                  />
                  <span>{JOINT_PAIN_SAFETY_NOTICE}</span>
                </aside>

                <div className="space-y-1.5">
                  <p
                    className="m-0 text-start text-xs font-semibold"
                    style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
                  >
                    בחרו את המפרק הרגיש:
                  </p>
                  <fieldset
                    aria-label="בחירת מפרק רגיש"
                    className="grid grid-cols-3 gap-1.5 border-0 p-0 m-0"
                  >
                    {PAIN_JOINTS.map((joint) => {
                      const active = selectedJoint === joint;
                      return (
                        <button
                          key={joint}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onJointClick(joint)}
                          className="min-h-[44px] px-2 py-1.5 text-center cursor-pointer focus-ring transition-ui"
                          style={{
                            borderRadius: 'var(--radius-md)',
                            background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
                            color: active ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                            border: active
                              ? '1px solid var(--fs-edge)'
                              : '1px solid var(--color-border)',
                            fontFamily: 'var(--font-body)',
                            fontSize: 13,
                            fontWeight: active ? 700 : 600,
                          }}
                        >
                          {PAIN_JOINT_LABELS[joint]}
                        </button>
                      );
                    })}
                  </fieldset>
                </div>
              </div>
            )}

            {swapLoading && (
              <output
                aria-live="polite"
                className="flex items-center justify-between gap-2"
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--fs-surface)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <span
                  className="inline-flex items-center gap-2 text-sm font-semibold"
                  style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
                >
                  <Loader2
                    size={15}
                    className="animate-spin motion-reduce:animate-none"
                    style={{ color: 'var(--fs-accent-text)' }}
                    aria-hidden="true"
                  />
                  מחפשים התאמות מדויקות מהספרייה…
                </span>
                <button
                  type="button"
                  onClick={onStopSwap}
                  className="min-h-[44px] px-3 inline-flex items-center gap-1 font-bold cursor-pointer shrink-0 focus-ring"
                  style={stopBtnStyle}
                >
                  <Square size={12} aria-hidden="true" />
                  עצירה
                </button>
              </output>
            )}

            {showSmartAiConsentPrompt && !swapLoading && (
              <div className="space-y-2 text-start" style={consentCardStyle}>
                <p
                  id={consentId}
                  className="m-0 text-xs leading-relaxed"
                  style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
                >
                  כדי לקבל נימוק ביומכני מותאם אישית, שם התרגיל, קבוצת השריר וסיבת ההחלפה נשלחים
                  לשירות בינה מלאכותית חיצוני. השם והמייל שלכם לא נשלחים.
                </p>
                <button
                  type="button"
                  aria-describedby={consentId}
                  onClick={onGrantConsent}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 border-0 font-bold cursor-pointer focus-ring"
                  style={consentCtaStyle}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  אישור והצעות חכמות מותאמות
                </button>
              </div>
            )}

            {swapError && !swapLoading && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2"
                style={errorBannerStyle}
              >
                <span className="text-start">{swapError}</span>
                {canUseOnlineAi && selectedReason && (
                  <button
                    type="button"
                    onClick={onRetrySwap}
                    className="min-h-[44px] px-2 inline-flex items-center gap-1 shrink-0 bg-transparent border-0 font-bold cursor-pointer focus-ring"
                    style={{
                      color: 'var(--fs-link)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 12.5,
                    }}
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    נסו שוב
                  </button>
                )}
              </div>
            )}

            {swapResult && !swapLoading && (
              <SmartSwapSuggestions
                swapResult={swapResult}
                selectedReason={selectedReason}
                exerciseName={exerciseName}
                isRTL={isRTL}
                onPickExercise={onPickExercise}
              />
            )}
          </div>
        )}
      </section>
    );
  }
);
SmartSwapSection.displayName = 'SmartSwapSection';
