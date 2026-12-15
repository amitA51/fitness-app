import {
  Accessibility,
  Activity,
  BookOpen,
  CalendarDays,
  Camera,
  ClipboardList,
  Download,
  Dumbbell,
  FileDown,
  FileText,
  Keyboard,
  LayoutDashboard,
  type LucideIcon,
  MessageSquare,
  Moon,
  Play,
  Settings,
  Sparkles,
  Sun,
  TrendingUp,
  UserCog,
  UserPlus,
  Users,
  UsersRound,
} from 'lucide-react';
import type { WorkoutTemplate } from '../../types';

export const OPEN_A11Y_WIDGET_EVENT = 'sparkos:open-a11y-widget';

export interface CommandItem {
  id: string;
  group: 'פעולות מהירות' | 'תבניות אימון' | 'ניווט';
  label: string;
  subtitle?: string;
  shortcut?: string;
  keywords: string;
  icon: LucideIcon;
  run: () => void;
}

export interface BuildCommandItemsParams {
  go: (path: string) => void;
  onClose: () => void;
  onOpenShortcuts?: () => void;
  isCoach: boolean;
  darkMode: boolean;
  onToggleTheme?: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  templates: readonly WorkoutTemplate[];
}

export function buildCommandPaletteItems({
  go,
  onClose,
  onOpenShortcuts,
  isCoach,
  darkMode,
  onToggleTheme,
  canInstallPwa,
  onInstallPwa,
  templates,
}: BuildCommandItemsParams): CommandItem[] {
  const quick: CommandItem[] = [
    {
      id: 'start-workout',
      group: 'פעולות מהירות',
      label: 'התחלת אימון חדש',
      subtitle: 'פתיחת מסך האימון הפעיל',
      keywords: 'אימון חדש התחלה workout start lift',
      icon: Play,
      run: () => go('/workout'),
    },
    {
      id: 'log-cardio',
      group: 'פעולות מהירות',
      label: 'רישום אימון אירובי',
      subtitle: 'ריצה, רכיבה, שחייה ועוד',
      keywords: 'אירובי ריצה ספורט cardio run log',
      icon: Activity,
      run: () => go('/cardio/log'),
    },
    ...(onToggleTheme
      ? [
          {
            id: 'toggle-theme',
            group: 'פעולות מהירות' as const,
            label: darkMode ? 'מעבר למצב בהיר' : 'מעבר למצב כהה',
            subtitle: darkMode ? 'בהיר · Fresh Steel' : 'כהה · Obsidian',
            keywords: 'מצב כהה בהיר ערכת נושא theme dark light mode',
            icon: darkMode ? Sun : Moon,
            run: () => {
              onToggleTheme();
              onClose();
            },
          },
        ]
      : []),
    {
      id: 'open-a11y-widget',
      group: 'פעולות מהירות',
      label: 'הגדרות נגישות',
      subtitle: 'גודל טקסט, ניגודיות, מרווח שורות והפחתת תנועה',
      shortcut: 'Alt+A',
      keywords: 'נגישות גודל טקסט ניגודיות a11y accessibility alt+a',
      icon: Accessibility,
      run: () => {
        onClose();
        window.dispatchEvent(new CustomEvent(OPEN_A11Y_WIDGET_EVENT));
      },
    },
    ...(onOpenShortcuts
      ? [
          {
            id: 'open-shortcuts',
            group: 'פעולות מהירות' as const,
            label: 'קיצורי מקלדת',
            subtitle: 'צפייה בכל הקיצורים לעבודה מהירה במחשב',
            shortcut: '?',
            keywords: 'קיצורי מקלדת עזרה keyboard shortcuts help ?',
            icon: Keyboard,
            run: () => {
              onClose();
              onOpenShortcuts();
            },
          },
        ]
      : []),
    {
      id: 'export-backup-json',
      group: 'פעולות מהירות',
      label: 'ייצוא גיבוי נתונים (JSON)',
      subtitle: 'פתיחת אזור הגיבוי והייצוא בהגדרות',
      keywords: 'גיבוי ייצוא json csv backup export download',
      icon: FileDown,
      run: () => go('/settings#backup'),
    },
  ];

  if (canInstallPwa) {
    quick.push({
      id: 'install-pwa',
      group: 'פעולות מהירות',
      label: 'התקנת האפליקציה למחשב (PWA)',
      subtitle: 'פתיחה בחלון עצמאי משולחן העבודה',
      keywords: 'התקנה מחשב pwa install desktop app',
      icon: Download,
      run: () => {
        onClose();
        onInstallPwa();
      },
    });
  }

  const templateItems: CommandItem[] = templates.slice(0, 12).map((tpl) => ({
    id: `tpl-${tpl.id}`,
    group: 'תבניות אימון',
    label: tpl.name,
    subtitle: `${tpl.exercises.length} תרגילים`,
    keywords: `תבנית אימון ${tpl.name} ${tpl.exercises.map((ex) => ex.name).join(' ')}`,
    icon: Dumbbell,
    run: () => go(`/workout/${tpl.id}`),
  }));

  const coachNavItems: CommandItem[] = isCoach
    ? [
        {
          id: 'nav-coach-messages',
          group: 'ניווט',
          label: 'הודעות מתאמנים',
          subtitle: 'שיחות ישירות ומעקב הודעות',
          keywords: 'הודעות שיחה צאט מאמן מתאמנים coach messages chat',
          icon: MessageSquare,
          run: () => go('/coach/messages'),
        },
        {
          id: 'nav-coach-programs',
          group: 'ניווט',
          label: 'תוכניות מאמן',
          subtitle: 'בנייה והקצאת תוכניות אימון למתאמנים',
          keywords: 'תוכניות מאמן הקצאה coach programs',
          icon: ClipboardList,
          run: () => go('/coach/programs'),
        },
        {
          id: 'nav-coach-groups',
          group: 'ניווט',
          label: 'קבוצות',
          subtitle: 'ניהול קבוצות וצ׳אט קבוצתי',
          keywords: 'קבוצות צאט קבוצתי מאמן coach groups',
          icon: UsersRound,
          run: () => go('/coach/groups'),
        },
        {
          id: 'nav-coach-invites',
          group: 'ניווט',
          label: 'הזמנות מתאמנים',
          subtitle: 'קישורי הצטרפות והזמנת מתאמנים חדשים',
          keywords: 'הזמנות קישור הצטרפות מתאמנים coach invites',
          icon: UserPlus,
          run: () => go('/coach/invites'),
        },
      ]
    : [];

  const navItems: CommandItem[] = [
    {
      id: 'nav-home',
      group: 'ניווט',
      label: isCoach ? 'מרכז המאמן' : 'בית',
      subtitle: 'לוח הבקרה הראשי',
      keywords: 'בית דשבורד לוח בקרה home dashboard',
      icon: LayoutDashboard,
      run: () => go(isCoach ? '/coach' : '/'),
    },
    {
      id: 'nav-ai-coach',
      group: 'ניווט',
      label: 'מאמן AI',
      subtitle: 'ניתוח עומס, התאוששות ושאלות לפי הנתונים שלכם',
      keywords: 'מאמן ai בינה מלאכותית שיחה צאט שאלה עומס התאוששות coach assistant',
      icon: Sparkles,
      run: () => go('/ai-coach'),
    },
    {
      id: 'nav-form-lab',
      group: 'ניווט',
      label: 'מעבדת טכניקה',
      subtitle: 'בדיקת תנועה במצלמה והדרכה מונפשת',
      keywords:
        'מעבדת טכניקה מצלמה בדיקת תנועה צילום וידאו form lab camera technique posture video',
      icon: Camera,
      run: () => go('/form-lab'),
    },
    {
      id: 'nav-exercises',
      group: 'ניווט',
      label: 'ספריית תרגילים',
      subtitle: 'מדריכי ביצוע, שרירים ושיאים אישיים',
      keywords:
        'ספריית תרגילים ספרייה תרגילים מדריכי ביצוע שרירים שיאים exercises library guide muscles',
      icon: BookOpen,
      run: () => go('/exercises'),
    },
    {
      id: 'nav-progress',
      group: 'ניווט',
      label: 'התקדמות וסטטיסטיקות',
      subtitle: 'גרפים, שיאים, היסטוריה וכוח',
      keywords: 'התקדמות סטטיסטיקות גרפים היסטוריה שיאים progress stats history pr',
      icon: TrendingUp,
      run: () => go('/progress'),
    },
    {
      id: 'nav-templates',
      group: 'ניווט',
      label: 'תבניות אימון',
      subtitle: 'ניהול ויצירת תבניות לשימוש חוזר',
      keywords: 'תבניות תרגילים templates',
      icon: ClipboardList,
      run: () => go('/templates'),
    },
    {
      id: 'nav-program',
      group: 'ניווט',
      label: 'תוכנית 12 שבועות',
      subtitle: 'תוכנית מובנית ומעקב שבועי',
      keywords: 'תוכנית שבועות program plan',
      icon: CalendarDays,
      run: () => go('/program'),
    },
    {
      id: 'nav-cardio',
      group: 'ניווט',
      label: 'אירובי וספורט',
      subtitle: 'ריצה, רכיבה ומאמן ריצה',
      keywords: 'אירובי ריצה רכיבה שחייה ספורט מאמן ריצה cardio running cycling',
      icon: Activity,
      run: () => go('/cardio'),
    },
    {
      id: 'nav-coach',
      group: 'ניווט',
      label: isCoach ? 'מתאמנים' : 'המאמן שלי',
      subtitle: isCoach ? 'רשימת המתאמנים והמעקב' : 'חיבור למאמן, תוכניות והודעות',
      keywords: 'מאמן מתאמנים coach clients',
      icon: isCoach ? Users : UserCog,
      run: () => go(isCoach ? '/coach/clients' : '/my-coach'),
    },
    ...coachNavItems,
    {
      id: 'nav-community',
      group: 'ניווט',
      label: 'קהילה',
      subtitle: 'עדכונים ושיתוף עם מתאמנים',
      keywords: 'קהילה פיד community feed',
      icon: Users,
      run: () => go('/community'),
    },
    {
      id: 'nav-accessibility',
      group: 'ניווט',
      label: 'הצהרת נגישות',
      subtitle: 'מידע על נגישות ויצירת קשר',
      keywords: 'הצהרת נגישות תקן 5568 accessibility statement',
      icon: FileText,
      run: () => go('/accessibility'),
    },
    {
      id: 'nav-settings',
      group: 'ניווט',
      label: 'הגדרות',
      subtitle: 'פרופיל, העדפות אימון, עיצוב והתקנה',
      keywords: 'הגדרות פרופיל ייצוא settings preferences',
      icon: Settings,
      run: () => go('/settings'),
    },
  ];

  return [...quick, ...templateItems, ...navItems];
}
