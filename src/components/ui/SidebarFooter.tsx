import { Accessibility, FileText, Keyboard, Moon, Settings, Sun, Zap } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router-dom';
import { prefetchRoute } from '../../utils/routePrefetch';
import { SidebarInstallTrigger } from './SidebarInstallTrigger';

export interface SidebarFooterProps {
  collapsed: boolean;
  level: number | null;
  darkMode: boolean;
  hasSettings: boolean;
  onToggleTheme: () => void;
  onOpenA11yWidget: () => void;
  onOpenShortcuts?: () => void;
  isAccessibilityActive: boolean;
  isSettingsActive: boolean;
}

const FOOTER_ACTION_BASE =
  'flex items-center gap-3 min-h-[44px] rounded-xl text-[13px] font-medium cursor-pointer bg-transparent border border-transparent transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring';

const FOOTER_LINK_BASE =
  'relative flex items-center gap-3 min-h-[44px] rounded-xl text-[13px] no-underline transition-[background-color,border-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring';

export const SidebarFooter = memo(function SidebarFooter({
  collapsed,
  level,
  darkMode,
  hasSettings,
  onToggleTheme,
  onOpenA11yWidget,
  onOpenShortcuts,
  isAccessibilityActive,
  isSettingsActive,
}: SidebarFooterProps) {
  const layoutClass = collapsed ? 'w-11 mx-auto px-0 justify-center' : 'w-full px-3 justify-start';

  return (
    <div
      className="px-3 py-2.5 flex flex-col gap-1 shrink-0"
      style={{ borderTop: '1px solid var(--color-separator)' }}
    >
      <SidebarInstallTrigger collapsed={collapsed} />

      {level !== null && !collapsed && (
        <Link
          to="/progress"
          className="flex items-center justify-between px-3 py-2 rounded-xl no-underline transition-[background-color,border-color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring mb-0.5"
          style={{
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            color: 'var(--fs-ink)',
          }}
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium">
            <Zap size={14} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
            <span>רמה נוכחית</span>
          </span>
          <span
            className="text-xs font-bold inline-flex items-center gap-1"
            style={{ color: 'var(--fs-heading)', fontFamily: 'var(--font-body)' }}
          >
            <span>רמה</span>
            <span dir="ltr" className="kinetic-number">
              {level}
            </span>
          </span>
        </Link>
      )}

      {hasSettings && (
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={darkMode ? 'מעבר למצב בהיר' : 'מעבר למצב כהה'}
          title={collapsed ? (darkMode ? 'מצב בהיר' : 'מצב כהה') : undefined}
          className={`${FOOTER_ACTION_BASE} ${layoutClass}`}
          style={{
            color: 'var(--fs-ink-muted)',
            fontFamily: 'var(--font-body)',
          }}
        >
          {darkMode ? (
            <Sun
              size={18}
              aria-hidden="true"
              className="shrink-0"
              style={{ color: 'var(--fs-muted)' }}
            />
          ) : (
            <Moon
              size={18}
              aria-hidden="true"
              className="shrink-0"
              style={{ color: 'var(--fs-muted)' }}
            />
          )}
          {!collapsed && <span className="truncate">{darkMode ? 'מצב בהיר' : 'מצב כהה'}</span>}
        </button>
      )}

      <button
        type="button"
        onClick={onOpenA11yWidget}
        aria-label="הגדרות נגישות (Alt+A)"
        aria-keyshortcuts="Alt+A"
        title={collapsed ? 'נגישות (Alt+A)' : undefined}
        className={`${FOOTER_ACTION_BASE} ${layoutClass}`}
        style={{
          color: 'var(--fs-ink-muted)',
          fontFamily: 'var(--font-body)',
        }}
      >
        <Accessibility
          size={18}
          aria-hidden="true"
          className="shrink-0"
          style={{ color: 'var(--fs-muted)' }}
        />
        {!collapsed && (
          <>
            <span className="flex-1 text-start truncate">נגישות</span>
            <kbd
              dir="ltr"
              className="inline-flex items-center shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold leading-none"
              style={{
                fontFamily: 'var(--font-mono)',
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                boxShadow: '0 1px 0 var(--color-border)',
                color: 'var(--fs-ink-muted)',
              }}
            >
              Alt+A
            </kbd>
          </>
        )}
      </button>

      {onOpenShortcuts && (
        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="קיצורי מקלדת"
          title={collapsed ? 'קיצורי מקלדת (?)' : undefined}
          className={`${FOOTER_ACTION_BASE} ${layoutClass}`}
          style={{
            color: 'var(--fs-ink-muted)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <Keyboard
            size={18}
            aria-hidden="true"
            className="shrink-0"
            style={{ color: 'var(--fs-muted)' }}
          />
          {!collapsed && (
            <>
              <span className="flex-1 text-start truncate">קיצורי מקלדת</span>
              <kbd
                dir="ltr"
                className="inline-flex items-center justify-center shrink-0 min-w-[20px] rounded-md px-1.5 py-0.5 text-xs font-semibold leading-none"
                style={{
                  fontFamily: 'var(--font-mono)',
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  boxShadow: '0 1px 0 var(--color-border)',
                  color: 'var(--fs-ink-muted)',
                }}
              >
                ?
              </kbd>
            </>
          )}
        </button>
      )}

      <hr className="my-1 border-0 h-px" style={{ background: 'var(--color-separator)' }} />

      <Link
        to="/accessibility"
        aria-current={isAccessibilityActive ? 'page' : undefined}
        aria-label="הצהרת נגישות"
        title={collapsed ? 'הצהרת נגישות' : undefined}
        className={`${FOOTER_LINK_BASE} ${layoutClass} ${isAccessibilityActive ? 'font-semibold' : 'font-medium'}`}
        style={{
          background: isAccessibilityActive
            ? 'color-mix(in srgb, var(--fs-accent) 12%, transparent)'
            : 'transparent',
          border: isAccessibilityActive
            ? '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)'
            : '1px solid transparent',
          color: isAccessibilityActive ? 'var(--fs-heading)' : 'var(--fs-ink-muted)',
          fontFamily: 'var(--font-body)',
        }}
      >
        {isAccessibilityActive && (
          <span
            aria-hidden="true"
            className="absolute inset-y-[9px] w-[3px] rounded-full"
            style={{
              insetInlineStart: collapsed ? 0 : 2,
              background: 'var(--fs-accent)',
            }}
          />
        )}
        <FileText
          size={18}
          aria-hidden="true"
          className="shrink-0"
          style={{ color: isAccessibilityActive ? 'var(--fs-accent-text)' : 'var(--fs-muted)' }}
        />
        {!collapsed && <span className="truncate">הצהרת נגישות</span>}
      </Link>

      <Link
        to="/settings"
        onMouseEnter={() => prefetchRoute('/settings')}
        aria-current={isSettingsActive ? 'page' : undefined}
        aria-label="הגדרות"
        title={collapsed ? 'הגדרות' : undefined}
        className={`${FOOTER_LINK_BASE} ${layoutClass} ${isSettingsActive ? 'font-semibold' : 'font-medium'}`}
        style={{
          background: isSettingsActive
            ? 'color-mix(in srgb, var(--fs-accent) 12%, transparent)'
            : 'transparent',
          border: isSettingsActive
            ? '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)'
            : '1px solid transparent',
          color: isSettingsActive ? 'var(--fs-heading)' : 'var(--fs-ink-muted)',
          fontFamily: 'var(--font-body)',
        }}
      >
        {isSettingsActive && (
          <span
            aria-hidden="true"
            className="absolute inset-y-[9px] w-[3px] rounded-full"
            style={{
              insetInlineStart: collapsed ? 0 : 2,
              background: 'var(--fs-accent)',
            }}
          />
        )}
        <Settings
          size={18}
          aria-hidden="true"
          className="shrink-0"
          style={{ color: isSettingsActive ? 'var(--fs-accent-text)' : 'var(--fs-muted)' }}
        />
        {!collapsed && <span className="truncate">הגדרות</span>}
      </Link>
    </div>
  );
});
