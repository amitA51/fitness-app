// PageHeader — the canonical top-of-page header for standard screens.
//
// Sticky glass header, optional eyebrow, display title, optional back + action.
// Fresh Steel / Obsidian tokens only; Hebrew aria-labels on icon controls.
//
// `size="large"` adds the iOS large-title behaviour: the title scales down
// smoothly via compositor-only `transform: scale()` + `translateY()` and the
// eyebrow fades out as `#main-content` scrolls the first 72px — zero per-pixel
// fontSize/padding/height layout writes and zero React re-renders per pixel.

import { type MotionValue, m, useScroll, useTransform } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { type CSSProperties, type ReactNode, memo, useEffect, useState } from 'react';
import { useScrollContainer } from '../../contexts/ScrollContainerContext';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useBackHandler } from '../../platform/useDismissible';
import { cn } from '../../utils/styles';

interface PageHeaderProps {
  /** Page title (Hebrew). Rendered as the h1. */
  title: string;
  /** Kicker/eyebrow line ABOVE the title (date, count, calorie progress, subtitle).
   *  A ReactNode so callers can bidi-isolate numeric spans and inline badges. */
  eyebrow?: ReactNode;
  /** Trailing end-aligned action slot (e.g. a settings icon or cleanup button). */
  action?: ReactNode;
  /** When provided, renders a start-aligned ghost back chevron that calls this. */
  onBack?: () => void;
  /** aria-label for the back button (default "חזרה"). */
  backLabel?: string;
  /** Stick to the top of the scroll container (default true). */
  sticky?: boolean;
  /** Divider treatment (default hairline separator). */
  divider?: 'accent' | 'none';
  /** Landmark aria-label (defaults to the title). */
  ariaLabel?: string;
  /**
   * `default` — fixed 28px title (existing behaviour).
   * `large`   — iOS large title that collapses via GPU transforms on scroll.
   */
  size?: 'default' | 'large';
}

const eyebrowStyle: CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: '0.8125rem',
  fontWeight: 500,
  /* ink-muted, not muted: the date line sat at #a3a3a3-on-black's dimmer
     cousin and read as barely-there chrome. One weight step up keeps it
     quiet but present on both themes. */
  color: 'var(--fs-ink-muted)',
  margin: 0,
  lineHeight: 1.35,
  letterSpacing: 'normal',
};

/** Scroll distance over which the large title fully compresses. */
const COLLAPSE_RANGE = 72;

interface CollapseValues {
  titleScale: MotionValue<number>;
  titleY: MotionValue<number>;
  eyebrowOpacity: MotionValue<number>;
  eyebrowY: MotionValue<number>;
}

/**
 * Compositor-only MotionValues (`scale`, `y`, `opacity`) bound to AppShell's
 * `#main-content` scroll container via `ScrollContainerContext`. Reduced motion
 * disables scroll-driven transforms cleanly.
 */
function useCollapse(enabled: boolean, reduced: boolean): CollapseValues | null {
  const { mainRef } = useScrollContainer();
  const { scrollY } = useScroll(mainRef ? { container: mainRef } : undefined);
  const titleScale = useTransform(scrollY, [0, COLLAPSE_RANGE], [1, 0.72]);
  const titleY = useTransform(scrollY, [0, COLLAPSE_RANGE], [0, -6]);
  const eyebrowOpacity = useTransform(scrollY, [0, COLLAPSE_RANGE * 0.6], [1, 0]);
  const eyebrowY = useTransform(scrollY, [0, COLLAPSE_RANGE * 0.6], [0, -6]);

  if (!enabled || reduced) return null;
  return { titleScale, titleY, eyebrowOpacity, eyebrowY };
}

/**
 * Tracks whether `#main-content` has scrolled past a tiny threshold (8px).
 * Flips React state only on boundary crossings — zero per-pixel re-renders — so
 * the sticky glass header gains a crisp edge separator only while content slides
 * underneath (Apple materials §12), across every browser.
 */
function useEdgeScrolled(sticky: boolean): boolean {
  const { mainRef } = useScrollContainer();
  const { scrollY } = useScroll(mainRef ? { container: mainRef } : undefined);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!sticky) return;
    const sync = (y: number) => {
      const next = y > 8;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    sync(scrollY.get());
    const unsubscribe = scrollY.on('change', sync);
    return () => {
      unsubscribe();
    };
  }, [sticky, scrollY]);

  return scrolled;
}

const PageHeader = memo<PageHeaderProps>(
  ({
    title,
    eyebrow,
    action,
    onBack,
    backLabel = 'חזרה',
    sticky = true,
    divider = 'accent',
    ariaLabel,
    size = 'default',
  }) => {
    const reduced = useReducedMotion();
    const isLarge = size === 'large';
    const collapse = useCollapse(isLarge, reduced);
    const edgeScrolled = useEdgeScrolled(sticky);
    // The Android back button does what this header's back chevron does.
    useBackHandler(onBack);

    const titleStyle: CSSProperties = {
      fontFamily: 'var(--font-display)',
      fontWeight: 600,
      fontSize: isLarge ? (reduced ? '1.375rem' : '2rem') : '1.75rem',
      lineHeight: 1.14,
      // Optical sizing lets variable display faces adjust stroke contrast to
      // the rendered size instead of scaling a single design.
      fontOpticalSizing: 'auto',
      letterSpacing: '-0.015em',
      color: 'var(--fs-ink)',
      textWrap: 'balance',
      margin: eyebrow ? '3px 0 0' : 0,
    };

    const shellStyle: CSSProperties = {
      position: sticky ? 'sticky' : undefined,
      top: sticky ? 0 : undefined,
      zIndex: sticky ? 20 : undefined,
      // Sticky translucent blur/background is owned by `.glass-bar` so high-contrast
      // mode and `prefers-reduced-transparency` can solidify it cleanly.
      background: sticky ? undefined : 'var(--fs-bg)',
      borderBottom:
        sticky && divider === 'accent'
          ? edgeScrolled
            ? '1px solid var(--color-border)'
            : '1px solid transparent'
          : undefined,
      transition: sticky && !reduced ? 'border-color 180ms ease-out' : undefined,
      paddingTop:
        isLarge && reduced
          ? 'max(10px, var(--safe-block-start))'
          : 'max(18px, var(--safe-block-start))',
      // Logical padding needs the direction-aware inset (tokens.css §13):
      // in RTL the inline start edge is physically on the right.
      paddingInlineStart: 'max(var(--content-padding), var(--safe-inline-start))',
      paddingInlineEnd: 'max(var(--content-padding), var(--safe-inline-end))',
      paddingBottom: isLarge && reduced ? 10 : 14,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    };

    const headerClassName = cn(
      sticky && 'glass-bar',
      divider === 'accent' && sticky && 'page-header-edge'
    );

    const backButton = onBack ? (
      <button
        type="button"
        onClick={onBack}
        aria-label={backLabel}
        className="inline-flex items-center justify-center shrink-0 transition-[background-color,border-color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-active)] active:scale-[0.94] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fs-bg)]"
        style={{
          width: 44,
          height: 44,
          borderRadius: 9999,
          color: 'var(--fs-ink)',
          background: 'var(--fs-surface-2)',
          border: '1px solid var(--color-border)',
          cursor: 'pointer',
        }}
      >
        {/* RTL: "back" points toward the inline-start (right). */}
        <ChevronRight
          size={20}
          strokeWidth={2.2}
          aria-hidden="true"
          className="translate-x-[0.5px] ltr:rotate-180 ltr:-translate-x-[0.5px]"
        />
      </button>
    ) : null;

    if (collapse) {
      return (
        <header
          aria-label={ariaLabel ?? title}
          data-edge={divider === 'accent' && sticky ? 'true' : undefined}
          data-scrolled={edgeScrolled ? 'true' : undefined}
          className={headerClassName || undefined}
          style={shellStyle}
        >
          <div className="page-header-inner">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                minWidth: 0,
                flex: '1 1 auto',
              }}
            >
              {backButton}
              <div style={{ minWidth: 0, flex: '1 1 auto', textAlign: 'start' }}>
                {eyebrow != null && (
                  <m.div
                    style={{
                      ...eyebrowStyle,
                      opacity: collapse.eyebrowOpacity,
                      y: collapse.eyebrowY,
                      willChange: 'transform, opacity',
                    }}
                  >
                    {eyebrow}
                  </m.div>
                )}
                <m.h1
                  style={{
                    ...titleStyle,
                    scale: collapse.titleScale,
                    y: eyebrow != null ? collapse.titleY : 0,
                    transformOrigin: 'var(--progress-fill-origin-inline-start)',
                    willChange: 'transform',
                  }}
                >
                  {title}
                </m.h1>
              </div>
            </div>
            {action != null && <div className="shrink-0 flex items-center gap-2">{action}</div>}
          </div>
        </header>
      );
    }

    return (
      <header
        aria-label={ariaLabel ?? title}
        data-edge={divider === 'accent' && sticky ? 'true' : undefined}
        data-scrolled={edgeScrolled ? 'true' : undefined}
        className={headerClassName || undefined}
        style={shellStyle}
      >
        <div className="page-header-inner">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              minWidth: 0,
              flex: '1 1 auto',
            }}
          >
            {backButton}
            <div style={{ minWidth: 0, flex: '1 1 auto', textAlign: 'start' }}>
              {eyebrow != null && <div style={eyebrowStyle}>{eyebrow}</div>}
              <h1 style={titleStyle}>{title}</h1>
            </div>
          </div>
          {action != null && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </div>
      </header>
    );
  }
);

PageHeader.displayName = 'PageHeader';

export default PageHeader;
