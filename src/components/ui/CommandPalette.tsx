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
  Search,
  Settings,
  Sparkles,
  Sun,
  TrendingUp,
  UserCog,
  UserPlus,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Z_INDEX } from '../../constants/zIndex';
import { useCoach } from '../../contexts/CoachContext';
import { useOptionalSettings } from '../../contexts/SettingsContext';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useDismissible } from '../../platform/useDismissible';
import { getWorkoutTemplates } from '../../services/templateDb';
import type { WorkoutTemplate } from '../../types';

const OPEN_A11Y_WIDGET_EVENT = 'sparkos:open-a11y-widget';

const KBD_STYLE = {
  fontFamily: 'var(--font-mono)',
  fontSize: 12,
  fontWeight: 600,
  lineHeight: 1,
  padding: '3px 6px',
  borderRadius: 6,
  background: 'var(--fs-surface)',
  border: '1px solid var(--color-border-strong)',
  boxShadow: '0 1px 0 var(--color-border)',
  color: 'var(--fs-ink)',
} as const;

interface CommandItem {
  id: string;
  group: 'פעולות מהירות' | 'תבניות אימון' | 'ניווט';
  label: string;
  subtitle?: string;
  shortcut?: string;
  keywords: string;
  icon: LucideIcon;
  run: () => void;
}

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
  onOpenShortcuts?: () => void;
  /** Set false when the parent shell (`AppShell`) already owns the global `Ctrl+K` listener. */
  listenToShortcut?: boolean;
}

/**
 * Keyboard-first desktop command palette (Ctrl+K / Cmd+K).
 * Lets users jump to any screen, start any saved workout template directly,
 * toggle theme, or trigger Desktop PWA installation without leaving the keyboard.
 */
export const CommandPalette = memo(function CommandPalette({
  isOpen,
  onClose,
  onOpen,
  onOpenShortcuts,
  listenToShortcut = true,
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const { isCoach } = useCoach();
  const settingsCtx = useOptionalSettings();
  const darkMode = settingsCtx?.settings.darkMode ?? false;
  const { canNativePrompt, isInstalled, isNativeShell, install } = usePWAInstall();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const keyboardNavRef = useRef(false);
  const listboxId = useId();

  if (prevOpen !== isOpen) {
    setPrevOpen(isOpen);
    if (!isOpen) {
      setQuery('');
      setSelectedIndex(0);
    }
  }

  // Focus trap + Escape + scroll lock (zero animation — Raycast/Linear instant UX).
  useFocusTrap(dialogRef, {
    isOpen,
    onClose,
    closeOnEscape: true,
    closeOnClickOutside: false,
    lockScroll: true,
    autoFocus: false,
    restoreFocus: true,
  });

  const dismissKey = useDismissible(isOpen, onClose);

  // Isolate `#root` from screen readers while the portaled palette is open.
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const root = document.getElementById('root') as (HTMLElement & { inert?: boolean }) | null;
    if (!root) return;
    const wasInert = root.inert || root.hasAttribute('inert');
    if (!wasInert) {
      root.inert = true;
      root.setAttribute('inert', '');
    }
    return () => {
      if (!wasInert) {
        root.inert = false;
        root.removeAttribute('inert');
      }
    };
  }, [isOpen]);

  // Synchronous focus on open so rapid Ctrl+K -> typing never drops the first keystroke.
  useLayoutEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  // Global Ctrl+K / Cmd+K shortcut — physical KeyK check works on Hebrew keyboards too.
  const shortcutRef = useRef({ isOpen, onClose, onOpen });
  shortcutRef.current = { isOpen, onClose, onOpen };

  useEffect(() => {
    if (!listenToShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        (e.code === 'KeyK' || e.key.toLowerCase() === 'k')
      ) {
        const { isOpen: openNow, onClose: closeNow, onOpen: openPaletteNow } = shortcutRef.current;
        // Don't hijack if another unrelated modal dialog is currently open
        const openDialog = document.querySelector('[role="dialog"]');
        if (openDialog && !openNow) return;
        e.preventDefault();
        if (openNow) {
          closeNow();
        } else {
          openPaletteNow();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [listenToShortcut]);

  // Load templates when palette opens
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    getWorkoutTemplates()
      .then((list) => {
        if (active) setTemplates(list);
      })
      .catch(() => {
        /* non-blocking */
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const go = useCallback(
    (path: string) => {
      onClose();
      navigate(path);
    },
    [navigate, onClose]
  );

  const allItems = useMemo<CommandItem[]>(() => {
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
      ...(settingsCtx
        ? [
            {
              id: 'toggle-theme',
              group: 'פעולות מהירות' as const,
              label: darkMode ? 'מעבר למצב בהיר' : 'מעבר למצב כהה',
              subtitle: darkMode ? 'בהיר · Fresh Steel' : 'כהה · Obsidian',
              keywords: 'מצב כהה בהיר ערכת נושא theme dark light mode',
              icon: darkMode ? Sun : Moon,
              run: () => {
                settingsCtx.updateSettings({ darkMode: !darkMode });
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

    if (!isNativeShell && !isInstalled && canNativePrompt) {
      quick.push({
        id: 'install-pwa',
        group: 'פעולות מהירות',
        label: 'התקנת האפליקציה למחשב (PWA)',
        subtitle: 'פתיחה בחלון עצמאי משולחן העבודה',
        keywords: 'התקנה מחשב pwa install desktop app',
        icon: Download,
        run: () => {
          onClose();
          void install();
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
  }, [
    canNativePrompt,
    go,
    install,
    isCoach,
    isInstalled,
    isNativeShell,
    onClose,
    onOpenShortcuts,
    darkMode,
    settingsCtx,
    templates,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    const tokens = q.split(/\s+/);
    return allItems.filter((item) => {
      const hay = `${item.label} ${item.subtitle ?? ''} ${item.keywords}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [allItems, query]);

  const safeIndex = filtered.length > 0 ? Math.min(selectedIndex, filtered.length - 1) : 0;
  const activeOptionId = filtered[safeIndex] ? `cmd-opt-${filtered[safeIndex].id}` : undefined;

  // Keep keyboard-selected row visible without jittering pointer hover.
  useEffect(() => {
    if (!isOpen || !keyboardNavRef.current || !activeOptionId) return;
    keyboardNavRef.current = false;
    const el = document.getElementById(activeOptionId);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeOptionId, isOpen]);

  const grouped = useMemo(() => {
    const map = new Map<CommandItem['group'], { item: CommandItem; flatIndex: number }[]>();
    filtered.forEach((item, flatIndex) => {
      const bucket = map.get(item.group) ?? [];
      bucket.push({ item, flatIndex });
      map.set(item.group, bucket);
    });
    return Array.from(map.entries());
  }, [filtered]);

  const liveResultSummary = useMemo(() => {
    if (!isOpen || !query.trim()) return '';
    if (filtered.length === 0) return 'לא נמצאו תוצאות';
    if (filtered.length === 1) return 'נמצאה תוצאה אחת';
    return `נמצאו ${filtered.length} תוצאות`;
  }, [filtered.length, isOpen, query]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) {
        keyboardNavRef.current = true;
        setSelectedIndex((prev) => (prev + 1) % filtered.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        keyboardNavRef.current = true;
        setSelectedIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[safeIndex];
      if (target) target.run();
    }
  };

  // Instant open/close — zero enter/exit animation for keyboard-initiated command palette.
  if (!isOpen) return null;

  const palette = (
    <div
      className="fixed inset-0 flex items-start justify-center p-4 pt-[min(14vh,120px)] scrim-blur"
      style={{
        zIndex: Z_INDEX.modal,
        backgroundColor: 'color-mix(in srgb, var(--fs-rubber) 60%, transparent)',
      }}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="סגירת חיפוש מהיר"
        onClick={onClose}
        className="absolute inset-0 w-full h-full border-0 p-0 bg-transparent cursor-default"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="חיפוש מהיר ופעולות"
        className="relative z-10 w-[min(92vw,580px)] flex flex-col overflow-hidden"
        style={{
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border-strong)',
          borderRadius: 'var(--radius-xl)',
          boxShadow: 'var(--elevation-3), inset 0 0.5px 0 var(--fs-surface-shine-strong)',
          maxHeight: '72dvh',
        }}
      >
        {/* Search bar */}
        <div
          className="flex items-center gap-3 px-4 py-3 shrink-0"
          style={{ borderBottom: '1px solid var(--color-separator)' }}
        >
          <Search
            size={18}
            className="shrink-0"
            style={{ color: 'var(--fs-accent-text)' }}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-label="חיפוש מסכים, תבניות ופעולות"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="חיפוש מסכים, תבניות אימון ופעולות…"
            className="flex-1 bg-transparent border-0 focus-ring rounded-lg px-1 min-h-[44px]"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              color: 'var(--fs-ink)',
              boxShadow: 'none',
            }}
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="ניקוי חיפוש"
              className="inline-flex items-center justify-center rounded-lg hover:bg-[var(--fs-overlay-hover)] focus-ring"
              style={{
                minWidth: 44,
                minHeight: 44,
                color: 'var(--fs-muted)',
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          ) : (
            <kbd dir="ltr" style={KBD_STYLE}>
              Esc
            </kbd>
          )}
        </div>

        {/* Screen-reader live count announcement for filtered results */}
        <output className="sr-only" aria-live="polite" aria-atomic="true">
          {liveResultSummary}
        </output>

        {/* Results */}
        <div
          id={listboxId}
          role="listbox"
          tabIndex={-1}
          aria-label="תוצאות חיפוש מהיר"
          className="overflow-y-auto custom-scrollbar p-2 flex flex-col gap-3"
          style={{ maxHeight: '54dvh' }}
        >
          {grouped.length === 0 ? (
            <div
              className="py-10 text-center"
              style={{ color: 'var(--fs-muted)', fontSize: 14, fontFamily: 'var(--font-body)' }}
            >
              לא נמצאו תוצאות עבור ״<bdi>{query}</bdi>״
            </div>
          ) : (
            grouped.map(([groupName, entries]) => (
              <div key={groupName} className="flex flex-col gap-0.5">
                <div
                  className="px-3 pt-1.5 pb-1 text-xs font-bold"
                  style={{
                    fontFamily: 'var(--font-body)',
                    color: 'var(--fs-muted)',
                  }}
                >
                  {groupName}
                </div>
                {entries.map(({ item, flatIndex }) => {
                  const Icon = item.icon;
                  const isSelected = flatIndex === safeIndex;
                  return (
                    <button
                      key={item.id}
                      id={`cmd-opt-${item.id}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => {
                        keyboardNavRef.current = false;
                        setSelectedIndex(flatIndex);
                      }}
                      onClick={item.run}
                      className="relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-start"
                      style={{
                        background: isSelected
                          ? 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))'
                          : 'transparent',
                        border: isSelected
                          ? '1px solid color-mix(in srgb, var(--fs-accent) 38%, var(--color-border))'
                          : '1px solid transparent',
                        color: 'var(--fs-ink)',
                        cursor: 'pointer',
                        minHeight: 48,
                      }}
                    >
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            insetInlineStart: 2,
                            top: 10,
                            bottom: 10,
                            width: 3,
                            borderRadius: 999,
                            background: 'var(--fs-accent)',
                          }}
                        />
                      )}
                      <span
                        aria-hidden="true"
                        className="shrink-0 flex items-center justify-center rounded-lg"
                        style={{
                          width: 34,
                          height: 34,
                          background: isSelected ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                          border: isSelected
                            ? '1px solid transparent'
                            : '1px solid var(--color-border)',
                          color: isSelected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                        }}
                      >
                        <Icon size={16} strokeWidth={2} />
                      </span>
                      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span
                          className="truncate"
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 14,
                            fontWeight: 600,
                            lineHeight: 1.25,
                            color: 'var(--fs-heading)',
                          }}
                        >
                          {item.label}
                        </span>
                        {item.subtitle && (
                          <span
                            className="truncate"
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 12,
                              lineHeight: 1.3,
                              color: 'var(--fs-muted)',
                            }}
                          >
                            {item.subtitle}
                          </span>
                        )}
                      </span>
                      {item.shortcut ? (
                        <kbd dir="ltr" className="shrink-0" style={KBD_STYLE}>
                          {item.shortcut}
                        </kbd>
                      ) : isSelected ? (
                        <kbd dir="ltr" className="shrink-0" style={KBD_STYLE}>
                          ↵
                        </kbd>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Keyboard hints footer */}
        <div
          className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs shrink-0"
          style={{
            borderTop: '1px solid var(--color-separator)',
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-ink-muted)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <span className="inline-flex items-center gap-2">
            <kbd dir="ltr" style={KBD_STYLE}>
              ↑↓
            </kbd>
            <span>ניווט</span>
            <span aria-hidden="true">·</span>
            <kbd dir="ltr" style={KBD_STYLE}>
              Enter
            </kbd>
            <span>פתיחה</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <kbd dir="ltr" style={KBD_STYLE}>
              Esc
            </kbd>
            <span>סגירה</span>
          </span>
        </div>
        <span hidden data-dismiss-key={dismissKey} />
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(palette, document.body);
  }
  return palette;
});

export default CommandPalette;
