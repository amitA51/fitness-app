import { CheckCircle2, Download, Laptop, Smartphone } from 'lucide-react';
import { memo, useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import type { InstallPlatformHint } from '../../services/pwaInstall';
import { Sheet } from '../ui/Sheet';
import './pwa.css';

function getManualInstallSteps(hint: InstallPlatformHint): { title: string; steps: string[] } {
  switch (hint) {
    case 'chromium-desktop':
      return {
        title: 'התקנה למחשב (Chrome / Edge)',
        steps: [
          'לחצו על סמל ההתקנה (מסך עם חץ מטה) בצד שורת הכתובת למעלה.',
          'אפשר גם דרך תפריט הדפדפן (⋮) → "התקנת SparkOS Fitness" או "שמירה ושיתוף" → "התקנת דף כאפליקציה".',
          'האפליקציה תיפתח בחלון עצמאי ותתווסף לשורת המשימות ולשולחן העבודה.',
        ],
      };
    case 'safari-mac':
      return {
        title: 'התקנה ל־Mac (Safari)',
        steps: [
          'לחצו בתפריט העליון על "קובץ" (File) → "הוספה ל־Dock" (Add to Dock).',
          'אשרו את השם SparkOS Fitness, והאפליקציה תופיע ישירות ב־Dock כאפליקציה עצמאית.',
        ],
      };
    case 'safari-ios':
      return {
        title: 'התקנה לאייפון / אייפד (Safari)',
        steps: [
          'הקישו על כפתור השיתוף (הריבוע עם החץ למעלה) בתחתית הדפדפן.',
          'בחרו "הוספה למסך הבית" (Add to Home Screen) ואשרו.',
        ],
      };
    case 'chromium-mobile':
      return {
        title: 'התקנה לנייד (Chrome)',
        steps: [
          'פתחו את תפריט הדפדפן (⋮) בפינה העליונה.',
          'בחרו "התקנת אפליקציה" או "הוספה למסך הבית".',
        ],
      };
    default:
      return {
        title: 'התקנה כאפליקציה (PWA)',
        steps: [
          'פתחו את האפליקציה ב־Chrome, Edge או Safari.',
          'בחרו בתפריט הדפדפן "התקנת אפליקציה" או "הוספה ל־Dock / מסך הבית" לשימוש בחלון ייעודי ובאופליין.',
        ],
      };
  }
}

function ManualInstallGuideSheet({
  isOpen,
  onClose,
  title,
  steps,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  steps: string[];
}) {
  return (
    <Sheet isOpen={isOpen} onClose={onClose} title={title}>
      <ol className="flex flex-col gap-3 m-0 p-0 list-none">
        {steps.map((step, idx) => (
          <li key={step} className="pwa-install-step flex items-start gap-3 p-3 rounded-xl">
            <span
              aria-hidden="true"
              className="pwa-install-step-num shrink-0 flex items-center justify-center font-bold kinetic-number"
            >
              {idx + 1}
            </span>
            <span className="pwa-install-step-text">{step}</span>
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

/**
 * Settings card for installing SparkOS Fitness as a Desktop or Mobile PWA.
 * Hidden automatically inside Capacitor native iOS/Android builds.
 */
export const PWAInstallCard = memo(function PWAInstallCard() {
  const { canNativePrompt, isInstalled, isDesktop, platformHint, isNativeShell, install } =
    usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  if (isNativeShell) return null;

  const manual = getManualInstallSteps(platformHint);
  const DeviceIcon = isDesktop ? Laptop : Smartphone;

  const handleCardInstall = async () => {
    if (canNativePrompt) {
      setInstalling(true);
      try {
        const result = await install();
        if (result === 'unavailable') setGuideOpen(true);
      } finally {
        setInstalling(false);
      }
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <div className="pwa-install-card mb-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              aria-hidden="true"
              className="pwa-install-icon-box shrink-0 flex items-center justify-center"
            >
              {isInstalled ? <CheckCircle2 size={20} /> : <DeviceIcon size={20} />}
            </span>
            <div className="min-w-0">
              <h3 className="pwa-install-title">
                {isInstalled
                  ? 'מותקן כאפליקציה'
                  : isDesktop
                    ? 'התקנה למחשב (PWA)'
                    : 'התקנת האפליקציה'}
              </h3>
              <p className="pwa-install-desc">
                {isInstalled
                  ? 'SparkOS פועל בחלון עצמאי עם שמירה מקומית ועבודה מלאה גם בלי אינטרנט.'
                  : isDesktop
                    ? 'פתחו את SparkOS בחלון ייעודי משולחן העבודה או משורת המשימות, מהר יותר ובלי לשוניות דפדפן.'
                    : 'גישה מהירה ממסך הבית, מסך מלא ועבודה חלקה גם ללא חיבור רשת.'}
              </p>
            </div>
          </div>
        </div>

        {!isInstalled && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCardInstall}
              disabled={installing}
              className="btn-primary pwa-install-cta focus-ring inline-flex items-center justify-center gap-2"
            >
              <Download size={16} aria-hidden="true" />
              {installing
                ? 'מתקין…'
                : canNativePrompt
                  ? isDesktop
                    ? 'התקנה למחשב עכשיו'
                    : 'התקנת האפליקציה'
                  : 'איך מתקינים?'}
            </button>
          </div>
        )}
      </div>

      <ManualInstallGuideSheet
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        title={manual.title}
        steps={manual.steps}
      />
    </>
  );
});

/**
 * Compact install trigger designed for the persistent Desktop Sidebar footer.
 * Hidden once installed or inside native mobile builds.
 */
export const DesktopSidebarInstallButton = memo(function DesktopSidebarInstallButton({
  collapsed = false,
}: {
  collapsed?: boolean;
}) {
  const { canNativePrompt, isInstalled, platformHint, isNativeShell, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isNativeShell || isInstalled) return null;

  const manual = getManualInstallSteps(platformHint);

  const handleDesktopInstall = async () => {
    if (canNativePrompt) {
      const res = await install();
      if (res === 'unavailable') setGuideOpen(true);
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleDesktopInstall}
        aria-label="התקנת האפליקציה למחשב"
        title="התקנה למחשב (PWA)"
        className={`pwa-sidebar-install-btn w-full flex items-center gap-3 px-3 rounded-xl focus-ring ${
          collapsed ? 'pwa-sidebar-install-btn--collapsed' : ''
        }`}
      >
        <Download size={17} strokeWidth={2.2} aria-hidden="true" className="shrink-0" />
        {!collapsed && <span className="truncate">התקנה למחשב</span>}
      </button>

      <ManualInstallGuideSheet
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        title={manual.title}
        steps={manual.steps}
      />
    </>
  );
});
