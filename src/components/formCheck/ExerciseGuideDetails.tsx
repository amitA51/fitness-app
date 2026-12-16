// ExerciseGuideDetails — interactive phase strip, phone placement guidance,
// 3-step execution checklist, and camera-checked mistake items with fix tips.
import { AlertTriangle, Smartphone } from 'lucide-react';
import { memo } from 'react';
import type { ExerciseGuide, ExercisePhase } from '../../services/formCheck/exerciseGuides';
import { RULE } from '../../services/formCheck/rules';
import { HEIGHT_LABEL_HE, VIEW_BADGE_HE, fixTipForRule } from './exerciseGuideKinematics';
import { INK } from './formCheckHelpers';

/** Render Hebrew distance like "2–3 מ׳" with LTR-isolated numerals so RTL never flips it. */
function DistanceHe({ distanceM, color }: { distanceM: string; color?: string }) {
  const match = /^([0-9.,–-]+)\s*(.+)$/.exec(distanceM.trim());
  if (!match) {
    return (
      <span dir="rtl" style={{ unicodeBidi: 'isolate', whiteSpace: 'nowrap', color }}>
        {distanceM}
      </span>
    );
  }
  const [, digits, unit] = match;
  return (
    <span dir="rtl" style={{ unicodeBidi: 'isolate', whiteSpace: 'nowrap', color }}>
      <span dir="ltr" className="kinetic-number">
        {digits}
      </span>{' '}
      {unit}
    </span>
  );
}

interface PhaseTimelineStripProps {
  phases: readonly ExercisePhase[];
  activeIdx: number;
  isStage: boolean;
  tone?: 'correct' | 'mistake';
  onSelectPhase: (idx: number) => void;
}

export const PhaseTimelineStrip = memo<PhaseTimelineStripProps>(
  ({ phases, activeIdx, isStage, tone = 'correct', onSelectPhase }) => (
    <fieldset aria-label="שלבי התנועה" className="fc-guide-phase-bar scroll-fade-end">
      {phases.map((phase, idx) => {
        const active = idx === activeIdx;
        const cls = [
          'fc-btn-press fc-guide-phase-btn',
          isStage ? 'fc-guide-phase-btn--stage' : '',
          active ? 'fc-guide-phase-btn--active' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <button
            key={`${phase.labelHe}-${idx}`}
            type="button"
            onClick={() => onSelectPhase(idx)}
            aria-pressed={active}
            className={cls}
            style={
              active && tone === 'mistake'
                ? {
                    background: 'var(--fs-warn)',
                    borderColor: 'var(--fs-warn)',
                    color: 'var(--color-ink-on-accent)',
                  }
                : undefined
            }
          >
            <span dir="ltr" className="kinetic-number fc-guide-phase-idx">
              {idx + 1}
            </span>
            <span>{phase.labelHe}</span>
          </button>
        );
      })}
    </fieldset>
  )
);

PhaseTimelineStrip.displayName = 'PhaseTimelineStrip';

interface ExerciseGuideDetailsProps {
  guide: ExerciseGuide;
  compact: boolean;
  isStage: boolean;
}

export const ExerciseGuideDetails = memo<ExerciseGuideDetailsProps>(
  ({ guide, compact, isStage }) => {
    const inkPrimary = isStage ? INK : 'var(--fs-ink)';
    const inkMuted = isStage ? 'rgba(255, 255, 255, 0.76)' : 'var(--fs-muted)';
    const accentText = isStage ? 'var(--fs-accent)' : 'var(--fs-accent-text)';
    const chipBg = isStage ? 'rgba(255, 255, 255, 0.08)' : 'var(--fs-surface-2)';

    if (compact) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <p
            style={{
              margin: 0,
              fontSize: 12.5,
              lineHeight: 1.35,
              fontWeight: 700,
              color: accentText,
              textAlign: 'center',
            }}
          >
            {guide.targetCue}
          </p>
          <p className="fc-guide-compact-meta" style={{ color: inkMuted }}>
            <Smartphone size={13} aria-hidden />
            <span>{HEIGHT_LABEL_HE[guide.phonePlacement.height]}</span>
            <span aria-hidden>·</span>
            <DistanceHe distanceM={guide.phonePlacement.distanceM} />
            <span aria-hidden>·</span>
            <span>{VIEW_BADGE_HE[guide.view]}</span>
          </p>
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
        {/* Phone placement block */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            background: chipBg,
          }}
        >
          <Smartphone
            size={17}
            aria-hidden
            style={{ color: accentText, flexShrink: 0, marginTop: 2 }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                fontSize: 12.5,
                fontWeight: 700,
                color: inkPrimary,
              }}
            >
              <span>{VIEW_BADGE_HE[guide.view]}</span>
              <span aria-hidden style={{ color: inkMuted }}>
                ·
              </span>
              <span>{HEIGHT_LABEL_HE[guide.phonePlacement.height]}</span>
              <span aria-hidden style={{ color: inkMuted }}>
                ·
              </span>
              <DistanceHe distanceM={guide.phonePlacement.distanceM} color={accentText} />
            </div>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45, color: inkMuted }}>
              {guide.phonePlacement.angleHe}
            </p>
          </div>
        </div>

        {/* 3-step checklist */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h4
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              fontWeight: 700,
              color: inkMuted,
            }}
          >
            איך לבצע נכון
          </h4>
          <ol
            style={{
              margin: 0,
              padding: 0,
              listStyle: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {guide.steps.map((step, i) => (
              <li
                key={step}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  fontSize: 13.5,
                  lineHeight: 1.5,
                  color: inkPrimary,
                }}
              >
                <span
                  dir="ltr"
                  className={`kinetic-number fc-guide-step-num ${isStage ? 'fc-guide-step-num--stage' : ''}`}
                  aria-hidden
                >
                  {i + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>

        {/* What the camera checks (fault title + concise actionable fix tip) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h4
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              fontWeight: 700,
              color: inkMuted,
            }}
          >
            מה המצלמה בודקת
          </h4>
          <ul
            style={{
              margin: 0,
              padding: 0,
              listStyle: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {guide.mistakes.slice(0, 3).map((ruleId) => {
              const rule = RULE[ruleId];
              if (!rule) return null;
              const fixTip = fixTipForRule(ruleId);
              const warnAccent = isStage ? 'var(--fs-warn)' : 'var(--atmo-strength-text)';
              return (
                <li
                  key={ruleId}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '8px 11px',
                    borderRadius: 'var(--radius-md)',
                    background: isStage
                      ? 'color-mix(in srgb, var(--fs-warn) 12%, rgba(255, 255, 255, 0.04))'
                      : 'color-mix(in srgb, var(--fs-warn) 10%, var(--fs-surface-2))',
                    border: isStage
                      ? '1px solid color-mix(in srgb, var(--fs-warn) 34%, transparent)'
                      : '1px solid color-mix(in srgb, var(--fs-warn) 28%, var(--color-border))',
                  }}
                >
                  <AlertTriangle
                    size={14}
                    strokeWidth={2.3}
                    aria-hidden
                    style={{ color: warnAccent, flexShrink: 0, marginTop: 2 }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        lineHeight: 1.35,
                        color: inkPrimary,
                      }}
                    >
                      {rule.name}
                    </span>
                    {fixTip && (
                      <span
                        style={{
                          fontSize: 12.5,
                          lineHeight: 1.4,
                          color: inkMuted,
                        }}
                      >
                        <strong style={{ fontWeight: 700, color: warnAccent }}>איך לתקן: </strong>
                        {fixTip}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    );
  }
);

ExerciseGuideDetails.displayName = 'ExerciseGuideDetails';
