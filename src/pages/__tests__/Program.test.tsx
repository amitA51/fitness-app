import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BbtProgram } from '../../services/programCatalogService';
import * as catalogService from '../../services/programCatalogService';
import Program from '../Program';

const MOCK_CATALOG: BbtProgram = {
  id: 'bbt-intermediate-advanced',
  title: 'The Bodybuilding Transformation System',
  titleHe: 'מערכת השינוי לפיתוח גוף',
  level: 'Intermediate / Advanced',
  totalWeeks: 12,
  blocks: [
    { name: 'Foundation Block', nameHe: 'בלוק יסוד', weeks: [1, 2, 3, 4, 5] },
    { name: 'Ramping Block', nameHe: 'בלוק העצמה', weeks: [6, 7, 8, 9, 10, 11, 12] },
  ],
  weeklySplit: [{ dayType: 'Upper', labelHe: 'פלג גוף עליון · דגש כוח' }],
  days: [
    {
      week: 1,
      dayType: 'Upper',
      focus: 'Strength',
      day: 'Upper (Strength Focus)',
      dayHe: 'פלג גוף עליון · דגש כוח',
      block: 'Foundation Block',
      blockHe: 'בלוק יסוד',
      exercises: [
        {
          order: 1,
          name: 'Incline Barbell Press',
          nameHe: 'לחיצת חזה בשיפוע עליון',
          muscle: 'Chest',
          workingSets: 3,
          warmupSets: '2',
          reps: '6-8',
          targetReps: 8,
          earlyRpe: '7',
          lastRpe: '8',
          rpeTarget: 8,
          rest: '2-3 min',
          restSeconds: 120,
          technique: '',
          techniqueHe: '',
          sub1: 'Incline Dumbbell Press',
          sub1He: 'לחיצת דאמבלים בשיפוע עליון',
          sub2: '',
          sub2He: '',
          notes: '',
        },
      ],
    },
  ],
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Program page — dynamic catalog loading', () => {
  it('does not statically import the 339KB generated BBT_PROGRAM file', () => {
    const source = readFileSync(join(__dirname, '..', 'Program.tsx'), 'utf8');
    expect(source).not.toMatch(/from\s+['"][^'"]*bbtProgram\.generated['"]/);
  });

  it('renders header and ContinueCard immediately with a skeleton while catalog loads, then populates DayCards', async () => {
    let resolveCatalog!: (value: BbtProgram) => void;
    const pendingCatalog = new Promise<BbtProgram>((resolve) => {
      resolveCatalog = resolve;
    });
    vi.spyOn(catalogService, 'loadProgramCatalog').mockReturnValue(pendingCatalog);

    render(
      <MemoryRouter>
        <Program />
      </MemoryRouter>
    );

    // Metadata-driven masthead & ContinueCard render immediately before catalog resolves
    expect(screen.getByRole('heading', { name: 'מערכת השינוי לפיתוח גוף' })).toBeInTheDocument();
    expect(screen.getByText('האימון הבא שלכם')).toBeInTheDocument();
    expect(screen.getByLabelText('טוען את תרגילי התוכנית')).toBeInTheDocument();

    resolveCatalog(MOCK_CATALOG);

    await waitFor(() => {
      expect(screen.queryByLabelText('טוען את תרגילי התוכנית')).not.toBeInTheDocument();
    });

    const dayAccordion = screen.getByRole('button', { name: /פלג גוף עליון · דגש כוח/ });
    fireEvent.click(dayAccordion);
    expect(screen.getByText('Incline Barbell Press')).toBeInTheDocument();
    expect(screen.getAllByText('לחיצת חזה בשיפוע עליון').length).toBeGreaterThanOrEqual(1);
  });

  it('renders an explicit error state with retry if catalog loading fails', async () => {
    const loadSpy = vi
      .spyOn(catalogService, 'loadProgramCatalog')
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce(MOCK_CATALOG);

    render(
      <MemoryRouter>
        <Program />
      </MemoryRouter>
    );

    expect(await screen.findByText(/טעינת תרגילי התוכנית נכשלה/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /פלג גוף עליון · דגש כוח/ })).toBeInTheDocument();
    });
    expect(loadSpy).toHaveBeenCalledTimes(2);
  });

  it('renders localized Hebrew eyebrow, standard primary CTA button, and RTL week grid', () => {
    vi.spyOn(catalogService, 'loadProgramCatalog').mockReturnValue(new Promise(() => {}));

    render(
      <MemoryRouter>
        <Program />
      </MemoryRouter>
    );

    expect(screen.getByText(/בינוני \/ מתקדם/)).toBeInTheDocument();
    expect(screen.queryByText(/Intermediate \/ Advanced/)).not.toBeInTheDocument();

    const startBtn = screen.getByRole('button', { name: 'התחלת האימון' });
    expect(startBtn).toHaveClass('btn', 'btn-primary', 'w-full');
    expect(startBtn.textContent).toBe('התחלת האימון');

    const css = readFileSync(join(__dirname, '..', 'program', 'program.css'), 'utf8');
    expect(css).not.toMatch(/\.prog-weeks__grid[\s\S]*?direction:\s*ltr/);
  });
});
