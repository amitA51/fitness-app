import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SetBarPathSummary } from '../../../services/formCheck/barPath';
import type { FormCheckEntry } from '../../../services/formCheck/history';
import { BarPathPlot } from '../BarPathPlot';
import { FormComparisonCard } from '../formLab/FormComparisonCard';
import { compareFormSessions } from '../formLab/formComparisonUtils';

const makeCheck = (overrides: Partial<FormCheckEntry>): FormCheckEntry => ({
  at: '2026-12-10T10:00:00.000Z',
  exercise: 'סקוואט | Back Squat',
  source: 'live',
  reps: 4,
  result: '',
  faults: [],
  repFaults: [[], [], [], []],
  repS: [2.0, 2.0, 2.0, 2.0],
  judged: true,
  unclear: 0,
  ...overrides,
});

describe('FormComparisonCard & compareFormSessions', () => {
  it('renders nothing when fewer than 2 scored checks exist (ignoring warmups and count-only sets)', () => {
    const entries = [
      makeCheck({ at: '2026-12-10T10:00:00.000Z' }),
      makeCheck({ at: '2026-12-11T10:00:00.000Z', warmup: true }),
      makeCheck({ at: '2026-12-12T10:00:00.000Z', judged: false }),
    ];
    expect(compareFormSessions(entries)).toBeNull();
    const { container } = render(<FormComparisonCard entries={entries} exerciseTitleHe="סקוואט" />);
    expect(container.innerHTML).toBe('');
  });

  it('compares Latest vs Previous: score delta, clean rep rate delta, tempo consistency, and resolved vs recurring faults', () => {
    const entries = [
      makeCheck({
        at: '2026-12-10T10:00:00.000Z',
        faults: ['depth', 'lean'],
        repFaults: [['depth', 'lean'], ['depth'], ['lean'], []],
        repS: [1.6, 2.6, 1.5, 2.9], // erratic tempo
      }),
      makeCheck({
        at: '2026-12-15T10:00:00.000Z',
        faults: ['lean'],
        repFaults: [[], [], [], ['lean']],
        repS: [2.0, 2.0, 2.1, 2.0], // steady tempo
      }),
    ];

    const cmp = compareFormSessions(entries, 'previous');
    expect(cmp).not.toBeNull();
    expect(cmp?.scoreDelta).toBeGreaterThan(0);
    expect(cmp?.cleanRateDeltaPct).toBe(50); // 75% vs 25%
    expect(cmp?.resolvedFaults).toEqual(['depth']);
    expect(cmp?.recurringFaults).toEqual(['lean']);
    expect(cmp?.newFaults).toEqual([]);
    expect(cmp?.tempoConsistencyDelta).toBeGreaterThan(0);

    render(<FormComparisonCard entries={entries} exerciseTitleHe="סקוואט" />);
    expect(screen.getByRole('region', { name: 'השוואת סטים בסקוואט' })).toBeInTheDocument();
    expect(screen.getByText('אחרון מול קודם')).toBeInTheDocument();
    expect(screen.getByText(`+${cmp!.scoreDelta}`)).toBeInTheDocument();
    expect(screen.getByText('+50%')).toBeInTheDocument();
    expect(screen.getByText('נפתר: לא עמוק')).toBeInTheDocument();
    expect(screen.getByText('חוזר: נטייה קדימה')).toBeInTheDocument();
  });

  it('allows toggling between Previous and Best prior baseline when >= 3 checks exist', () => {
    const entries = [
      // Session 1: spotless 100% (best prior)
      makeCheck({
        at: '2026-12-08T10:00:00.000Z',
        faults: [],
        repFaults: [[], [], [], []],
      }),
      // Session 2: weak 66% (previous)
      makeCheck({
        at: '2026-12-11T10:00:00.000Z',
        faults: ['depth'],
        repFaults: [['depth'], ['depth'], ['depth'], ['depth']],
      }),
      // Session 3: solid ~91% (latest -> better than previous, lower than best)
      makeCheck({
        at: '2026-12-15T10:00:00.000Z',
        faults: ['depth'],
        repFaults: [[], [], [], ['depth']],
      }),
    ];

    render(<FormComparisonCard entries={entries} exerciseTitleHe="סקוואט" />);

    const prevBtn = screen.getByRole('button', { name: 'קודם' });
    const bestBtn = screen.getByRole('button', { name: 'שיא' });
    expect(prevBtn).toHaveAttribute('aria-pressed', 'true');
    expect(bestBtn).toHaveAttribute('aria-pressed', 'false');
    // Vs previous -> positive score delta (+25) and clean rep delta (+75%)
    expect(screen.getByText('+25')).toBeInTheDocument();
    expect(screen.getByText('+75%')).toBeInTheDocument();

    // Switch to Best prior -> negative delta vs 100% session 1, and 'depth' appears as new vs spotless best
    fireEvent.click(bestBtn);
    expect(bestBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('אחרון מול שיא קודם')).toBeInTheDocument();
    expect(screen.getByText('חדש: לא עמוק')).toBeInTheDocument();
  });
});

describe('BarPathPlot SVG component', () => {
  const sampleSummary: SetBarPathSummary = {
    anchor: 'wrist',
    firstRep: {
      points: [
        { x: 0.5, y: 0.65 },
        { x: 0.51, y: 0.35 },
        { x: 0.5, y: 0.64 },
      ],
      horizontalDriftPct: 4.0,
      straightnessScore: 95,
    },
    lastRep: {
      points: [
        { x: 0.5, y: 0.65 },
        { x: 0.56, y: 0.36 },
        { x: 0.52, y: 0.65 },
      ],
      horizontalDriftPct: 22.0,
      straightnessScore: 76,
    },
    avgHorizontalDriftPct: 13.0,
    avgStraightnessScore: 86,
    repCount: 5,
  };

  it('renders Rep 1 vs Final Rep SVG trajectory plot with plumb line and metrics', () => {
    render(<BarPathPlot summary={sampleSummary} variant="stage" />);
    expect(screen.getByText('מסלול מוט / ידיים')).toBeInTheDocument();
    expect(screen.getByText('חזרה 1')).toBeInTheDocument();
    expect(screen.getByText('חזרה אחרונה')).toBeInTheDocument();
    expect(screen.getByText('86%')).toBeInTheDocument();
    expect(screen.getByText('13%')).toBeInTheDocument();
    const img = screen.getByRole('img', { name: /גרף מסלול תנועה המשווה חזרה 1 מול חזרה אחרונה/ });
    expect(img).toBeInTheDocument();
    // Plumb line + first glow + first core + last dashed path
    expect(img.querySelectorAll('line')).toHaveLength(1);
    expect(img.querySelectorAll('path')).toHaveLength(3);
  });

  it('renders nothing when no bar path summary or rep paths exist', () => {
    const { container } = render(<BarPathPlot summary={null} reps={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
