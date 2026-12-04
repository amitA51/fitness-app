// WarmupCooldownFlow — Selection step
// Fresh Steel / Obsidian design language with Apple Fluid polish.

import { m } from 'framer-motion';
import { Check, Clock, Flame, Wind } from 'lucide-react';
import type React from 'react';
import { type RoutineItem, formatTime } from './warmupCooldownData';

interface SelectionStepProps {
  type: 'warmup' | 'cooldown';
  items: RoutineItem[];
  activeItems: RoutineItem[];
  totalDuration: number;
  onToggle: (id: string) => void;
  onStart: () => void;
  onSkip: () => void;
}

const SelectionStep: React.FC<SelectionStepProps> = ({
  type,
  items,
  activeItems,
  totalDuration,
  onToggle,
  onStart,
  onSkip,
}) => {
  const title = type === 'warmup' ? 'חימום' : 'צינון';
  const subtitle =
    type === 'warmup' ? 'בחרו תרגילי חימום לפני הסט הראשון' : 'בחרו מתיחות לשחרור וצינון';
  const Icon = type === 'warmup' ? Flame : Wind;

  return (
    <m.div
      key="selection"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col h-full lg:max-h-[820px] w-full mx-auto lg:rounded-[28px] overflow-hidden"
      style={{
        maxWidth: 640,
        background: 'var(--fs-bg)',
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-deep)',
      }}
    >
      {/* Athletic Dark Masthead */}
      <div
        className="premium-dark-surface shrink-0"
        style={{
          flexShrink: 0,
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <div
          className="flex items-center justify-between gap-3 px-5 pt-4 pb-3"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}
        >
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
              color: 'var(--fs-accent)',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, transparent)',
              fontFamily: 'var(--font-body)',
            }}
          >
            <Icon size={12} strokeWidth={2.5} aria-hidden="true" />
            {activeItems.length === 1
              ? `תרגיל ${type === 'warmup' ? 'חימום' : 'צינון'} אחד`
              : `${activeItems.length} תרגילי ${type === 'warmup' ? 'חימום' : 'צינון'}`}
          </span>
          <span
            dir="ltr"
            className="inline-flex items-center gap-1.5 text-xs font-bold tabular-nums"
            style={{ color: 'var(--fs-accent)', fontFamily: 'var(--font-mono)' }}
          >
            <Clock size={12} aria-hidden="true" />
            {formatTime(totalDuration)}
          </span>
        </div>

        <div className="px-5 pt-4 pb-5">
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 32,
              color: 'var(--color-ink-on-dark)',
              lineHeight: 1.05,
              letterSpacing: '-0.02em',
            }}
          >
            {title}
          </h2>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              color: 'rgba(255,255,255,0.72)',
              marginTop: 6,
            }}
          >
            {subtitle}
          </p>
        </div>
      </div>

      {/* Exercise Selection List */}
      <div
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4"
        style={{ background: 'var(--fs-bg)' }}
      >
        <div className="flex flex-col gap-2.5 pb-2">
          {items.map((item) => (
            <button
              key={item.id}
              onClick={() => onToggle(item.id)}
              type="button"
              aria-pressed={item.selected}
              className="w-full focus-ring flex items-center justify-between gap-3 px-4 py-3.5 transition-[background-color,border-color,transform,box-shadow] duration-150 active:scale-[0.985]"
              style={{
                background: item.selected
                  ? 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))'
                  : 'var(--fs-surface)',
                border: item.selected
                  ? '1.5px solid color-mix(in srgb, var(--fs-accent) 55%, var(--color-border))'
                  : '1px solid var(--color-border)',
                borderRadius: '18px 14px 18px 14px',
                boxShadow: item.selected ? 'var(--elevation-1)' : 'none',
                cursor: 'pointer',
                minHeight: 56,
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="flex items-center justify-center shrink-0 transition-colors duration-150"
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 9999,
                    border: item.selected ? 'none' : '1.5px solid var(--color-border-strong)',
                    background: item.selected ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                    color: 'var(--color-ink-on-accent)',
                  }}
                  aria-hidden="true"
                >
                  {item.selected && <Check size={14} strokeWidth={3} />}
                </div>
                <span
                  className="truncate"
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontWeight: item.selected ? 700 : 500,
                    fontSize: 15,
                    color: item.selected ? 'var(--fs-heading)' : 'var(--fs-muted)',
                    textAlign: 'start',
                  }}
                >
                  {item.nameHe}
                </span>
              </div>
              <span
                dir="ltr"
                className="px-2.5 py-1 rounded-full shrink-0"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  fontWeight: 600,
                  background: 'var(--fs-surface-2)',
                  color: item.selected ? 'var(--fs-heading)' : 'var(--fs-muted)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatTime(item.duration)}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Action Buttons Footer */}
      <div
        className="flex flex-col gap-2.5 px-5 py-4 shrink-0"
        style={{
          background: 'var(--fs-surface)',
          borderTop: '1px solid var(--color-separator)',
          paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <button
          type="button"
          onClick={onStart}
          disabled={activeItems.length === 0}
          className="start-workout-btn focus-ring disabled:opacity-45 disabled:cursor-not-allowed"
        >
          התחילו {title}
        </button>
        <button type="button" onClick={onSkip} className="cta-secondary focus-ring">
          דלגו על {title}
        </button>
      </div>
    </m.div>
  );
};

export default SelectionStep;
