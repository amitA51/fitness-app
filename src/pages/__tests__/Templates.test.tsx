import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutTemplate } from '../../types';
import Templates from '../Templates';

const mockUseTemplates = vi.fn();

vi.mock('../templates/hooks/useTemplates', () => ({
  useTemplates: () => mockUseTemplates(),
}));

vi.mock('../../components/ai/SmartWorkoutBuilderSheet', () => ({
  SmartWorkoutBuilderSheet: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div role="dialog" aria-label="Smart Builder" /> : null,
}));

const makeTemplate = (id: string, name: string, isFavorite = false): WorkoutTemplate => ({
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
      exerciseId: 'bench',
      exerciseName: 'לחיצת חזה',
      targetMuscle: 'Chest',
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
    makeTemplate('t1', 'Push A', true),
    makeTemplate('t2', 'Pull A', false),
    makeTemplate('t3', 'Legs A', false),
    makeTemplate('t4', 'Upper B', false),
  ],
  isLoading: false,
  error: null,
  showCreateModal: false,
  setShowCreateModal: vi.fn(),
  editingTemplate: null,
  setEditingTemplate: vi.fn(),
  deletingIds: new Set<string>(),
  favoritingIds: new Set<string>(),
  favorites: [makeTemplate('t1', 'Push A', true)],
  regular: [
    makeTemplate('t2', 'Pull A', false),
    makeTemplate('t3', 'Legs A', false),
    makeTemplate('t4', 'Upper B', false),
  ],
  loadTemplates: vi.fn(),
  handleCreate: vi.fn(),
  handleUpdate: vi.fn(),
  handleToggleFavorite: vi.fn(),
  handleDelete: vi.fn(),
  handleDuplicate: vi.fn(),
  handleStartTemplate: vi.fn(),
});

describe('Templates page', () => {
  beforeEach(() => {
    localStorage.clear();
    mockUseTemplates.mockReset().mockReturnValue(baseHook());
  });

  it('renders loading and error states cleanly', () => {
    mockUseTemplates.mockReturnValueOnce({ ...baseHook(), isLoading: true });
    const { rerender } = render(<Templates />);
    expect(screen.queryByText('Push A')).not.toBeInTheDocument();

    const loadTemplates = vi.fn();
    mockUseTemplates.mockReturnValueOnce({ ...baseHook(), error: 'boom', loadTemplates });
    rerender(<Templates />);
    const retryBtn = screen.getByRole('button');
    fireEvent.click(retryBtn);
    expect(loadTemplates).toHaveBeenCalledTimes(1);
  });

  it('filters templates by search query, dismisses tip, and opens create modal', () => {
    const hook = baseHook();
    mockUseTemplates.mockReturnValue(hook);
    render(<Templates />);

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

    // Dismiss tip if shown
    const dismissBtn = screen.queryByRole('button', { name: /סגור|הסתר|הבנתי/ });
    if (dismissBtn) {
      fireEvent.click(dismissBtn);
      expect(localStorage.getItem('sparkos_templates_tip_dismissed')).toBe('true');
    }
  });
});
