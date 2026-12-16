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
  Settings,
  Sparkles,
  TrendingUp,
  UserCog,
  Users,
  UtensilsCrossed,
} from 'lucide-react';

export interface NavDestination {
  path: string;
  label: string;
  icon: LucideIcon;
  /** One-line disambiguator shown under the label in the "עוד" sheet. */
  subtitle?: string;
}

/** A labeled group of destinations in the "עוד" sheet (kicker + its rows). */
export interface NavGroup {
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
const SETTINGS_SUBTITLE = 'פרופיל, תצוגה, העדפות אימון וגיבוי';

export const TRAINEE_MAIN_TABS: readonly NavDestination[] = [
  { path: '/', label: 'בית', icon: LayoutDashboard },
  { path: '/workout', label: 'אימון', icon: Dumbbell },
  { path: '/progress', label: 'התקדמות', icon: TrendingUp },
  { path: '/nutrition', label: 'תזונה', icon: UtensilsCrossed },
] as const;

export const COACH_MAIN_TABS: readonly NavDestination[] = [
  { path: '/coach', label: 'בית', icon: LayoutDashboard },
  { path: '/coach/clients', label: 'מתאמנים', icon: Users },
  { path: '/coach/messages', label: 'הודעות', icon: MessageSquare },
  { path: '/coach/programs', label: 'תוכניות', icon: ClipboardList },
] as const;

export const TRAINEE_MORE_PATHS: readonly string[] = [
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

// When a coach stays in Personal-First mode, the subtle /coach link lives inside
// the "עוד" sheet, so visiting /coach lights up "עוד" rather than leaving no tab active.
export const PERSONAL_COACH_MORE_PATHS: readonly string[] = [...TRAINEE_MORE_PATHS, '/coach'];

// While a coach is in personal-training mode (/me and the shared personal
// surfaces), the "עוד" tab reads as active — those screens live in its sheet.
export const COACH_MORE_PATHS: readonly string[] = [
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
export function matchesBottomNavPath(pathname: string, path: string): boolean {
  return path === '/' ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
}

export function buildBottomNavMoreGroups(
  showCoachShell: boolean,
  traineeChatTarget: string | null,
  isCoachAccount = showCoachShell
): NavGroup[] {
  if (showCoachShell) {
    return [
      {
        kicker: 'האימון שלי',
        items: [
          { path: '/ai-coach', label: 'מאמן AI', icon: Sparkles, subtitle: AI_COACH_SUBTITLE },
          {
            path: '/me',
            label: 'האימונים שלי',
            icon: Dumbbell,
            subtitle: 'האימון האישי שלכם',
          },
          { path: '/form-lab', label: 'מעבדת טכניקה', icon: Camera, subtitle: FORM_LAB_SUBTITLE },
          {
            path: '/exercises',
            label: 'ספריית תרגילים',
            icon: BookOpen,
            subtitle: EXERCISES_SUBTITLE,
          },
          { path: '/cardio', label: 'אירובי וספורט', icon: Activity, subtitle: CARDIO_SUBTITLE },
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
        items: [{ path: '/community', label: 'קהילה', icon: Users, subtitle: COMMUNITY_SUBTITLE }],
      },
      {
        kicker: 'חשבון',
        items: [
          { path: '/settings', label: 'הגדרות', icon: Settings, subtitle: SETTINGS_SUBTITLE },
        ],
      },
    ];
  }

  const groups: NavGroup[] = [
    {
      kicker: 'האימון שלי',
      items: [
        { path: '/templates', label: 'תבניות', icon: ClipboardList, subtitle: TEMPLATES_SUBTITLE },
        { path: '/form-lab', label: 'מעבדת טכניקה', icon: Camera, subtitle: FORM_LAB_SUBTITLE },
        {
          path: '/exercises',
          label: 'ספריית תרגילים',
          icon: BookOpen,
          subtitle: EXERCISES_SUBTITLE,
        },
        { path: '/ai-coach', label: 'מאמן AI', icon: Sparkles, subtitle: AI_COACH_SUBTITLE },
        { path: '/cardio', label: 'אירובי וספורט', icon: Activity, subtitle: CARDIO_SUBTITLE },
        {
          path: '/program',
          label: 'תוכנית האימון',
          icon: CalendarDays,
          subtitle: PROGRAM_SUBTITLE,
        },
      ],
    },
  ];

  // Show the coach section only when a trainee actually has an active coach.
  if (traineeChatTarget) {
    groups.push({
      kicker: 'מאמן',
      items: [
        {
          path: traineeChatTarget,
          label: 'הודעות',
          icon: MessageSquare,
          subtitle: 'שיחה עם המאמן',
        },
        {
          path: '/my-coach',
          label: 'המאמן שלי',
          icon: UserCog,
          subtitle: 'חיבור, תוכניות ומעקב',
        },
      ],
    });
  }

  groups.push({
    kicker: 'חשבון וקהילה',
    items: [
      { path: '/settings', label: 'הגדרות', icon: Settings, subtitle: SETTINGS_SUBTITLE },
      { path: '/community', label: 'קהילה', icon: Users, subtitle: COMMUNITY_SUBTITLE },
      ...(isCoachAccount
        ? [
            {
              path: '/coach',
              label: 'ניהול מאמן',
              icon: UserCog,
              subtitle: 'מרכז המאמן ומתאמנים',
            },
          ]
        : []),
    ],
  });

  return groups;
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

export function knownAppAdminFor(userId: string | null): boolean | undefined {
  const entry = userId ? appAdminByUser.get(userId) : undefined;
  if (!entry) return undefined;
  return entry.isAdmin || Date.now() - entry.at < APP_ADMIN_NO_TTL_MS ? entry.isAdmin : undefined;
}

export function rememberAppAdmin(userId: string | null, isAdmin: boolean): void {
  if (userId) {
    appAdminByUser.set(userId, { isAdmin, at: Date.now() });
  }
}

export function scrollMainToTop(mainEl: HTMLElement | null, reducedMotion: boolean): void {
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
