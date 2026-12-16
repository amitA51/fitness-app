import { type JSX, useCallback } from 'react';
import {
  type A11yPrefs,
  type ContrastMode,
  type LineSpacingMode,
  nextContrastMode,
  nextLineSpacingMode,
  nextTextSizePercent,
  resetA11yPrefs,
  setA11yPrefs,
} from '../../services/a11yPrefs';
import { ModalOverlay } from '../ui/ModalOverlay';
import { AccessibilityPanelBody } from './AccessibilityPanelBody';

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

export interface AccessibilityModalHostProps {
  open: boolean;
  prefs: A11yPrefs;
  titleId: string;
  descId: string;
  dismissKey: string;
  onClose: () => void;
  onAnnounce: (message: string) => void;
}

export function AccessibilityModalHost({
  open,
  prefs,
  titleId,
  descId,
  dismissKey,
  onClose,
  onAnnounce,
}: AccessibilityModalHostProps): JSX.Element {
  const handleToggleLinks = useCallback(() => {
    const next = !prefs.links;
    setA11yPrefs({ links: next });
    onAnnounce(`הדגשת קישורים: ${next ? 'פעיל' : 'כבוי'}`);
  }, [prefs.links, onAnnounce]);

  const handleToggleHeadings = useCallback(() => {
    const next = !prefs.headings;
    setA11yPrefs({ headings: next });
    onAnnounce(`הדגשת כותרות: ${next ? 'פעיל' : 'כבוי'}`);
  }, [prefs.headings, onAnnounce]);

  const handleToggleReadableFont = useCallback(() => {
    const next = !prefs.readableFont;
    setA11yPrefs({ readableFont: next });
    onAnnounce(`גופן קריא: ${next ? 'פעיל' : 'כבוי'}`);
  }, [prefs.readableFont, onAnnounce]);

  const handleToggleReduceMotion = useCallback(() => {
    const next = !prefs.reduceMotion;
    setA11yPrefs({ reduceMotion: next });
    onAnnounce(`עצירת אנימציות: ${next ? 'פעיל' : 'כבוי'}`);
  }, [prefs.reduceMotion, onAnnounce]);

  const handleCycleContrast = useCallback(() => {
    const next = nextContrastMode(prefs.contrast);
    setA11yPrefs({ contrast: next });
    onAnnounce(`ניגודיות: ${CONTRAST_LABELS[next]}`);
  }, [prefs.contrast, onAnnounce]);

  const handleCycleTextSize = useCallback(() => {
    const next = nextTextSizePercent(prefs.textSize);
    setA11yPrefs({ textSize: next });
    onAnnounce(`גודל טקסט: ${next}%`);
  }, [prefs.textSize, onAnnounce]);

  const handleCycleLineSpacing = useCallback(() => {
    const next = nextLineSpacingMode(prefs.lineSpacing);
    setA11yPrefs({ lineSpacing: next });
    onAnnounce(`מרווח שורות: ${LINE_SPACING_LABELS[next]}`);
  }, [prefs.lineSpacing, onAnnounce]);

  const handleReset = useCallback(() => {
    resetA11yPrefs();
    onAnnounce('הגדרות הנגישות אופסו לברירת המחדל');
  }, [onAnnounce]);

  return (
    <ModalOverlay
      isOpen={open}
      onClose={onClose}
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
        onClose={onClose}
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
  );
}

export default AccessibilityModalHost;
