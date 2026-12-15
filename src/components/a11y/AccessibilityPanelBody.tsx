import {
  Accessibility,
  CaseSensitive,
  Contrast,
  FileText,
  Heading,
  Link2,
  Pause,
  RotateCcw,
  TextAlignJustify,
  Type,
  X,
} from 'lucide-react';
import type { CSSProperties, JSX } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import type { A11yPrefs, ContrastMode, LineSpacingMode } from '../../services/a11yPrefs';
import { AccessibilityToggleTile } from './AccessibilityToggleTile';

const STATEMENT_LINK_CLASS =
  'focus-ring inline-flex items-center justify-center gap-1.5 px-3 transition-opacity hover:opacity-80';

const STATEMENT_LINK_STYLE: CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  fontFamily: 'var(--font-body)',
  fontSize: '14px',
  fontWeight: 600,
  color: 'var(--fs-link)',
  textDecoration: 'underline',
  textUnderlineOffset: '3px',
};

export interface AccessibilityPanelBodyProps {
  prefs: A11yPrefs;
  titleId: string;
  descId: string;
  dismissKey: string;
  contrastLabel: string;
  lineSpacingLabel: string;
  onClose: () => void;
  onCycleContrast: () => void;
  onCycleTextSize: () => void;
  onCycleLineSpacing: () => void;
  onToggleLinks: () => void;
  onToggleHeadings: () => void;
  onToggleReadableFont: () => void;
  onToggleReduceMotion: () => void;
  onReset: () => void;
}

export type { ContrastMode, LineSpacingMode };

export function AccessibilityPanelBody({
  prefs,
  titleId,
  descId,
  dismissKey,
  contrastLabel,
  lineSpacingLabel,
  onClose,
  onCycleContrast,
  onCycleTextSize,
  onCycleLineSpacing,
  onToggleLinks,
  onToggleHeadings,
  onToggleReadableFont,
  onToggleReduceMotion,
  onReset,
}: AccessibilityPanelBodyProps): JSX.Element {
  const inRouter = useInRouterContext();

  return (
    <div
      id="a11y-widget-panel"
      data-dismiss-key={dismissKey}
      dir="rtl"
      lang="he"
      className="flex flex-col w-full rounded-t-[var(--radius-2xl)] lg:rounded-none lg:rounded-s-[var(--radius-2xl)] lg:h-[100dvh] lg:max-h-[100dvh] overflow-hidden"
      style={{
        background: 'var(--fs-surface)',
        boxShadow: 'var(--shadow-elevated)',
        border: '1px solid var(--color-border)',
        maxHeight: '85dvh',
      }}
    >
      {/* Mobile drag handle */}
      <div
        data-sheet-drag-handle
        className="flex lg:hidden justify-center pt-3 pb-2 shrink-0"
        style={{ touchAction: 'none', cursor: 'grab' }}
        aria-hidden="true"
      >
        <div
          style={{
            width: 36,
            height: 4,
            borderRadius: 'var(--radius-full)',
            background: 'var(--color-drag-handle)',
          }}
        />
      </div>

      {/* Header */}
      <div
        className="flex items-center justify-between gap-3 px-5 pb-3 lg:pt-5 lg:pb-4 shrink-0"
        style={{ borderBottom: '1px solid var(--color-separator)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="flex items-center justify-center shrink-0"
            style={{
              width: 36,
              height: 36,
              borderRadius: 'var(--radius-lg)',
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
            }}
            aria-hidden="true"
          >
            <Accessibility size={18} />
          </span>
          <div className="min-w-0 text-start">
            <h2
              id={titleId}
              data-sheet-drag-handle
              className="cursor-grab lg:cursor-default m-0 text-[19px] font-bold leading-tight tracking-[-0.02em] touch-none"
              style={{
                fontFamily: 'var(--font-display)',
                color: 'var(--fs-heading)',
              }}
            >
              העדפות נגישות
            </h2>
            <p
              className="mt-0.5 mb-0 text-xs"
              style={{
                fontFamily: 'var(--font-body)',
                color: 'var(--fs-muted)',
              }}
            >
              קיצור מקלדת:{' '}
              <kbd
                dir="ltr"
                className="text-xs"
                style={{
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--fs-ink)',
                }}
              >
                Alt+A
              </kbd>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="סגירת תפריט נגישות"
          className="focus-ring inline-flex items-center justify-center shrink-0 size-11 min-w-[44px] min-h-[44px] rounded-full cursor-pointer transition-colors"
          style={{
            color: 'var(--fs-ink)',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable toggle grid */}
      <div
        className="overflow-y-auto px-5 py-4"
        style={{ flex: '1 1 auto', minHeight: 0, overscrollBehavior: 'contain' }}
      >
        <p
          id={descId}
          className="text-start"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '13px',
            lineHeight: 1.5,
            color: 'var(--fs-muted)',
            margin: '0 0 14px',
          }}
        >
          כלי זה מתאים העדפות תצוגה אישיות בלבד ואינו משנה את מבנה התוכן או מחליף הנגשה מובנית.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {/* Cycling toggles — omit aria-pressed, voice current state in aria-label */}
          <AccessibilityToggleTile
            icon={Contrast}
            label="ניגודיות"
            active={prefs.contrast !== 'off'}
            valueLabel={contrastLabel}
            cycling
            onClick={onCycleContrast}
          />
          <AccessibilityToggleTile
            icon={CaseSensitive}
            label="גודל טקסט"
            active={prefs.textSize !== 100}
            valueLabel={`${prefs.textSize}%`}
            ltrValue
            cycling
            onClick={onCycleTextSize}
          />
          <AccessibilityToggleTile
            icon={TextAlignJustify}
            label="מרווח שורות"
            active={prefs.lineSpacing !== 'normal'}
            valueLabel={lineSpacingLabel}
            ltrValue={prefs.lineSpacing !== 'normal'}
            cycling
            onClick={onCycleLineSpacing}
          />

          {/* Binary toggles — aria-pressed={active} */}
          <AccessibilityToggleTile
            icon={Link2}
            label="הדגשת קישורים"
            active={prefs.links}
            onClick={onToggleLinks}
          />
          <AccessibilityToggleTile
            icon={Heading}
            label="הדגשת כותרות"
            active={prefs.headings}
            onClick={onToggleHeadings}
          />
          <AccessibilityToggleTile
            icon={Type}
            label="גופן קריא"
            active={prefs.readableFont}
            onClick={onToggleReadableFont}
          />
          <AccessibilityToggleTile
            icon={Pause}
            label="עצירת אנימציות"
            active={prefs.reduceMotion}
            onClick={onToggleReduceMotion}
          />
        </div>
      </div>

      {/* Sticky footer — Reset CTA + Accessibility Statement link */}
      <div
        className="px-5 pt-3 shrink-0 flex flex-wrap items-center justify-between gap-2"
        style={{
          borderTop: '1px solid var(--color-separator)',
          paddingBottom: 'calc(var(--space-4) + env(safe-area-inset-bottom, 0px))',
          background: 'var(--fs-surface)',
        }}
      >
        <button
          type="button"
          onClick={onReset}
          className="focus-ring inline-flex items-center justify-center gap-2 px-4 min-h-[44px] min-w-[44px] rounded-full text-sm font-semibold cursor-pointer transition-ui active:scale-[0.98] motion-reduce:active:scale-100"
          style={{
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-ink)',
            border: '1px solid var(--color-border)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <RotateCcw size={15} aria-hidden="true" />
          איפוס הגדרות
        </button>

        {inRouter ? (
          <Link
            to="/accessibility"
            onClick={onClose}
            className={STATEMENT_LINK_CLASS}
            style={STATEMENT_LINK_STYLE}
          >
            <FileText size={16} aria-hidden="true" />
            הצהרת נגישות
          </Link>
        ) : (
          <a
            href="/accessibility"
            onClick={onClose}
            className={STATEMENT_LINK_CLASS}
            style={STATEMENT_LINK_STYLE}
          >
            <FileText size={16} aria-hidden="true" />
            הצהרת נגישות
          </a>
        )}
      </div>
    </div>
  );
}
