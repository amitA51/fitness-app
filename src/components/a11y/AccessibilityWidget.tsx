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
import { type JSX, Suspense, lazy, useCallback, useEffect, useId, useState } from 'react';
import { useMountWhileOpen } from '../../hooks/useMountWhileOpen';
import { useDismissible } from '../../platform/useDismissible';
import {
  A11Y_WIDGET_OPEN_EVENT,
  applyA11yPrefsToDocument,
  getA11yPrefs,
  isAnyA11yPrefActive,
  useA11yPrefs,
} from '../../services/a11yPrefs';
import './accessibility.css';

const LazyAccessibilityModalHost = lazy(() =>
  import('./AccessibilityModalHost').then((mod) => ({ default: mod.AccessibilityModalHost }))
);

export interface AccessibilityWidgetProps {
  /** Renders the floating corner trigger button (used on public screens). */
  showFloatingTrigger?: boolean;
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

  const handleToggleOpen = useCallback(() => {
    setOpen((prev) => !prev);
  }, []);

  const dismissKey = useDismissible(open, handleClose);
  const panelMounted = useMountWhileOpen(open);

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
          onClick={handleToggleOpen}
          aria-label="העדפות נגישות (Alt+A)"
          aria-expanded={open}
          aria-controls="a11y-widget-panel"
          aria-keyshortcuts="Alt+A"
          data-active={anyActive ? 'true' : undefined}
          className="a11y-fab fixed bottom-6 start-6 z-40 focus-ring flex items-center justify-center size-12 min-w-[44px] min-h-[44px] rounded-full cursor-pointer transition-ui active:scale-[0.96] motion-reduce:active:scale-100"
        >
          <Accessibility size={22} aria-hidden="true" />
        </button>
      )}

      {panelMounted && (
        <Suspense fallback={null}>
          <LazyAccessibilityModalHost
            open={open}
            prefs={prefs}
            titleId={titleId}
            descId={descId}
            dismissKey={dismissKey}
            onClose={handleClose}
            onAnnounce={setAnnouncement}
          />
        </Suspense>
      )}
    </>
  );
}

export default AccessibilityWidget;
