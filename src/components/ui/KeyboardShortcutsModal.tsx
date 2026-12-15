import { Keyboard, X } from 'lucide-react';
import { memo, useEffect, useRef } from 'react';
import { ModalOverlay } from './ModalOverlay';

interface ShortcutEntry {
  keys: readonly string[];
  label: string;
}

interface ShortcutGroup {
  title: string;
  items: readonly ShortcutEntry[];
}

const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    title: 'ניווט וחיפוש כללי',
    items: [
      { keys: ['Ctrl', 'K'], label: 'פתיחת חיפוש מהיר ופקודות (Cmd+K ב-Mac)' },
      { keys: ['Alt', 'A'], label: 'הגדרות נגישות' },
      { keys: ['?'], label: 'הצגת או סגירת חלון קיצורי המקלדת' },
      { keys: ['Esc'], label: 'סגירת חלון, תפריט או שכבה פתוחה' },
    ],
  },
  {
    title: 'סטודיו אימון פעיל (מחשב)',
    items: [
      { keys: ['Ctrl', 'Enter'], label: 'סיום הסט הפעיל ומעבר לסט הבא' },
      { keys: ['Enter'], label: 'בטבלת הסטים: מעבר משקל ← חזרות ← סיום סט' },
      { keys: ['Alt', '← / →'], label: 'מעבר לתרגיל הקודם או הבא באימון' },
      { keys: ['Alt', 'N'], label: 'הוספת תרגיל חדש לאימון הפעיל' },
    ],
  },
  {
    title: 'טיימר מנוחה והזנת מספרים',
    items: [
      { keys: ['Space'], label: 'השהיה או המשך של טיימר המנוחה / אימון אירובי חי' },
      { keys: ['+', '/ -'], label: 'הוספה או הפחתה של 15 שניות בטיימר המנוחה' },
      { keys: ['Tab'], label: 'דילוג מהיר בין שדות משקל, חזרות ו-RPE' },
    ],
  },
];

export interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
  /** Set false when the parent shell (`AppShell`) already owns the global `?` listener. */
  listenToShortcut?: boolean;
}

function isEditableElement(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return el.isContentEditable;
}

/**
 * Global desktop keyboard shortcuts reference modal (triggered by `?`).
 */
export const KeyboardShortcutsModal = memo(function KeyboardShortcutsModal({
  isOpen,
  onClose,
  onOpen,
  listenToShortcut = true,
}: KeyboardShortcutsModalProps) {
  const latestRef = useRef({ isOpen, onClose, onOpen });
  latestRef.current = { isOpen, onClose, onOpen };

  useEffect(() => {
    if (!listenToShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableElement(e.target)) return;
      if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) {
        const { isOpen: openNow, onClose: closeNow, onOpen: openModalNow } = latestRef.current;
        const openDialog = document.querySelector('[role="dialog"]');
        if (openDialog && !openNow) return;
        e.preventDefault();
        if (openNow) {
          closeNow();
        } else {
          openModalNow();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [listenToShortcut]);

  return (
    <ModalOverlay
      isOpen={isOpen}
      onClose={onClose}
      desktopMode="dialog"
      desktopSize="md"
      ariaLabel="קיצורי מקלדת"
    >
      <div
        dir="rtl"
        className="w-full flex flex-col overflow-hidden"
        style={{
          background: 'var(--fs-surface)',
          borderRadius: 'var(--radius-2xl)',
          border: '1px solid var(--color-border)',
          maxHeight: '80dvh',
        }}
      >
        <div
          className="flex items-center justify-between px-5 py-4"
          style={{ borderBottom: '1px solid var(--color-separator)' }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="size-9 rounded-xl flex items-center justify-center"
              style={{
                background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
                color: 'var(--fs-accent-text)',
              }}
              aria-hidden="true"
            >
              <Keyboard size={18} />
            </span>
            <div>
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 18,
                  fontWeight: 700,
                  color: 'var(--fs-heading)',
                  margin: 0,
                }}
              >
                קיצורי מקלדת
              </h2>
              <p style={{ fontSize: 12, color: 'var(--fs-muted)', margin: 0 }}>
                עבודה מהירה במחשב בלי להוריד ידיים מהמקלדת
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="סגירת קיצורי מקלדת"
            className="size-11 rounded-xl flex items-center justify-center transition-colors hover:bg-[var(--fs-surface-2)] focus-ring"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--fs-muted)',
              cursor: 'pointer',
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2">
              <h3
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fs-muted)',
                  margin: 0,
                }}
              >
                {group.title}
              </h3>
              <ul
                className="rounded-2xl overflow-hidden list-none p-0 m-0"
                style={{
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                }}
              >
                {group.items.map((item, idx) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-4 px-3.5 py-2.5"
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--color-separator)' : 'none',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 13.5,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {item.label}
                    </span>
                    <span
                      dir="ltr"
                      className="inline-flex items-center gap-1 shrink-0"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          className="px-2 py-0.5 rounded-md text-xs font-semibold"
                          style={{
                            background: 'var(--fs-surface)',
                            border: '1px solid var(--color-border-strong)',
                            color: 'var(--fs-heading)',
                            boxShadow: '0 1px 0 var(--color-border)',
                          }}
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </ModalOverlay>
  );
});
