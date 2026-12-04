// ============================================================================
// pwaInstall — global Desktop + Mobile PWA installation state & prompt manager
// ============================================================================
// Captures the browser's `beforeinstallprompt` event as early as main.tsx boot
// so Chrome/Edge Desktop (and Android) one-click install is never missed, and
// detects standalone / Window Controls Overlay mode accurately.

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export type InstallPlatformHint =
  | 'chromium-desktop'
  | 'chromium-mobile'
  | 'safari-mac'
  | 'safari-ios'
  | 'other';

export interface PWAInstallSnapshot {
  /** True when the browser has handed us a native one-click install prompt. */
  canNativePrompt: boolean;
  /** True when already running as an installed desktop/mobile PWA window. */
  isInstalled: boolean;
  /** True when running on a desktop-class pointer/OS (for tailored copy). */
  isDesktop: boolean;
  /** Platform hint for fallback manual-install guidance. */
  platformHint: InstallPlatformHint;
}

type Listener = () => void;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let initialized = false;
const listeners = new Set<Listener>();

function detectInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia('(display-mode: standalone)').matches) return true;
    if (window.matchMedia('(display-mode: window-controls-overlay)').matches) return true;
  }
  return false;
}

export function detectPlatformHint(ua?: string): {
  isDesktop: boolean;
  platformHint: InstallPlatformHint;
} {
  const agent = ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isIOS = /iPhone|iPad|iPod/i.test(agent);
  const isAndroid = /Android/i.test(agent);
  const isMobile = isIOS || isAndroid || /Mobile/i.test(agent);
  const isChromium = /Chrome|Chromium|Edg|Brave|OPR/i.test(agent) && !/CriOS/i.test(agent);
  const isSafari = /Safari/i.test(agent) && !/Chrome|Chromium|Edg|Android/i.test(agent);

  if (isIOS) return { isDesktop: false, platformHint: 'safari-ios' };
  if (isSafari && !isMobile) return { isDesktop: true, platformHint: 'safari-mac' };
  if (isChromium && isMobile) return { isDesktop: false, platformHint: 'chromium-mobile' };
  if (isChromium && !isMobile) return { isDesktop: true, platformHint: 'chromium-desktop' };
  return { isDesktop: !isMobile, platformHint: 'other' };
}

function buildSnapshot(): PWAInstallSnapshot {
  const { isDesktop, platformHint } = detectPlatformHint();
  return {
    canNativePrompt: deferredPrompt !== null && !installed,
    isInstalled: installed,
    isDesktop,
    platformHint,
  };
}

let cachedSnapshot: PWAInstallSnapshot = buildSnapshot();

function emit(): void {
  cachedSnapshot = buildSnapshot();
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Attach window listeners once on startup (safe to call repeatedly; no-op in SSR).
 */
export function initPWAInstallListener(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installed = detectInstalled();
  cachedSnapshot = buildSnapshot();

  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    emit();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    emit();
  });

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        deferredPrompt = null;
        installed = true;
        emit();
      }
    };
    mq.addEventListener?.('change', onModeChange);
  }
}

export function subscribePWAInstall(listener: Listener): () => void {
  initPWAInstallListener();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPWAInstallSnapshot(): PWAInstallSnapshot {
  if (!initialized && typeof window !== 'undefined') {
    initPWAInstallListener();
  }
  return cachedSnapshot;
}

export async function promptPWAInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  emit();

  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      installed = true;
      emit();
    }
    return outcome;
  } catch {
    return 'unavailable';
  }
}

/** Test-only helper to reset singleton state cleanly between cases. */
export function __resetPWAInstallForTests(): void {
  deferredPrompt = null;
  installed = false;
  initialized = false;
  listeners.clear();
  cachedSnapshot = buildSnapshot();
}
