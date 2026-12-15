import { Dumbbell, PanelRightClose, PanelRightOpen, Play, Search } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../constants/featureFlags';
import { useCoach } from '../../contexts/CoachContext';
import { useOptionalSettings } from '../../contexts/SettingsContext';
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import { COACH_LINK_STATE_EVENT } from '../../services/coach/coachLinkEvents';
import { getCoachLinkState } from '../../services/coach/messageService';
import { prefetchRoute } from '../../utils/routePrefetch';
import { safeJsonParse } from '../../utils/safeJson';
import { parseUserProfile } from '../../utils/validation';
import { levelFromXp } from '../../utils/workoutLevels';
import { getTotalXp } from '../../utils/xpStore';
import { SidebarFooter } from './SidebarFooter';
import {
  COACHES_LIST_HASH,
  OPEN_A11Y_WIDGET_EVENT,
  SIDEBAR_STORAGE_KEY,
  buildSidebarGroups,
  matchesSidebarPath,
} from './desktopSidebarData';

function useTraineeChatTarget(enabled: boolean): string | null {
  const [coachIds, setCoachIds] = useState<readonly string[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const load = () => {
      getCoachLinkState()
        .then((link) => {
          if (active && link) setCoachIds(link.coachIds);
        })
        .catch(() => {
          /* offline — keep chat entry hidden */
        });
    };
    load();
    window.addEventListener(COACH_LINK_STATE_EVENT, load);
    return () => {
      active = false;
      window.removeEventListener(COACH_LINK_STATE_EVENT, load);
    };
  }, [enabled]);

  if (coachIds.length === 1 && coachIds[0]) return `/my-coach/messages/${coachIds[0]}`;
  if (coachIds.length > 1) return `/my-coach${COACHES_LIST_HASH}`;
  return null;
}

export interface DesktopSidebarProps {
  onOpenCommandPalette: () => void;
  onOpenShortcuts?: () => void;
}

/**
 * Persistent RTL desktop navigation rail (>= 1024px).
 * Replaces BottomNav + "עוד" overflow drawer on desktop screens so every
 * destination, quick search (Ctrl+K), theme toggle, and Desktop PWA install
 * button stay one click away.
 */
export const DesktopSidebar = memo(function DesktopSidebar({
  onOpenCommandPalette,
  onOpenShortcuts,
}: DesktopSidebarProps) {
  const location = useLocation();
  const { isCoach } = useCoach();
  const settingsCtx = useOptionalSettings();
  const darkMode = settingsCtx?.settings.darkMode ?? false;
  const unread = useUnreadMessages();
  const { isAdmin } = useIsAppAdmin();
  const traineeChatTarget = useTraineeChatTarget(!isCoach);

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      /* ignore storage restrictions */
    }
  }, [collapsed]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, []);

  const handleToggleTheme = useCallback(() => {
    settingsCtx?.updateSettings({ darkMode: !darkMode });
  }, [settingsCtx, darkMode]);

  const userName = useMemo(() => {
    try {
      const raw = safeJsonParse(localStorage.getItem('user_profile'));
      return parseUserProfile(raw).name ?? null;
    } catch {
      return null;
    }
  }, []);

  const level = useMemo(() => {
    const xpTotal = getTotalXp();
    if (xpTotal <= 0) return null;
    return levelFromXp(xpTotal).level;
  }, []);

  const showNutrition = NUTRITION_TRAINEE_UI_ENABLED || isAdmin;

  const groups = useMemo(
    () => buildSidebarGroups({ isCoach, showNutrition, traineeChatTarget, unread }),
    [isCoach, showNutrition, traineeChatTarget, unread]
  );

  const isSettingsActive = matchesSidebarPath(location.pathname, '/settings');
  const isAccessibilityActive = matchesSidebarPath(location.pathname, '/accessibility');
  const openA11yWidget = useCallback(() => {
    window.dispatchEvent(new CustomEvent(OPEN_A11Y_WIDGET_EVENT));
  }, []);

  return (
    <aside
      aria-label="ניווט ראשי"
      className="sticky top-0 h-screen h-[100dvh] shrink-0 flex flex-col select-none overflow-x-hidden transition-[width] duration-200 motion-reduce:transition-none z-30"
      style={{
        width: collapsed ? 76 : 260,
        transitionTimingFunction: 'var(--ease-spring-snappy)',
        background: 'var(--fs-surface)',
        borderInlineEnd: '1px solid var(--color-border)',
        boxShadow: 'inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
      }}
    >
      {/* Brand header + collapse toggle */}
      <div
        className="flex items-center justify-between gap-2 px-3.5 h-[68px] shrink-0"
        style={{ borderBottom: '1px solid var(--color-separator)' }}
      >
        {!collapsed && (
          <Link
            to={isCoach ? '/coach' : '/'}
            className="flex items-center gap-2.5 min-w-0 focus-ring rounded-xl py-1 no-underline"
          >
            <span
              aria-hidden="true"
              className="shrink-0 flex items-center justify-center size-[34px] rounded-[10px]"
              style={{
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                boxShadow:
                  'inset 0 0.5px 0 var(--fs-surface-shine), 0 2px 8px color-mix(in srgb, var(--fs-accent) 26%, transparent)',
              }}
            >
              <Dumbbell size={18} strokeWidth={2.3} />
            </span>
            <span className="flex flex-col min-w-0">
              <span
                className="truncate text-base font-bold leading-tight tracking-[-0.02em]"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: 'var(--fs-heading)',
                }}
              >
                SparkOS
              </span>
              <span
                className="truncate mt-0.5 text-xs font-semibold"
                style={{
                  fontFamily: userName ? 'var(--font-body)' : 'var(--font-mono)',
                  letterSpacing: userName ? 'normal' : '0.06em',
                  color: 'var(--fs-muted)',
                }}
              >
                {userName ? <bdi>{userName}</bdi> : 'FITNESS'}
              </span>
            </span>
          </Link>
        )}

        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'הרחבת תפריט הצד' : 'צמצום תפריט הצד'}
          title={collapsed ? 'הרחבת התפריט' : 'צמצום התפריט'}
          className={`inline-flex items-center justify-center size-11 rounded-xl bg-transparent border-0 cursor-pointer transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.95] motion-reduce:active:scale-100 focus-ring shrink-0 ${
            collapsed ? 'mx-auto' : ''
          }`}
          style={{ color: 'var(--fs-muted)' }}
        >
          {collapsed ? (
            <PanelRightOpen size={18} aria-hidden="true" className="ltr:rotate-180" />
          ) : (
            <PanelRightClose size={18} aria-hidden="true" className="ltr:rotate-180" />
          )}
        </button>
      </div>

      {/* Primary Action + Quick Command Search */}
      <div className="px-3 pt-3.5 pb-2.5 flex flex-col gap-2 shrink-0">
        <Link
          to="/workout"
          onMouseEnter={() => prefetchRoute('/workout')}
          aria-label="התחלת אימון"
          title={collapsed ? 'התחלת אימון' : undefined}
          className={`flex items-center justify-center gap-2 min-h-[44px] rounded-full text-sm font-semibold whitespace-nowrap no-underline transition-[transform,filter,box-shadow] duration-150 ease-out hover:brightness-[1.04] active:scale-[0.97] motion-reduce:active:scale-100 focus-ring ${
            collapsed ? 'w-11 mx-auto px-0' : 'w-full px-4'
          }`}
          style={{
            background: 'var(--fs-accent)',
            color: 'var(--color-ink-on-accent)',
            fontFamily: 'var(--font-body)',
            boxShadow: 'var(--shadow-glow-accent), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
          }}
        >
          <Play size={15} strokeWidth={2.4} fill="currentColor" aria-hidden="true" />
          {!collapsed && <span>התחלת אימון</span>}
        </Link>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="חיפוש מהיר ופעולות (Ctrl+K)"
          title={collapsed ? 'חיפוש מהיר (Ctrl+K)' : undefined}
          className={`flex items-center gap-2.5 min-h-[44px] rounded-xl text-[13px] whitespace-nowrap cursor-pointer transition-[background-color,border-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:border-[var(--color-border-strong)] active:scale-[0.98] motion-reduce:active:scale-100 focus-ring ${
            collapsed ? 'w-11 mx-auto px-0 justify-center' : 'w-full px-3 justify-between'
          }`}
          style={{
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            color: 'var(--fs-muted)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Search size={15} aria-hidden="true" className="shrink-0" />
            {!collapsed && <span className="truncate">חיפוש מהיר…</span>}
          </span>
          {!collapsed && (
            <kbd
              dir="ltr"
              className="inline-flex items-center shrink-0 rounded-md px-1.5 py-1 text-xs font-semibold leading-none"
              style={{
                fontFamily: 'var(--font-mono)',
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                boxShadow: '0 1px 0 var(--color-border)',
                color: 'var(--fs-ink-muted)',
              }}
            >
              Ctrl K
            </kbd>
          )}
        </button>
      </div>

      {/* Navigation Groups */}
      <nav
        aria-label="תפריט צד"
        className="flex-1 overflow-y-auto custom-scrollbar px-3 py-2 flex flex-col gap-5"
      >
        {groups.map((group) => (
          <div key={group.id} className="flex flex-col gap-1">
            {!collapsed && (
              <span
                className="px-2.5 pb-1 text-xs font-bold"
                style={{
                  fontFamily: 'var(--font-body)',
                  color: 'var(--fs-muted)',
                }}
              >
                {group.label}
              </span>
            )}
            <ul className="flex flex-col gap-0.5 m-0 p-0 list-none">
              {group.items.map(({ path, label, icon: Icon, badge = 0 }) => {
                const isActive = matchesSidebarPath(location.pathname, path);
                return (
                  <li key={path}>
                    <Link
                      to={path}
                      onMouseEnter={() => prefetchRoute(path)}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={badge > 0 ? `${label} (${badge} הודעות שלא נקראו)` : label}
                      title={collapsed ? label : undefined}
                      className={`relative flex items-center gap-3 min-h-[44px] rounded-xl text-sm no-underline transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.985] motion-reduce:active:scale-100 focus-ring hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] ${
                        collapsed ? 'w-11 mx-auto px-0 justify-center' : 'w-full px-3 justify-start'
                      } ${isActive ? 'font-semibold' : 'font-medium'}`}
                      style={{
                        background: isActive
                          ? 'color-mix(in srgb, var(--fs-accent) 12%, transparent)'
                          : 'transparent',
                        border: isActive
                          ? '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)'
                          : '1px solid transparent',
                        color: isActive ? 'var(--fs-heading)' : 'var(--fs-ink-muted)',
                        fontFamily: 'var(--font-body)',
                      }}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-[9px] w-[3px] rounded-full"
                          style={{
                            insetInlineStart: collapsed ? 0 : 2,
                            background: 'var(--fs-accent)',
                          }}
                        />
                      )}
                      <span className="relative inline-flex shrink-0">
                        <Icon
                          size={19}
                          strokeWidth={isActive ? 2.2 : 1.75}
                          aria-hidden="true"
                          style={{
                            color: isActive ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                          }}
                        />
                        {collapsed && badge > 0 && (
                          <span
                            aria-hidden="true"
                            className="absolute -top-1 -end-[5px] size-2 rounded-full"
                            style={{ background: 'var(--fs-accent)' }}
                          />
                        )}
                      </span>
                      {!collapsed && <span className="flex-1 truncate">{label}</span>}
                      {!collapsed && badge > 0 && (
                        <span
                          dir="ltr"
                          className="kinetic-number shrink-0 min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold leading-5 justify-center"
                          aria-hidden="true"
                          style={{
                            background: 'var(--fs-accent)',
                            color: 'var(--color-ink-on-accent)',
                            fontFamily: 'var(--font-mono)',
                          }}
                        >
                          {badge > 9 ? '9+' : badge}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <SidebarFooter
        collapsed={collapsed}
        level={level}
        darkMode={darkMode}
        hasSettings={Boolean(settingsCtx)}
        onToggleTheme={handleToggleTheme}
        onOpenA11yWidget={openA11yWidget}
        onOpenShortcuts={onOpenShortcuts}
        isAccessibilityActive={isAccessibilityActive}
        isSettingsActive={isSettingsActive}
      />
    </aside>
  );
});

export default DesktopSidebar;
