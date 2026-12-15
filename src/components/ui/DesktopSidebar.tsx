import {
  Accessibility,
  Activity,
  BookOpen,
  CalendarDays,
  Camera,
  ClipboardList,
  Download,
  Dumbbell,
  FileText,
  Keyboard,
  LayoutDashboard,
  type LucideIcon,
  MessageSquare,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Search,
  Settings,
  Sparkles,
  Sun,
  TrendingUp,
  UserCog,
  UserPlus,
  Users,
  UsersRound,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../constants/featureFlags';
import { useCoach } from '../../contexts/CoachContext';
import { useOptionalSettings } from '../../contexts/SettingsContext';
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import { COACH_LINK_STATE_EVENT } from '../../services/coach/coachLinkEvents';
import { getCoachLinkState } from '../../services/coach/messageService';
import type { InstallPlatformHint } from '../../services/pwaInstall';
import { prefetchRoute } from '../../utils/routePrefetch';
import { safeJsonParse } from '../../utils/safeJson';
import { parseUserProfile } from '../../utils/validation';
import { levelFromXp } from '../../utils/workoutLevels';
import { getTotalXp } from '../../utils/xpStore';
import { Sheet } from './Sheet';

const SIDEBAR_STORAGE_KEY = 'sparkos_sidebar_collapsed';
const COACHES_LIST_HASH = '#coaches';
const OPEN_A11Y_WIDGET_EVENT = 'sparkos:open-a11y-widget';

function getSidebarInstallSteps(hint: InstallPlatformHint): { title: string; steps: string[] } {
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
 * Quiet neutral install trigger in the sidebar footer so it never competes
 * visually with the active navigation item directly above it.
 */
const SidebarInstallTrigger = memo(function SidebarInstallTrigger({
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
        className="flex items-center gap-3 rounded-xl transition-[background-color,border-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:border-[var(--color-border-strong)] hover:text-[var(--fs-ink)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring"
        style={{
          minHeight: 44,
          width: collapsed ? 44 : '100%',
          marginInline: collapsed ? 'auto' : undefined,
          paddingInline: collapsed ? 0 : 12,
          justifyContent: collapsed ? 'center' : 'flex-start',
          background: 'var(--fs-surface-2)',
          border: '1px solid var(--color-border)',
          color: 'var(--fs-ink)',
          fontFamily: 'var(--font-body)',
          fontSize: 13,
          fontWeight: 600,
          cursor: 'pointer',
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

interface SidebarItem {
  path: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

interface SidebarGroup {
  id: string;
  label: string;
  items: SidebarItem[];
}

function matchesPath(pathname: string, path: string): boolean {
  const cleanPath = path.split('#')[0] ?? path;
  if (cleanPath === '/') return pathname === '/';
  if (cleanPath === '/coach') return pathname === '/coach';
  return pathname === cleanPath || pathname.startsWith(`${cleanPath}/`);
}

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

  const groups = useMemo<SidebarGroup[]>(() => {
    if (isCoach) {
      return [
        {
          id: 'coach',
          label: 'ניהול מאמן',
          items: [
            { path: '/coach', label: 'מרכז המאמן', icon: LayoutDashboard },
            { path: '/coach/clients', label: 'מתאמנים', icon: Users },
            { path: '/coach/messages', label: 'הודעות', icon: MessageSquare, badge: unread },
            { path: '/coach/programs', label: 'תוכניות', icon: ClipboardList },
            { path: '/coach/groups', label: 'קבוצות', icon: UsersRound },
            { path: '/coach/invites', label: 'הזמנות', icon: UserPlus },
          ],
        },
        {
          id: 'personal',
          label: 'האימון האישי שלי',
          items: [
            { path: '/me', label: 'האימונים שלי', icon: Dumbbell },
            { path: '/ai-coach', label: 'מאמן AI', icon: Sparkles },
            { path: '/form-lab', label: 'מעבדת טכניקה', icon: Camera },
            { path: '/exercises', label: 'ספריית תרגילים', icon: BookOpen },
            { path: '/progress', label: 'התקדמות', icon: TrendingUp },
            { path: '/templates', label: 'תבניות', icon: CalendarDays },
            { path: '/cardio', label: 'אירובי וספורט', icon: Activity },
            { path: '/community', label: 'קהילה', icon: Users },
          ],
        },
      ];
    }

    return [
      {
        id: 'primary',
        label: 'אימון ומעקב',
        items: [
          { path: '/', label: 'בית', icon: LayoutDashboard },
          { path: '/ai-coach', label: 'מאמן AI', icon: Sparkles },
          { path: '/form-lab', label: 'מעבדת טכניקה', icon: Camera },
          { path: '/exercises', label: 'ספריית תרגילים', icon: BookOpen },
          { path: '/progress', label: 'התקדמות וסטטיסטיקות', icon: TrendingUp },
          { path: '/templates', label: 'תבניות אימון', icon: ClipboardList },
          { path: '/program', label: 'תוכנית 12 שבועות', icon: CalendarDays },
          { path: '/cardio', label: 'אירובי וספורט', icon: Activity },
          ...(showNutrition ? [{ path: '/nutrition', label: 'תזונה', icon: UtensilsCrossed }] : []),
        ],
      },
      {
        id: 'social',
        label: 'מאמן וקהילה',
        items: [
          { path: '/my-coach', label: 'המאמן שלי', icon: UserCog },
          ...(traineeChatTarget
            ? [
                {
                  path: traineeChatTarget,
                  label: 'הודעות',
                  icon: MessageSquare,
                  badge: unread,
                },
              ]
            : []),
          { path: '/community', label: 'קהילה', icon: Users },
        ],
      },
    ];
  }, [isCoach, showNutrition, traineeChatTarget, unread]);

  const isSettingsActive = matchesPath(location.pathname, '/settings');
  const isAccessibilityActive = matchesPath(location.pathname, '/accessibility');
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
        className="flex items-center justify-between gap-2 px-3.5 shrink-0"
        style={{
          height: 68,
          borderBottom: '1px solid var(--color-separator)',
        }}
      >
        {!collapsed && (
          <Link
            to={isCoach ? '/coach' : '/'}
            className="flex items-center gap-2.5 min-w-0 focus-ring rounded-xl py-1"
            style={{ textDecoration: 'none' }}
          >
            <span
              aria-hidden="true"
              className="shrink-0 flex items-center justify-center"
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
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
                className="truncate"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 16,
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: 'var(--fs-heading)',
                  lineHeight: 1.1,
                }}
              >
                SparkOS
              </span>
              <span
                className="truncate"
                style={{
                  fontFamily: userName ? 'var(--font-body)' : 'var(--font-mono)',
                  fontSize: userName ? 12 : 10,
                  fontWeight: 600,
                  letterSpacing: userName ? 'normal' : '0.06em',
                  color: 'var(--fs-muted)',
                  marginTop: 2,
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
          className="inline-flex items-center justify-center rounded-xl transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.95] motion-reduce:active:scale-100 focus-ring shrink-0"
          style={{
            width: 44,
            height: 44,
            marginInline: collapsed ? 'auto' : undefined,
            color: 'var(--fs-muted)',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
          }}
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
          className="flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-[transform,filter,box-shadow] duration-150 ease-out hover:brightness-[1.04] active:scale-[0.97] motion-reduce:active:scale-100 focus-ring"
          style={{
            minHeight: 44,
            width: collapsed ? 44 : '100%',
            marginInline: collapsed ? 'auto' : undefined,
            paddingInline: collapsed ? 0 : 16,
            background: 'var(--fs-accent)',
            color: 'var(--color-ink-on-accent)',
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            textDecoration: 'none',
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
          className="flex items-center gap-2.5 rounded-xl whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:border-[var(--color-border-strong)] active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
          style={{
            minHeight: 44,
            width: collapsed ? 44 : '100%',
            marginInline: collapsed ? 'auto' : undefined,
            paddingInline: collapsed ? 0 : 12,
            justifyContent: collapsed ? 'center' : 'space-between',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            color: 'var(--fs-muted)',
            cursor: 'pointer',
            fontFamily: 'var(--font-body)',
            fontSize: 13,
          }}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Search size={15} aria-hidden="true" className="shrink-0" />
            {!collapsed && <span className="truncate">חיפוש מהיר…</span>}
          </span>
          {!collapsed && (
            <kbd
              dir="ltr"
              className="inline-flex items-center shrink-0"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                fontWeight: 600,
                lineHeight: 1,
                padding: '4px 6px',
                borderRadius: 6,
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
                className="px-2.5 pb-1"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--fs-muted)',
                }}
              >
                {group.label}
              </span>
            )}
            <ul className="flex flex-col gap-0.5 m-0 p-0 list-none">
              {group.items.map(({ path, label, icon: Icon, badge = 0 }) => {
                const isActive = matchesPath(location.pathname, path);
                return (
                  <li key={path}>
                    <Link
                      to={path}
                      onMouseEnter={() => prefetchRoute(path)}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={badge > 0 ? `${label} (${badge} הודעות שלא נקראו)` : label}
                      title={collapsed ? label : undefined}
                      className="relative flex items-center gap-3 rounded-xl transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.985] motion-reduce:active:scale-100 focus-ring hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)]"
                      style={{
                        minHeight: 44,
                        width: collapsed ? 44 : '100%',
                        marginInline: collapsed ? 'auto' : undefined,
                        paddingInline: collapsed ? 0 : 12,
                        justifyContent: collapsed ? 'center' : 'flex-start',
                        background: isActive
                          ? 'color-mix(in srgb, var(--fs-accent) 12%, transparent)'
                          : 'transparent',
                        border: isActive
                          ? '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)'
                          : '1px solid transparent',
                        color: isActive ? 'var(--fs-heading)' : 'var(--fs-ink-muted)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 14,
                        fontWeight: isActive ? 600 : 500,
                        textDecoration: 'none',
                      }}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            insetInlineStart: collapsed ? 0 : 2,
                            top: 9,
                            bottom: 9,
                            width: 3,
                            borderRadius: 999,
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
                            style={{
                              position: 'absolute',
                              top: -4,
                              insetInlineEnd: -5,
                              width: 8,
                              height: 8,
                              borderRadius: 999,
                              background: 'var(--fs-accent)',
                            }}
                          />
                        )}
                      </span>
                      {!collapsed && <span className="flex-1 truncate">{label}</span>}
                      {!collapsed && badge > 0 && (
                        <span
                          dir="ltr"
                          className="kinetic-number shrink-0"
                          aria-hidden="true"
                          style={{
                            minWidth: 20,
                            height: 20,
                            padding: '0 6px',
                            borderRadius: 999,
                            background: 'var(--fs-accent)',
                            color: 'var(--color-ink-on-accent)',
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11,
                            fontWeight: 700,
                            lineHeight: '20px',
                            justifyContent: 'center',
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

      {/* Footer: Install PWA + Level + Theme / A11y Utilities + Account Links */}
      <div
        className="px-3 py-2.5 flex flex-col gap-1 shrink-0"
        style={{ borderTop: '1px solid var(--color-separator)' }}
      >
        <SidebarInstallTrigger collapsed={collapsed} />

        {level !== null && !collapsed && (
          <Link
            to="/progress"
            className="flex items-center justify-between px-3 py-2 rounded-xl transition-[background-color,border-color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring mb-0.5"
            style={{
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--color-border)',
              textDecoration: 'none',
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

        {settingsCtx && (
          <button
            type="button"
            onClick={() => settingsCtx.updateSettings({ darkMode: !darkMode })}
            aria-label={darkMode ? 'מעבר למצב בהיר' : 'מעבר למצב כהה'}
            title={collapsed ? (darkMode ? 'מצב בהיר' : 'מצב כהה') : undefined}
            className="flex items-center gap-3 rounded-xl transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring"
            style={{
              minHeight: 44,
              width: collapsed ? 44 : '100%',
              marginInline: collapsed ? 'auto' : undefined,
              paddingInline: collapsed ? 0 : 12,
              justifyContent: collapsed ? 'center' : 'flex-start',
              background: 'transparent',
              border: '1px solid transparent',
              color: 'var(--fs-ink-muted)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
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
          onClick={openA11yWidget}
          aria-label="הגדרות נגישות (Alt+A)"
          aria-keyshortcuts="Alt+A"
          title={collapsed ? 'נגישות (Alt+A)' : undefined}
          className="flex items-center gap-3 rounded-xl transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring"
          style={{
            minHeight: 44,
            width: collapsed ? 44 : '100%',
            marginInline: collapsed ? 'auto' : undefined,
            paddingInline: collapsed ? 0 : 12,
            justifyContent: collapsed ? 'center' : 'flex-start',
            background: 'transparent',
            border: '1px solid transparent',
            color: 'var(--fs-ink-muted)',
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            fontWeight: 500,
            cursor: 'pointer',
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
                className="inline-flex items-center shrink-0 rounded-md text-[10px] font-semibold"
                style={{
                  fontFamily: 'var(--font-mono)',
                  padding: '3px 6px',
                  lineHeight: 1,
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
            className="flex items-center gap-3 rounded-xl transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring"
            style={{
              minHeight: 44,
              width: collapsed ? 44 : '100%',
              marginInline: collapsed ? 'auto' : undefined,
              paddingInline: collapsed ? 0 : 12,
              justifyContent: collapsed ? 'center' : 'flex-start',
              background: 'transparent',
              border: '1px solid transparent',
              color: 'var(--fs-ink-muted)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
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
                  className="inline-flex items-center justify-center shrink-0 rounded-md text-[10px] font-semibold"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    minWidth: 20,
                    padding: '3px 6px',
                    lineHeight: 1,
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

        <hr className="my-1 border-0" style={{ height: 1, background: 'var(--color-separator)' }} />

        <Link
          to="/accessibility"
          aria-current={isAccessibilityActive ? 'page' : undefined}
          aria-label="הצהרת נגישות"
          title={collapsed ? 'הצהרת נגישות' : undefined}
          className="relative flex items-center gap-3 rounded-xl transition-[background-color,border-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring"
          style={{
            minHeight: 44,
            width: collapsed ? 44 : '100%',
            marginInline: collapsed ? 'auto' : undefined,
            paddingInline: collapsed ? 0 : 12,
            justifyContent: collapsed ? 'center' : 'flex-start',
            background: isAccessibilityActive
              ? 'color-mix(in srgb, var(--fs-accent) 12%, transparent)'
              : 'transparent',
            border: isAccessibilityActive
              ? '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)'
              : '1px solid transparent',
            color: isAccessibilityActive ? 'var(--fs-heading)' : 'var(--fs-ink-muted)',
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            fontWeight: isAccessibilityActive ? 600 : 500,
            textDecoration: 'none',
          }}
        >
          {isAccessibilityActive && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                insetInlineStart: collapsed ? 0 : 2,
                top: 9,
                bottom: 9,
                width: 3,
                borderRadius: 999,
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
          className="relative flex items-center gap-3 rounded-xl transition-[background-color,border-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.985] motion-reduce:active:scale-100 focus-ring"
          style={{
            minHeight: 44,
            width: collapsed ? 44 : '100%',
            marginInline: collapsed ? 'auto' : undefined,
            paddingInline: collapsed ? 0 : 12,
            justifyContent: collapsed ? 'center' : 'flex-start',
            background: isSettingsActive
              ? 'color-mix(in srgb, var(--fs-accent) 12%, transparent)'
              : 'transparent',
            border: isSettingsActive
              ? '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)'
              : '1px solid transparent',
            color: isSettingsActive ? 'var(--fs-heading)' : 'var(--fs-ink-muted)',
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            fontWeight: isSettingsActive ? 600 : 500,
            textDecoration: 'none',
          }}
        >
          {isSettingsActive && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                insetInlineStart: collapsed ? 0 : 2,
                top: 9,
                bottom: 9,
                width: 3,
                borderRadius: 999,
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
    </aside>
  );
});

export default DesktopSidebar;
