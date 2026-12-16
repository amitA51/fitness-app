// KinematicFigure — 60 fps SVG biomechanical stick-figure renderer with
// prime-mover glow, floor contact shadow, motion trail arc, and angle callouts.
import { memo, useId, useMemo } from 'react';
import {
  type BarLine,
  type ExerciseGuide,
  type ExercisePhase,
  type Point2D,
  STICK_BONES,
  STICK_JOINT_KEYS,
  type StickJointKey,
  type StickJoints,
} from '../../services/formCheck/exerciseGuides';
import {
  ANGLE_NEIGHBORS,
  MIRROR_JOINT,
  RIGHT_SIDE_BONES,
  boneKey,
  computeAngleArc,
  computeFloorShadow,
  getPrimeBones,
  isBilateralPose,
} from './exerciseGuideKinematics';

export interface KinematicFigureProps {
  guide: ExerciseGuide;
  joints: StickJoints;
  barLine?: BarLine;
  floorY?: number;
  benchRect?: ExercisePhase['benchRect'];
  guideFocusJoint?: StickJointKey;
  activeFocusPhase: ExercisePhase | null;
  focusOpacity: number;
  trailTrackPath?: string | null;
  trailTailPath?: string | null;
  mini?: boolean;
  tone?: 'correct' | 'mistake';
}

export const KinematicFigure = memo<KinematicFigureProps>(
  ({
    guide,
    joints,
    barLine,
    floorY,
    benchRect,
    guideFocusJoint,
    activeFocusPhase,
    focusOpacity,
    trailTrackPath = null,
    trailTailPath = null,
    mini = false,
    tone = 'correct',
  }) => {
    const uid = useId().replace(/:/g, '');
    const glowId = `efg-glow-${uid}`;
    const shadowGradId = `efg-shadow-${uid}`;
    const isMistake = tone === 'mistake';
    const accentColor = isMistake ? 'var(--fs-warn)' : 'var(--fs-accent)';
    const bilateral = isBilateralPose(guide, joints);
    const floorShadow = useMemo(
      () => (floorY !== undefined ? computeFloorShadow(joints, floorY) : null),
      [joints, floorY]
    );
    const primeBones = useMemo(
      () => getPrimeBones(activeFocusPhase?.focusJoint ?? guideFocusJoint, bilateral),
      [activeFocusPhase?.focusJoint, guideFocusJoint, bilateral]
    );

    const activeFocusJoint = activeFocusPhase?.focusJoint;
    const angleArc = useMemo(() => {
      if (mini || !activeFocusJoint || !activeFocusPhase?.targetAngleDeg || focusOpacity < 0.08) {
        return null;
      }
      const vertex = joints[activeFocusJoint];
      const pair = ANGLE_NEIGHBORS[activeFocusJoint];
      let pA: Point2D;
      let pB: Point2D;
      if (pair) {
        pA = joints[pair[0]];
        pB = joints[pair[1]];
      } else if (activeFocusJoint === 'ankleL' || activeFocusJoint === 'ankleR') {
        const kneeKey = activeFocusJoint === 'ankleL' ? 'kneeL' : 'kneeR';
        pA = joints[kneeKey];
        pB = { x: Math.min(95, vertex.x + 8), y: floorY ?? 90 };
      } else {
        return null;
      }
      return computeAngleArc(vertex, pA, pB, 9.2);
    }, [mini, activeFocusJoint, activeFocusPhase?.targetAngleDeg, focusOpacity, joints, floorY]);

    const farBones: Array<readonly [StickJointKey, StickJointKey]> = [];
    const midBones: Array<readonly [StickJointKey, StickJointKey]> = [];
    const hotBones: Array<readonly [StickJointKey, StickJointKey]> = [];

    for (const pair of STICK_BONES) {
      const key = boneKey(pair[0], pair[1]);
      if (primeBones.has(key)) {
        hotBones.push(pair);
      } else if (!bilateral && RIGHT_SIDE_BONES.has(key)) {
        farBones.push(pair);
      } else {
        midBones.push(pair);
      }
    }

    const head = joints.head;
    const strokeScale = mini ? 1.25 : 1;

    return (
      <svg
        viewBox="0 0 100 100"
        width="100%"
        height="100%"
        role="img"
        aria-label={
          isMistake ? `הדגמת טעות נפוצה: ${guide.titleHe}` : `הדגמת תנועה של ${guide.titleHe}`
        }
        data-tone={tone}
        style={{ display: 'block', overflow: 'visible' }}
      >
        <defs>
          <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation={mini ? '1.3' : '1.8'} result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#000000" stopOpacity="0.85" />
            <stop offset="62%" stopColor="#000000" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
        </defs>

        {floorY !== undefined && (
          <g aria-hidden>
            {floorShadow && (
              <ellipse
                cx={floorShadow.cx}
                cy={floorY + 0.8}
                rx={floorShadow.rx}
                ry={mini ? 2.4 : 3.2}
                fill={`url(#${shadowGradId})`}
                opacity={floorShadow.opacity}
              />
            )}
            <line
              x1={8}
              y1={floorY}
              x2={92}
              y2={floorY}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={1.1 * strokeScale}
              strokeLinecap="round"
            />
            {!mini && (
              <line
                x1={22}
                y1={floorY}
                x2={78}
                y2={floorY}
                stroke={accentColor}
                strokeOpacity={0.34}
                strokeWidth={1.15}
                strokeLinecap="round"
              />
            )}
          </g>
        )}

        {trailTrackPath && !mini && (
          <g aria-hidden>
            <path
              d={trailTrackPath}
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.26}
              strokeWidth={1.15}
              strokeDasharray="1.8 2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {trailTailPath && (
              <path
                d={trailTailPath}
                fill="none"
                stroke={accentColor}
                strokeOpacity={0.74}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </g>
        )}

        {benchRect && (
          <g aria-hidden>
            <rect
              x={benchRect.x}
              y={benchRect.y}
              width={benchRect.width}
              height={benchRect.height}
              rx={1.8}
              fill="rgba(255,255,255,0.14)"
              stroke="rgba(255,255,255,0.34)"
              strokeWidth={0.9}
            />
            <line
              x1={benchRect.x + 5}
              y1={benchRect.y + benchRect.height}
              x2={benchRect.x + 5}
              y2={88}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={1.6}
              strokeLinecap="round"
            />
            <line
              x1={benchRect.x + benchRect.width - 5}
              y1={benchRect.y + benchRect.height}
              x2={benchRect.x + benchRect.width - 5}
              y2={88}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          </g>
        )}

        {barLine && (
          <g aria-hidden>
            <line
              x1={barLine.x1}
              y1={barLine.y1}
              x2={barLine.x2}
              y2={barLine.y2}
              stroke="rgba(255,255,255,0.68)"
              strokeWidth={2 * strokeScale}
              strokeLinecap="round"
            />
            <circle
              cx={barLine.x1}
              cy={barLine.y1}
              r={1.6 * strokeScale}
              fill="rgba(255,255,255,0.8)"
            />
            <circle
              cx={barLine.x2}
              cy={barLine.y2}
              r={1.6 * strokeScale}
              fill="rgba(255,255,255,0.8)"
            />
          </g>
        )}

        {angleArc && activeFocusPhase?.targetAngleDeg && (
          <g aria-hidden opacity={focusOpacity}>
            <path d={angleArc.wedgePath} fill={accentColor} fillOpacity={0.18} />
            <path
              d={angleArc.arcPath}
              fill="none"
              stroke={accentColor}
              strokeWidth={1.35}
              strokeDasharray="2.2 1.6"
              strokeLinecap="round"
            />
            <rect
              x={angleArc.label.x - 10.5}
              y={angleArc.label.y - 5.2}
              width={21}
              height={10.4}
              rx={5.2}
              fill="rgba(7, 20, 18, 0.88)"
              stroke={accentColor}
              strokeWidth={0.7}
            />
            <text
              x={angleArc.label.x}
              y={angleArc.label.y + 0.6}
              textAnchor="middle"
              dominantBaseline="central"
              fill={accentColor}
              fontSize={5.8}
              fontWeight={700}
              fontFamily="var(--font-mono)"
            >
              {activeFocusPhase.targetAngleDeg}°
            </text>
          </g>
        )}

        <g
          aria-hidden
          stroke="rgba(255,255,255,0.34)"
          strokeWidth={2.2 * strokeScale}
          strokeLinecap="round"
        >
          {farBones.map(([a, b]) => (
            <line
              key={boneKey(a, b)}
              x1={joints[a].x}
              y1={joints[a].y}
              x2={joints[b].x}
              y2={joints[b].y}
            />
          ))}
        </g>

        <g
          aria-hidden
          stroke="rgba(255,255,255,0.86)"
          strokeWidth={2.6 * strokeScale}
          strokeLinecap="round"
        >
          {midBones.map(([a, b]) => (
            <line
              key={boneKey(a, b)}
              x1={joints[a].x}
              y1={joints[a].y}
              x2={joints[b].x}
              y2={joints[b].y}
            />
          ))}
        </g>

        <g
          aria-hidden
          stroke={accentColor}
          strokeWidth={3.1 * strokeScale}
          strokeLinecap="round"
          filter={`url(#${glowId})`}
        >
          {hotBones.map(([a, b]) => (
            <line
              key={boneKey(a, b)}
              x1={joints[a].x}
              y1={joints[a].y}
              x2={joints[b].x}
              y2={joints[b].y}
            />
          ))}
        </g>

        <g aria-hidden>
          <circle
            cx={head.x}
            cy={head.y}
            r={3.5 * strokeScale}
            fill="var(--fs-rubber)"
            stroke="rgba(255,255,255,0.92)"
            strokeWidth={1.5 * strokeScale}
          />
          {!mini && (
            <circle cx={head.x - 1.1} cy={head.y - 1.1} r={0.85} fill="rgba(255,255,255,0.45)" />
          )}
        </g>

        {STICK_JOINT_KEYS.map((key) => {
          if (key === 'head' || key === 'neck') return null;
          const p = joints[key];
          const isFocus =
            key === activeFocusJoint ||
            (bilateral && activeFocusJoint != null && key === MIRROR_JOINT[activeFocusJoint]);
          const isFar =
            !bilateral &&
            (key === 'shoulderR' ||
              key === 'elbowR' ||
              key === 'wristR' ||
              key === 'hipR' ||
              key === 'kneeR' ||
              key === 'ankleR');
          if (isFar && mini) return null;
          return (
            <g key={key} aria-hidden>
              {isFocus && focusOpacity > 0.1 && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={4.4 * strokeScale}
                  fill={accentColor}
                  fillOpacity={0.26 * focusOpacity}
                />
              )}
              {isMistake && isFocus && focusOpacity > 0.1 && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={7.2 * strokeScale}
                  fill="none"
                  stroke="var(--fs-warn)"
                  strokeOpacity={0.92 * focusOpacity}
                  strokeWidth={1.15 * strokeScale}
                  strokeDasharray="2.2 1.8"
                  strokeLinecap="round"
                  data-mistake-halo="true"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={(isFocus ? 2.35 : 1.6) * strokeScale}
                fill={isFocus ? accentColor : 'var(--fs-rubber)'}
                stroke={
                  isFocus
                    ? 'var(--color-ink-on-dark)'
                    : isFar
                      ? 'rgba(255,255,255,0.45)'
                      : 'rgba(255,255,255,0.94)'
                }
                strokeWidth={(isFocus ? 1.15 : 0.95) * strokeScale}
              />
              {!mini && !isFar && (
                <circle
                  cx={p.x - 0.5}
                  cy={p.y - 0.5}
                  r={isFocus ? 0.65 : 0.45}
                  fill="rgba(255,255,255,0.72)"
                />
              )}
            </g>
          );
        })}
      </svg>
    );
  }
);

KinematicFigure.displayName = 'KinematicFigure';
