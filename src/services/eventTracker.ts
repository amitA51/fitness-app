import { safeJsonParse } from '../utils/safeJson';

const STORAGE_KEY = 'sparkos_analytics';

interface AnalyticsEvent {
  name: string;
  ts: number;
  props?: Record<string, string | number>;
}

interface AnalyticsStore {
  events: AnalyticsEvent[];
  sessionStart: number;
  pageViews: Record<string, number>;
}

function createDefaultStore(): AnalyticsStore {
  return { events: [], sessionStart: Date.now(), pageViews: {} };
}

function getStore(): AnalyticsStore {
  if (typeof localStorage === 'undefined') return createDefaultStore();
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return createDefaultStore();
  }
  if (!raw) return createDefaultStore();

  const parsed = safeJsonParse<Partial<AnalyticsStore>>(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createDefaultStore();
  }

  return {
    events: Array.isArray(parsed.events) ? parsed.events : [],
    sessionStart:
      typeof parsed.sessionStart === 'number' && Number.isFinite(parsed.sessionStart)
        ? parsed.sessionStart
        : Date.now(),
    pageViews:
      parsed.pageViews && typeof parsed.pageViews === 'object' && !Array.isArray(parsed.pageViews)
        ? { ...parsed.pageViews }
        : {},
  };
}

function save(store: AnalyticsStore): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const trimmed = { ...store, events: store.events.slice(-500) };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Quota exceeded or private browsing — telemetry must never crash the app.
  }
}

export function trackEvent(name: string, props?: Record<string, string | number>): void {
  const store = getStore();
  store.events.push({ name, ts: Date.now(), props });
  save(store);
}

export function trackPageView(page: string): void {
  const store = getStore();
  store.pageViews[page] = (store.pageViews[page] || 0) + 1;
  save(store);
}

export function getAnalyticsSummary(): {
  totalEvents: number;
  pageViews: Record<string, number>;
  recentEvents: AnalyticsEvent[];
} {
  const store = getStore();
  return {
    totalEvents: store.events.length,
    pageViews: store.pageViews,
    recentEvents: store.events.slice(-20),
  };
}
