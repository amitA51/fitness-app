import { useCallback, useMemo, useSyncExternalStore } from 'react';

interface CategoryObserverStore {
  subscribe: (onStoreChange: () => void) => () => void;
  getSnapshot: () => string;
  getServerSnapshot: () => string;
  select: (title: string) => void;
}

function createCategoryObserverStore(titles: readonly string[]): CategoryObserverStore {
  const initialTitle = titles[0] ?? '';
  let current = initialTitle;
  const listeners = new Set<() => void>();

  const emit = (next: string) => {
    if (next === current) return;
    current = next;
    for (const listener of listeners) listener();
  };

  const subscribe = (onStoreChange: () => void) => {
    listeners.add(onStoreChange);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined' && typeof document !== 'undefined') {
      const elements: Array<{ title: string; el: HTMLElement }> = [];
      for (const title of titles) {
        const el = document.getElementById(`settings-group-${encodeURIComponent(title)}`);
        if (el) elements.push({ title, el });
      }
      if (elements.length > 0) {
        observer = new IntersectionObserver(
          (entries) => {
            const visible = entries
              .filter((e) => e.isIntersecting)
              .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
            const first = visible[0];
            if (!first) return;
            const match = elements.find((item) => item.el === first.target);
            if (match) emit(match.title);
          },
          { rootMargin: '-12% 0px -68% 0px', threshold: 0 }
        );
        for (const { el } of elements) observer.observe(el);
      }
    }

    return () => {
      listeners.delete(onStoreChange);
      observer?.disconnect();
    };
  };

  return {
    subscribe,
    getSnapshot: () => current,
    getServerSnapshot: () => initialTitle,
    select: emit,
  };
}

/**
 * Tracks which top-level SettingsGroup is closest to the top of the viewport on
 * desktop via IntersectionObserver + useSyncExternalStore.
 */
export function useActiveSettingsCategory(titles: readonly string[]) {
  const store = useMemo(() => createCategoryObserverStore(titles), [titles]);
  const activeCategory = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const selectCategory = useCallback((title: string) => store.select(title), [store]);

  return { activeCategory, selectCategory };
}
