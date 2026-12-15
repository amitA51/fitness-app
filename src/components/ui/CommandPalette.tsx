import { memo, useEffect, useRef } from 'react';
import { CommandPaletteDialog } from './CommandPaletteDialog';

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
        const openDialog = document.querySelector('[role="dialog"], dialog[open]');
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

  // Instant open/close — unmounting resets search & selection cleanly with zero delay.
  if (!isOpen) return null;

  return <CommandPaletteDialog onClose={onClose} onOpenShortcuts={onOpenShortcuts} />;
});

export default CommandPalette;
