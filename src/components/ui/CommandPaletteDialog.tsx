import { Search, X } from 'lucide-react';
import type React from 'react';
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
import { useCoachWorkspaceEnabled } from '../../services/coach/coachWorkspacePrefs';
import { getWorkoutTemplates } from '../../services/templateDb';
import type { WorkoutTemplate } from '../../types';
import { CommandPaletteResults } from './CommandPaletteResults';
import { type CommandItem, buildCommandPaletteItems } from './commandPaletteItems';
import { useTraineeChatTarget } from './useTraineeChatTarget';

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

export interface CommandPaletteDialogProps {
  onClose: () => void;
  onOpenShortcuts?: () => void;
}

function scrollOptionIntoView(optionId: string): void {
  const el = document.getElementById(optionId);
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ block: 'nearest' });
  }
}

export const CommandPaletteDialog = memo(function CommandPaletteDialog({
  onClose,
  onOpenShortcuts,
}: CommandPaletteDialogProps) {
  const navigate = useNavigate();
  const { isCoach } = useCoach();
  const coachWorkspaceEnabled = useCoachWorkspaceEnabled();
  const traineeChatTarget = useTraineeChatTarget(!isCoach);
  const settingsCtx = useOptionalSettings();
  const darkMode = settingsCtx?.settings.darkMode ?? false;
  const { canNativePrompt, isInstalled, isNativeShell, install } = usePWAInstall();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  // Focus trap + Escape + scroll lock (zero animation — Raycast/Linear instant UX).
  useFocusTrap(dialogRef, {
    isOpen: true,
    onClose,
    closeOnEscape: true,
    closeOnClickOutside: false,
    lockScroll: true,
    autoFocus: false,
    restoreFocus: true,
  });

  const dismissKey = useDismissible(true, onClose);

  // Isolate `#root` from screen readers while the portaled palette is mounted.
  useEffect(() => {
    if (typeof document === 'undefined') return;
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
  }, []);

  // Synchronous focus on mount so rapid Ctrl+K -> typing never drops the first keystroke.
  useLayoutEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Load templates when palette mounts.
  useEffect(() => {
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
  }, []);

  const go = useCallback(
    (path: string) => {
      onClose();
      navigate(path);
    },
    [navigate, onClose]
  );

  const handleToggleTheme = useMemo(
    () => (settingsCtx ? () => settingsCtx.updateSettings({ darkMode: !darkMode }) : undefined),
    [settingsCtx, darkMode]
  );

  const handleInstallPwa = useCallback(() => {
    void install();
  }, [install]);

  const canInstallPwa = !isNativeShell && !isInstalled && canNativePrompt;

  const hasActiveCoach = Boolean(traineeChatTarget);

  const allItems = useMemo<CommandItem[]>(
    () =>
      buildCommandPaletteItems({
        go,
        onClose,
        ...(onOpenShortcuts ? { onOpenShortcuts } : {}),
        isCoach,
        coachWorkspaceEnabled,
        hasActiveCoach,
        darkMode,
        ...(handleToggleTheme ? { onToggleTheme: handleToggleTheme } : {}),
        canInstallPwa,
        onInstallPwa: handleInstallPwa,
        templates,
      }),
    [
      canInstallPwa,
      coachWorkspaceEnabled,
      darkMode,
      go,
      handleInstallPwa,
      handleToggleTheme,
      hasActiveCoach,
      isCoach,
      onClose,
      onOpenShortcuts,
      templates,
    ]
  );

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
    if (!query.trim()) return '';
    if (filtered.length === 0) return 'לא נמצאו תוצאות';
    if (filtered.length === 1) return 'נמצאה תוצאה אחת';
    return `נמצאו ${filtered.length} תוצאות`;
  }, [filtered.length, query]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) {
        const nextIndex = (safeIndex + 1) % filtered.length;
        setSelectedIndex(nextIndex);
        const nextItem = filtered[nextIndex];
        if (nextItem) scrollOptionIntoView(`cmd-opt-${nextItem.id}`);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        const nextIndex = (safeIndex - 1 + filtered.length) % filtered.length;
        setSelectedIndex(nextIndex);
        const nextItem = filtered[nextIndex];
        if (nextItem) scrollOptionIntoView(`cmd-opt-${nextItem.id}`);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[safeIndex];
      if (target) target.run();
    }
  };

  const hasResults = grouped.length > 0;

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
      <dialog
        ref={dialogRef}
        open
        aria-modal="true"
        aria-label="חיפוש מהיר ופעולות"
        className="relative z-10 m-0 p-0 max-w-none w-[min(92vw,580px)] flex flex-col overflow-hidden"
        style={{
          background: 'var(--fs-surface)',
          color: 'var(--fs-ink)',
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
            aria-expanded={hasResults}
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

        <CommandPaletteResults
          listboxId={listboxId}
          query={query}
          grouped={grouped}
          safeIndex={safeIndex}
          onSelectIndex={setSelectedIndex}
        />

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
      </dialog>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(palette, document.body);
  }
  return palette;
});
