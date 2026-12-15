import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { WorkoutTemplate } from '../../../types';
import type { CoachProgramTemplate } from '../../../types/coach';
import ProgramBuilder from '../ProgramBuilder';

const coach = vi.hoisted(() => ({
  upsertClientTemplate: vi.fn(),
  createAssignment: vi.fn(),
  assignProgramToGroup: vi.fn(),
  scheduleProgramWeek: vi.fn(),
}));
const library = vi.hoisted(() => ({
  listProgramTemplates: vi.fn(),
  saveProgramTemplate: vi.fn(),
}));

vi.mock('../../../services/coach/coachApi', () => ({
  upsertClientTemplate: coach.upsertClientTemplate,
}));
vi.mock('../../../services/coach/assignmentService', () => ({
  createAssignment: coach.createAssignment,
  assignProgramToGroup: coach.assignProgramToGroup,
}));
vi.mock('../../../services/coach/scheduleService', () => ({
  scheduleProgramWeek: coach.scheduleProgramWeek,
}));
vi.mock('../../../services/coach/programTemplateService', () => library);
vi.mock('../../../services/exerciseDb', () => ({ getPersonalExercises: vi.fn(async () => []) }));
vi.mock('../../../components/ui/GlobalToast', () => ({ showToast: vi.fn() }));

const renderBuilder = () => render(<ProgramBuilder clientId="client-1" isOpen onClose={vi.fn()} />);

/** Add one exercise row to day A and type its name. */
const addRow = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'הוסיפו תרגיל' }));
  const names = screen.getAllByLabelText('שם תרגיל');
  fireEvent.change(names[names.length - 1] as HTMLElement, { target: { value: name } });
};

/** Assign and return the template written for day A. */
const assignAndCapture = async (): Promise<WorkoutTemplate> => {
  fireEvent.click(screen.getByRole('button', { name: 'שייכו תוכנית' }));
  await waitFor(() => expect(coach.upsertClientTemplate).toHaveBeenCalled());
  return coach.upsertClientTemplate.mock.calls[0]?.[1] as WorkoutTemplate;
};

describe('ProgramBuilder — prescribed weight per strength row', () => {
  beforeEach(() => {
    coach.upsertClientTemplate.mockReset().mockResolvedValue({ error: null });
    coach.createAssignment.mockReset().mockResolvedValue({ id: 'assignment-1' });
    library.listProgramTemplates.mockReset().mockResolvedValue([]);
    library.saveProgramTemplate.mockReset();
  });

  it('writes the kg into targetWeight and into every set', async () => {
    renderBuilder();
    addRow('לחיצת חזה');
    const kg = screen.getByLabelText('ק״ג');
    expect(kg).toHaveAttribute('inputmode', 'decimal');
    expect(kg).toHaveAttribute('dir', 'ltr');
    fireEvent.change(kg, { target: { value: '82.5' } });

    const tpl = await assignAndCapture();
    const ex = tpl.exercises[0];
    expect(ex?.targetWeight).toBe(82.5);
    expect(ex?.targetSets).toBe(3);
    expect(ex?.sets).toEqual([
      { reps: 10, weight: 82.5 },
      { reps: 10, weight: 82.5 },
      { reps: 10, weight: 82.5 },
    ]);
  });

  it('leaves the load to the trainee when the field is blank (as before)', async () => {
    renderBuilder();
    addRow('לחיצת חזה');
    const tpl = await assignAndCapture();
    const ex = tpl.exercises[0];
    expect(ex?.targetWeight).toBeNull();
    expect(ex?.sets?.every((s) => s.weight === 0)).toBe(true);
  });

  it('treats a non-positive weight as blank', async () => {
    renderBuilder();
    addRow('לחיצת חזה');
    fireEvent.change(screen.getByLabelText('ק״ג'), { target: { value: '-5' } });
    const tpl = await assignAndCapture();
    expect(tpl.exercises[0]?.targetWeight).toBeNull();
    expect(tpl.exercises[0]?.sets?.every((s) => s.weight === 0)).toBe(true);
  });

  it('shows no kg field on a cardio row', () => {
    renderBuilder();
    addRow('ריצה על מסילה | Treadmill Run');
    expect(screen.queryByLabelText('ק״ג')).not.toBeInTheDocument();
    expect(screen.getByLabelText('דקות')).toBeInTheDocument();
  });

  it('keeps the weight when the program is saved to the library and loaded back', async () => {
    library.saveProgramTemplate.mockImplementation(async (input: { days: unknown }) => ({
      id: 'lib-1',
      coachId: 'coach-1',
      name: 'כוח',
      description: null,
      days: input.days,
    }));
    renderBuilder();
    addRow('סקוואט');
    fireEvent.change(screen.getByLabelText('ק״ג'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמרו בספרייה' }));
    await waitFor(() => expect(library.saveProgramTemplate).toHaveBeenCalled());
    const saved = library.saveProgramTemplate.mock.calls[0]?.[0] as {
      days: CoachProgramTemplate['days'];
    };
    expect(saved.days[0]?.exercises[0]).toMatchObject({ exerciseName: 'סקוואט', weight: 100 });
  });

  it('fills the kg field from a saved library template that has one', async () => {
    const tpl: CoachProgramTemplate = {
      id: 'lib-1',
      coachId: 'coach-1',
      name: 'כוח',
      description: null,
      days: [
        {
          name: 'יום A',
          exercises: [
            { exerciseName: 'סקוואט', exerciseId: '', targetMuscle: '', sets: 5, reps: 5 },
          ],
        },
      ],
    };
    // The days column is JSON: a weight key written by this builder rides along.
    const row = tpl.days[0]?.exercises[0];
    if (row) Object.assign(row, { weight: 120 });
    library.listProgramTemplates.mockResolvedValue([tpl]);
    renderBuilder();
    const picker = await screen.findByLabelText('תבנית שמורה');
    fireEvent.change(picker, { target: { value: 'lib-1' } });
    expect(screen.getByLabelText('ק״ג')).toHaveValue(120);
    expect(screen.getByLabelText('סטים')).toHaveValue(5);
  });
});
