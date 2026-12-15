// Shared bits for the camera form-check screens: the dark stage that holds the
// video and the skeleton canvas, buttons sized for sweaty thumbs, and the
// skeleton colour read from the brand token.
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { RULE, type RuleId } from '../../services/formCheck/rules';

export const INK = 'var(--color-ink-on-dark)';
export const STAGE_BG = 'var(--fs-rubber)';

/** The brand accent as a concrete colour (canvas can't read CSS variables). */
export function accentColor(): string {
  if (typeof document === 'undefined') return '#ffffff';
  const v = getComputedStyle(document.documentElement).getPropertyValue('--fs-accent').trim();
  return v || '#ffffff';
}

export function Stage({
  videoRef,
  canvasRef,
  mirror,
  children,
  controls,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  mirror: boolean;
  children?: ReactNode;
  controls?: boolean;
}) {
  // Video and canvas share one box with object-fit: contain, so the skeleton
  // lines up with the body whatever the clip's aspect ratio.
  const layer: CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'contain',
    transform: mirror ? 'scaleX(-1)' : undefined,
  };
  return (
    <div
      style={{
        position: 'relative',
        flex: 1,
        minHeight: 0,
        background: 'var(--fs-rubber)',
        borderRadius: 'var(--radius-xl)',
        overflow: 'hidden',
      }}
    >
      <video
        ref={videoRef}
        playsInline
        muted
        controls={controls}
        aria-label="תצוגת מצלמה לבדיקת תנועה"
        style={layer}
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        tabIndex={-1}
        style={{ ...layer, pointerEvents: 'none' }}
      />
      {children}
    </div>
  );
}

export function BigCount({ value, unit }: { value: number; unit: string }) {
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        insetInlineStart: 12,
        top: 12,
        display: 'flex',
        alignItems: 'baseline',
        gap: 6,
        padding: '4px 14px',
        borderRadius: 'var(--radius-full)',
        background: 'rgba(10, 14, 15, 0.68)',
        backdropFilter: 'saturate(180%) blur(10px)',
        WebkitBackdropFilter: 'saturate(180%) blur(10px)',
        border: '1px solid rgba(255, 255, 255, 0.16)',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.28)',
        color: INK,
        pointerEvents: 'none',
        zIndex: 3,
      }}
    >
      <span
        className="kinetic-number"
        dir="ltr"
        style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.1 }}
      >
        {value}
      </span>
      <span style={{ fontSize: 14 }}>{unit}</span>
    </div>
  );
}

export function CueBubble({ cue }: { cue: { text: string; bad: boolean } | null }) {
  if (!cue) return null;
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        insetInline: 12,
        bottom: 12,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 4,
      }}
    >
      <span
        style={{
          padding: '8px 18px',
          borderRadius: 'var(--radius-full)',
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: 22,
          color: cue.bad ? INK : 'var(--color-ink-on-accent)',
          background: cue.bad ? 'var(--fs-warn)' : 'var(--fs-accent)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
        }}
      >
        {cue.text}
      </span>
    </div>
  );
}

export function PillButton({
  children,
  onClick,
  primary,
  disabled,
  ariaLabel,
  style,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className="active:scale-[0.97] motion-reduce:active:scale-100 transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-black"
      style={{
        flex: 1,
        minHeight: 52,
        padding: '0 18px',
        borderRadius: 'var(--radius-full)',
        fontFamily: 'var(--font-display)',
        fontWeight: 700,
        fontSize: 16,
        whiteSpace: 'nowrap',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        opacity: disabled ? 0.5 : 1,
        color: primary ? 'var(--color-ink-on-accent)' : INK,
        background: primary ? 'var(--fs-accent)' : 'rgba(255,255,255,0.12)',
        border: primary ? 'none' : '1px solid rgba(255,255,255,0.18)',
        ...style,
      }}
    >
      {children}
    </button>
  );
}

/** Segmented control on the dark stage (voice mode, camera choice). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  tone = 'neutral',
}: {
  label: string;
  value: T;
  options: readonly { id: T; label: string }[];
  onChange: (id: T) => void;
  /** 'neutral' keeps secondary toggles calm so the primary CTA owns the mint focal point. */
  tone?: 'neutral' | 'accent';
}) {
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: 'flex',
        gap: 4,
        padding: 3,
        borderRadius: 'var(--radius-full)',
        background: 'rgba(255,255,255,0.07)',
        border: '1px solid rgba(255,255,255,0.1)',
      }}
    >
      {options.map((o) => {
        const on = o.id === value;
        const activeBg = tone === 'accent' ? 'var(--fs-accent)' : 'rgba(255, 255, 255, 0.18)';
        const activeColor = tone === 'accent' ? 'var(--color-ink-on-accent)' : INK;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.id)}
            className="active:scale-[0.97] motion-reduce:active:scale-100 transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 'var(--radius-full)',
              fontSize: 13,
              fontWeight: on ? 700 : 500,
              whiteSpace: 'nowrap',
              color: on ? activeColor : 'rgba(255, 255, 255, 0.78)',
              background: on ? activeBg : 'transparent',
              border:
                on && tone === 'neutral'
                  ? '1px solid rgba(255, 255, 255, 0.24)'
                  : '1px solid transparent',
              boxShadow: on && tone === 'neutral' ? '0 2px 8px rgba(0, 0, 0, 0.28)' : 'none',
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** "ברכיים החוצה" for a fault, "3" for a clean rep. */
export function cueText(fault: RuleId | undefined, n: number): { text: string; bad: boolean } {
  return fault ? { text: RULE[fault].cue, bad: true } : { text: String(n), bad: false };
}

export const VIEW_LABEL: Record<'side' | 'front' | 'any', string> = {
  side: 'מצלמים מהצד',
  front: 'מצלמים מלפנים',
  any: 'מהצד או מלפנים',
};
