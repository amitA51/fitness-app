// ============================================================================
// iOS: no zoom when a field is focused
// ============================================================================
// iOS zooms the page in whenever a field whose text is under 16px gets focus,
// and leaves it zoomed after the keyboard closes. Many fields in the app are
// deliberately compact (14-15px), so instead of resizing every one of them,
// iOS gets `maximum-scale=1`, which turns that zoom off. Safari keeps pinch
// zoom regardless (it ignores the limit for pinching), and inside the iOS app
// the screen is an app screen, not a page to zoom. Other platforms never
// auto-zoom, so their viewport (and Android's pinch zoom) is left alone.
// ============================================================================

import { getPlatform } from '../utils/platform';

export function isIosDevice(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): boolean {
  if (/iPad|iPhone|iPod/.test(nav.userAgent)) return true;
  // iPadOS reports a Mac user agent; a Mac has no touch points.
  return /Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1;
}

/** The viewport content with `maximum-scale=1` added (unchanged if already set). */
export function withNoFocusZoom(content: string): string {
  if (/maximum-scale\s*=/.test(content)) return content;
  return content.trim() ? `${content.trim()}, maximum-scale=1` : 'maximum-scale=1';
}

export function preventIosFocusZoom(): void {
  if (typeof document === 'undefined') return;
  if (getPlatform() !== 'ios' && !isIosDevice(navigator)) return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (meta) meta.content = withNoFocusZoom(meta.content);
}
