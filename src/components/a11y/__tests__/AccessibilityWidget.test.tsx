import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessibilityWidget } from '../AccessibilityWidget';

vi.mock('../../../platform/useDismissible', () => ({
  useDismissible: () => 'dismiss-key',
}));

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
});

describe('AccessibilityWidget', () => {
  it('renders floating trigger with dedicated contrast-ring class and toggles panel', () => {
    render(<AccessibilityWidget showFloatingTrigger />);

    const fab = screen.getByRole('button', { name: 'העדפות נגישות (Alt+A)' });
    expect(fab).toHaveAttribute('id', 'a11y-widget-trigger');
    expect(fab).toHaveClass('a11y-fab');
    expect(fab).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(fab);
    expect(fab).toHaveAttribute('aria-expanded', 'true');
  });
});
