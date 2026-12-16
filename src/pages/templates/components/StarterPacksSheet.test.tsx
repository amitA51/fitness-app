import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutTemplate } from '../../../types';
import { STARTER_TEMPLATE_PACKS } from '../starterTemplatePacks';
import { StarterPacksSheet } from './StarterPacksSheet';

const mockCreateWorkoutTemplate = vi.fn();
const mockShowToast = vi.fn();

vi.mock('../../../services/templateDb', () => ({
  createWorkoutTemplate: (...args: unknown[]) => mockCreateWorkoutTemplate(...args),
}));

vi.mock('../../../components/ui/GlobalToast', () => ({
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));

function makeExistingTemplate(name: string): WorkoutTemplate {
  return {
    id: `existing-${name}`,
    name,
    description: '',
    exercises: [],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    lastUsed: null,
    timesUsed: 0,
    isFavorite: false,
  };
}

describe('StarterPacksSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateWorkoutTemplate.mockImplementation(
      async (data: Omit<WorkoutTemplate, 'id' | 'createdAt'>) => ({
        ...data,
        id: `saved-${data.name}`,
        createdAt: '2026-12-16T00:00:00.000Z',
      })
    );
  });

  it('renders all 5 curated starter packs and filters by difficulty', () => {
    render(
      <StarterPacksSheet
        isOpen
        existingTemplates={[]}
        onClose={vi.fn()}
        onTemplatesAdded={vi.fn()}
      />
    );

    const dialog = screen.getByRole('dialog', { name: 'חבילות אימון מוכנות' });
    for (const pack of STARTER_TEMPLATE_PACKS) {
      expect(within(dialog).getByRole('article', { name: pack.title })).toBeInTheDocument();
    }

    const filterGroup = within(dialog).getByRole('group', { name: 'סינון חבילות לפי רמת קושי' });
    const advancedBtn = within(filterGroup).getByRole('button', { name: 'מתקדם' });
    fireEvent.click(advancedBtn);

    expect(advancedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByRole('article', { name: 'Upper / Lower' })).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('article', { name: 'Full Body קלאסי' })
    ).not.toBeInTheDocument();

    fireEvent.click(within(filterGroup).getByRole('button', { name: 'הכל' }));
    expect(within(dialog).getByRole('article', { name: 'Full Body קלאסי' })).toBeInTheDocument();
  });

  it('expands workout preview displaying clean Hebrew exercise names and sets×reps', () => {
    render(
      <StarterPacksSheet
        isOpen
        existingTemplates={[]}
        onClose={vi.fn()}
        onTemplatesAdded={vi.fn()}
      />
    );

    const strengthCard = screen.getByRole('article', { name: 'כוח בסיסי 5×5' });
    const previewToggle = within(strengthCard).getByRole('button', {
      name: /תצוגה מקדימה של האימונים/,
    });
    expect(previewToggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(previewToggle);
    expect(previewToggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(strengthCard).getByText('כוח 5×5 · אימון A')).toBeInTheDocument();
    expect(within(strengthCard).getByText('לחיצת חזה')).toBeInTheDocument();
    expect(within(strengthCard).getAllByText('5×5').length).toBeGreaterThanOrEqual(3);
  });

  it('adds a starter pack in 1 tap, notifies parent, and displays toast confirmation', async () => {
    const onTemplatesAdded = vi.fn();
    render(
      <StarterPacksSheet
        isOpen
        existingTemplates={[]}
        onClose={vi.fn()}
        onTemplatesAdded={onTemplatesAdded}
      />
    );

    const strengthCard = screen.getByRole('article', { name: 'כוח בסיסי 5×5' });
    const addBtn = within(strengthCard).getByRole('button', { name: /הוסיפו לתבניות שלי/ });

    await act(async () => {
      fireEvent.click(addBtn);
    });

    await waitFor(() => expect(mockCreateWorkoutTemplate).toHaveBeenCalledTimes(2));
    expect(onTemplatesAdded).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.stringContaining('נוספו 2 תבניות'),
      'success'
    );
    expect(
      within(strengthCard).getByRole('button', { name: 'כבר בספריית התבניות' })
    ).toBeDisabled();
  });

  it('skips duplicate templates safely and indicates already-added packs', async () => {
    const strengthPack = STARTER_TEMPLATE_PACKS.find((p) => p.id === 'pack-strength-5x5')!;
    const pplPack = STARTER_TEMPLATE_PACKS.find((p) => p.id === 'pack-ppl-3d')!;
    const existing = [
      ...strengthPack.workouts.map((w) => makeExistingTemplate(w.name)),
      makeExistingTemplate(pplPack.workouts[0]!.name),
    ];

    const onTemplatesAdded = vi.fn();
    render(
      <StarterPacksSheet
        isOpen
        existingTemplates={existing}
        onClose={vi.fn()}
        onTemplatesAdded={onTemplatesAdded}
      />
    );

    const strengthCard = screen.getByRole('article', { name: 'כוח בסיסי 5×5' });
    expect(
      within(strengthCard).getByRole('button', { name: 'כבר בספריית התבניות' })
    ).toBeDisabled();

    const pplCard = screen.getByRole('article', { name: 'Push / Pull / Legs' });
    const addMissingBtn = within(pplCard).getByRole('button', { name: /הוסיפו לתבניות שלי/ });

    await act(async () => {
      fireEvent.click(addMissingBtn);
    });

    await waitFor(() => expect(mockCreateWorkoutTemplate).toHaveBeenCalledTimes(2));
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.stringContaining('נוספו 2 תבניות חדשות (1 כבר קיימת'),
      'success'
    );
    expect(onTemplatesAdded).toHaveBeenCalledTimes(1);
  });
});
