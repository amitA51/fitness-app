// ============================================================================
// Cookie banner — never over a primary action (T-155)
// ============================================================================
// The banner is fixed to the bottom of the screen, where every form keeps its
// submit button. On a first visit it covered "התחברות" / "יצירת חשבון" until it
// was dismissed (T-147). It now publishes its height while it is up: the login
// page subtracts it from its min-height and a spacer adds the same room at the
// end of the page, so the button sits above the banner or scrolls above it.
// jsdom has no layout, so the real overlap is measured in the browser walk;
// this pins the contract both sides depend on.
// ============================================================================

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PrimaryActionRow } from '../../../pages/login/components/PrimaryActionRow';
import { CONSENT_BANNER_HEIGHT_VAR, CookieConsentBanner } from '../CookieConsentBanner';

const BANNER_HEIGHT = 168;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.style.removeProperty(CONSENT_BANNER_HEIGHT_VAR);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    height: BANNER_HEIGHT,
    width: 390,
    top: 0,
    left: 0,
    bottom: BANNER_HEIGHT,
    right: 390,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CookieConsentBanner', () => {
  it('reserves its own height while it is up', () => {
    const { container } = render(<CookieConsentBanner />);

    expect(document.documentElement.style.getPropertyValue(CONSENT_BANNER_HEIGHT_VAR)).toBe(
      `${BANNER_HEIGHT}px`
    );
    const spacer = container.querySelector<HTMLElement>('[data-consent-spacer]');
    expect(spacer?.style.height).toBe(`${BANNER_HEIGHT}px`);
  });

  it('gives the room back the moment a choice is made', () => {
    const { container } = render(<CookieConsentBanner />);

    fireEvent.click(screen.getByRole('button', { name: 'רק הכרחי' }));

    expect(screen.queryByRole('region', { name: 'הסכמה לעוגיות ולמעקב' })).not.toBeInTheDocument();
    expect(container.querySelector('[data-consent-spacer]')).toBeNull();
    expect(document.documentElement.style.getPropertyValue(CONSENT_BANNER_HEIGHT_VAR)).toBe('');
  });

  it('keeps a login form submit row stuck just above the banner, and plain again after', () => {
    render(
      <>
        <PrimaryActionRow>
          <button type="submit">התחברות</button>
        </PrimaryActionRow>
        <CookieConsentBanner />
      </>
    );

    const row = screen.getByRole('button', { name: 'התחברות' }).parentElement as HTMLElement;
    expect(row.style.position).toBe('sticky');
    expect(row.style.bottom).toBe(`${BANNER_HEIGHT}px`);

    fireEvent.click(screen.getByRole('button', { name: 'אישור הכל' }));

    expect(row.style.position).toBe('');
  });

  it('speaks in the plural voice and keeps 44px buttons', () => {
    render(<CookieConsentBanner />);

    const region = screen.getByRole('region', { name: 'הסכמה לעוגיות ולמעקב' });
    expect(region.textContent).toContain('רק אם תסכימו');
    expect(region.textContent).not.toContain('הסכמתך');
    for (const button of screen.getAllByRole('button')) {
      expect(button.style.minHeight).toBe('44px');
    }
  });
});
