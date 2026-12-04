import {
  Activity,
  CalendarDays,
  ClipboardList,
  Download,
  Dumbbell,
  FileDown,
  Keyboard,
  LayoutDashboard,
  type LucideIcon,
  Moon,
  Play,
  Search,
  Settings,
  Sun,
  TrendingUp,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCoach } from '../../contexts/CoachContext';
import { useOptionalSettings } from '../../contexts/SettingsContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { getWorkoutTemplates } from '../../services/workoutDb';
import type { WorkoutTemplate } from '../../types';
import { ModalOverlay } from './ModalOverlay';

interface CommandItem {
  id: string;
  group: 'פעולות מהירות' | 'תבניות אימון' | 'ניווט';
  label: string;
  subtitle?: string;
  keywords: string;
  icon: LucideIcon;
  run: () => void;
}

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
  onOpenShortcuts?: () => void;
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
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const { isCoach } = useCoach();
  const settingsCtx = useOptionalSettings();
  const darkMode = settingsCtx?.settings.darkMode ?? false;
  const { canNativePrompt, isInstalled, isNativeShell, install } = usePWAInstall();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        // Don't hijack if another unrelated modal dialog is currently open
        const openDialog = document.querySelector('[role="dialog"]');
        if (openDialog && !isOpen) return;
        e.preventDefault();
        if (isOpen) {
          onClose();
        } else {
          onOpen();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, onOpen]);

  // Load templates when palette opens
  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setSelectedIndex(0);
      return;
    }
    let active = true;
    getWorkoutTemplates()
      .then((list) => {
        if (active) setTemplates(list);
      })
      .catch(() => {
        /* non-blocking */
      });
    requestAnimationFrame(() => inputRef.current?.focus());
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
              subtitle: darkMode ? 'Fresh Steel' : 'Obsidian Dark',
              keywords: 'מצב כהה בהיר ערכת נושא theme dark light mode',
              icon: darkMode ? Sun : Moon,
              run: () => {
                settingsCtx.updateSettings({ darkMode: !darkMode });
                onClose();
              },
            },
          ]
        : []),
      ...(onOpenShortcuts
        ? [
            {
              id: 'open-shortcuts',
              group: 'פעולות מהירות' as const,
              label: 'קיצורי מקלדת',
              subtitle: 'צפייה בכל הקיצורים לעבודה מהירה במחשב (?)',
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
        subtitle: 'אימוני ריצה ומעקב אירובי',
        keywords: 'אירובי ריצה ספורט cardio running',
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

  const grouped = useMemo(() => {
    const map = new Map<CommandItem['group'], { item: CommandItem; flatIndex: number }[]>();
    filtered.forEach((item, flatIndex) => {
      const bucket = map.get(item.group) ?? [];
      bucket.push({ item, flatIndex });
      map.set(item.group, bucket);
    });
    return Array.from(map.entries());
  }, [filtered]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) setSelectedIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0)
        setSelectedIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[safeIndex];
      if (target) target.run();
    }
  };

  return (
    <ModalOverlay
      isOpen={isOpen}
      onClose={onClose}
      variant="modal"
      ariaLabel="חיפוש מהיר ופעולות"
      backdropOpacity={60}
      blur="sm"
    >
      <div
        className="w-[min(92vw,580px)] flex flex-col overflow-hidden"
        style={{
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-xl)',
          boxShadow: 'var(--shadow-elevated)',
          maxHeight: '72vh',
        }}
      >
        {/* Search bar */}
        <div
          className="flex items-center gap-3 px-4 py-3.5 shrink-0"
          style={{ borderBottom: '1px solid var(--color-separator)' }}
        >
          <Search size={18} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={
              filtered[safeIndex] ? `cmd-opt-${filtered[safeIndex].id}` : undefined
            }
            aria-label="חיפוש מסכים, תבניות ופעולות"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="חיפוש מסכים, תבניות אימון ופעולות…"
            className="flex-1 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 focus-visible:outline-none"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              color: 'var(--fs-ink)',
              boxShadow: 'none',
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="ניקוי חיפוש"
              className="inline-flex items-center justify-center rounded-lg hover:bg-[var(--fs-overlay-hover)]"
              style={{
                width: 32,
                height: 32,
                color: 'var(--fs-muted)',
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Results */}
        <div
          id={listboxId}
          role="listbox"
          tabIndex={-1}
          aria-label="תוצאות חיפוש מהיר"
          className="overflow-y-auto p-2 flex flex-col gap-3"
          style={{ maxHeight: '54vh' }}
        >
          {grouped.length === 0 ? (
            <div
              className="py-10 text-center"
              style={{ color: 'var(--fs-muted)', fontSize: 14, fontFamily: 'var(--font-body)' }}
            >
              לא נמצאו תוצאות עבור &ldquo;{query}&rdquo;
            </div>
          ) : (
            grouped.map(([groupName, entries]) => (
              <div key={groupName} className="flex flex-col gap-1">
                <div
                  className="px-3 pt-1 pb-0.5"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 10,
                    fontWeight: 700,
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
                      onMouseEnter={() => setSelectedIndex(flatIndex)}
                      onClick={item.run}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-start transition-colors"
                      style={{
                        background: isSelected
                          ? 'color-mix(in srgb, var(--fs-accent) 14%, transparent)'
                          : 'transparent',
                        border: isSelected
                          ? '1px solid color-mix(in srgb, var(--fs-accent) 30%, transparent)'
                          : '1px solid transparent',
                        color: 'var(--fs-ink)',
                        cursor: 'pointer',
                        minHeight: 44,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="shrink-0 flex items-center justify-center rounded-lg"
                        style={{
                          width: 34,
                          height: 34,
                          background: isSelected ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                          color: isSelected ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
                        }}
                      >
                        <Icon size={16} strokeWidth={2} />
                      </span>
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span
                          className="truncate"
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 14,
                            fontWeight: 600,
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
                              color: 'var(--fs-muted)',
                            }}
                          >
                            {item.subtitle}
                          </span>
                        )}
                      </span>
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
            color: 'var(--fs-muted)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <span>↑↓ ניווט · Enter פתיחה</span>
          <span dir="ltr" style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
            Esc סגירה
          </span>
        </div>
      </div>
    </ModalOverlay>
  );
});

export default CommandPalette;
