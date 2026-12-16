import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutTemplate } from '../../types';
import Templates from '../Templates';

const mockUseTemplates = vi.fn();
const mockPrefetchRoute = vi.fn();

vi.mock('../templates/hooks/useTemplates', () => ({
  useTemplates: () => mockUseTemplates(),
}));

vi.mock('../../utils/routePrefetch', () => ({
  prefetchRoute: (path: string) => mockPrefetchRoute(path),
}));

vi.mock('../../components/ai/SmartWorkoutBuilderSheet', () => ({
  SmartWorkoutBuilderSheet: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <dialog open aria-label="Smart Builder" /> : null,
}));

const makeTemplate = (
  id: string,
  name: string,
  isFavorite = false,
  targetMuscle = 'Chest',
  exerciseName = 'לחיצת חזה'
): WorkoutTemplate => ({
  id,
  name,
  description: '',
  isFavorite,
  timesUsed: 1,
  lastUsed: null,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  exercises: [
    {
      id: `${id}-e1`,
      exerciseId: `${id}-ex`,
      exerciseName,
      targetMuscle,
      targetSets: 3,
      targetReps: 8,
      targetWeight: 60,
      restSeconds: 90,
      order: 0,
      notes: '',
    },
  ],
});

const baseHook = () => ({
  templates: [
    makeTemplate('t1', 'Push A', true, 'Chest', 'לחיצת חזה'),
    makeTemplate('t2', 'Pull A', false, 'Back', 'מתח'),
    makeTemplate('t3', 'Legs A', false, 'Legs', 'סקוואט'),
    makeTemplate('t4', 'Arms Day', false, 'Biceps', 'כפיפת מרפקים'),
  ],
  isLoading: false,
  error: null,
  showCreateModal: false,
  setShowCreateModal: vi.fn(),
  editingTemplate: null,
  setEditingTemplate: vi.fn(),
  deletingIds: new Set<string>(),
  favoritingIds: new Set<string>(),
  favorites: [makeTemplate('t1', 'Push A', true, 'Chest', 'לחיצת חזה')],
  regular: [
    makeTemplate('t2', 'Pull A', false, 'Back', 'מתח'),
    makeTemplate('t3', 'Legs A', false, 'Legs', 'סקוואט'),
    makeTemplate('t4', 'Arms Day', false, 'Biceps', 'כפיפת מרפקים'),
  ],
  loadTemplates: vi.fn(),
  handleCreate: vi.fn(),
  handleUpdate: vi.fn(),
  handleToggleFavorite: vi.fn(),
  handleDelete: vi.fn(),
  handleDuplicate: vi.fn(),
  handleStartTemplate: vi.fn(),
});

const renderTemplates = (initialUrl = '/templates') =>
  render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <Templates />
    </MemoryRouter>
  );

describe('Templates page', () => {
  beforeEach(() => {
    localStorage.clear();
    mockPrefetchRoute.mockClear();
    mockUseTemplates.mockReset().mockReturnValue(baseHook());
  });

  it('renders loading and error states cleanly', () => {
    mockUseTemplates.mockReturnValueOnce({ ...baseHook(), isLoading: true });
    const { rerender } = render(
      <MemoryRouter>
        <Templates />
      </MemoryRouter>
    );
    expect(screen.queryByText('Push A')).not.toBeInTheDocument();

    const loadTemplates = vi.fn();
    mockUseTemplates.mockReturnValueOnce({ ...baseHook(), error: 'boom', loadTemplates });
    rerender(
      <MemoryRouter>
        <Templates />
      </MemoryRouter>
    );
    const retryBtn = screen.getByRole('button');
    fireEvent.click(retryBtn);
    expect(loadTemplates).toHaveBeenCalledTimes(1);
  });

  it('filters templates by search query, dismisses tip, and opens create modal', () => {
    const hook = baseHook();
    mockUseTemplates.mockReturnValue(hook);
    renderTemplates();

    expect(screen.getByText('Push A')).toBeInTheDocument();
    expect(screen.getByText('Pull A')).toBeInTheDocument();

    const searchInput = screen.getByRole('searchbox');
    fireEvent.change(searchInput, { target: { value: 'Legs' } });
    expect(screen.getByText('Legs A')).toBeInTheDocument();
    expect(screen.queryByText('Push A')).not.toBeInTheDocument();

    // Clear search
    fireEvent.change(searchInput, { target: { value: '' } });
    expect(screen.getByText('Push A')).toBeInTheDocument();

    // Open create modal
    fireEvent.click(screen.getByRole('button', { name: 'יצירת תבנית חדשה' }));
    expect(hook.setShowCreateModal).toHaveBeenCalledWith(true);

    // Verify AI builder uses tonal accent styling (not primary solid fill competing with Start Workout)
    const aiBuilderBtn = screen.getByRole('button', { name: 'בנייה חכמה של אימון בעזרת AI' });
    expect(aiBuilderBtn.className).toContain('tpl-ai-builder-btn');
    expect(aiBuilderBtn.className).not.toContain('btn-primary');

    // Verify tip banner uses Hebrew gershayim and references pencil edit control
    expect(screen.getByText(/״התחלת אימון״/)).toBeInTheDocument();
    expect(screen.getByText(/כפתור העיפרון/)).toBeInTheDocument();

    // Verify favorited card does not render redundant decorative top star alongside interactive favorite button
    const pushCard = screen.getByText('Push A').closest('article');
    expect(pushCard).not.toBeNull();
    expect(pushCard?.querySelector('.tpl-card-star')).toBeNull();

    // Dismiss tip if shown
    const dismissBtn = screen.queryByRole('button', { name: /סגור|הסתר|הבנתי/ });
    if (dismissBtn) {
      fireEvent.click(dismissBtn);
      expect(localStorage.getItem('sparkos_templates_tip_dismissed')).toBe('true');
    }
  });

  it('reads ?muscle=<hebrewLabel> deep link, filters matching templates, and supports clearing', () => {
    renderTemplates(`/templates?muscle=${encodeURIComponent('חזה')}`);

    expect(screen.getByText('סינון לפי שריר: חזה')).toBeInTheDocument();
    expect(screen.getByText('Push A')).toBeInTheDocument();
    expect(screen.queryByText('Pull A')).not.toBeInTheDocument();
    expect(screen.queryByText('Legs A')).not.toBeInTheDocument();

    // Clear removable filter chip bar
    fireEvent.click(screen.getByRole('button', { name: 'הסרת סינון שריר' }));
    expect(screen.queryByText('סינון לפי שריר: חזה')).not.toBeInTheDocument();
    expect(screen.getByText('Pull A')).toBeInTheDocument();
    expect(screen.getByText('Legs A')).toBeInTheDocument();
  });

  it('matches coarse Arms ("ידיים") chip against Biceps/Triceps exercises and toggles quick chips', () => {
    renderTemplates();

    const chipsGroup = screen.getByRole('group', { name: 'סינון תבניות לפי קבוצת שריר' });
    fireEvent.click(within(chipsGroup).getByRole('button', { name: 'ידיים' }));

    expect(screen.getByText('סינון לפי שריר: ידיים')).toBeInTheDocument();
    expect(screen.getByText('Arms Day')).toBeInTheDocument();
    expect(screen.queryByText('Push A')).not.toBeInTheDocument();

    // Tap "הכל" to restore all templates
    fireEvent.click(within(chipsGroup).getByRole('button', { name: 'הכל' }));
    expect(screen.getByText('Push A')).toBeInTheDocument();
    expect(screen.getByText('Pull A')).toBeInTheDocument();
  });

  it('shows sharp empty state when muscle filter matches 0 templates with 1-tap reset & create', () => {
    const hook = baseHook();
    mockUseTemplates.mockReturnValue(hook);
    renderTemplates(`/templates?muscle=${encodeURIComponent('כתפיים')}`);

    expect(screen.getByText('סינון לפי שריר: כתפיים')).toBeInTheDocument();
    const emptyStatus = screen.getByRole('status');
    expect(within(emptyStatus).getByText('אין עדיין תבניות לשריר כתפיים')).toBeInTheDocument();

    // 1-tap create new template from empty state
    fireEvent.click(within(emptyStatus).getByRole('button', { name: 'יצירת תבנית חדשה' }));
    expect(hook.setShowCreateModal).toHaveBeenCalledWith(true);

    // 1-tap show all templates resets filter
    fireEvent.click(within(emptyStatus).getByRole('button', { name: 'הצגת כל התבניות' }));
    expect(screen.queryByText('סינון לפי שריר: כתפיים')).not.toBeInTheDocument();
    expect(screen.getByText('Push A')).toBeInTheDocument();
    expect(screen.getByText('Legs A')).toBeInTheDocument();
  });

  it('marks the next-in-rotation template with "מומלץ הבא", shows LTR duration, and prefetches /workout on Start hover/touch/focus', () => {
    const pushToday: WorkoutTemplate = {
      ...makeTemplate('t1', 'Push A', false, 'Chest', 'לחיצת חזה'),
      lastUsed: '2026-12-15T10:00:00Z',
    };
    const pullOldest: WorkoutTemplate = {
      ...makeTemplate('t2', 'Pull A', false, 'Back', 'מתח'),
      lastUsed: '2026-12-10T10:00:00Z',
    };
    mockUseTemplates.mockReturnValue({
      ...baseHook(),
      templates: [pushToday, pullOldest],
      favorites: [],
      regular: [pushToday, pullOldest],
    });

    renderTemplates();

    const pullCard = screen.getByText('Pull A').closest('article');
    const pushCard = screen.getByText('Push A').closest('article');
    expect(pullCard).not.toBeNull();
    expect(pushCard).not.toBeNull();

    expect(within(pullCard as HTMLElement).getByText('מומלץ הבא')).toBeInTheDocument();
    expect(within(pushCard as HTMLElement).queryByText('מומלץ הבא')).not.toBeInTheDocument();

    const durationNum = within(pullCard as HTMLElement).getByText(/^~\d+$/);
    expect(durationNum).toHaveAttribute('dir', 'ltr');
    expect(durationNum.className).toContain('kinetic-number');

    const startBtn = within(pullCard as HTMLElement).getByRole('button', {
      name: 'התחלת אימון: Pull A',
    });
    fireEvent.mouseEnter(startBtn);
    fireEvent.touchStart(startBtn);
    fireEvent.focus(startBtn);
    expect(mockPrefetchRoute).toHaveBeenCalledWith('/workout');
    expect(mockPrefetchRoute).toHaveBeenCalledTimes(3);
  });

  it('omits the "מומלץ הבא" badge when fewer than 2 templates exist', () => {
    const onlyTemplate = makeTemplate('t1', 'Push A', true, 'Chest', 'לחיצת חזה');
    mockUseTemplates.mockReturnValue({
      ...baseHook(),
      templates: [onlyTemplate],
      favorites: [onlyTemplate],
      regular: [],
    });

    renderTemplates();

    expect(screen.queryByText('מומלץ הבא')).not.toBeInTheDocument();
  });
});
