import { LayoutGroup, m } from 'framer-motion';
import {
  Activity,
  BookOpen,
  CalendarDays,
  Camera,
  ClipboardList,
  Dumbbell,
  LayoutDashboard,
  type LucideIcon,
  MessageSquare,
  MoreHorizontal,
  Settings,
  Sparkles,
  TrendingUp,
  UserCog,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../constants/featureFlags';
import { useCoach } from '../../contexts/CoachContext';
import { useScrollContainer } from '../../contexts/ScrollContainerContext';
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import { DUR, FRAMER_EASE } from '../../lib/motionTokens';
import { readStoredAuthSession } from '../../lib/supabase';
import { COACH_LINK_STATE_EVENT } from '../../services/coach/coachLinkEvents';
import { getCoachLinkState } from '../../services/coach/messageService';
import { triggerHapticEffect } from '../../utils/haptics';
import { prefetchRoute } from '../../utils/routePrefetch';
import { Sheet } from './Sheet';

// ============================================================================
// BottomNav — 5 fixed tabs + a "More" sheet, branched by role.
//
// Trainee tabs: בית /, אימון /workout, התקדמות /progress, תזונה /nutrition —
// the תזונה tab is hidden while NUTRITION_TRAINEE_UI_ENABLED is off (see
// constants/featureFlags.ts: the owner has not decided whether the nutrition
// feature stays). An app admin still sees it, so the screen stays inspectable.
// Coach tabs:   בית /coach, מתאמנים /coach/clients, הודעות /coach/messages,
//               תוכניות /coach/programs (the coach IS the primary experience).
// The "עוד" sheet is grouped into labeled sections (האימון שלי / מאמן וקהילה /
// חשבון), each row carrying a concise subtitle. The coach view swaps in
// האימונים שלי (/me, the personal-training secondary mode); the trainee view
// adds המאמן שלי + (conditionally) הודעות.
// Unread badge: trainee on "עוד"; coach directly on the הודעות tab.
//
// Motion (Framer Motion layoutId): a single shared active pill transitions via
// a critically-damped spring (bounce: 0, duration: 0.32) using compositor
// transforms with zero width/height CSS transitions; the unread badge pops only
// when the count increases. All guarded for reduced motion.
// ============================================================================

interface NavDestination {
  path: string;
  label: string;
  icon: LucideIcon;
  /** One-line disambiguator shown under the label in the "עוד" sheet. */
  subtitle?: string;
}

/** A labeled group of destinations in the "עוד" sheet (kicker + its rows). */
interface NavGroup {
  kicker: string;
  items: NavDestination[];
}

/** Shared "עוד"-sheet subtitles — defined once, referenced in both role groupings. */
const AI_COACH_SUBTITLE = 'שיחה, עומס והתאוששות לפי הנתונים שלכם';
const FORM_LAB_SUBTITLE = 'בדיקת תנועה במצלמה והדרכה מונפשת';
const EXERCISES_SUBTITLE = 'מדריכי ביצוע, שרירים ושיאים';
const CARDIO_SUBTITLE = 'ריצה, רכיבה ומאמן ריצה';
const PROGRAM_SUBTITLE = 'תוכנית מובנית · 12 שבועות';
const TEMPLATES_SUBTITLE = 'אימונים שיצרתם לשימוש חוזר';
const COMMUNITY_SUBTITLE = 'שיתוף ומעקב עם מתאמנים';

const TRAINEE_MAIN_TABS: readonly NavDestination[] = [
  { path: '/', label: 'בית', icon: LayoutDashboard },
  { path: '/workout', label: 'אימון', icon: Dumbbell },
  { path: '/progress', label: 'התקדמות', icon: TrendingUp },
  { path: '/nutrition', label: 'תזונה', icon: UtensilsCrossed },
] as const;

const COACH_MAIN_TABS: readonly NavDestination[] = [
  { path: '/coach', label: 'בית', icon: LayoutDashboard },
  { path: '/coach/clients', label: 'מתאמנים', icon: Users },
  { path: '/coach/messages', label: 'הודעות', icon: MessageSquare },
  { path: '/coach/programs', label: 'תוכניות', icon: ClipboardList },
] as const;

const TRAINEE_MORE_PATHS: readonly string[] = [
  '/ai-coach',
  '/form-lab',
  '/exercises',
  '/cardio',
  '/my-coach',
  '/program',
  '/templates',
  '/community',
  '/settings',
];
// While a coach is in personal-training mode (/me and the shared personal
// surfaces), the "עוד" tab reads as active — those screens live in its sheet.
const COACH_MORE_PATHS: readonly string[] = [
  '/ai-coach',
  '/form-lab',
  '/exercises',
  '/cardio',
  '/me',
  '/workout',
  '/progress',
  '/nutrition',
  '/program',
  '/templates',
  '/detail',
  '/community',
  '/settings',
];

/** Whether `pathname` matches a nav destination (exact for "/", prefix otherwise). */
function matchesPath(pathname: string, path: string): boolean {
  return path === '/' ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
}

// Hash anchor MyCoach scrolls to when a trainee with multiple coaches taps the
// "הודעות" entry — lands them on the coaches list so they can pick a thread.
const COACHES_LIST_HASH = '#coaches';

/**
 * Resolve the trainee's chat deep-link target from their active coaches:
 *   • exactly one  → straight into that 1-to-1 thread
 *   • two or more  → MyCoach scrolled to the coaches list (pick a coach there)
 *   • none / error → null, so the chat entry is omitted entirely (no coach to
 *                    message yet — "המאמן שלי" already covers the connect path)
 * Trainee-only; coach view never calls it. Reads the shared, cached coach-link
 * probe (the unread badge uses the same one) instead of its own listMyCoaches
 * request on every mount — BottomNav remounts after every workout.
 */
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
          /* offline / pre-migration — chat entry stays hidden below */
        });
    };
    load();
    // An invite accepted / a coach disconnected on this device, or a failed
    // probe that now has an answer: show or hide the chat entry at once.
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

/**
 * app_admins answers per user. BottomNav is unmounted for every workout, and
 * each remount used to ask the server again. A "yes" is kept for the page's
 * lifetime; a "no" only for APP_ADMIN_NO_TTL_MS, because useIsAppAdmin also
 * answers "no" when the lookup FAILED — one failure on a slow server must not
 * hide the admin's tab until the next reload.
 */
const APP_ADMIN_NO_TTL_MS = 10 * 60_000;
const appAdminByUser = new Map<string, { isAdmin: boolean; at: number }>();

const knownAppAdminFor = (userId: string | null): boolean | undefined => {
  const entry = userId ? appAdminByUser.get(userId) : undefined;
  if (!entry) return undefined;
  return entry.isAdmin || Date.now() - entry.at < APP_ADMIN_NO_TTL_MS ? entry.isAdmin : undefined;
};

/** Renders nothing: asks app_admins once (useIsAppAdmin) and reports the answer. */
function AppAdminProbe({ onResolved }: { onResolved: (isAdmin: boolean) => void }) {
  const { isAdmin, loading } = useIsAppAdmin();
  useEffect(() => {
    if (!loading) onResolved(isAdmin);
  }, [isAdmin, loading, onResolved]);
  return null;
}

// ── Shared inner visual — always-on icon/label cluster ───────────────────────
// The active background uses a Framer Motion `layoutId` spring underlay so the
// pill glides on the GPU compositor with zero width/height CSS transitions.

interface TabVisualProps {
  icon: LucideIcon;
  label: string;
  isActive: boolean;
  reduced: boolean;
  badgeCount?: number;
}

const TabVisual = memo(function TabVisual({
  icon: Icon,
  label,
  isActive,
  reduced,
  badgeCount = 0,
}: TabVisualProps) {
  return (
    <span
      data-nav-slot
      data-active={isActive ? 'true' : undefined}
      className="relative z-10 inline-flex flex-col items-center justify-center gap-0.5"
      style={{ padding: '6px 14px', borderRadius: 999 }}
    >
      {isActive && (
        <m.span
          layoutId="bottom-nav-active-pill"
          aria-hidden="true"
          className="nav-liquid-pill"
          transition={reduced ? { duration: 0 } : { type: 'spring', bounce: 0, duration: 0.32 }}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 0,
            borderRadius: 999,
            background: 'var(--nav-pill-bg)',
            pointerEvents: 'none',
          }}
        />
      )}
      <span className="relative z-10 inline-flex">
        <Icon
          data-nav-icon
          size={20}
          strokeWidth={isActive ? 2.2 : 1.6}
          className="transition-colors"
          style={{ color: isActive ? 'var(--nav-pill-text)' : 'var(--nav-icon-inactive)' }}
          aria-hidden="true"
        />
        {badgeCount > 0 && <Badge count={badgeCount} />}
      </span>
      <span
        className="relative z-10 text-[10px] leading-none transition-colors inline-flex items-center gap-1"
        style={{
          fontFamily: 'var(--font-body)',
          color: isActive ? 'var(--nav-pill-text)' : 'var(--nav-label-inactive)',
          fontWeight: isActive ? 600 : 500,
          letterSpacing: '-0.01em',
        }}
      >
        {isActive && (
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: 5,
              height: 5,
              borderRadius: '50%',
              background: 'var(--nav-pill-text)',
            }}
          />
        )}
        {label}
      </span>
    </span>
  );
});

/** Unread-count pill, anchored to the top inline-end corner of its relative parent. */
const Badge = memo(function Badge({ count }: { count: number }) {
  return (
    <span
      dir="ltr"
      className="js-nav-badge kinetic-number"
      aria-hidden="true"
      style={{
        position: 'absolute',
        top: -6,
        insetInlineEnd: -10,
        zIndex: 20,
        minWidth: 16,
        height: 16,
        padding: '0 4px',
        borderRadius: 999,
        background: 'var(--fs-accent)',
        color: 'var(--color-ink-on-accent)',
        fontFamily: 'var(--font-mono)',
        fontSize: 9,
        fontWeight: 700,
        lineHeight: '16px',
        justifyContent: 'center',
      }}
    >
      {count > 9 ? '9+' : count}
    </span>
  );
});

const TAB_CLASS =
  'relative flex flex-col items-center justify-center gap-0.5 w-full h-full min-h-[48px] transition-colors transition-transform duration-75 active:scale-[0.92] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fs-surface)] rounded-sm';

function BottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { isCoach } = useCoach();
  const { mainRef } = useScrollContainer();
  const unread = useUnreadMessages();
  const [moreOpen, setMoreOpen] = useState(false);
  const reduced = useReducedMotion();

  const ulRef = useRef<HTMLUListElement>(null);
  const prevUnreadRef = useRef(unread);

  // The trainee תזונה tab is hidden while NUTRITION_TRAINEE_UI_ENABLED is off
  // (constants/featureFlags.ts). A member of app_admins keeps it — the owner
  // cannot judge whether to keep the feature if he cannot reach the screen.
  // Until the lookup settles the tab is absent, which is the quiet default.
  // The lookup is remembered per user (see appAdminByUser), and skipped
  // entirely once the flag is on.
  const [storedUserId] = useState(() => readStoredAuthSession()?.user?.id ?? null);
  const knownAppAdmin = knownAppAdminFor(storedUserId);
  const [isAppAdmin, setIsAppAdmin] = useState(knownAppAdmin ?? false);
  const needsAppAdminProbe = !NUTRITION_TRAINEE_UI_ENABLED && knownAppAdmin === undefined;
  const onAppAdminResolved = useCallback(
    (isAdmin: boolean) => {
      if (storedUserId) appAdminByUser.set(storedUserId, { isAdmin, at: Date.now() });
      setIsAppAdmin(isAdmin);
    },
    [storedUserId]
  );
  const showNutritionTab = NUTRITION_TRAINEE_UI_ENABLED || isAppAdmin;

  const mainTabs = useMemo(() => {
    const tabs = isCoach ? COACH_MAIN_TABS : TRAINEE_MAIN_TABS;
    if (showNutritionTab) return tabs;
    return tabs.filter(({ path }) => path !== '/nutrition');
  }, [isCoach, showNutritionTab]);
  const morePaths = isCoach ? COACH_MORE_PATHS : TRAINEE_MORE_PATHS;

  // Trainee chat deep-link target (resolved from active coaches). Coaches reach
  // chat via the dedicated הודעות tab, so this only fetches for trainees.
  const traineeChatTarget = useTraineeChatTarget(!isCoach);

  // One very-light tick on tab selection — routed through the canonical
  // selection effect so the Settings haptics toggle gates it; reduced-motion
  // skips this non-essential micro-interaction.
  const tapHaptic = useCallback(() => {
    if (!reduced) triggerHapticEffect('selection');
  }, [reduced]);

  const handleScrollToTop = useCallback(() => {
    scrollToTop(mainRef?.current ?? null, reduced);
  }, [mainRef, reduced]);

  const isMoreActive = useMemo(
    () => morePaths.some((p) => matchesPath(pathname, p)),
    [pathname, morePaths]
  );

  // Longest match wins so nested coach paths light the right tab
  // (/coach/clients/:id → מתאמנים, not בית which is a prefix of everything).
  const activeMainPath = useMemo(() => {
    const matches = mainTabs.filter(({ path }) => matchesPath(pathname, path));
    if (matches.length === 0) return undefined;
    return matches.reduce((best, t) => (t.path.length > best.path.length ? t : best)).path;
  }, [pathname, mainTabs]);

  // Badge pop only when the unread count INCREASES (not on every render).
  useEffect(() => {
    const increased = unread > prevUnreadRef.current;
    prevUnreadRef.current = unread;
    if (reduced || !increased) return;
    const badge = ulRef.current?.querySelector<HTMLElement>('.js-nav-badge');
    if (badge && typeof badge.animate === 'function') {
      const anim = badge.animate([{ transform: 'scale(0.6)' }, { transform: 'scale(1)' }], {
        duration: DUR.base * 1000,
        easing: `cubic-bezier(${FRAMER_EASE.popHard.join(', ')})`,
        fill: 'none',
      });
      return () => {
        anim.cancel();
      };
    }
  }, [unread, reduced]);

  // The "עוד" sheet, grouped into labeled sections so the eye can triage
  // "my training" vs "coach & community" vs "account" instead of scanning one
  // flat list of unrelated destinations. Each planning row carries a
  // concise subtitle that disambiguates look-alike surfaces.
  const moreGroups = useMemo<NavGroup[]>(
    () =>
      isCoach
        ? [
            {
              kicker: 'האימון שלי',
              items: [
                {
                  path: '/ai-coach',
                  label: 'מאמן AI',
                  icon: Sparkles,
                  subtitle: AI_COACH_SUBTITLE,
                },
                {
                  path: '/me',
                  label: 'האימונים שלי',
                  icon: Dumbbell,
                  subtitle: 'האימון האישי שלכם',
                },
                {
                  path: '/form-lab',
                  label: 'מעבדת טכניקה',
                  icon: Camera,
                  subtitle: FORM_LAB_SUBTITLE,
                },
                {
                  path: '/exercises',
                  label: 'ספריית תרגילים',
                  icon: BookOpen,
                  subtitle: EXERCISES_SUBTITLE,
                },
                {
                  path: '/cardio',
                  label: 'אירובי וספורט',
                  icon: Activity,
                  subtitle: CARDIO_SUBTITLE,
                },
                {
                  path: '/program',
                  label: 'תוכנית האימון',
                  icon: CalendarDays,
                  subtitle: PROGRAM_SUBTITLE,
                },
                {
                  path: '/templates',
                  label: 'תבניות',
                  icon: ClipboardList,
                  subtitle: TEMPLATES_SUBTITLE,
                },
              ],
            },
            {
              kicker: 'קהילה',
              items: [
                {
                  path: '/community',
                  label: 'קהילה',
                  icon: Users,
                  subtitle: COMMUNITY_SUBTITLE,
                },
              ],
            },
            { kicker: 'חשבון', items: [{ path: '/settings', label: 'הגדרות', icon: Settings }] },
          ]
        : [
            {
              kicker: 'האימון שלי',
              items: [
                {
                  path: '/ai-coach',
                  label: 'מאמן AI',
                  icon: Sparkles,
                  subtitle: AI_COACH_SUBTITLE,
                },
                {
                  path: '/form-lab',
                  label: 'מעבדת טכניקה',
                  icon: Camera,
                  subtitle: FORM_LAB_SUBTITLE,
                },
                {
                  path: '/exercises',
                  label: 'ספריית תרגילים',
                  icon: BookOpen,
                  subtitle: EXERCISES_SUBTITLE,
                },
                {
                  path: '/cardio',
                  label: 'אירובי וספורט',
                  icon: Activity,
                  subtitle: CARDIO_SUBTITLE,
                },
                {
                  path: '/program',
                  label: 'תוכנית האימון',
                  icon: CalendarDays,
                  subtitle: PROGRAM_SUBTITLE,
                },
                {
                  path: '/templates',
                  label: 'תבניות',
                  icon: ClipboardList,
                  subtitle: TEMPLATES_SUBTITLE,
                },
              ],
            },
            {
              kicker: 'מאמן וקהילה',
              items: [
                {
                  path: '/my-coach',
                  label: 'המאמן שלי',
                  icon: UserCog,
                  subtitle: 'חיבור, תוכניות ומעקב',
                },
                // Chat parity for trainees: deep-links into the (single) coach
                // thread or the coaches list when there are several; carries the
                // unread badge. Omitted when there's no coach to message yet.
                ...(traineeChatTarget
                  ? [
                      {
                        path: traineeChatTarget,
                        label: 'הודעות',
                        icon: MessageSquare,
                        subtitle: 'שיחה עם המאמן',
                      },
                    ]
                  : []),
                {
                  path: '/community',
                  label: 'קהילה',
                  icon: Users,
                  subtitle: COMMUNITY_SUBTITLE,
                },
              ],
            },
            { kicker: 'חשבון', items: [{ path: '/settings', label: 'הגדרות', icon: Settings }] },
          ],
    [isCoach, traineeChatTarget]
  );

  const handleMoreNavigate = (path: string) => {
    tapHaptic();
    setMoreOpen(false);
    navigate(path);
  };

  return (
    <>
      {needsAppAdminProbe && <AppAdminProbe onResolved={onAppAdminResolved} />}
      <nav
        aria-label="ניווט ראשי"
        className="fixed bottom-0 inset-x-0 z-nav safe-area-bottom glass-nav"
        style={{
          contain: 'layout style paint',
          borderTop: '1px solid var(--nav-border)',
          borderInline: 'none',
          borderBottom: 'none',
          boxShadow: 'var(--nav-shadow)',
        }}
      >
        <LayoutGroup id="bottom-nav">
          <ul
            ref={ulRef}
            className="relative flex justify-around items-center min-h-16 max-w-md mx-auto px-1"
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 6px)' }}
          >
            {mainTabs.map(({ path, label, icon }) => {
              const isActive = path === activeMainPath;
              const tabBadge = isCoach && path === '/coach/messages' ? unread : 0;
              return (
                <li key={path} className="flex-1 h-full">
                  <Link
                    to={path}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={tabBadge > 0 ? `${label} (${tabBadge} הודעות שלא נקראו)` : label}
                    onTouchStart={() => prefetchRoute(path)}
                    onMouseEnter={() => prefetchRoute(path)}
                    onClick={(e) => {
                      tapHaptic();
                      if (!isActive) return;
                      e.preventDefault();
                      handleScrollToTop();
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return;
                      e.preventDefault();
                      tapHaptic();
                      const linkEl = e.currentTarget as HTMLAnchorElement;
                      if (!isActive) linkEl.click();
                      else handleScrollToTop();
                    }}
                    className={TAB_CLASS}
                  >
                    <TabVisual
                      icon={icon}
                      label={label}
                      isActive={isActive}
                      reduced={reduced}
                      badgeCount={tabBadge}
                    />
                  </Link>
                </li>
              );
            })}

            {/* "עוד" — opens the role sheet; for trainees it carries the unread
                badge (coaches see it on the הודעות tab instead). */}
            <li className="flex-1 h-full">
              <button
                type="button"
                onClick={() => {
                  tapHaptic();
                  setMoreOpen(true);
                }}
                aria-haspopup="dialog"
                aria-expanded={moreOpen}
                aria-current={isMoreActive ? 'page' : undefined}
                aria-label={!isCoach && unread > 0 ? `עוד (${unread} הודעות שלא נקראו)` : 'עוד'}
                className={TAB_CLASS}
              >
                <TabVisual
                  icon={!isCoach && unread > 0 ? MessageSquare : MoreHorizontal}
                  label="עוד"
                  isActive={isMoreActive}
                  reduced={reduced}
                  badgeCount={isCoach ? 0 : unread}
                />
              </button>
            </li>
          </ul>
        </LayoutGroup>
      </nav>

      <Sheet isOpen={moreOpen} onClose={() => setMoreOpen(false)} title="עוד">
        <div className="flex flex-col gap-5">
          {moreGroups.map((group) => (
            <div key={group.kicker} className="flex flex-col gap-2">
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fs-muted)',
                  paddingInlineStart: 4,
                }}
              >
                {group.kicker}
              </span>
              <ul className="flex flex-col gap-2">
                {group.items.map(({ path, label, icon: Icon, subtitle }) => {
                  const isActive = matchesPath(pathname, path);
                  // The unread badge rides the dedicated הודעות entry (its
                  // deep-link path varies, so key off the label, not a fixed path).
                  const showBadge = label === 'הודעות' && unread > 0;
                  return (
                    <li key={path}>
                      <Link
                        to={path}
                        aria-current={isActive ? 'page' : undefined}
                        aria-label={showBadge ? `${label} (${unread} הודעות שלא נקראו)` : label}
                        onTouchStart={() => prefetchRoute(path)}
                        onMouseEnter={() => prefetchRoute(path)}
                        onClick={(e) => {
                          e.preventDefault();
                          handleMoreNavigate(path);
                        }}
                        className="flex items-center gap-3 w-full min-h-[52px] px-4 py-2 transition-colors transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
                        style={{
                          background: isActive
                            ? 'var(--fs-overlay-active)'
                            : 'var(--fs-overlay-hover)',
                          border: '1px solid var(--fs-surface-2)',
                          borderRadius: 'var(--radius-md)',
                          color: 'var(--fs-ink)',
                        }}
                      >
                        <span className="relative inline-flex shrink-0">
                          <Icon
                            size={22}
                            strokeWidth={1.8}
                            aria-hidden="true"
                            style={{
                              color: isActive ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                            }}
                          />
                          {showBadge && <Badge count={unread} />}
                        </span>
                        <span
                          className="min-w-0"
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                            textAlign: 'start',
                          }}
                        >
                          <span
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 'var(--text-body-lg)',
                              fontWeight: 600,
                              lineHeight: 1.2,
                            }}
                          >
                            {label}
                          </span>
                          {subtitle && (
                            <span
                              style={{
                                fontFamily: 'var(--font-body)',
                                fontSize: 12,
                                color: 'var(--fs-muted)',
                                lineHeight: 1.35,
                              }}
                            >
                              {subtitle}
                            </span>
                          )}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </Sheet>
    </>
  );
}

function scrollToTop(mainEl: HTMLElement | null, reducedMotion: boolean): void {
  const target =
    mainEl ??
    (typeof document !== 'undefined'
      ? (document.getElementById('main-content') as HTMLElement | null)
      : null);
  const behavior: ScrollBehavior = reducedMotion ? 'auto' : 'smooth';
  if (target && typeof target.scrollTo === 'function') {
    target.scrollTo({ top: 0, behavior });
  } else if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, behavior });
  }
  target?.focus({ preventScroll: true });
}

export default memo(BottomNav);
