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
  Sparkles,
  TrendingUp,
  UserCog,
  UserPlus,
  Users,
  UsersRound,
  UtensilsCrossed,
} from 'lucide-react';
import type { InstallPlatformHint } from '../../services/pwaInstall';

export const SIDEBAR_STORAGE_KEY = 'sparkos_sidebar_collapsed';
export const COACHES_LIST_HASH = '#coaches';
export const OPEN_A11Y_WIDGET_EVENT = 'sparkos:open-a11y-widget';

export interface SidebarItem {
  path: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

export interface SidebarGroup {
  id: string;
  label: string;
  items: SidebarItem[];
}

export function getSidebarInstallSteps(hint: InstallPlatformHint): {
  title: string;
  steps: string[];
} {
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
          'אשרו את השם SparkOS Fitness, האפליקציה תופיע ישירות ב־Dock כאפליקציה עצמאית.',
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

export function matchesSidebarPath(pathname: string, path: string): boolean {
  const cleanPath = path.split('#')[0] ?? path;
  if (cleanPath === '/') return pathname === '/';
  if (cleanPath === '/coach') return pathname === '/coach';
  return pathname === cleanPath || pathname.startsWith(`${cleanPath}/`);
}

export function buildSidebarGroups(params: {
  isCoach: boolean;
  coachWorkspaceEnabled?: boolean;
  showNutrition: boolean;
  traineeChatTarget: string | null;
  unread: number;
}): SidebarGroup[] {
  const {
    isCoach,
    coachWorkspaceEnabled = false,
    showNutrition,
    traineeChatTarget,
    unread,
  } = params;
  const showCoachShell = isCoach && coachWorkspaceEnabled;

  if (showCoachShell) {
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

  const secondaryItems: SidebarItem[] = [
    ...(traineeChatTarget
      ? [
          {
            path: traineeChatTarget,
            label: 'הודעות',
            icon: MessageSquare,
            badge: unread,
          },
          { path: '/my-coach', label: 'המאמן שלי', icon: UserCog },
        ]
      : []),
    { path: '/community', label: 'קהילה', icon: Users },
    ...(isCoach ? [{ path: '/coach', label: 'מרכז המאמן', icon: UserCog }] : []),
  ];

  const secondaryLabel = traineeChatTarget ? 'מאמן וקהילה' : isCoach ? 'עוד' : 'קהילה';

  return [
    {
      id: 'primary',
      label: 'האימונים שלי',
      items: [
        { path: '/', label: 'בית', icon: LayoutDashboard },
        { path: '/templates', label: 'תבניות אימון', icon: ClipboardList },
        { path: '/form-lab', label: 'מעבדת טכניקה', icon: Camera },
        { path: '/exercises', label: 'ספריית תרגילים', icon: BookOpen },
        { path: '/progress', label: 'התקדמות וסטטיסטיקות', icon: TrendingUp },
        { path: '/ai-coach', label: 'מאמן AI', icon: Sparkles },
        { path: '/program', label: 'תוכנית 12 שבועות', icon: CalendarDays },
        { path: '/cardio', label: 'אירובי וספורט', icon: Activity },
        ...(showNutrition ? [{ path: '/nutrition', label: 'תזונה', icon: UtensilsCrossed }] : []),
      ],
    },
    {
      id: 'social',
      label: secondaryLabel,
      items: secondaryItems,
    },
  ];
}
