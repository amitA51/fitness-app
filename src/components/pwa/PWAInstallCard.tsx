import { CheckCircle2, Download, Laptop, Smartphone } from 'lucide-react';
import { memo, useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import type { InstallPlatformHint } from '../../services/pwaInstall';
import { Sheet } from '../ui/Sheet';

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
          'אשרו את השם SparkOS Fitness — האפליקציה תופיע ישירות ב־Dock כאפליקציה עצמאית.',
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

  const handleAction = async () => {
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
      <div
        className="mb-5"
        style={{
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-asymmetric)',
          boxShadow: 'var(--shadow-card)',
          padding: '16px 18px',
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              aria-hidden="true"
              className="shrink-0 flex items-center justify-center"
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface-2))',
                color: 'var(--fs-accent-text)',
              }}
            >
              {isInstalled ? <CheckCircle2 size={20} /> : <DeviceIcon size={20} />}
            </span>
            <div className="min-w-0">
              <h3
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 16,
                  fontWeight: 600,
                  color: 'var(--fs-ink)',
                  margin: 0,
                  lineHeight: 1.25,
                }}
              >
                {isInstalled
                  ? 'מותקן כאפליקציה'
                  : isDesktop
                    ? 'התקנה למחשב (PWA)'
                    : 'התקנת האפליקציה'}
              </h3>
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  color: 'var(--fs-muted)',
                  margin: '4px 0 0',
                  lineHeight: 1.45,
                }}
              >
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
              onClick={handleAction}
              disabled={installing}
              className="btn-primary focus-ring inline-flex items-center justify-center gap-2"
              style={{ minHeight: 44, padding: '10px 18px', fontSize: 14 }}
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

      <Sheet isOpen={guideOpen} onClose={() => setGuideOpen(false)} title={manual.title}>
        <ol className="flex flex-col gap-3 m-0 p-0 list-none">
          {manual.steps.map((step, idx) => (
            <li
              key={step}
              className="flex items-start gap-3 p-3 rounded-xl"
              style={{ background: 'var(--fs-surface-2)' }}
            >
              <span
                aria-hidden="true"
                className="shrink-0 flex items-center justify-center font-bold"
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 9999,
                  background: 'var(--fs-accent)',
                  color: 'var(--color-ink-on-accent)',
                  fontSize: 13,
                }}
              >
                {idx + 1}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  color: 'var(--fs-ink)',
                  lineHeight: 1.5,
                }}
              >
                {step}
              </span>
            </li>
          ))}
        </ol>
      </Sheet>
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

  const handleClick = async () => {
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
        onClick={handleClick}
        aria-label="התקנת האפליקציה למחשב"
        title="התקנה למחשב (PWA)"
        className="w-full flex items-center gap-3 px-3 rounded-xl transition-colors active:scale-[0.98] focus-ring"
        style={{
          minHeight: 44,
          justifyContent: collapsed ? 'center' : 'flex-start',
          background: 'color-mix(in srgb, var(--fs-accent) 12%, transparent)',
          border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, transparent)',
          color: 'var(--fs-accent-text)',
          fontFamily: 'var(--font-body)',
          fontSize: 13,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <Download size={17} strokeWidth={2.2} aria-hidden="true" className="shrink-0" />
        {!collapsed && <span className="truncate">התקנה למחשב</span>}
      </button>

      <Sheet isOpen={guideOpen} onClose={() => setGuideOpen(false)} title={manual.title}>
        <ol className="flex flex-col gap-3 m-0 p-0 list-none">
          {manual.steps.map((step, idx) => (
            <li
              key={step}
              className="flex items-start gap-3 p-3 rounded-xl"
              style={{ background: 'var(--fs-surface-2)' }}
            >
              <span
                aria-hidden="true"
                className="shrink-0 flex items-center justify-center font-bold"
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 9999,
                  background: 'var(--fs-accent)',
                  color: 'var(--color-ink-on-accent)',
                  fontSize: 13,
                }}
              >
                {idx + 1}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  color: 'var(--fs-ink)',
                  lineHeight: 1.5,
                }}
              >
                {step}
              </span>
            </li>
          ))}
        </ol>
      </Sheet>
    </>
  );
});
