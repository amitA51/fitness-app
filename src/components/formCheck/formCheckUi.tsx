// Shared UI primitives for the camera form-check screens: dark stage holding
// the video + skeleton canvas, thumb-sized pill buttons, and segmented controls.
// Non-component helpers live in `formCheckHelpers.ts` for clean Fast Refresh.
import type { CSSProperties, ReactNode, RefObject } from 'react';
import './formCheck.css';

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
  const mirrorCls = mirror ? 'fc-stage-layer--mirror' : '';
  return (
    <div className="fc-stage">
      <video
        ref={videoRef}
        playsInline
        muted
        controls={controls}
        aria-label="תצוגת מצלמה לבדיקת תנועה"
        className={`fc-stage-layer ${mirrorCls}`.trim()}
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        tabIndex={-1}
        className={`fc-stage-layer fc-stage-layer--canvas ${mirrorCls}`.trim()}
      />
      {children}
    </div>
  );
}

export function BigCount({ value, unit }: { value: number; unit: string }) {
  return (
    <div aria-hidden className="fc-big-count">
      <span className="kinetic-number fc-big-count-value" dir="ltr">
        {value}
      </span>
      <span className="fc-big-count-unit">{unit}</span>
    </div>
  );
}

export function CueBubble({ cue }: { cue: { text: string; bad: boolean } | null }) {
  if (!cue) return null;
  return (
    <div aria-hidden className="fc-cue-wrap">
      <span className={`fc-cue-bubble ${cue.bad ? 'fc-cue-bubble--bad' : ''}`.trim()}>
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
  className,
  style,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const cls = ['fc-btn-press fc-pill-btn', primary ? 'fc-pill-btn--primary' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cls}
      style={style}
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
    <fieldset aria-label={label} className="fc-segmented">
      {options.map((o) => {
        const on = o.id === value;
        const activeCls = on
          ? tone === 'accent'
            ? 'fc-segmented-btn--accent'
            : 'fc-segmented-btn--on'
          : '';
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.id)}
            className={`fc-btn-press fc-segmented-btn ${activeCls}`.trim()}
          >
            {o.label}
          </button>
        );
      })}
    </fieldset>
  );
}
