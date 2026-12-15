import { m } from 'framer-motion';
import type React from 'react';
import { useId } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helper?: string;
  success?: boolean;
  ref?: React.Ref<HTMLTextAreaElement>;
}

/**
 * Multi-line text input matching the editorial <Input> styling: eyebrow
 * label, sharp border that recolors by state, error/helper lines.
 * RTL-correct (`text-align: start`), 44px+ min height. Pairs with <Input>.
 *
 * @example
 * <Textarea label="הערות" rows={4} value={notes} onChange={e => set(e.target.value)} />
 */
export function Textarea({
  label,
  error,
  helper,
  success,
  className = '',
  id,
  rows = 3,
  ref,
  ...props
}: TextareaProps) {
  const reactId = useId();
  const reducedMotion = useReducedMotion();
  const inputId = id || props.name || reactId;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;

  const stateBorder = error
    ? '2px solid var(--color-error)'
    : success
      ? '2px solid var(--fs-accent)'
      : '1px solid var(--fs-surface-2)';

  const describedBy =
    [error ? errorId : undefined, helper && !error ? helperId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {label && (
        <label
          htmlFor={inputId}
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            letterSpacing: '-0.01em',
            fontWeight: 600,
            color: 'var(--fs-muted)',
          }}
        >
          {label}
        </label>
      )}

      <textarea
        ref={ref}
        id={inputId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="input rounded-xl min-h-[88px] text-base text-start resize-y leading-normal"
        style={{
          border: stateBorder,
          fontFamily: 'var(--font-body)',
        }}
        {...props}
      />

      {error && (
        <m.span
          id={errorId}
          role="alert"
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
          className="text-[13px] font-semibold tracking-[-0.01em]"
          style={{
            fontFamily: 'var(--font-body)',
            color: 'var(--color-error-fg)',
          }}
        >
          {error}
        </m.span>
      )}

      {helper && !error && (
        <span
          id={helperId}
          className="text-[13px] tracking-[-0.01em]"
          style={{
            fontFamily: 'var(--font-body)',
            color: 'var(--fs-muted)',
          }}
        >
          {helper}
        </span>
      )}
    </div>
  );
}

export default Textarea;
