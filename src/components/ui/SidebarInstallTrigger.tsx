import { Download } from 'lucide-react';
import { memo, useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { Sheet } from './Sheet';
import { getSidebarInstallSteps } from './desktopSidebarData';

/**
 * Quiet neutral install trigger in the sidebar footer so it never competes
 * visually with the active navigation item directly above it.
 */
export const SidebarInstallTrigger = memo(function SidebarInstallTrigger({
  collapsed,
}: {
  collapsed: boolean;
}) {
  const { canNativePrompt, isInstalled, platformHint, isNativeShell, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isNativeShell || isInstalled) return null;

  const manual = getSidebarInstallSteps(platformHint);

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
        onClick={() => void handleClick()}
        aria-label="התקנת האפליקציה למחשב"
        title={collapsed ? 'התקנה למחשב (PWA)' : undefined}
        className={`flex items-center gap-3 min-h-[44px] rounded-xl text-[13px] font-semibold cursor-pointer transition-[background-color,border-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:border-[var(--color-border-strong)] hover:text-[var(--fs-ink)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring ${
          collapsed ? 'w-11 mx-auto px-0 justify-center' : 'w-full px-3 justify-start'
        }`}
        style={{
          background: 'var(--fs-surface-2)',
          border: '1px solid var(--color-border)',
          color: 'var(--fs-ink)',
          fontFamily: 'var(--font-body)',
        }}
      >
        <Download
          size={17}
          strokeWidth={2}
          aria-hidden="true"
          className="shrink-0"
          style={{ color: 'var(--fs-muted)' }}
        />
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
                className="shrink-0 flex items-center justify-center size-[26px] rounded-full text-[13px] font-bold"
                style={{
                  background: 'var(--fs-accent)',
                  color: 'var(--color-ink-on-accent)',
                }}
              >
                {idx + 1}
              </span>
              <span
                className="text-sm leading-normal"
                style={{
                  fontFamily: 'var(--font-body)',
                  color: 'var(--fs-ink)',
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
