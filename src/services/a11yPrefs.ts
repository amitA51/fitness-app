// ============================================================================
// SPARKOS FITNESS — IS 5568 Regulation 35 Accessibility Preferences Store
//
// User-preference comfort store backed by localStorage (`sparkos_a11y_prefs_v1`)
// and consumed by React via `useSyncExternalStore`. Every visual adjustment is
// expressed strictly as CSS classes on `document.documentElement` driven by the
// single-source `CLASS_RULES` table (never mutates content DOM or ARIA).
// ============================================================================

import { useSyncExternalStore } from 'react';

export type ContrastMode = 'off' | 'high' | 'invert' | 'mono';
export type TextSizePercent = 100 | 115 | 130 | 150;
export type LineSpacingMode = 'normal' | '1.6' | '2.0';

export interface A11yPrefs {
  version: 1;
  links: boolean;
  headings: boolean;
  contrast: ContrastMode;
  textSize: TextSizePercent;
  lineSpacing: LineSpacingMode;
  readableFont: boolean;
  reduceMotion: boolean;
}

export const A11Y_VERSION = 1 as const;
export const A11Y_STORAGE_KEY = 'sparkos_a11y_prefs_v1';
export const A11Y_WIDGET_OPEN_EVENT = 'sparkos:open-a11y-widget';

export const CONTRAST_MODES: readonly ContrastMode[] = ['off', 'high', 'invert', 'mono'];
export const TEXT_SIZE_STEPS: readonly TextSizePercent[] = [100, 115, 130, 150];
export const LINE_SPACING_MODES: readonly LineSpacingMode[] = ['normal', '1.6', '2.0'];

export const DEFAULT_A11Y_PREFS: Readonly<A11yPrefs> = Object.freeze({
  version: A11Y_VERSION,
  links: false,
  headings: false,
  contrast: 'off',
  textSize: 100,
  lineSpacing: 'normal',
  readableFont: false,
  reduceMotion: false,
});

/**
 * Single source of truth for HTML root classes applied by both runtime updates
 * and the synchronous FOUC bootstrap script. `high-contrast` and `reduce-motion`
 * stay synced with existing SettingsContext / useReducedMotion CSS contracts.
 */
export const CLASS_RULES: ReadonlyArray<
  readonly [className: string, predicate: (prefs: A11yPrefs) => boolean, jsExpr: string]
> = [
  ['a11y-links', (p) => p.links, '!!p.links'],
  ['a11y-headings', (p) => p.headings, '!!p.headings'],
  ['a11y-contrast-high', (p) => p.contrast === 'high', "p.contrast==='high'"],
  ['high-contrast', (p) => p.contrast === 'high', "p.contrast==='high'"],
  ['a11y-contrast-invert', (p) => p.contrast === 'invert', "p.contrast==='invert'"],
  ['a11y-contrast-mono', (p) => p.contrast === 'mono', "p.contrast==='mono'"],
  ['a11y-text-115', (p) => p.textSize === 115, 'p.textSize===115'],
  ['a11y-text-130', (p) => p.textSize === 130, 'p.textSize===130'],
  ['a11y-text-150', (p) => p.textSize === 150, 'p.textSize===150'],
  ['a11y-lines-16', (p) => p.lineSpacing === '1.6', "p.lineSpacing==='1.6'"],
  ['a11y-lines-20', (p) => p.lineSpacing === '2.0', "p.lineSpacing==='2.0'"],
  ['a11y-readable-font', (p) => p.readableFont, '!!p.readableFont'],
  ['a11y-reduce-motion', (p) => p.reduceMotion, '!!p.reduceMotion'],
  ['reduce-motion', (p) => p.reduceMotion, '!!p.reduceMotion'],
];

const A11Y_BOOTSTRAP_TOGGLES = CLASS_RULES.map(
  ([cls, , js]) => `c.toggle(${JSON.stringify(cls)},${js})`
).join(';');

/**
 * Synchronous bootstrap snippet generated directly from `CLASS_RULES` so
 * pre-hydration FOUC protection and runtime toggling can never drift.
 */
export const A11Y_BOOTSTRAP_SCRIPT: string = `(function(){try{var raw=localStorage.getItem(${JSON.stringify(A11Y_STORAGE_KEY)});if(!raw)return;var p=JSON.parse(raw);if(!p||p.version!==${A11Y_VERSION})return;var c=document.documentElement.classList;${A11Y_BOOTSTRAP_TOGGLES}}catch(e){}})()`;

export function nextContrastMode(current: ContrastMode): ContrastMode {
  const idx = CONTRAST_MODES.indexOf(current);
  return CONTRAST_MODES[(idx + 1) % CONTRAST_MODES.length] ?? 'off';
}

export function nextTextSizePercent(current: TextSizePercent): TextSizePercent {
  const idx = TEXT_SIZE_STEPS.indexOf(current);
  return TEXT_SIZE_STEPS[(idx + 1) % TEXT_SIZE_STEPS.length] ?? 100;
}

export function nextLineSpacingMode(current: LineSpacingMode): LineSpacingMode {
  const idx = LINE_SPACING_MODES.indexOf(current);
  return LINE_SPACING_MODES[(idx + 1) % LINE_SPACING_MODES.length] ?? 'normal';
}

export function isAnyA11yPrefActive(prefs: A11yPrefs): boolean {
  return (
    prefs.links ||
    prefs.headings ||
    prefs.contrast !== 'off' ||
    prefs.textSize !== 100 ||
    prefs.lineSpacing !== 'normal' ||
    prefs.readableFont ||
    prefs.reduceMotion
  );
}

export function openA11yWidget(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(A11Y_WIDGET_OPEN_EVENT));
}

function isContrastMode(value: unknown): value is ContrastMode {
  return typeof value === 'string' && CONTRAST_MODES.includes(value as ContrastMode);
}

function isTextSizePercent(value: unknown): value is TextSizePercent {
  return typeof value === 'number' && TEXT_SIZE_STEPS.includes(value as TextSizePercent);
}

function isLineSpacingMode(value: unknown): value is LineSpacingMode {
  return typeof value === 'string' && LINE_SPACING_MODES.includes(value as LineSpacingMode);
}

function sanitizePrefs(rawObj: unknown): A11yPrefs | null {
  if (!rawObj || typeof rawObj !== 'object') return null;
  const candidate = rawObj as Record<string, unknown>;
  if (candidate.version !== A11Y_VERSION) return null;

  return Object.freeze({
    version: A11Y_VERSION,
    links: Boolean(candidate.links),
    headings: Boolean(candidate.headings),
    contrast: isContrastMode(candidate.contrast) ? candidate.contrast : 'off',
    textSize: isTextSizePercent(candidate.textSize) ? candidate.textSize : 100,
    lineSpacing: isLineSpacingMode(candidate.lineSpacing) ? candidate.lineSpacing : 'normal',
    readableFont: Boolean(candidate.readableFont),
    reduceMotion: Boolean(candidate.reduceMotion),
  });
}

function parseRawPrefs(raw: string | null): A11yPrefs {
  if (!raw) return DEFAULT_A11Y_PREFS;
  try {
    const parsed: unknown = JSON.parse(raw);
    return sanitizePrefs(parsed) ?? DEFAULT_A11Y_PREFS;
  } catch {
    return DEFAULT_A11Y_PREFS;
  }
}

const STORAGE_UNAVAILABLE = Symbol('storage-unavailable');
type RawStorageState = string | null | typeof STORAGE_UNAVAILABLE;

function safeReadRaw(): RawStorageState {
  if (typeof window === 'undefined') return STORAGE_UNAVAILABLE;
  try {
    return window.localStorage.getItem(A11Y_STORAGE_KEY);
  } catch {
    return STORAGE_UNAVAILABLE;
  }
}

function safeWriteRaw(serialized: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(A11Y_STORAGE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

function safeRemoveRaw(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.removeItem(A11Y_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

const listeners = new Set<() => void>();
let cachedPrefs: A11yPrefs | undefined;
let cachedRaw: RawStorageState | undefined;

function notify(next: A11yPrefs): void {
  cachedPrefs = next;
  for (const listener of listeners) {
    listener();
  }
}

function handleStorageEvent(event: StorageEvent): void {
  if (event.key !== null && event.key !== A11Y_STORAGE_KEY) return;
  const raw = safeReadRaw();
  if (raw === cachedRaw) return;
  cachedRaw = raw;
  const next = typeof raw === 'string' ? parseRawPrefs(raw) : DEFAULT_A11Y_PREFS;
  applyA11yPrefsToDocument(next);
  notify(next);
}

/**
 * Returns the current accessibility preferences snapshot (referentially stable
 * between reads when storage has not changed, as required by `useSyncExternalStore`).
 */
export function getA11yPrefs(): A11yPrefs {
  const raw = safeReadRaw();
  if (cachedPrefs !== undefined && raw === cachedRaw) {
    return cachedPrefs;
  }
  cachedRaw = raw;
  cachedPrefs = typeof raw === 'string' ? parseRawPrefs(raw) : DEFAULT_A11Y_PREFS;
  return cachedPrefs;
}

/**
 * Applies the given (or current) accessibility preferences onto
 * `document.documentElement.classList` using `CLASS_RULES`.
 */
export function applyA11yPrefsToDocument(prefs?: A11yPrefs): void {
  if (typeof document === 'undefined') return;
  const resolved = prefs ?? getA11yPrefs();
  const classList = document.documentElement.classList;
  for (const [className, predicate] of CLASS_RULES) {
    classList.toggle(className, predicate(resolved));
  }
}

/**
 * Merges a partial preference update, persists it to `localStorage`, updates
 * HTML root classes immediately, and notifies all store subscribers.
 */
export function setA11yPrefs(patch: Partial<Omit<A11yPrefs, 'version'>>): void {
  const current = getA11yPrefs();
  const next: A11yPrefs = Object.freeze({
    version: A11Y_VERSION,
    links: patch.links !== undefined ? Boolean(patch.links) : current.links,
    headings: patch.headings !== undefined ? Boolean(patch.headings) : current.headings,
    contrast:
      patch.contrast !== undefined && isContrastMode(patch.contrast)
        ? patch.contrast
        : current.contrast,
    textSize:
      patch.textSize !== undefined && isTextSizePercent(patch.textSize)
        ? patch.textSize
        : current.textSize,
    lineSpacing:
      patch.lineSpacing !== undefined && isLineSpacingMode(patch.lineSpacing)
        ? patch.lineSpacing
        : current.lineSpacing,
    readableFont:
      patch.readableFont !== undefined ? Boolean(patch.readableFont) : current.readableFont,
    reduceMotion:
      patch.reduceMotion !== undefined ? Boolean(patch.reduceMotion) : current.reduceMotion,
  });

  const serialized = JSON.stringify(next);
  const wrote = safeWriteRaw(serialized);
  cachedRaw = wrote ? serialized : safeReadRaw();
  applyA11yPrefsToDocument(next);
  notify(next);
}

/**
 * Clears all persisted accessibility preferences, removes all `a11y-*` and
 * synced classes from `document.documentElement`, and notifies subscribers.
 */
export function resetA11yPrefs(): void {
  const removed = safeRemoveRaw();
  cachedRaw = removed ? null : safeReadRaw();
  applyA11yPrefsToDocument(DEFAULT_A11Y_PREFS);
  notify(DEFAULT_A11Y_PREFS);
}

/**
 * Subscribes a listener to preference updates (including cross-tab `storage`
 * events). Returns an unsubscribe cleanup callback.
 */
export function subscribeA11yPrefs(listener: () => void): () => void {
  const wasEmpty = listeners.size === 0;
  listeners.add(listener);
  if (wasEmpty && typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorageEvent);
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorageEvent);
    }
  };
}

function getServerSnapshot(): A11yPrefs {
  return DEFAULT_A11Y_PREFS;
}

/** React hook backed by `useSyncExternalStore` for live accessibility preferences. */
export function useA11yPrefs(): A11yPrefs {
  return useSyncExternalStore(subscribeA11yPrefs, getA11yPrefs, getServerSnapshot);
}
