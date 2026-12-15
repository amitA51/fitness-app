// HistoryVirtualizedList — virtualized month-grouped workout history list.

import { useVirtualizer } from '@tanstack/react-virtual';
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { WorkoutSession } from '../../../types';
import { HistoryMonthHeader } from './HistoryMonthHeader';
import { HistorySessionRow } from './HistorySessionRow';
import {
  ESTIMATED_EXPANDED_HEIGHT,
  ESTIMATED_HEADER_HEIGHT,
  ESTIMATED_ROW_HEIGHT,
  type HistoryListItem,
} from './workoutHistoryHelpers';

interface HistoryVirtualizedListProps {
  items: HistoryListItem[];
  expandedId: string | null;
  onToggle: (id: string) => void;
  onDetails: (session: WorkoutSession) => void;
}

export const HistoryVirtualizedList = memo(function HistoryVirtualizedList({
  items,
  expandedId,
  onToggle,
  onDetails,
}: HistoryVirtualizedListProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  const getScrollElement = useCallback((): HTMLElement | null => {
    let el: HTMLElement | null = parentRef.current?.parentElement ?? null;
    while (el) {
      const style = window.getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY)) return el;
      el = el.parentElement;
    }
    return null;
  }, []);

  useLayoutEffect(() => {
    const measure = () => {
      const parent = parentRef.current;
      const scrollEl = getScrollElement();
      if (!parent || !scrollEl) return;
      const offset =
        parent.getBoundingClientRect().top -
        scrollEl.getBoundingClientRect().top +
        scrollEl.scrollTop;
      setScrollMargin((previous) => (previous === offset ? previous : offset));
    };
    measure();
    window.addEventListener('resize', measure);

    const scrollEl = getScrollElement();
    let sizeObserver: ResizeObserver | undefined;
    let childObserver: MutationObserver | undefined;

    if (scrollEl && typeof ResizeObserver !== 'undefined') {
      sizeObserver = new ResizeObserver(measure);
      const observeSiblings = () => {
        sizeObserver?.disconnect();
        sizeObserver?.observe(scrollEl);
        for (const child of Array.from(scrollEl.children)) sizeObserver?.observe(child);
      };
      observeSiblings();

      if (typeof MutationObserver !== 'undefined') {
        childObserver = new MutationObserver(observeSiblings);
        childObserver.observe(scrollEl, { childList: true });
      }
    }

    return () => {
      window.removeEventListener('resize', measure);
      sizeObserver?.disconnect();
      childObserver?.disconnect();
    };
  }, [getScrollElement]);

  const getItemKey = useCallback((index: number) => items[index]?.key ?? index, [items]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement,
    getItemKey,
    estimateSize: (i) => {
      const item = items[i];
      if (item?.kind === 'header') return ESTIMATED_HEADER_HEIGHT;
      if (item?.kind === 'session' && item.session.id === expandedId) {
        return ESTIMATED_EXPANDED_HEIGHT;
      }
      return ESTIMATED_ROW_HEIGHT;
    },
    overscan: 6,
    gap: 10,
    scrollMargin,
  });

  return (
    <div ref={parentRef}>
      <div className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const item = items[virtualRow.index];
          if (!item) return null;
          return (
            <div
              key={item.key}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              className="absolute start-0 top-0 w-full"
              style={{ transform: `translateY(${virtualRow.start - scrollMargin}px)` }}
            >
              {item.kind === 'header' ? (
                <HistoryMonthHeader label={item.label} count={item.count} />
              ) : (
                <HistorySessionRow
                  session={item.session}
                  isExpanded={expandedId === item.session.id}
                  onToggle={onToggle}
                  onDetails={onDetails}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});
