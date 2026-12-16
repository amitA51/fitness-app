import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { setCoachWorkspaceEnabled } from '../../../services/coach/coachWorkspacePrefs';
import { prefetchRoute } from '../../../utils/routePrefetch';
import { CommandPalette } from '../CommandPalette';
import { DesktopSidebar } from '../DesktopSidebar';

let mockIsCoach = false;
vi.mock('../../../contexts/CoachContext', () => ({
  useCoach: () => ({ isCoach: mockIsCoach, loading: false }),
}));

vi.mock('../../../hooks/useIsAppAdmin', () => ({
  useIsAppAdmin: () => ({ isAdmin: false, loading: false }),
}));

vi.mock('../../../hooks/useUnreadMessages', () => ({
  useUnreadMessages: () => 0,
}));

let mockCoachIds: string[] = [];
vi.mock('../../../services/coach/coachLinkState', () => ({
  getCoachLinkState: vi.fn(async () => ({ coachIds: mockCoachIds })),
}));

vi.mock('../../../utils/routePrefetch', () => ({
  prefetchRoute: vi.fn(),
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

function PathEcho() {
  const { pathname } = useLocation();
  return <div data-testid="current-path">{pathname}</div>;
}

describe('DesktopSidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockIsCoach = false;
    mockCoachIds = [];
  });

  it('renders personal-first trainee navigation links without coach clutter when solo', () => {
    const onOpenPalette = vi.fn();
    render(
      <MemoryRouter initialEntries={['/progress']}>
        <SettingsProvider>
          <DesktopSidebar onOpenCommandPalette={onOpenPalette} />
        </SettingsProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: /SparkOS/ })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'התחלת אימון' })).toHaveAttribute('href', '/workout');
    expect(screen.getByRole('link', { name: 'בית' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'תבניות אימון' })).toHaveAttribute(
      'href',
      '/templates'
    );
    expect(screen.getByRole('link', { name: 'מעבדת טכניקה' })).toHaveAttribute('href', '/form-lab');
    expect(screen.getByRole('link', { name: 'ספריית תרגילים' })).toHaveAttribute(
      'href',
      '/exercises'
    );
    expect(screen.getByRole('link', { name: 'התקדמות וסטטיסטיקות' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('link', { name: 'תוכנית 12 שבועות' })).toHaveAttribute(
      'href',
      '/program'
    );
    expect(screen.getByRole('link', { name: 'אירובי וספורט' })).toHaveAttribute('href', '/cardio');
    expect(screen.getByRole('link', { name: 'קהילה' })).toHaveAttribute('href', '/community');
    expect(screen.queryByRole('link', { name: 'המאמן שלי' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'הודעות' })).toBeNull();

    fireEvent.focus(screen.getByRole('link', { name: 'תבניות אימון' }));
    expect(prefetchRoute).toHaveBeenCalledWith('/templates');

    fireEvent.click(screen.getByRole('button', { name: /חיפוש מהיר/ }));
    expect(onOpenPalette).toHaveBeenCalledTimes(1);
  });

  it('includes הודעות and המאמן שלי in sidebar when a trainee has an active coach', async () => {
    mockCoachIds = ['coach-42'];
    render(
      <MemoryRouter initialEntries={['/']}>
        <SettingsProvider>
          <DesktopSidebar onOpenCommandPalette={vi.fn()} />
        </SettingsProvider>
      </MemoryRouter>
    );

    expect(await screen.findByRole('link', { name: 'הודעות' })).toHaveAttribute(
      'href',
      '/my-coach/messages/coach-42'
    );
    expect(screen.getByRole('link', { name: 'המאמן שלי' })).toHaveAttribute('href', '/my-coach');
  });

  it('keeps Personal-First layout for a coach by default, with one subtle מרכז המאמן link', () => {
    mockIsCoach = true;
    render(
      <MemoryRouter initialEntries={['/']}>
        <SettingsProvider>
          <DesktopSidebar onOpenCommandPalette={vi.fn()} />
        </SettingsProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: /SparkOS/ })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'בית' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'תבניות אימון' })).toHaveAttribute(
      'href',
      '/templates'
    );
    expect(screen.getByRole('link', { name: 'מרכז המאמן' })).toHaveAttribute('href', '/coach');
    expect(screen.queryByRole('link', { name: 'מתאמנים' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'הזמנות' })).toBeNull();
  });

  it('renders full coach shell and personal section when Coach Workspace mode is enabled', () => {
    mockIsCoach = true;
    setCoachWorkspaceEnabled(true);
    render(
      <MemoryRouter initialEntries={['/form-lab']}>
        <SettingsProvider>
          <DesktopSidebar onOpenCommandPalette={vi.fn()} />
        </SettingsProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: /SparkOS/ })).toHaveAttribute('href', '/coach');
    expect(screen.getByRole('link', { name: 'מתאמנים' })).toHaveAttribute('href', '/coach/clients');
    expect(screen.getByRole('link', { name: 'מעבדת טכניקה' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('link', { name: 'ספריית תרגילים' })).toHaveAttribute(
      'href',
      '/exercises'
    );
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
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockIsCoach = false;
    mockCoachIds = [];
  });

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

  it('routes nav-home to / and puts מרכז המאמן at the very bottom for a coach in Personal-First mode', async () => {
    mockIsCoach = true;
    const onClose = vi.fn();
    render(
      <MemoryRouter initialEntries={['/progress']}>
        <SettingsProvider>
          <CommandPalette isOpen={true} onOpen={vi.fn()} onClose={onClose} />
          <PathEcho />
        </SettingsProvider>
      </MemoryRouter>
    );

    await screen.findByText('אימון דחיפה עליון');
    const options = screen.getAllByRole('option');
    const lastOption = options[options.length - 1];
    expect(lastOption).toHaveTextContent('מרכז המאמן');
    expect(screen.queryByRole('option', { name: /הזמנות מתאמנים/ })).toBeNull();

    const homeOption = screen.getByRole('option', { name: /^בית/ });
    fireEvent.click(homeOption);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('current-path')).toHaveTextContent('/');
  });

  it('routes nav-home to /coach and exposes coach nav items when Coach Workspace is enabled', async () => {
    mockIsCoach = true;
    setCoachWorkspaceEnabled(true);
    const onClose = vi.fn();
    render(
      <MemoryRouter initialEntries={['/progress']}>
        <SettingsProvider>
          <CommandPalette isOpen={true} onOpen={vi.fn()} onClose={onClose} />
          <PathEcho />
        </SettingsProvider>
      </MemoryRouter>
    );

    await screen.findByText('אימון דחיפה עליון');
    expect(screen.getByRole('option', { name: /הזמנות מתאמנים/ })).toBeInTheDocument();

    const coachHomeOption = screen.getByRole('option', { name: /^מרכז המאמן/ });
    fireEvent.click(coachHomeOption);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('current-path')).toHaveTextContent('/coach');
  });

  it.each([
    { query: 'camera', label: 'מעבדת טכניקה', targetPath: '/form-lab' },
    { query: 'מצלמה', label: 'מעבדת טכניקה', targetPath: '/form-lab' },
    { query: 'טכניקה', label: 'מעבדת טכניקה', targetPath: '/form-lab' },
    { query: 'ספרייה', label: 'ספריית תרגילים', targetPath: '/exercises' },
    { query: 'תרגילים', label: 'ספריית תרגילים', targetPath: '/exercises' },
    { query: 'ריצה', label: 'אירובי וספורט', targetPath: '/cardio' },
    { query: 'אירובי', label: 'אירובי וספורט', targetPath: '/cardio' },
  ])('finds and navigates to $targetPath via "$query"', async ({ query, label, targetPath }) => {
    const onClose = vi.fn();
    render(
      <MemoryRouter initialEntries={['/']}>
        <SettingsProvider>
          <CommandPalette isOpen={true} onOpen={vi.fn()} onClose={onClose} />
          <PathEcho />
        </SettingsProvider>
      </MemoryRouter>
    );

    const input = screen.getByRole('combobox', { name: /חיפוש/ });
    fireEvent.change(input, { target: { value: query } });

    const option = await screen.findByRole('option', { name: new RegExp(label) });
    fireEvent.click(option);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('current-path')).toHaveTextContent(targetPath);
  });

  it('opens and closes synchronously with zero animation delay and navigates via arrow keys', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <MemoryRouter initialEntries={['/']}>
        <SettingsProvider>
          <CommandPalette isOpen={true} onOpen={vi.fn()} onClose={onClose} />
          <PathEcho />
        </SettingsProvider>
      </MemoryRouter>
    );

    const dialog = screen.getByRole('dialog', { name: 'חיפוש מהיר ופעולות' });
    expect(dialog).toBeInTheDocument();

    const input = screen.getByRole('combobox', { name: /חיפוש/ });
    expect(input).toHaveFocus();

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('current-path')).toHaveTextContent('/cardio/log');

    rerender(
      <MemoryRouter initialEntries={['/cardio/log']}>
        <SettingsProvider>
          <CommandPalette isOpen={false} onOpen={vi.fn()} onClose={onClose} />
          <PathEcho />
        </SettingsProvider>
      </MemoryRouter>
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
