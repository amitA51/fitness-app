import { ChevronLeft } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router-dom';
import { prefetchRoute } from '../../utils/routePrefetch';
import { Sheet } from './Sheet';
import { type NavGroup, matchesBottomNavPath } from './bottomNavData';

export interface BottomNavMoreSheetProps {
  isOpen: boolean;
  onClose: () => void;
  groups: readonly NavGroup[];
  pathname: string;
  unread: number;
  onNavigate: (path: string) => void;
}

export const BottomNavMoreSheet = memo(function BottomNavMoreSheet({
  isOpen,
  onClose,
  groups,
  pathname,
  unread,
  onNavigate,
}: BottomNavMoreSheetProps) {
  return (
    <Sheet isOpen={isOpen} onClose={onClose} title="עוד">
      <div className="flex flex-col gap-5 pb-2">
        {groups.map((group) => (
          <section key={group.kicker} aria-label={group.kicker} className="flex flex-col gap-2">
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--fs-muted)',
                paddingInlineStart: 6,
              }}
            >
              {group.kicker}
            </span>
            <ul
              className="flex flex-col m-0 p-0 list-none overflow-hidden"
              style={{
                background: 'color-mix(in srgb, var(--fs-surface-2) 45%, var(--fs-surface))',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-xl)',
              }}
            >
              {group.items.map(({ path, label, icon: Icon, subtitle }, idx) => {
                const isActive = matchesBottomNavPath(pathname, path);
                const isLast = idx === group.items.length - 1;
                // The unread badge rides the dedicated הודעות entry (its
                // deep-link path varies, so key off the label, not a fixed path).
                const showBadge = label === 'הודעות' && unread > 0;
                return (
                  <li
                    key={path}
                    style={{
                      borderBottom: isLast ? 'none' : '1px solid var(--color-separator)',
                    }}
                  >
                    <Link
                      to={path}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={showBadge ? `${label} (${unread} הודעות שלא נקראו)` : label}
                      onTouchStart={() => prefetchRoute(path)}
                      onMouseEnter={() => prefetchRoute(path)}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(path);
                      }}
                      className="relative flex items-center gap-3.5 w-full min-h-[56px] px-3.5 py-2.5 transition-[background-color,transform] duration-150 ease-out active:scale-[0.985] motion-reduce:active:scale-100 hover:bg-[var(--fs-overlay-hover)] focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fs-accent)]"
                      style={{
                        background: isActive
                          ? 'color-mix(in srgb, var(--fs-accent) 12%, transparent)'
                          : 'transparent',
                        color: 'var(--fs-ink)',
                        textDecoration: 'none',
                      }}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            insetInlineStart: 0,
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
                        className="relative inline-flex shrink-0 items-center justify-center"
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 11,
                          background: isActive ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                          border: isActive
                            ? '1px solid transparent'
                            : '1px solid var(--color-border)',
                          color: isActive ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                        }}
                      >
                        <Icon size={19} strokeWidth={isActive ? 2.1 : 1.8} />
                      </span>
                      <span
                        className="flex-1 min-w-0"
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2,
                          textAlign: 'start',
                        }}
                      >
                        <span
                          className="truncate"
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 15,
                            fontWeight: isActive ? 700 : 600,
                            lineHeight: 1.25,
                            color: 'var(--fs-ink)',
                          }}
                        >
                          {label}
                        </span>
                        {subtitle && (
                          <span
                            className="truncate"
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 12.5,
                              color: 'var(--fs-muted)',
                              lineHeight: 1.35,
                            }}
                          >
                            {subtitle}
                          </span>
                        )}
                      </span>
                      {showBadge && (
                        <span
                          dir="ltr"
                          className="kinetic-number shrink-0 min-w-[22px] h-[22px] px-1.5 rounded-full text-xs font-bold leading-[22px] justify-center"
                          aria-hidden="true"
                          style={{
                            background: 'var(--fs-accent)',
                            color: 'var(--color-ink-on-accent)',
                            fontFamily: 'var(--font-mono)',
                          }}
                        >
                          {unread > 9 ? '9+' : unread}
                        </span>
                      )}
                      <ChevronLeft
                        size={16}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="shrink-0 ltr:rotate-180"
                        style={{
                          color: isActive ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                          opacity: isActive ? 1 : 0.7,
                        }}
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
});
