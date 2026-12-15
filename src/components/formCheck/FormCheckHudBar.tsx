// FormCheckHudBar — floating glass HUD bar for the live camera stage.
// Sits at top-end opposite BigCount (and clear of CueBubble at the bottom):
// live view/framing + 3-bar signal strength pill, front-view symmetry badge,
// joint angle readout, live form score, non-intrusive lighting warning pill,
// and 44x44 quick toggles (demo PiP, target ghost, angles/skeleton, camera
// flip, local clip recording).
import {
  Check,
  DraftingCompass,
  PictureInPicture2,
  Sun,
  SunDim,
  SwitchCamera,
  Target,
  Video,
} from 'lucide-react';
import { type CSSProperties, type ReactNode, memo, useMemo } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { ViewVote } from '../../services/formCheck/analyser';
import {
  type FormGrade,
  type SetFormRepInput,
  computeSetFormScore,
} from '../../services/formCheck/formScore';
import type { LightingReading, SignalBars } from '../../services/formCheck/lighting';
import { type MoveKind, PRIMARY_ANGLE_JOINTS } from '../../services/formCheck/rules';
import type { LiveTelemetry } from '../../services/formCheck/session';
import { INK } from './formCheckUi';

const SYMMETRY_WARN_BELOW = 82;

export interface FormCheckHudBarProps {
  /** Optional LiveTelemetry object from startLiveCoach (individual props override it). */
  telemetry?: LiveTelemetry | null;
  /** Detected camera angle ('side' | 'front' | 'slant' | null). */
  view?: ViewVote | null;
  /** True when the analyser is counting in 3D / count-only mode. */
  countOnly?: boolean;
  /** True when the trainee's key joints are clearly framed. */
  framingReady?: boolean;
  /** Live primary joint angle in degrees. */
  primaryAngleDeg?: number | null;
  /** Joint label in Hebrew (alias matching LiveTelemetry.primaryJointHe). */
  primaryJointHe?: string | null;
  /** Joint label in Hebrew (defaults to PRIMARY_ANGLE_JOINTS[kind].nameHe when kind is given). */
  primaryAngleJointHe?: string | null;
  /** Active movement family (fallback for primary joint name). */
  kind?: MoveKind | null;
  /** Reps completed so far in the active set (for live Form Score via computeSetFormScore). */
  reps?: readonly SetFormRepInput[];
  /** Optional pre-computed live score override (0–100). */
  liveScore?: number | null;
  /** Optional front-view bilateral symmetry percentage (0–100). */
  symmetryPct?: number | null;
  /** Optional 0..3 pose tracking signal strength bars. */
  signalBars?: SignalBars | null;
  /** Optional live ambient lighting reading from lighting.ts. */
  lighting?: LightingReading | null;
  /** Demo PiP toggle state & handler. */
  showDemoPip: boolean;
  onToggleDemoPip: () => void;
  /** Optional target posture ghost overlay toggle state & handler (opt-in). */
  showGhost?: boolean;
  onToggleGhost?: () => void;
  /** Joint angles / skeleton visibility toggle state & handler. */
  showAngles: boolean;
  onToggleAngles: () => void;
  /** Whether the rear camera is currently active. */
  rearCamera?: boolean;
  onFlipCamera: () => void;
  /** Local recording capability, active state & handler. Button hidden when false. */
  canRecord?: boolean;
  recording?: boolean;
  onToggleRecord?: () => void;
  /** 'overlay' floats at top-end inside Stage (default); 'inline' renders in normal flow. */
  layout?: 'overlay' | 'inline';
  className?: string;
}

const GLASS_PILL: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  height: 28,
  padding: '0 10px',
  borderRadius: 'var(--radius-full)',
  background: 'rgba(10, 14, 15, 0.68)',
  backdropFilter: 'saturate(180%) blur(10px)',
  WebkitBackdropFilter: 'saturate(180%) blur(10px)',
  border: '1px solid rgba(255, 255, 255, 0.16)',
  color: INK,
  fontSize: 12,
  fontWeight: 600,
  whiteSpace: 'nowrap',
  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.28)',
};

const ICON_BTN_CLASS =
  'active:scale-[0.97] motion-reduce:active:scale-100 transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]';

const SIGNAL_HEIGHTS = [5, 8, 11] as const;

function SignalBarsGlyph({ bars }: { bars: SignalBars }) {
  const activeColor =
    bars >= 2 ? 'var(--fs-accent)' : bars === 1 ? 'var(--fs-warn)' : 'rgba(255, 255, 255, 0.28)';
  return (
    <span
      data-signal-bars={bars}
      aria-label={`איכות זיהוי תנועה: ${bars} מתוך 3`}
      style={{
        display: 'inline-flex',
        alignItems: 'flex-end',
        gap: 2,
        height: 11,
        marginInlineStart: 2,
        flexShrink: 0,
      }}
    >
      {SIGNAL_HEIGHTS.map((h, idx) => {
        const lit = idx < bars;
        return (
          <span
            key={h}
            aria-hidden
            style={{
              width: 2.5,
              height: h,
              borderRadius: 1.5,
              background: lit ? activeColor : 'rgba(255, 255, 255, 0.24)',
            }}
          />
        );
      })}
    </span>
  );
}

function HudIconButton({
  label,
  pressed,
  activeTone = 'accent',
  onClick,
  children,
}: {
  label: string;
  pressed: boolean;
  activeTone?: 'accent' | 'record';
  onClick: () => void;
  children: ReactNode;
}) {
  const isAccentOn = pressed && activeTone === 'accent';
  const isRecordOn = pressed && activeTone === 'record';
  const bg = isAccentOn
    ? 'var(--fs-accent)'
    : isRecordOn
      ? 'color-mix(in srgb, var(--fs-warn) 26%, rgba(10, 14, 15, 0.82))'
      : 'rgba(10, 14, 15, 0.64)';
  const border = isAccentOn
    ? '1px solid var(--fs-accent)'
    : isRecordOn
      ? '1px solid var(--fs-warn)'
      : '1px solid rgba(255, 255, 255, 0.18)';
  const color = isAccentOn ? 'var(--color-ink-on-accent)' : INK;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      className={ICON_BTN_CLASS}
      style={{
        position: 'relative',
        width: 44,
        height: 44,
        flexShrink: 0,
        borderRadius: 'var(--radius-full)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: bg,
        backdropFilter: 'saturate(180%) blur(10px)',
        WebkitBackdropFilter: 'saturate(180%) blur(10px)',
        border,
        color,
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.3)',
      }}
    >
      {children}
    </button>
  );
}

function gradeFromScore(score: number): FormGrade {
  if (score >= 90) return 'elite';
  if (score >= 70) return 'solid';
  return 'work';
}

export const FormCheckHudBar = memo<FormCheckHudBarProps>(
  ({
    telemetry = null,
    view,
    countOnly = false,
    framingReady,
    primaryAngleDeg,
    primaryJointHe,
    primaryAngleJointHe,
    kind = null,
    reps,
    liveScore,
    symmetryPct,
    signalBars,
    lighting,
    showDemoPip,
    onToggleDemoPip,
    showGhost = false,
    onToggleGhost,
    showAngles,
    onToggleAngles,
    rearCamera,
    onFlipCamera,
    canRecord = false,
    recording = false,
    onToggleRecord,
    layout = 'overlay',
    className,
  }) => {
    const reducedMotion = useReducedMotion();
    const resolvedView = view !== undefined ? view : (telemetry?.view ?? null);
    const resolvedFraming =
      framingReady !== undefined ? framingReady : (telemetry?.framingReady ?? false);
    const resolvedAngleDeg =
      primaryAngleDeg !== undefined ? primaryAngleDeg : (telemetry?.primaryAngleDeg ?? null);
    const resolvedRear = rearCamera !== undefined ? rearCamera : (telemetry?.rear ?? false);
    const resolvedSymmetry =
      symmetryPct !== undefined ? symmetryPct : (telemetry?.symmetryPct ?? null);
    const resolvedSignalBars =
      signalBars !== undefined ? signalBars : (telemetry?.signalBars ?? null);
    const resolvedLighting = lighting !== undefined ? lighting : (telemetry?.lighting ?? null);

    const computed = useMemo(() => {
      if (liveScore !== undefined) {
        return liveScore == null
          ? { score: null, grade: null }
          : { score: Math.round(liveScore), grade: gradeFromScore(liveScore) };
      }
      if (!reps || reps.length === 0) return { score: null, grade: null };
      const res = computeSetFormScore(reps);
      return { score: res.score, grade: res.grade };
    }, [liveScore, reps]);

    const is3d = countOnly || resolvedView === 'slant';
    const viewLabel = is3d
      ? '3D'
      : resolvedView === 'side'
        ? 'צד'
        : resolvedView === 'front'
          ? 'חזית'
          : resolvedFraming
            ? 'ממוסגר'
            : 'מזהה גוף';

    const viewAriaLabel = is3d
      ? 'מעקב תלת־ממד — ספירה בלבד'
      : resolvedView === 'side'
        ? resolvedFraming
          ? 'זווית צילום: צד, גוף ממוסגר'
          : 'זווית צילום: צד'
        : resolvedView === 'front'
          ? resolvedFraming
            ? 'זווית צילום: חזית, גוף ממוסגר'
            : 'זווית צילום: חזית'
          : resolvedFraming
            ? 'הגוף ממוסגר ומוכן'
            : 'מחפש גוף בתמונה';

    const jointName =
      primaryAngleJointHe ??
      primaryJointHe ??
      telemetry?.primaryJointHe ??
      (kind ? PRIMARY_ANGLE_JOINTS[kind].nameHe : '');
    const showAnglePill = resolvedAngleDeg != null && Number.isFinite(resolvedAngleDeg);
    const roundedAngle = showAnglePill ? Math.round(resolvedAngleDeg) : null;

    const scoreColor = computed.grade === 'work' ? 'var(--fs-warn)' : 'var(--fs-accent)';
    const scoreBorder =
      computed.grade === 'work'
        ? 'color-mix(in srgb, var(--fs-warn) 50%, transparent)'
        : 'color-mix(in srgb, var(--fs-accent) 45%, transparent)';

    const showSymmetryPill =
      resolvedSymmetry != null &&
      Number.isFinite(resolvedSymmetry) &&
      (resolvedView === 'front' || symmetryPct !== undefined);
    const roundedSymmetry = showSymmetryPill ? Math.round(resolvedSymmetry) : null;
    const isSymmetryWarn = roundedSymmetry !== null && roundedSymmetry < SYMMETRY_WARN_BELOW;

    const showLightingWarning =
      resolvedLighting != null &&
      (resolvedLighting.quality === 'dark' || resolvedLighting.quality === 'overexposed') &&
      Boolean(resolvedLighting.hintHe);

    const containerStyle: CSSProperties =
      layout === 'overlay'
        ? {
            position: 'absolute',
            top: 12,
            insetInline: 12,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: 8,
            pointerEvents: 'none',
            zIndex: 3,
          }
        : {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: 8,
          };

    return (
      <div
        role="toolbar"
        aria-label="בקרת מצלמת טכניקה"
        className={className}
        style={containerStyle}
      >
        {/* Row 1: Telemetry pills opposite BigCount (padded from inline-start so BigCount stays clear) */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            alignContent: 'flex-start',
            alignItems: 'center',
            gap: 6,
            ...(layout === 'overlay' ? { paddingInlineStart: 122, minHeight: 56 } : undefined),
            pointerEvents: 'none',
          }}
        >
          {/* View & framing status pill */}
          <span aria-label={viewAriaLabel} style={{ ...GLASS_PILL, pointerEvents: 'auto' }}>
            <span
              aria-hidden
              style={{
                width: 7,
                height: 7,
                borderRadius: 'var(--radius-full)',
                flexShrink: 0,
                background: resolvedFraming ? 'var(--fs-accent)' : 'rgba(255, 255, 255, 0.38)',
                boxShadow: resolvedFraming
                  ? '0 0 8px color-mix(in srgb, var(--fs-accent) 85%, transparent)'
                  : 'none',
              }}
            />
            {is3d ? (
              <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
                3D
              </span>
            ) : (
              <>
                <span>{viewLabel}</span>
                {(resolvedView === 'side' || resolvedView === 'front' || resolvedFraming) && (
                  <Check
                    size={12}
                    strokeWidth={3}
                    aria-hidden
                    style={{ color: 'var(--fs-accent)' }}
                  />
                )}
              </>
            )}
            {resolvedSignalBars != null && <SignalBarsGlyph bars={resolvedSignalBars} />}
          </span>

          {/* Front-view bilateral symmetry badge */}
          {roundedSymmetry !== null && (
            <span
              aria-label={`סימטריה דו-צדדית: ${roundedSymmetry} אחוז`}
              style={{
                ...GLASS_PILL,
                pointerEvents: 'auto',
                border: `1px solid ${
                  isSymmetryWarn
                    ? 'color-mix(in srgb, var(--fs-warn) 56%, transparent)'
                    : 'color-mix(in srgb, var(--fs-accent) 42%, transparent)'
                }`,
              }}
            >
              <span style={{ opacity: 0.84 }}>סימטריה</span>
              <span
                dir="ltr"
                className="kinetic-number"
                style={{
                  fontWeight: 700,
                  color: isSymmetryWarn ? 'var(--fs-warn)' : 'var(--fs-accent)',
                }}
              >
                {roundedSymmetry}%
              </span>
            </span>
          )}

          {/* Live primary joint angle pill */}
          {roundedAngle !== null && (
            <span
              aria-label={
                jointName
                  ? `זווית ${jointName}: ${roundedAngle} מעלות`
                  : `זווית מפרק: ${roundedAngle} מעלות`
              }
              style={{ ...GLASS_PILL, pointerEvents: 'auto' }}
            >
              {jointName && <span style={{ opacity: 0.78 }}>{jointName}</span>}
              <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700, color: INK }}>
                {roundedAngle}°
              </span>
            </span>
          )}

          {/* Live Form Score badge (>= 1 judged rep) */}
          {computed.score !== null && (
            <span
              aria-label={`ציון טכניקה חי: ${computed.score} אחוז`}
              style={{
                ...GLASS_PILL,
                pointerEvents: 'auto',
                border: `1px solid ${scoreBorder}`,
                color: scoreColor,
                fontWeight: 700,
              }}
            >
              <span dir="ltr" className="kinetic-number">
                {computed.score}%
              </span>
            </span>
          )}
        </div>

        {/* Row 2: Single full-width row of 44x44 circular quick toggles (never wraps an orphan at 390px) */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'nowrap',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: 6,
            alignSelf: 'flex-end',
            pointerEvents: 'auto',
          }}
        >
          <HudIconButton
            label={showDemoPip ? 'הסתרת הדגמת התרגיל' : 'הצגת הדגמת התרגיל'}
            pressed={showDemoPip}
            onClick={onToggleDemoPip}
          >
            <PictureInPicture2 size={18} strokeWidth={2.1} aria-hidden />
          </HudIconButton>

          {onToggleGhost && (
            <HudIconButton
              label={showGhost ? 'הסתרת קווי יעד לתנוחה' : 'הצגת קווי יעד לתנוחה'}
              pressed={showGhost}
              onClick={onToggleGhost}
            >
              <Target size={18} strokeWidth={2.1} aria-hidden />
            </HudIconButton>
          )}

          <HudIconButton
            label={showAngles ? 'הסתרת זוויות ושלד' : 'הצגת זוויות ושלד'}
            pressed={showAngles}
            onClick={onToggleAngles}
          >
            <DraftingCompass size={18} strokeWidth={2.1} aria-hidden />
          </HudIconButton>

          <HudIconButton
            label={resolvedRear ? 'מעבר למצלמה קדמית' : 'מעבר למצלמה אחורית'}
            pressed={resolvedRear}
            onClick={onFlipCamera}
          >
            <SwitchCamera size={18} strokeWidth={2.1} aria-hidden />
          </HudIconButton>

          {canRecord && onToggleRecord && (
            <HudIconButton
              label={recording ? 'עצירת הקלטת הסט' : 'הקלטת הסט'}
              pressed={recording}
              activeTone="record"
              onClick={onToggleRecord}
            >
              <Video size={18} strokeWidth={2.1} aria-hidden />
              {recording && (
                <span
                  aria-hidden
                  className={reducedMotion ? undefined : 'breathing-dot warn'}
                  style={{
                    position: 'absolute',
                    top: 6,
                    insetInlineEnd: 6,
                    width: 8,
                    height: 8,
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--fs-warn)',
                  }}
                />
              )}
            </HudIconButton>
          )}
        </div>

        {/* Row 3 (conditional): non-intrusive lighting warning pill */}
        {showLightingWarning && resolvedLighting?.hintHe && (
          <div
            role="status"
            aria-live="polite"
            style={{
              ...GLASS_PILL,
              alignSelf: 'flex-end',
              height: 'auto',
              minHeight: 28,
              padding: '4px 10px',
              background: 'color-mix(in srgb, var(--fs-warn) 18%, rgba(10, 14, 15, 0.8))',
              border: '1px solid color-mix(in srgb, var(--fs-warn) 56%, transparent)',
              color: INK,
              fontSize: 11.5,
              pointerEvents: 'auto',
            }}
          >
            {resolvedLighting.quality === 'dark' ? (
              <SunDim
                size={14}
                strokeWidth={2.2}
                aria-hidden
                style={{ color: 'var(--fs-warn)', flexShrink: 0 }}
              />
            ) : (
              <Sun
                size={14}
                strokeWidth={2.2}
                aria-hidden
                style={{ color: 'var(--fs-warn)', flexShrink: 0 }}
              />
            )}
            <span>{resolvedLighting.hintHe}</span>
          </div>
        )}
      </div>
    );
  }
);

FormCheckHudBar.displayName = 'FormCheckHudBar';
