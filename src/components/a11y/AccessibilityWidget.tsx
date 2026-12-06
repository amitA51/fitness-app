// ============================================================================
// SPARKOS FITNESS — IS 5568 Regulation 35 Accessibility Preferences Widget
//
// Compliant user-preference comfort tool (NOT an automated remediation overlay).
// Applies user-selected visual preferences strictly via CSS classes on <html>
// through `src/services/a11yPrefs.ts`, never mutates content DOM or ARIA.
//
// Global triggers:
// - Layout-independent keyboard shortcut: Alt+A (`e.code === 'KeyA'`)
// - Custom window event: `'sparkos:open-a11y-widget'`
// - Optional floating trigger button (`showFloatingTrigger`)
//
// Design system: Fresh Steel / Obsidian (var(--fs-*) tokens only).
// ============================================================================

import {
  Accessibility,
  CaseSensitive,
  Contrast,
  FileText,
  Heading,
  Link2,
  type LucideIcon,
  Pause,
  RotateCcw,
  TextAlignJustify,
  Type,
  X,
} from 'lucide-react';
import { type CSSProperties, type JSX, useCallback, useEffect, useId, useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { useDismissible } from '../../platform/useDismissible';
import {
  A11Y_WIDGET_OPEN_EVENT,
  type ContrastMode,
  type LineSpacingMode,
  applyA11yPrefsToDocument,
  getA11yPrefs,
  isAnyA11yPrefActive,
  nextContrastMode,
  nextLineSpacingMode,
  nextTextSizePercent,
  resetA11yPrefs,
  setA11yPrefs,
  useA11yPrefs,
} from '../../services/a11yPrefs';
import { ModalOverlay } from '../ui/ModalOverlay';

export interface AccessibilityWidgetProps {
  /** Renders the floating corner trigger button (used on public screens). */
  showFloatingTrigger?: boolean;
}

const CONTRAST_LABELS: Record<ContrastMode, string> = {
  off: 'רגיל',
  high: 'גבוהה',
  invert: 'היפוך צבעים',
  mono: 'מונוכרום',
};

const LINE_SPACING_LABELS: Record<LineSpacingMode, string> = {
  normal: 'רגיל',
  '1.6': '1.6',
  '2.0': '2.0',
};

interface ToggleTileProps {
  icon: LucideIcon;
  label: string;
  active: boolean;
  /** Displayed value for cycling controls; also included in aria-label. */
  valueLabel?: string;
  /** Whether the value pill is numeric/LTR (isolated with dir="ltr"). */
  ltrValue?: boolean;
  /** True for multi-state cycling controls — omits aria-pressed per ARIA spec. */
  cycling?: boolean;
  onClick: () => void;
}

function ToggleTile({
  icon: Icon,
  label,
  active,
  valueLabel,
  ltrValue = false,
  cycling = false,
  onClick,
}: ToggleTileProps): JSX.Element {
  const accessibleName = cycling && valueLabel ? `${label}: ${valueLabel}` : label;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={cycling ? undefined : active}
      aria-label={accessibleName}
      className="focus-ring flex flex-col items-center justify-center gap-1.5 text-center transition-ui active:scale-[0.98]"
      style={{
        minHeight: 92,
        minWidth: 44,
        padding: '12px 8px',
        borderRadius: 'var(--radius-xl)',
        background: active ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
        color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
        border: active ? '2px solid var(--fs-edge)' : '1px solid var(--color-border)',
        cursor: 'pointer',
      }}
    >
      <Icon size={20} aria-hidden="true" strokeWidth={2.1} />
      <span
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: '13px',
          fontWeight: 600,
          lineHeight: 1.25,
        }}
      >
        {label}
      </span>
      {valueLabel ? (
        <span
          aria-hidden="true"
          dir={ltrValue ? 'ltr' : undefined}
          className={ltrValue ? 'kinetic-number' : undefined}
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '11px',
            fontWeight: 700,
            lineHeight: 1.2,
            color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
            opacity: active ? 0.9 : 1,
          }}
        >
          {valueLabel}
        </span>
      ) : (
        <span
          aria-hidden="true"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '11px',
            fontWeight: 600,
            lineHeight: 1.2,
            color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
            opacity: active ? 0.9 : 1,
          }}
        >
          {active ? 'פעיל' : 'כבוי'}
        </span>
      )}
    </button>
  );
}

function StatementLink({ onNavigate }: { onNavigate: () => void }): JSX.Element {
  const inRouter = useInRouterContext();
  const sharedClassName =
    'focus-ring inline-flex items-center justify-center gap-1.5 px-3 transition-opacity hover:opacity-80';
  const sharedStyle: CSSProperties = {
    minHeight: 44,
    minWidth: 44,
    fontFamily: 'var(--font-body)',
    fontSize: '14px',
    fontWeight: 600,
    color: 'var(--fs-link)',
    textDecoration: 'underline',
    textUnderlineOffset: '3px',
  };

  if (inRouter) {
    return (
      <Link
        to="/accessibility"
        onClick={onNavigate}
        className={sharedClassName}
        style={sharedStyle}
      >
        <FileText size={16} aria-hidden="true" />
        הצהרת נגישות
      </Link>
    );
  }

  return (
    <a href="/accessibility" onClick={onNavigate} className={sharedClassName} style={sharedStyle}>
      <FileText size={16} aria-hidden="true" />
      הצהרת נגישות
    </a>
  );
}

export function AccessibilityWidget({
  showFloatingTrigger = false,
}: AccessibilityWidgetProps): JSX.Element {
  const prefs = useA11yPrefs();
  const [open, setOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const titleId = useId();
  const descId = useId();

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  const dismissKey = useDismissible(open, handleClose);

  // Safety net: ensure persisted preferences are reflected on <html> after mount
  // if the pre-hydration bootstrap script did not run (e.g. tests or private mode).
  useEffect(() => {
    const stored = getA11yPrefs();
    if (isAnyA11yPrefActive(stored)) {
      applyA11yPrefsToDocument(stored);
    }
  }, []);

  // Global Alt+A shortcut (layout-independent via e.code === 'KeyA' for Hebrew
  // keyboards and macOS Option+A) plus custom open event for footer/settings buttons.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyA') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    const onOpenEvent = () => {
      setOpen(true);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(A11Y_WIDGET_OPEN_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(A11Y_WIDGET_OPEN_EVENT, onOpenEvent);
    };
  }, []);

  const anyActive = isAnyA11yPrefActive(prefs);

  const handleToggleLinks = useCallback(() => {
    const next = !prefs.links;
    setA11yPrefs({ links: next });
    setAnnouncement(`הדגשת קישורים: ${next ? 'פעיל' : 'כבוי'}`);
  }, [prefs.links]);

  const handleToggleHeadings = useCallback(() => {
    const next = !prefs.headings;
    setA11yPrefs({ headings: next });
    setAnnouncement(`הדגשת כותרות: ${next ? 'פעיל' : 'כבוי'}`);
  }, [prefs.headings]);

  const handleToggleReadableFont = useCallback(() => {
    const next = !prefs.readableFont;
    setA11yPrefs({ readableFont: next });
    setAnnouncement(`גופן קריא: ${next ? 'פעיל' : 'כבוי'}`);
  }, [prefs.readableFont]);

  const handleToggleReduceMotion = useCallback(() => {
    const next = !prefs.reduceMotion;
    setA11yPrefs({ reduceMotion: next });
    setAnnouncement(`עצירת אנימציות: ${next ? 'פעיל' : 'כבוי'}`);
  }, [prefs.reduceMotion]);

  const handleCycleContrast = useCallback(() => {
    const next = nextContrastMode(prefs.contrast);
    setA11yPrefs({ contrast: next });
    setAnnouncement(`ניגודיות: ${CONTRAST_LABELS[next]}`);
  }, [prefs.contrast]);

  const handleCycleTextSize = useCallback(() => {
    const next = nextTextSizePercent(prefs.textSize);
    setA11yPrefs({ textSize: next });
    setAnnouncement(`גודל טקסט: ${next}%`);
  }, [prefs.textSize]);

  const handleCycleLineSpacing = useCallback(() => {
    const next = nextLineSpacingMode(prefs.lineSpacing);
    setA11yPrefs({ lineSpacing: next });
    setAnnouncement(`מרווח שורות: ${LINE_SPACING_LABELS[next]}`);
  }, [prefs.lineSpacing]);

  const handleReset = useCallback(() => {
    resetA11yPrefs();
    setAnnouncement('הגדרות הנגישות אופסו לברירת המחדל');
  }, []);

  return (
    <>
      {/* Live region rendered OUTSIDE the modal portal so screen-reader
          announcements survive closing the panel. */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {showFloatingTrigger && (
        <button
          id="a11y-widget-trigger"
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label="העדפות נגישות (Alt+A)"
          aria-expanded={open}
          aria-controls="a11y-widget-panel"
          aria-keyshortcuts="Alt+A"
          className="fixed bottom-6 start-6 z-40 focus-ring flex items-center justify-center rounded-full transition-ui active:scale-[0.96]"
          style={{
            width: 48,
            height: 48,
            minWidth: 44,
            minHeight: 44,
            background: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)',
            border: anyActive ? '2px solid var(--fs-accent)' : '1px solid var(--fs-edge)',
            boxShadow: anyActive ? 'var(--shadow-glow-accent)' : 'var(--shadow-elevated)',
            cursor: 'pointer',
          }}
        >
          <Accessibility size={22} aria-hidden="true" />
        </button>
      )}

      <ModalOverlay
        isOpen={open}
        onClose={handleClose}
        variant="bottomSheet"
        desktopMode="drawer"
        desktopSize="sm"
        ariaLabelledBy={titleId}
        ariaDescribedBy={descId}
      >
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
                  className="cursor-grab lg:cursor-default"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: '19px',
                    letterSpacing: '-0.02em',
                    color: 'var(--fs-heading)',
                    margin: 0,
                    lineHeight: 1.2,
                    touchAction: 'none',
                  }}
                >
                  העדפות נגישות
                </h2>
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: '12px',
                    color: 'var(--fs-muted)',
                    margin: '2px 0 0',
                  }}
                >
                  קיצור מקלדת:{' '}
                  <kbd
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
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
              onClick={handleClose}
              aria-label="סגירת תפריט נגישות"
              className="focus-ring inline-flex items-center justify-center shrink-0 transition-colors"
              style={{
                width: 44,
                height: 44,
                minWidth: 44,
                minHeight: 44,
                borderRadius: 'var(--radius-full)',
                color: 'var(--fs-ink)',
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                cursor: 'pointer',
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
              <ToggleTile
                icon={Contrast}
                label="ניגודיות"
                active={prefs.contrast !== 'off'}
                valueLabel={CONTRAST_LABELS[prefs.contrast]}
                cycling
                onClick={handleCycleContrast}
              />
              <ToggleTile
                icon={CaseSensitive}
                label="גודל טקסט"
                active={prefs.textSize !== 100}
                valueLabel={`${prefs.textSize}%`}
                ltrValue
                cycling
                onClick={handleCycleTextSize}
              />
              <ToggleTile
                icon={TextAlignJustify}
                label="מרווח שורות"
                active={prefs.lineSpacing !== 'normal'}
                valueLabel={LINE_SPACING_LABELS[prefs.lineSpacing]}
                ltrValue={prefs.lineSpacing !== 'normal'}
                cycling
                onClick={handleCycleLineSpacing}
              />

              {/* Binary toggles — aria-pressed={active} */}
              <ToggleTile
                icon={Link2}
                label="הדגשת קישורים"
                active={prefs.links}
                onClick={handleToggleLinks}
              />
              <ToggleTile
                icon={Heading}
                label="הדגשת כותרות"
                active={prefs.headings}
                onClick={handleToggleHeadings}
              />
              <ToggleTile
                icon={Type}
                label="גופן קריא"
                active={prefs.readableFont}
                onClick={handleToggleReadableFont}
              />
              <ToggleTile
                icon={Pause}
                label="עצירת אנימציות"
                active={prefs.reduceMotion}
                onClick={handleToggleReduceMotion}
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
              onClick={handleReset}
              className="focus-ring inline-flex items-center justify-center gap-2 px-4 transition-ui active:scale-[0.98]"
              style={{
                minHeight: 44,
                minWidth: 44,
                borderRadius: 'var(--radius-full)',
                background: 'var(--fs-surface-2)',
                color: 'var(--fs-ink)',
                border: '1px solid var(--color-border)',
                fontFamily: 'var(--font-body)',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={15} aria-hidden="true" />
              איפוס הגדרות
            </button>

            <StatementLink onNavigate={handleClose} />
          </div>
        </div>
      </ModalOverlay>
    </>
  );
}

export default AccessibilityWidget;
