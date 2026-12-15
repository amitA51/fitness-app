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

import { Accessibility } from 'lucide-react';
import { type JSX, useCallback, useEffect, useId, useState } from 'react';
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
import { AccessibilityPanelBody } from './AccessibilityPanelBody';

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
      <output aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </output>

      {showFloatingTrigger && (
        <button
          id="a11y-widget-trigger"
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label="העדפות נגישות (Alt+A)"
          aria-expanded={open}
          aria-controls="a11y-widget-panel"
          aria-keyshortcuts="Alt+A"
          className="fixed bottom-6 start-6 z-40 focus-ring flex items-center justify-center size-12 min-w-[44px] min-h-[44px] rounded-full cursor-pointer transition-ui active:scale-[0.96] motion-reduce:active:scale-100"
          style={{
            background: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)',
            border: anyActive ? '2px solid var(--fs-accent)' : '1px solid var(--fs-edge)',
            boxShadow: anyActive ? 'var(--shadow-glow-accent)' : 'var(--shadow-elevated)',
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
        <AccessibilityPanelBody
          prefs={prefs}
          titleId={titleId}
          descId={descId}
          dismissKey={dismissKey}
          contrastLabel={CONTRAST_LABELS[prefs.contrast]}
          lineSpacingLabel={LINE_SPACING_LABELS[prefs.lineSpacing]}
          onClose={handleClose}
          onCycleContrast={handleCycleContrast}
          onCycleTextSize={handleCycleTextSize}
          onCycleLineSpacing={handleCycleLineSpacing}
          onToggleLinks={handleToggleLinks}
          onToggleHeadings={handleToggleHeadings}
          onToggleReadableFont={handleToggleReadableFont}
          onToggleReduceMotion={handleToggleReduceMotion}
          onReset={handleReset}
        />
      </ModalOverlay>
    </>
  );
}

export default AccessibilityWidget;
