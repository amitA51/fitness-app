import { memo } from 'react';
import type { CommandItem } from './commandPaletteItems';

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

export interface CommandPaletteResultsProps {
  listboxId: string;
  query: string;
  grouped: readonly [CommandItem['group'], readonly { item: CommandItem; flatIndex: number }[]][];
  safeIndex: number;
  onSelectIndex: (index: number) => void;
}

export const CommandPaletteResults = memo(function CommandPaletteResults({
  listboxId,
  query,
  grouped,
  safeIndex,
  onSelectIndex,
}: CommandPaletteResultsProps) {
  const hasResults = grouped.length > 0;

  return (
    <div
      id={listboxId}
      role={hasResults ? 'listbox' : undefined}
      tabIndex={-1}
      aria-label="תוצאות חיפוש מהיר"
      className="overflow-y-auto custom-scrollbar p-2 flex flex-col gap-3"
      style={{ maxHeight: '54dvh' }}
    >
      {!hasResults ? (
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
                  onMouseEnter={() => onSelectIndex(flatIndex)}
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
  );
});
