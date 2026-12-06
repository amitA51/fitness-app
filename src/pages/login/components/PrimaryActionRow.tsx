/**
 * The row that holds a login screen's primary action.
 *
 * While the cookie banner is up (fixed to the bottom of the screen), a form
 * taller than the room above it would put this row under the banner. The row
 * then sticks just above the banner, so the action stays visible and tappable
 * while the form scrolls behind it. Without a banner it is a plain row.
 */

import type { ReactNode } from 'react';
import { useConsentBannerHeight } from '../../../components/consent/CookieConsentBanner';
import { cn } from '../../../utils/styles';

export function PrimaryActionRow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const bannerHeight = useConsentBannerHeight();
  return (
    <div
      className={cn(
        'px-5 pb-8',
        bannerHeight > 0 && 'lg:!static lg:!bg-transparent lg:!pt-0',
        className
      )}
      data-primary-action-row=""
      style={
        bannerHeight > 0
          ? {
              position: 'sticky',
              bottom: bannerHeight,
              zIndex: 1,
              paddingTop: 12,
              background: 'var(--fs-surface)',
            }
          : undefined
      }
    >
      {children}
    </div>
  );
}
