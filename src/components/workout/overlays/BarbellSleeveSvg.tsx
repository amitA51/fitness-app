// Machined athletic SVG barbell sleeve visualization for PlateCalculatorOverlay.

import { AnimatePresence, m } from 'framer-motion';
import { memo, useId, useMemo } from 'react';
import {
  BAR_CY,
  COLLAR_END_X,
  EMPTY_GUIDE_XS,
  LOCK_COLLAR_WIDTH,
  type PlateUnit,
  type PositionedPlate,
  SHAFT_KNURL_XS,
  SLEEVE_END_X,
  SVG_HEIGHT,
  SVG_WIDTH,
  computeBarbellLayout,
  formatWeightNumber,
} from './plateCalculatorLogic';

const stageContainerStyle: React.CSSProperties = {
  position: 'relative',
  marginTop: 14,
  padding: '10px 8px 8px',
  background: 'var(--fs-bg)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-xl)',
  overflow: 'hidden',
};

const LoadedPlateItem = memo<{
  plate: PositionedPlate;
  bevelGradId: string;
  reduced: boolean;
}>(({ plate, bevelGradId, reduced }) => {
  const topY = BAR_CY - plate.height / 2;
  const centerX = plate.x + plate.width / 2;
  const isNarrow = plate.width < 18 || plate.spec.verticalLabel;
  const labelFontSize = plate.label.length >= 4 ? 8 : isNarrow ? 8.5 : 9.5;

  return (
    <m.g
      data-testid="barbell-plate"
      data-plate-weight={plate.weight}
      data-plate-height={plate.height}
      initial={reduced ? false : { opacity: 0, transform: 'translateX(24px)' }}
      animate={{ opacity: 1, transform: 'translateX(0px)' }}
      exit={
        reduced
          ? { opacity: 0, transition: { duration: 0 } }
          : {
              opacity: 0,
              transform: 'translateX(18px)',
              transition: { duration: 0.14, ease: 'easeOut' },
            }
      }
      transition={
        reduced
          ? { duration: 0 }
          : {
              type: 'spring',
              stiffness: 420,
              damping: 32,
              delay: Math.min(plate.index * 0.025, 0.14),
            }
      }
    >
      <rect
        x={plate.x}
        y={topY}
        width={plate.width}
        height={plate.height}
        rx={plate.spec.rx}
        fill={plate.spec.fill}
        stroke={plate.spec.bordered ? 'var(--fs-edge)' : 'rgba(0,0,0,0.2)'}
        strokeWidth={plate.spec.bordered ? 1.25 : 0.9}
      />

      <rect
        x={plate.x + 0.5}
        y={topY + 0.5}
        width={Math.max(1, plate.width - 1)}
        height={Math.max(1, plate.height - 1)}
        rx={Math.max(1, plate.spec.rx - 0.5)}
        fill={`url(#${bevelGradId})`}
        pointerEvents="none"
      />

      <line
        x1={plate.x + 2.5}
        y1={topY + 6}
        x2={plate.x + 2.5}
        y2={topY + plate.height - 6}
        stroke="#ffffff"
        strokeOpacity="0.22"
        strokeWidth="1"
        strokeLinecap="round"
      />

      {plate.spec.recessedLabel && (
        <rect
          x={centerX - Math.min(plate.width - 3, 18) / 2}
          y={BAR_CY - (isNarrow ? 14 : 9)}
          width={Math.min(plate.width - 3, 18)}
          height={isNarrow ? 28 : 18}
          rx="3"
          fill="var(--fs-panel)"
          opacity="0.92"
        />
      )}

      <text
        x={centerX}
        y={BAR_CY}
        textAnchor="middle"
        dominantBaseline="central"
        fill={plate.spec.ink}
        transform={isNarrow ? `rotate(-90 ${centerX} ${BAR_CY})` : undefined}
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: labelFontSize,
          fontWeight: 800,
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: '-0.02em',
        }}
      >
        {plate.label}
      </text>
    </m.g>
  );
});
LoadedPlateItem.displayName = 'LoadedPlateItem';

const BarbellChassis = memo<{
  shaftGradId: string;
  collarGradId: string;
  glowGradId: string;
  barWeight: number;
  barUnit: string;
  hasPlates: boolean;
  plateCount: number;
}>(({ shaftGradId, collarGradId, glowGradId, barWeight, barUnit, hasPlates, plateCount }) => (
  <>
    <rect x="0" y="0" width={SVG_WIDTH} height={SVG_HEIGHT} fill={`url(#${glowGradId})`} />

    <ellipse
      cx={hasPlates ? Math.min(200, COLLAR_END_X + plateCount * 16 + 24) : 184}
      cy={SVG_HEIGHT - 9}
      rx={hasPlates ? Math.min(130, 48 + plateCount * 14) : 108}
      ry="4.5"
      fill="var(--fs-ink)"
      opacity="0.12"
    />

    <rect
      x="10"
      y={BAR_CY - 6}
      width="54"
      height="12"
      rx="4"
      fill={`url(#${shaftGradId})`}
      stroke="var(--color-border)"
      strokeWidth="0.9"
    />
    {SHAFT_KNURL_XS.map((kx) => (
      <line
        key={kx}
        x1={kx}
        y1={BAR_CY - 4.5}
        x2={kx - 2}
        y2={BAR_CY + 4.5}
        stroke="var(--fs-ink)"
        strokeOpacity="0.24"
        strokeWidth="1"
        strokeLinecap="round"
      />
    ))}

    <text
      x="36"
      y={BAR_CY + 24}
      textAnchor="middle"
      direction="rtl"
      unicodeBidi="isolate"
      fill="var(--fs-muted)"
      style={{
        fontFamily: 'var(--font-body)',
        fontSize: 12,
        fontWeight: 700,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {formatWeightNumber(barWeight)} {barUnit}
    </text>

    <rect
      x={COLLAR_END_X - 2}
      y={BAR_CY - 8}
      width={SLEEVE_END_X - COLLAR_END_X + 2}
      height="16"
      rx="4"
      fill={`url(#${shaftGradId})`}
      stroke="var(--color-border)"
      strokeWidth="0.9"
    />
    <line
      x1={SLEEVE_END_X - 7}
      y1={BAR_CY - 7}
      x2={SLEEVE_END_X - 7}
      y2={BAR_CY + 7}
      stroke="var(--fs-ink)"
      strokeOpacity="0.22"
      strokeWidth="1.2"
    />

    <rect
      x="62"
      y={BAR_CY - 20}
      width="16"
      height="40"
      rx="3.5"
      fill={`url(#${collarGradId})`}
      stroke="var(--fs-edge)"
      strokeWidth="1.1"
    />
    <line
      x1="70"
      y1={BAR_CY - 17}
      x2="70"
      y2={BAR_CY + 17}
      stroke="var(--color-ink-on-dark)"
      strokeOpacity="0.28"
      strokeWidth="1.2"
    />

    {!hasPlates && (
      <g opacity="0.45">
        {EMPTY_GUIDE_XS.map((tx) => (
          <line
            key={tx}
            x1={tx}
            y1={BAR_CY - 5}
            x2={tx}
            y2={BAR_CY + 5}
            stroke="var(--fs-muted)"
            strokeWidth="1"
            strokeDasharray="2 2"
          />
        ))}
      </g>
    )}
  </>
));
BarbellChassis.displayName = 'BarbellChassis';

export const BarbellSleeveSvg = memo<{
  platesPerSide: readonly number[];
  unit: PlateUnit;
  barWeight: number;
  reduced: boolean;
}>(({ platesPerSide, unit, barWeight, reduced }) => {
  const gradPrefix = useId();
  const shaftGradId = `${gradPrefix}-shaft`;
  const collarGradId = `${gradPrefix}-collar`;
  const bevelGradId = `${gradPrefix}-bevel`;
  const glowGradId = `${gradPrefix}-glow`;

  const layout = useMemo(() => computeBarbellLayout(platesPerSide, unit), [platesPerSide, unit]);
  const hasPlates = layout.positioned.length > 0;
  const barUnit = unit === 'kg' ? 'ק״ג' : 'ליברות';

  return (
    <div
      aria-hidden="true"
      dir="ltr"
      data-testid="barbell-sleeve-stage"
      style={stageContainerStyle}
    >
      <svg
        data-testid="barbell-sleeve-svg"
        aria-hidden="true"
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        width="100%"
        height={SVG_HEIGHT}
        style={{ display: 'block', overflow: 'visible' }}
      >
        <defs>
          <linearGradient id={shaftGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--fs-steel)" stopOpacity="0.92" />
            <stop offset="32%" stopColor="var(--fs-surface)" stopOpacity="0.95" />
            <stop offset="68%" stopColor="var(--fs-steel)" stopOpacity="0.98" />
            <stop offset="100%" stopColor="var(--fs-ink)" stopOpacity="0.34" />
          </linearGradient>

          <linearGradient id={collarGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--fs-edge)" stopOpacity="0.88" />
            <stop offset="28%" stopColor="var(--fs-steel)" stopOpacity="1" />
            <stop offset="72%" stopColor="var(--fs-panel)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--fs-edge)" stopOpacity="0.92" />
          </linearGradient>

          <linearGradient id={bevelGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="18%" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="76%" stopColor="#000000" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.28" />
          </linearGradient>

          <radialGradient id={glowGradId} cx="46%" cy="50%" r="54%">
            <stop offset="0%" stopColor="var(--fs-accent)" stopOpacity="0.12" />
            <stop offset="100%" stopColor="var(--fs-accent)" stopOpacity="0" />
          </radialGradient>
        </defs>

        <BarbellChassis
          shaftGradId={shaftGradId}
          collarGradId={collarGradId}
          glowGradId={glowGradId}
          barWeight={barWeight}
          barUnit={barUnit}
          hasPlates={hasPlates}
          plateCount={layout.positioned.length}
        />

        <AnimatePresence initial={false}>
          {layout.positioned.map((plate) => (
            <LoadedPlateItem
              key={plate.key}
              plate={plate}
              bevelGradId={bevelGradId}
              reduced={reduced}
            />
          ))}
        </AnimatePresence>

        {hasPlates && (
          <m.g
            data-testid="barbell-lock-collar"
            initial={reduced ? false : { opacity: 0, transform: 'translateX(16px)' }}
            animate={{ opacity: 1, transform: 'translateX(0px)' }}
            transition={
              reduced
                ? { duration: 0 }
                : { type: 'spring', stiffness: 380, damping: 32, delay: 0.06 }
            }
          >
            <rect
              x={layout.lockCollarX}
              y={BAR_CY - 13}
              width={LOCK_COLLAR_WIDTH}
              height="26"
              rx="2.5"
              fill="var(--fs-panel)"
              stroke="var(--fs-edge)"
              strokeWidth="1"
            />
            <rect
              x={layout.lockCollarX + 3}
              y={BAR_CY - 8}
              width="3.5"
              height="16"
              rx="1.5"
              fill="var(--fs-accent)"
            />
          </m.g>
        )}
      </svg>
    </div>
  );
});

BarbellSleeveSvg.displayName = 'BarbellSleeveSvg';
