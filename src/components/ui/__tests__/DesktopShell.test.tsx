import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { CommandPalette } from '../CommandPalette';
import { DesktopSidebar } from '../DesktopSidebar';

vi.mock('../../../contexts/CoachContext', () => ({
  useCoach: () => ({ isCoach: false, loading: false }),
}));

vi.mock('../../../hooks/useIsAppAdmin', () => ({
  useIsAppAdmin: () => ({ isAdmin: false, loading: false }),
}));

vi.mock('../../../hooks/useUnreadMessages', () => ({
  useUnreadMessages: () => 0,
}));

vi.mock('../../../services/coach/messageService', () => ({
  getCoachLinkState: vi.fn().mockResolvedValue({ coachIds: [] }),
}));

vi.mock('../../../services/templateDb', () => ({
  getWorkoutTemplates: vi.fn().mockResolvedValue([
    {
      id: 'tpl-push',
      name: 'אימון דחיפה עליון',
      exercises: [{ id: 'e1', name: 'לחיצת חזה', sets: 4, reps: '8-10', restTime: 90 }],
      createdAt: '2026-01-01T00:00:00Z',
    },
  ]),
}));

describe('DesktopSidebar', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders full trainee navigation links, start workout CTA, and quick search trigger', () => {
    const onOpenPalette = vi.fn();
    render(
      <MemoryRouter initialEntries={['/progress']}>
        <SettingsProvider>
          <DesktopSidebar onOpenCommandPalette={onOpenPalette} />
        </SettingsProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: 'התחלת אימון' })).toHaveAttribute('href', '/workout');
    expect(screen.getByRole('link', { name: 'התקדמות וסטטיסטיקות' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('link', { name: 'תבניות אימון' })).toHaveAttribute(
      'href',
      '/templates'
    );
    expect(screen.getByRole('link', { name: 'תוכנית 12 שבועות' })).toHaveAttribute(
      'href',
      '/program'
    );
    expect(screen.getByRole('link', { name: 'אירובי וספורט' })).toHaveAttribute('href', '/cardio');

    fireEvent.click(screen.getByRole('button', { name: /חיפוש מהיר/ }));
    expect(onOpenPalette).toHaveBeenCalledTimes(1);
  });

  it('collapses and persists collapsed state in localStorage', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <SettingsProvider>
          <DesktopSidebar onOpenCommandPalette={vi.fn()} />
        </SettingsProvider>
      </MemoryRouter>
    );

    const collapseBtn = screen.getByRole('button', { name: 'צמצום תפריט הצד' });
    fireEvent.click(collapseBtn);
    expect(localStorage.getItem('sparkos_sidebar_collapsed')).toBe('true');
    expect(screen.getByRole('button', { name: 'הרחבת תפריט הצד' })).toBeInTheDocument();
  });
});

describe('CommandPalette', () => {
  it('opens on Ctrl+K and filters actions and templates', async () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <MemoryRouter>
        <SettingsProvider>
          <CommandPalette isOpen={false} onOpen={onOpen} onClose={onClose} />
        </SettingsProvider>
      </MemoryRouter>
    );

    fireEvent.keyDown(window, { key: 'k', code: 'KeyK', ctrlKey: true });
    expect(onOpen).toHaveBeenCalledTimes(1);

    rerender(
      <MemoryRouter>
        <SettingsProvider>
          <CommandPalette isOpen={true} onOpen={onOpen} onClose={onClose} />
        </SettingsProvider>
      </MemoryRouter>
    );

    const input = screen.getByRole('combobox', { name: /חיפוש/ });
    expect(await screen.findByText('אימון דחיפה עליון')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'דחיפה' } });
    expect(screen.getByText('אימון דחיפה עליון')).toBeInTheDocument();
    expect(screen.queryByText('תוכנית 12 שבועות')).not.toBeInTheDocument();
  });
});
