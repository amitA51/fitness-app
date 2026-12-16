// FormCheckHudBar — floating glass HUD bar for the live camera stage.
// Sits at top-end opposite BigCount: live view/framing + 3-bar signal strength,
// front-view symmetry badge, joint angle readout, live form score, lighting
// warning pill, and 44x44 quick toggles.
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  DraftingCompass,
  Layers,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  PictureInPicture2,
  Scan,
  Spline,
  Sun,
  SunDim,
  SwitchCamera,
  Target,
  Video,
} from 'lucide-react';
import { type ReactNode, memo, useEffect, useId, useMemo, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { ViewVote } from '../../services/formCheck/analyser';
import { type SetFormRepInput, computeSetFormScore } from '../../services/formCheck/formScore';
import type { FramingReading } from '../../services/formCheck/framing';
import type { LightingReading, SignalBars } from '../../services/formCheck/lighting';
import { computeVelocityFatigue } from '../../services/formCheck/report';
import { type MoveKind, PRIMARY_ANGLE_JOINTS } from '../../services/formCheck/rules';
import type { LiveTelemetry } from '../../services/formCheck/session';
import {
  COVERAGE_BADGE_HE,
  COVERAGE_DETAIL_HE,
  type CoverageMode,
} from '../../services/formCheck/visibilityScope';
import { gradeFromScore } from './cameraReviewUtils';
import { INK } from './formCheckHelpers';
import type { LiveTelemetryV4 } from './liveCameraUtils';
import './formCheck.css';

const SYMMETRY_WARN_BELOW = 82;
const SIGNAL_HEIGHTS = [5, 8, 11] as const;

export interface FormCheckHudBarProps {
  /** Optional LiveTelemetry object from startLiveCoach (individual props override it). */
  telemetry?: LiveTelemetry | null;
  /** Detected camera angle ('side' | 'front' | 'slant' | null). */
  view?: ViewVote | null;
  /** True when the analyser is counting in 3D / count-only mode. */
  countOnly?: boolean;
  /** Stabilized body coverage mode detected in frame ('full' | 'upper_only' | 'lower_only' | 'single_side_*' | 'minimal'). */
  coverageMode?: CoverageMode | null;
  /** True when active 3D oblique-angle biomechanical coaching is engaged. */
  oblique3d?: boolean;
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
  /** Optional debounced real-time smart framing & distance reading from framing.ts. */
  framing?: FramingReading | null;
  /** Live eccentric / concentric / idle movement phase from the analyser. */
  movementPhase?: 'idle' | 'eccentric' | 'concentric' | null;
  /** Demo PiP toggle state & handler. */
  showDemoPip: boolean;
  onToggleDemoPip: () => void;
  /** Optional target posture ghost overlay toggle state & handler (opt-in). */
  showGhost?: boolean;
  onToggleGhost?: () => void;
  /** Optional live bar-path / joint trajectory trail toggle state & handler (opt-in). */
  showBarPath?: boolean;
  onToggleBarPath?: () => void;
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

function SignalBarsGlyph({ bars }: { bars: SignalBars }) {
  const activeColor =
    bars >= 2 ? 'var(--fs-accent)' : bars === 1 ? 'var(--fs-warn)' : 'rgba(255, 255, 255, 0.28)';
  return (
    <span
      data-signal-bars={bars}
      aria-label={`איכות זיהוי תנועה: ${bars} מתוך 3`}
      className="fc-signal-bars"
    >
      {SIGNAL_HEIGHTS.map((h, idx) => {
        const lit = idx < bars;
        return (
          <span
            key={h}
            aria-hidden
            className="fc-signal-bar"
            style={{ height: h, background: lit ? activeColor : undefined }}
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
  const toneCls =
    pressed && activeTone === 'accent'
      ? 'fc-hud-icon-btn--accent'
      : pressed && activeTone === 'record'
        ? 'fc-hud-icon-btn--record'
        : '';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      className={`fc-btn-press fc-hud-icon-btn ${toneCls}`.trim()}
    >
      {children}
    </button>
  );
}

function HudLayerChip({
  label,
  shortText,
  pressed,
  onClick,
  children,
}: {
  label: string;
  shortText: string;
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      className={`fc-btn-press fc-hud-layer-chip ${pressed ? 'fc-hud-layer-chip--on' : ''}`.trim()}
    >
      {children}
      <span>{shortText}</span>
    </button>
  );
}

export const FormCheckHudBar = memo<FormCheckHudBarProps>(
  ({
    telemetry = null,
    view,
    countOnly = false,
    coverageMode,
    oblique3d,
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
    framing,
    movementPhase,
    showDemoPip,
    onToggleDemoPip,
    showGhost = false,
    onToggleGhost,
    showBarPath = false,
    onToggleBarPath,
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
    const [layersOpen, setLayersOpen] = useState(false);
    const layersPanelId = useId();
    const anyLayerActive =
      showDemoPip || Boolean(onToggleGhost && showGhost) || Boolean(onToggleBarPath && showBarPath);

    useEffect(() => {
      if (!layersOpen) return;
      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          setLayersOpen(false);
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [layersOpen]);
    const telemetryV4 = telemetry as LiveTelemetryV4 | null;
    const resolvedView = view !== undefined ? view : (telemetry?.view ?? null);
    const resolvedCoverage =
      coverageMode !== undefined ? coverageMode : (telemetryV4?.coverageMode ?? null);
    const resolvedOblique3d = oblique3d !== undefined ? oblique3d : Boolean(telemetryV4?.oblique3d);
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
    const resolvedFramingReading = framing !== undefined ? framing : (telemetry?.framing ?? null);
    const resolvedMovementPhase =
      movementPhase !== undefined ? movementPhase : (telemetry?.movementPhase ?? null);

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

    const vbtFatigue = useMemo(() => {
      if (!reps || reps.length < 4) return null;
      return computeVelocityFatigue(reps);
    }, [reps]);

    const is3d = resolvedOblique3d || countOnly || resolvedView === 'slant';
    const viewLabel = is3d
      ? '3D'
      : resolvedView === 'side'
        ? 'צד'
        : resolvedView === 'front'
          ? 'חזית'
          : resolvedFraming
            ? 'ממוסגר'
            : 'מזהה גוף';

    const viewAriaLabel = resolvedOblique3d
      ? 'מעקב תלת־ממדי 3D פעיל בזווית אלכסונית'
      : is3d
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

    const showCoveragePill = resolvedCoverage !== null && resolvedCoverage !== 'minimal';

    const jointName =
      primaryAngleJointHe ??
      primaryJointHe ??
      telemetry?.primaryJointHe ??
      (kind ? PRIMARY_ANGLE_JOINTS[kind].nameHe : '');
    const showAnglePill = resolvedAngleDeg != null && Number.isFinite(resolvedAngleDeg);
    const roundedAngle = showAnglePill ? Math.round(resolvedAngleDeg) : null;

    const isWorkScore = computed.grade === 'work';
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

    const showFramingPill =
      resolvedFramingReading != null && (!resolvedFramingReading.isOptimal || !resolvedFraming);

    const showPhasePill =
      resolvedMovementPhase === 'eccentric' || resolvedMovementPhase === 'concentric';
    const vbtZoneCls =
      vbtFatigue?.zone === 'near-failure'
        ? 'fc-hud-vbt--near-failure'
        : vbtFatigue?.zone === 'reserve'
          ? 'fc-hud-vbt--reserve'
          : 'fc-hud-vbt--moderate';
    const vbtRirShort =
      vbtFatigue?.zone === 'near-failure'
        ? '0–1 RIR'
        : vbtFatigue?.zone === 'moderate'
          ? '1–2 RIR'
          : '3+ RIR';

    const rootCls = [layout === 'overlay' ? 'fc-hud-overlay' : 'fc-hud-inline', className ?? '']
      .filter(Boolean)
      .join(' ');

    return (
      <div role="toolbar" aria-label="בקרת מצלמת טכניקה" className={rootCls}>
        <div
          className={`fc-hud-telemetry-row ${layout === 'overlay' ? 'fc-hud-telemetry-row--overlay' : ''}`.trim()}
        >
          <span
            aria-label={viewAriaLabel}
            className={`fc-hud-pill ${resolvedOblique3d ? 'fc-hud-pill--oblique3d' : ''}`.trim()}
          >
            <span
              aria-hidden
              className={`fc-hud-dot ${resolvedFraming || resolvedOblique3d ? 'fc-hud-dot--ready' : ''}`.trim()}
            />
            {is3d ? (
              <span
                dir="ltr"
                className="kinetic-number"
                style={{
                  fontWeight: 700,
                  color: resolvedOblique3d ? 'var(--fs-accent)' : undefined,
                }}
              >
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

          {showCoveragePill && resolvedCoverage && (
            <span
              data-coverage-mode={resolvedCoverage}
              aria-label={COVERAGE_DETAIL_HE[resolvedCoverage]}
              className="fc-hud-pill fc-coverage-pill"
            >
              <Scan
                size={12}
                strokeWidth={2.4}
                aria-hidden
                style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
              />
              <span>{COVERAGE_BADGE_HE[resolvedCoverage]}</span>
            </span>
          )}

          {roundedSymmetry !== null && (
            <span
              aria-label={`סימטריה דו-צדדית: ${roundedSymmetry} אחוז`}
              className={`fc-hud-pill ${isSymmetryWarn ? 'fc-hud-pill--warn-border' : 'fc-hud-pill--accent-border'}`}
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

          {roundedAngle !== null && (
            <span
              aria-label={
                jointName
                  ? `זווית ${jointName}: ${roundedAngle} מעלות`
                  : `זווית מפרק: ${roundedAngle} מעלות`
              }
              className="fc-hud-pill"
            >
              {jointName && <span style={{ opacity: 0.78 }}>{jointName}</span>}
              <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700, color: INK }}>
                {roundedAngle}°
              </span>
            </span>
          )}

          {computed.score !== null && (
            <span
              aria-label={`ציון טכניקה חי: ${computed.score} אחוז`}
              className={`fc-hud-pill ${isWorkScore ? 'fc-hud-pill--warn-border' : 'fc-hud-pill--accent-border'}`}
              style={{
                color: isWorkScore ? 'var(--fs-warn)' : 'var(--fs-accent)',
                fontWeight: 700,
              }}
            >
              <span dir="ltr" className="kinetic-number">
                {computed.score}%
              </span>
            </span>
          )}

          {showPhasePill && (
            <span
              data-movement-phase={resolvedMovementPhase}
              aria-label={
                resolvedMovementPhase === 'eccentric' ? 'שלב תנועה: ירידה' : 'שלב תנועה: עלייה'
              }
              className={`fc-hud-pill fc-hud-phase ${
                resolvedMovementPhase === 'concentric'
                  ? 'fc-hud-phase--concentric'
                  : 'fc-hud-phase--eccentric'
              }`}
            >
              {resolvedMovementPhase === 'eccentric' ? (
                <>
                  <ArrowDown size={12} strokeWidth={2.6} aria-hidden style={{ flexShrink: 0 }} />
                  <span>ירידה</span>
                </>
              ) : (
                <>
                  <ArrowUp
                    size={12}
                    strokeWidth={2.6}
                    aria-hidden
                    style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                  />
                  <span>עלייה</span>
                </>
              )}
            </span>
          )}

          {vbtFatigue && (
            <span
              data-vbt-zone={vbtFatigue.zone}
              aria-label={
                vbtFatigue.velocityLossPct > 0
                  ? `אובדן מהירות ${vbtFatigue.velocityLossPct} אחוז, ${vbtFatigue.rirEstimateHe}`
                  : `קצב יציב, ${vbtFatigue.rirEstimateHe}`
              }
              className={`fc-hud-pill fc-hud-vbt ${vbtZoneCls}`}
            >
              {vbtFatigue.zone === 'reserve' ? (
                <span>קצב יציב</span>
              ) : (
                <span dir="ltr" className="kinetic-number">
                  {`−${vbtFatigue.velocityLossPct}% · ${vbtRirShort}`}
                </span>
              )}
            </span>
          )}
        </div>

        <div className="fc-hud-actions-row" style={{ flexWrap: 'nowrap' }}>
          <button
            type="button"
            onClick={() => setLayersOpen((open) => !open)}
            aria-expanded={layersOpen}
            aria-controls={layersPanelId}
            aria-label={layersOpen ? 'סגירת שכבות תצוגה' : 'שכבות תצוגה'}
            className={`fc-btn-press fc-hud-layers-btn ${layersOpen ? 'fc-hud-layers-btn--open' : ''}`.trim()}
          >
            <Layers size={15} strokeWidth={2.1} aria-hidden />
            <span>שכבות</span>
            {anyLayerActive && (
              <span aria-hidden data-layers-active="true" className="fc-hud-layers-dot" />
            )}
          </button>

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
                  className={`fc-hud-rec-dot ${reducedMotion ? '' : 'breathing-dot warn'}`.trim()}
                />
              )}
            </HudIconButton>
          )}
        </div>

        {layersOpen && (
          <fieldset
            id={layersPanelId}
            aria-label="שכבות תצוגה"
            className="fc-fieldset-reset fc-hud-layers-tray"
            style={{ flexWrap: 'nowrap' }}
          >
            <HudLayerChip
              label={showDemoPip ? 'הסתרת הדגמת התרגיל' : 'הצגת הדגמת התרגיל'}
              shortText="הדגמה"
              pressed={showDemoPip}
              onClick={onToggleDemoPip}
            >
              <PictureInPicture2 size={15} strokeWidth={2.1} aria-hidden />
            </HudLayerChip>

            {onToggleGhost && (
              <HudLayerChip
                label={showGhost ? 'הסתרת קווי יעד לתנוחה' : 'הצגת קווי יעד לתנוחה'}
                shortText="קווי יעד"
                pressed={showGhost}
                onClick={onToggleGhost}
              >
                <Target size={15} strokeWidth={2.1} aria-hidden />
              </HudLayerChip>
            )}

            {onToggleBarPath && (
              <HudLayerChip
                label={showBarPath ? 'הסתרת מסלול התנועה' : 'הצגת מסלול התנועה'}
                shortText="מסלול"
                pressed={showBarPath}
                onClick={onToggleBarPath}
              >
                <Spline size={15} strokeWidth={2.1} aria-hidden />
              </HudLayerChip>
            )}
          </fieldset>
        )}

        {showFramingPill && resolvedFramingReading && (
          <output
            aria-live="polite"
            data-framing-status={resolvedFramingReading.status}
            className={`fc-hud-pill fc-hud-framing ${
              resolvedFramingReading.isOptimal
                ? 'fc-hud-framing--optimal'
                : 'fc-hud-framing--adjust'
            }`}
          >
            {resolvedFramingReading.status === 'optimal' && (
              <CheckCircle2
                size={14}
                strokeWidth={2.3}
                aria-hidden
                style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
              />
            )}
            {resolvedFramingReading.status === 'too_close' && (
              <Minimize2
                size={14}
                strokeWidth={2.3}
                aria-hidden
                style={{ color: '#f59e0b', flexShrink: 0 }}
              />
            )}
            {resolvedFramingReading.status === 'too_far' && (
              <Maximize2
                size={14}
                strokeWidth={2.3}
                aria-hidden
                style={{ color: '#f59e0b', flexShrink: 0 }}
              />
            )}
            {resolvedFramingReading.status === 'off_center' && (
              <MoveHorizontal
                size={14}
                strokeWidth={2.3}
                aria-hidden
                style={{ color: '#f59e0b', flexShrink: 0 }}
              />
            )}
            <span>{resolvedFramingReading.labelHe}</span>
          </output>
        )}

        {showLightingWarning && resolvedLighting?.hintHe && (
          <output aria-live="polite" className="fc-hud-pill fc-hud-lighting">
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
          </output>
        )}
      </div>
    );
  }
);

FormCheckHudBar.displayName = 'FormCheckHudBar';
