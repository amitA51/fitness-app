// ExerciseFormGuide — interactive biomechanical movement demonstrator for all
// 32 MoveKind families. Renders a 60 fps SVG kinematic figure with prime-mover
// highlights, target joint angle arcs, phone-placement guidance, and a compact
// floating Picture-in-Picture mode for live camera sets.
import { AlertTriangle, Camera, CheckCircle2, Pause, Play } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { EXERCISE_GUIDES } from '../../services/formCheck/exerciseGuides';
import type { MoveKind } from '../../services/formCheck/rules';
import { ExerciseGuideDetails, PhaseTimelineStrip } from './ExerciseGuideDetails';
import { ExerciseGuidePip } from './ExerciseGuidePip';
import { KinematicFigure } from './KinematicFigure';
import {
  type FramePose,
  VIEW_BADGE_HE,
  buildCycleTimeline,
  buildMotionTrailPath,
  buildRecentTailPath,
  fixTipForRule,
  getMistakeDemo,
  pickTrailJoint,
  sampleTimeline,
} from './exerciseGuideKinematics';
import { INK } from './formCheckHelpers';
import './formCheck.css';

export interface ExerciseFormGuideProps {
  kind: MoveKind;
  /** 'full' for pre-camera setup, Exercise Library, & Form Lab; 'pip' for live filming. */
  mode?: 'full' | 'pip';
  /** Compact variant in 'full' mode (fits above the start button inside LiveCameraPanel). */
  compact?: boolean;
  /** Omit duplicate title + primary-muscles header when an outer card already renders them (keeps targetCue pill). */
  hideHeader?: boolean;
  /** Surface styling: 'stage' for dark camera stage, 'card' for light/dark page cards. */
  surface?: 'stage' | 'card';
  /** Close/collapse callback in PiP mode. */
  onClose?: () => void;
  className?: string;
}

interface InnerProps extends ExerciseFormGuideProps {
  reducedMotion: boolean;
}

const ExerciseFormGuideInner = memo<InnerProps>(
  ({
    kind,
    mode = 'full',
    compact = false,
    hideHeader = false,
    surface,
    onClose,
    className,
    reducedMotion,
  }) => {
    const guide = EXERCISE_GUIDES[kind];
    const mistakeDemo = useMemo(() => getMistakeDemo(guide), [guide]);

    // Keyed by `${kind}-${reducedMotion}` on the wrapper so state resets cleanly without effects.
    const [viewMode, setViewMode] = useState<'correct' | 'mistake'>('correct');
    const isMistakeMode = mode === 'full' && viewMode === 'mistake' && mistakeDemo !== null;
    const activeTone: 'correct' | 'mistake' = isMistakeMode ? 'mistake' : 'correct';
    const activePhases = isMistakeMode ? mistakeDemo.phases : guide.phases;

    const timeline = useMemo(() => buildCycleTimeline(activePhases), [activePhases]);

    const firstFocusIdx = useMemo(() => {
      const idx = activePhases.findIndex((p) => Boolean(p.focusJoint));
      return idx >= 0 ? idx : 0;
    }, [activePhases]);

    const guideFocusJoint = activePhases[firstFocusIdx]?.focusJoint;
    const floorY = useMemo(
      () => activePhases.find((p) => p.floorY !== undefined)?.floorY,
      [activePhases]
    );
    const benchRect = useMemo(
      () => activePhases.find((p) => p.benchRect !== undefined)?.benchRect,
      [activePhases]
    );

    const [playing, setPlaying] = useState<boolean>(() => !reducedMotion);
    const [playbackRate, setPlaybackRate] = useState<0.5 | 1>(1);
    const [manualPhaseIdx, setManualPhaseIdx] = useState<number>(() =>
      reducedMotion ? firstFocusIdx : 0
    );
    const [elapsedMs, setElapsedMs] = useState<number>(0);

    const trailJoint = useMemo(
      () => pickTrailJoint(activePhases, guideFocusJoint),
      [activePhases, guideFocusJoint]
    );
    const trailTrackPath = useMemo(
      () => (trailJoint ? buildMotionTrailPath(activePhases, timeline, trailJoint) : null),
      [activePhases, timeline, trailJoint]
    );

    // 60 fps requestAnimationFrame loop (strictly skipped under reduced motion or pause).
    useEffect(() => {
      if (!playing || reducedMotion) return;
      let rafId = 0;
      let lastTs: number | null = null;
      const tick = (now: number) => {
        if (lastTs != null) {
          const dt = Math.min(80, Math.max(0, now - lastTs)) * playbackRate;
          setElapsedMs((prev) => (prev + dt) % timeline.totalMs);
        }
        lastTs = now;
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }, [playing, reducedMotion, playbackRate, timeline.totalMs]);

    const toggleSpeed = useCallback(() => {
      setPlaybackRate((prev) => (prev === 1 ? 0.5 : 1));
    }, []);

    const selectViewMode = useCallback(
      (next: 'correct' | 'mistake') => {
        if (next === viewMode) return;
        const nextPhases = next === 'mistake' && mistakeDemo ? mistakeDemo.phases : guide.phases;
        const nextFocus = nextPhases.findIndex((p) => Boolean(p.focusJoint));
        const safeFocus = nextFocus >= 0 ? nextFocus : 0;
        setViewMode(next);
        setElapsedMs(0);
        setManualPhaseIdx(reducedMotion || !playing ? safeFocus : 0);
      },
      [viewMode, mistakeDemo, guide.phases, reducedMotion, playing]
    );

    const trailTailPath = useMemo(() => {
      if (!trailJoint || !playing || reducedMotion || mode === 'pip') return null;
      return buildRecentTailPath(activePhases, timeline, trailJoint, elapsedMs);
    }, [trailJoint, playing, reducedMotion, mode, activePhases, timeline, elapsedMs]);

    const pose: FramePose = useMemo(() => {
      if (playing && !reducedMotion) {
        return sampleTimeline(activePhases, timeline, elapsedMs);
      }
      const safeIdx = Math.min(manualPhaseIdx, activePhases.length - 1);
      const p = activePhases[safeIdx] ?? activePhases[0];
      if (!p) {
        throw new Error('ExerciseGuide requires at least one phase');
      }
      return {
        joints: p.joints,
        barLine: p.barLine,
        activeIdx: safeIdx,
        focusPhase: p.focusJoint ? p : null,
        focusOpacity: p.focusJoint ? 1 : 0,
      };
    }, [playing, reducedMotion, activePhases, timeline, elapsedMs, manualPhaseIdx]);

    const currentPhase = activePhases[pose.activeIdx] ?? activePhases[0];

    const selectPhase = useCallback(
      (idx: number) => {
        setPlaying(false);
        setManualPhaseIdx(idx);
        const seg = timeline.segments[idx];
        if (seg) setElapsedMs(seg.startMs);
      },
      [timeline.segments]
    );

    const togglePlay = useCallback(() => {
      if (reducedMotion) {
        setManualPhaseIdx((prev) => (prev + 1) % activePhases.length);
        return;
      }
      setPlaying((prev) => {
        if (!prev) {
          const seg = timeline.segments[manualPhaseIdx];
          if (seg) setElapsedMs(seg.startMs);
        } else {
          setManualPhaseIdx(pose.activeIdx);
        }
        return !prev;
      });
    }, [reducedMotion, activePhases.length, manualPhaseIdx, pose.activeIdx, timeline.segments]);

    const mistakeFixTip = useMemo(
      () => (mistakeDemo ? fixTipForRule(mistakeDemo.ruleId) : ''),
      [mistakeDemo]
    );

    if (!currentPhase) return null;

    if (mode === 'pip') {
      return (
        <ExerciseGuidePip
          guide={guide}
          pose={pose}
          currentPhase={currentPhase}
          floorY={floorY}
          benchRect={benchRect}
          guideFocusJoint={guideFocusJoint}
          reducedMotion={reducedMotion}
          onTogglePlay={togglePlay}
          onClose={onClose}
          className={className}
        />
      );
    }

    const resolvedSurface = surface ?? (compact ? 'stage' : 'card');
    const isStage = resolvedSurface === 'stage';
    const inkPrimary = isStage ? INK : 'var(--fs-ink)';
    const accentText = isStage ? 'var(--fs-accent)' : 'var(--fs-accent-text)';
    const chipBg = isStage ? 'rgba(255, 255, 255, 0.08)' : 'var(--fs-surface-2)';

    const sectionCls = [
      'fc-guide-card',
      compact ? 'fc-guide-card--compact' : '',
      !compact && hideHeader ? 'fc-guide-card--hide-header' : '',
      isStage ? 'fc-guide-card--stage' : '',
      className ?? '',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <section dir="rtl" aria-label={`מדריך ביצוע: ${guide.titleHe}`} className={sectionCls}>
        {!compact &&
          (hideHeader ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start' }}>
              <span
                className={`fc-guide-target-pill ${isStage ? 'fc-guide-target-pill--stage' : ''}`}
              >
                {guide.targetCue}
              </span>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                <h3
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 18,
                    lineHeight: 1.2,
                    color: inkPrimary,
                  }}
                >
                  {guide.titleHe}
                </h3>
                <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600, color: accentText }}>
                  {guide.targetCue}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {guide.primaryMuscles.map((muscle) => (
                  <span
                    key={muscle}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 'var(--radius-full)',
                      background: chipBg,
                      color: inkPrimary,
                      fontSize: 12,
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {muscle}
                  </span>
                ))}
              </div>
            </div>
          ))}

        <div
          className={
            compact
              ? 'flex flex-col gap-2'
              : 'grid grid-cols-1 lg:grid-cols-[minmax(340px,420px)_1fr] lg:items-start gap-3.5 lg:gap-5'
          }
        >
          <div
            style={{ display: 'flex', flexDirection: 'column', gap: compact ? 8 : 10, minWidth: 0 }}
          >
            {!compact && mistakeDemo && (
              <fieldset
                aria-label="מצב תצוגת הדגמה"
                className={`fc-fieldset-reset fc-guide-mode-toggle ${isStage ? 'fc-guide-mode-toggle--stage' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => selectViewMode('correct')}
                  aria-pressed={!isMistakeMode}
                  style={{ minHeight: 44 }}
                  className={[
                    'fc-btn-press fc-guide-mode-btn',
                    compact ? 'fc-guide-mode-btn--compact' : '',
                    isStage ? 'fc-guide-mode-btn--stage' : '',
                    !isMistakeMode ? 'fc-guide-mode-btn--active-correct' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <CheckCircle2 size={14} aria-hidden />
                  <span>ביצוע נכון</span>
                </button>
                <button
                  type="button"
                  onClick={() => selectViewMode('mistake')}
                  aria-pressed={isMistakeMode}
                  style={{ minHeight: 44 }}
                  className={[
                    'fc-btn-press fc-guide-mode-btn',
                    compact ? 'fc-guide-mode-btn--compact' : '',
                    isStage ? 'fc-guide-mode-btn--stage' : '',
                    isMistakeMode ? 'fc-guide-mode-btn--active-mistake' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <AlertTriangle size={14} aria-hidden />
                  <span>טעות נפוצה</span>
                </button>
              </fieldset>
            )}

            <div
              className={`fc-guide-viewport ${compact ? 'fc-guide-viewport--compact' : ''}`}
              style={
                isMistakeMode
                  ? {
                      background:
                        'radial-gradient(circle at 50% 36%, color-mix(in srgb, var(--fs-warn) 20%, var(--fs-rubber)) 0%, var(--fs-rubber) 78%)',
                      borderColor:
                        'color-mix(in srgb, var(--fs-warn) 48%, rgba(255, 255, 255, 0.14))',
                    }
                  : undefined
              }
            >
              {!hideHeader && (
                <span className="fc-guide-view-badge">
                  <Camera
                    size={12}
                    aria-hidden
                    style={{ color: isMistakeMode ? 'var(--fs-warn)' : 'var(--fs-accent)' }}
                  />
                  {VIEW_BADGE_HE[guide.view]}
                </span>
              )}

              {!reducedMotion && (
                <div className="fc-guide-ctrl-row">
                  <button
                    type="button"
                    onClick={toggleSpeed}
                    aria-label={playbackRate === 0.5 ? 'מהירות הדגמה רגילה' : 'הילוך איטי להדגמה'}
                    aria-pressed={playbackRate === 0.5}
                    className={`fc-btn-press fc-guide-ctrl-btn ${playbackRate === 0.5 ? 'fc-guide-ctrl-btn--slow' : ''}`}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {playbackRate === 0.5 ? '0.5×' : '1×'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={playing ? 'השהיית ההדגמה' : 'הפעלת ההדגמה'}
                    aria-pressed={playing}
                    className="fc-btn-press fc-guide-ctrl-btn"
                  >
                    {playing ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
                  </button>
                </div>
              )}

              <div
                className={`fc-guide-figure-box ${compact ? 'fc-guide-figure-box--compact' : ''}`}
              >
                <KinematicFigure
                  guide={guide}
                  joints={pose.joints}
                  barLine={pose.barLine}
                  floorY={floorY}
                  benchRect={benchRect}
                  guideFocusJoint={guideFocusJoint}
                  activeFocusPhase={pose.focusPhase}
                  focusOpacity={pose.focusOpacity}
                  trailTrackPath={trailTrackPath}
                  trailTailPath={trailTailPath}
                  tone={activeTone}
                />
              </div>

              <div
                style={{
                  position: 'absolute',
                  bottom: 8,
                  insetInline: 10,
                  display: 'flex',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                }}
              >
                <span
                  className={`fc-guide-phase-pill ${pose.focusPhase ? 'fc-guide-phase-pill--focus' : ''}`}
                  style={
                    isMistakeMode && pose.focusPhase
                      ? { borderColor: 'color-mix(in srgb, var(--fs-warn) 58%, transparent)' }
                      : undefined
                  }
                >
                  <span>{currentPhase.labelHe}</span>
                  {currentPhase.targetAngleDeg !== undefined && (
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        color: isMistakeMode ? 'var(--fs-warn)' : 'var(--fs-accent)',
                        fontWeight: 700,
                      }}
                    >
                      {currentPhase.targetAngleDeg}°
                    </span>
                  )}
                </span>
              </div>
            </div>

            {isMistakeMode && mistakeDemo && (
              <div
                aria-live="polite"
                aria-atomic="true"
                className={[
                  'fc-guide-mistake-callout',
                  compact ? 'fc-guide-mistake-callout--compact' : '',
                  isStage ? 'fc-guide-mistake-callout--stage' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <AlertTriangle
                  size={15}
                  strokeWidth={2.3}
                  aria-hidden
                  style={{
                    color: isStage ? 'var(--fs-warn)' : 'var(--atmo-strength-text)',
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                />
                <p style={{ margin: 0, minWidth: 0 }}>
                  <strong
                    style={{
                      fontWeight: 700,
                      color: isStage ? 'var(--fs-warn)' : 'var(--atmo-strength-text)',
                    }}
                  >
                    {mistakeDemo.labelHe}
                  </strong>
                  {mistakeFixTip && (
                    <>
                      <span aria-hidden> · </span>
                      <span>תיקון: {mistakeFixTip}</span>
                    </>
                  )}
                </p>
              </div>
            )}

            {!compact && (
              <PhaseTimelineStrip
                phases={activePhases}
                activeIdx={pose.activeIdx}
                isStage={isStage}
                tone={activeTone}
                onSelectPhase={selectPhase}
              />
            )}
          </div>

          <ExerciseGuideDetails guide={guide} compact={compact} isStage={isStage} />
        </div>
      </section>
    );
  }
);

ExerciseFormGuideInner.displayName = 'ExerciseFormGuideInner';

export const ExerciseFormGuide = memo<ExerciseFormGuideProps>((props) => {
  const reducedMotion = useReducedMotion();
  return (
    <ExerciseFormGuideInner
      key={`${props.kind}-${reducedMotion ? 'rm' : 'motion'}`}
      {...props}
      reducedMotion={reducedMotion}
    />
  );
});

ExerciseFormGuide.displayName = 'ExerciseFormGuide';
