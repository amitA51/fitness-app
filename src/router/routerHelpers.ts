import type { PageLoaderVariant } from '../AppPageLoader';

// Opt into React Router v7 behavior now to silence future-flag warnings.
export const ROUTER_FUTURE = {
  v7_startTransition: true,
  v7_relativeSplatPath: true,
} as const;

const DETAIL_PREFIXES = ['/detail', '/workout/', '/coach/clients/', '/u/'] as const;
const LIST_PREFIXES = [
  '/progress',
  '/program',
  '/templates',
  '/community',
  '/coach/clients',
  '/coach/messages',
  '/coach/programs',
  '/coach/groups',
  '/coach/invites',
  '/my-coach',
] as const;

export function pageLoaderVariant(pathname: string): PageLoaderVariant {
  if (DETAIL_PREFIXES.some((p) => pathname.startsWith(p))) return 'detail';
  if (LIST_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return 'list';
  return 'default';
}

const ROUTE_SLIDE_PX = 24;

export function routeSlideOffset(isBack: boolean): number {
  const rtl = typeof document !== 'undefined' && document.dir === 'rtl';
  // Forward in LTR enters from the right (+x); RTL mirrors it (−x). Back inverts.
  const forwardSign = rtl ? -1 : 1;
  const sign = isBack ? -forwardSign : forwardSign;
  return sign * ROUTE_SLIDE_PX;
}
