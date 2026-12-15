import { fireEvent, render, screen, within } from '@testing-library/react';
import { LazyMotion, domMax } from 'framer-motion';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BigThreeCard } from '../../../pages/progress/components/BigThreeCard';
import { StrengthSection } from '../../../pages/progress/tabs/StrengthSection';
import type { WorkoutSession } from '../../../types';
import { OneRepMaxCalculatorSheet } from '../OneRepMaxCalculatorSheet';

vi.mock('../../../utils/haptics', () => ({
  triggerHaptic: vi.fn(),
  triggerHapticEffect: vi.fn(),
}));

vi.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
  useMotionConfigMode: () => 'always',
}));

vi.mock('../../../hooks/useMediaQuery', () => ({
  useIsDesktop: () => false,
}));

function renderWithMotion(ui: React.ReactElement) {
  return render(<LazyMotion features={domMax}>{ui}</LazyMotion>);
}

function makeSession(
  id: string,
  daysAgo: number,
  exercises: Array<{ name: string; weight: number; reps: number }>
): WorkoutSession {
  const dateObj = new Date(Date.now() - daysAgo * 86400000);
  const iso = dateObj.toISOString();
  return {
    id,
    date: iso.slice(0, 10),
    startTime: iso,
    endTime: iso,
    duration: 3600,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    caloriesBurned: null,
    createdAt: iso,
    updatedAt: iso,
    totalVolume: exercises.reduce((sum, e) => sum + e.weight * e.reps, 0),
    exercises: exercises.map((ex, idx) => ({
      id: `${id}-ex-${idx}`,
      exerciseId: `${id}-ex-${idx}`,
      exerciseName: ex.name,
      name: ex.name,
      targetMuscle: 'Full Body',
      notes: '',
      restSeconds: 120,
      isCompleted: true,
      order: idx,
      sets: [
        {
          id: `${id}-set-${idx}`,
          setNumber: 1,
          weight: ex.weight,
          reps: ex.reps,
          rpe: 8,
          isCompleted: true,
          isWarmup: false,
          notes: '',
          completedAt: iso,
        },
      ],
    })),
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('OneRepMaxCalculatorSheet', () => {
  it('prefills initial weight, reps, and exercise name and renders hero 1RM + training zones', () => {
    renderWithMotion(
      <OneRepMaxCalculatorSheet
        isOpen
        onClose={vi.fn()}
        initialWeight={100}
        initialReps={5}
        exerciseName="סקוואט"
      />
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('1RM משוער · סקוואט')).toBeInTheDocument();
    // 100 * (1 + 5/30) = 116.7
    expect(screen.getByTestId('estimated-1rm-value')).toHaveTextContent('116.7');

    // All 4 training zones render (not a flat divide-y list)
    expect(screen.getByText('כוח מרבי')).toBeInTheDocument();
    expect(screen.getByText('כוח והיפרטרופיה')).toBeInTheDocument();
    expect(screen.getByText('היפרטרופיה')).toBeInTheDocument();
    expect(screen.getByText('סיבולת שריר')).toBeInTheDocument();

    // Percentage span 100% down to 65%
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('65%')).toBeInTheDocument();
  });

  it('updates 1RM live via weight/reps steppers and direct numeric input', () => {
    renderWithMotion(
      <OneRepMaxCalculatorSheet isOpen onClose={vi.fn()} initialWeight={100} initialReps={5} />
    );

    // +2.5 kg -> 102.5 x 5 -> 119.6
    fireEvent.click(screen.getByRole('button', { name: 'הגדלת משקל ב־2.5 ק״ג' }));
    expect(screen.getByLabelText('משקל עבודה (ק״ג)')).toHaveValue(102.5);
    expect(screen.getByTestId('estimated-1rm-value')).toHaveTextContent('119.6');

    // +1 rep -> 102.5 x 6 -> 123
    fireEvent.click(screen.getByRole('button', { name: 'הוספת חזרה אחת' }));
    expect(screen.getByLabelText('חזרות בסט')).toHaveValue(6);
    expect(screen.getByTestId('estimated-1rm-value')).toHaveTextContent('123');

    // Direct input above 15 reps shows cap notice and caps estimate cleanly
    fireEvent.change(screen.getByLabelText('משקל עבודה (ק״ג)'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('חזרות בסט'), { target: { value: '20' } });
    expect(screen.getByText('החישוב מדויק עד 15 חזרות — מחושב לפי 15.')).toBeInTheDocument();
    expect(screen.getByTestId('estimated-1rm-value')).toHaveTextContent('156.8');
  });

  it('switches rounding between 0.5 kg and 2.5 kg increments', () => {
    renderWithMotion(
      <OneRepMaxCalculatorSheet isOpen onClose={vi.fn()} initialWeight={100} initialReps={5} />
    );

    // 116.7 * 0.85 = 99.195 -> 99 kg (at 0.5 step) vs 100 kg (at 2.5 step)
    const sixRmTileHalf = screen.getByRole('button', { name: /85 אחוז, 6RM/ });
    expect(sixRmTileHalf).toHaveTextContent('99');

    const roundingGroup = screen.getByRole('group', { name: 'עיגול משקלים' });
    fireEvent.click(within(roundingGroup).getByRole('button', { name: /2\.5 ק״ג/ }));
    const sixRmTileBar = screen.getByRole('button', { name: /85 אחוז, 6RM/ });
    expect(sixRmTileBar).toHaveTextContent('100');
  });

  it('opens PlateCalculatorOverlay from both the hero trigger and any %1RM tile', () => {
    renderWithMotion(
      <OneRepMaxCalculatorSheet isOpen onClose={vi.fn()} initialWeight={100} initialReps={1} />
    );

    // Tap the 80% (8RM -> 80 kg) tile
    fireEvent.click(screen.getByRole('button', { name: /80 אחוז, 8RM — 80 קילוגרם/ }));
    const plateDialog = screen.getByRole('dialog', { name: 'מחשבון פלטות' });
    expect(plateDialog).toBeInTheDocument();
    expect(within(plateDialog).getByLabelText('משקל יעד (ק״ג)')).toHaveValue(80);

    // Close PlateCalculatorOverlay -> 1RM sheet remains open
    fireEvent.click(within(plateDialog).getByRole('button', { name: 'סגירת מחשבון פלטות' }));
    expect(screen.queryByRole('dialog', { name: 'מחשבון פלטות' })).not.toBeInTheDocument();

    // Tap hero "פירוק פלטות" CTA -> opens with 100 kg
    fireEvent.click(screen.getByRole('button', { name: 'פירוק פלטות' }));
    const plateDialog2 = screen.getByRole('dialog', { name: 'מחשבון פלטות' });
    expect(within(plateDialog2).getByLabelText('משקל יעד (ק״ג)')).toHaveValue(100);
  });

  it('shows empty state and disables plate trigger when weight input is cleared', () => {
    renderWithMotion(
      <OneRepMaxCalculatorSheet isOpen onClose={vi.fn()} initialWeight={80} initialReps={5} />
    );

    fireEvent.change(screen.getByLabelText('משקל עבודה (ק״ג)'), { target: { value: '' } });
    expect(screen.getByTestId('estimated-1rm-value')).toHaveTextContent('—');
    expect(screen.getByRole('button', { name: 'פירוק פלטות' })).toBeDisabled();
    expect(
      screen.getByText('הזינו משקל עבודה ומספר חזרות כדי לחשב את ה־1RM וטבלת האחוזים.')
    ).toBeInTheDocument();
  });
});

describe('BigThreeCard strength standards & 1RM integration', () => {
  const threeLiftSessions: WorkoutSession[] = [
    makeSession('s1', 2, [
      { name: 'סקוואט', weight: 120, reps: 5 }, // e1RM = 140
      { name: 'לחיצת חזה', weight: 85, reps: 5 }, // e1RM = 99
      { name: 'דדליפט', weight: 140, reps: 5 }, // e1RM = 163
    ]),
  ];

  it('shows Big Three Total, xBW ratio, overall tier, and per-lift tier bars when bodyweight is known', () => {
    const onSelect = vi.fn();
    renderWithMotion(
      <BigThreeCard
        sessions={threeLiftSessions}
        onSelect={onSelect}
        bodyWeightKg={80}
        gender="male"
      />
    );

    // 140 + 99 + 163 = 402 kg, 402 / 80 = 5.03x BW
    expect(screen.getByTestId('big-three-total')).toHaveTextContent('402');
    expect(screen.getByTestId('big-three-bw-ratio')).toHaveTextContent('5.03× BW');

    const bars = screen.getAllByTestId('lift-tier-bar');
    expect(bars).toHaveLength(3);

    // Selecting a lift still calls onSelect
    fireEvent.click(screen.getByRole('button', { name: /סקוואט.*פתיחת פירוט/ }));
    expect(onSelect).toHaveBeenCalledWith('סקוואט');
  });

  it('omits xBW ratio and tier bars gracefully when bodyweight is not logged', () => {
    renderWithMotion(
      <BigThreeCard sessions={threeLiftSessions} onSelect={vi.fn()} bodyWeightKg={null} />
    );

    expect(screen.getByTestId('big-three-total')).toHaveTextContent('402');
    expect(screen.queryByTestId('big-three-bw-ratio')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lift-tier-bar')).not.toBeInTheDocument();
  });

  it('hides Big Three Total when only 1 lift has data', () => {
    const oneLift = [makeSession('s1', 1, [{ name: 'סקוואט', weight: 100, reps: 5 }])];
    renderWithMotion(<BigThreeCard sessions={oneLift} onSelect={vi.fn()} bodyWeightKg={80} />);

    expect(screen.queryByTestId('big-three-total')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('lift-tier-bar')).toHaveLength(1);
  });

  it('opens OneRepMaxCalculatorSheet prefilled with the tapped lift working set', () => {
    renderWithMotion(
      <BigThreeCard
        sessions={threeLiftSessions}
        onSelect={vi.fn()}
        bodyWeightKg={80}
        gender="male"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'מחשבון 1RM עבור לחיצת חזה' }));
    expect(screen.getByRole('dialog', { name: /מחשבון 1RM/ })).toBeInTheDocument();
    expect(screen.getByText('1RM משוער · לחיצת חזה')).toBeInTheDocument();
    expect(screen.getByLabelText('משקל עבודה (ק״ג)')).toHaveValue(85);
    expect(screen.getByLabelText('חזרות בסט')).toHaveValue(5);
  });
});

describe('StrengthSection 1RM calculator trigger', () => {
  it('opens OneRepMaxCalculatorSheet in 1 tap from the empty state', () => {
    renderWithMotion(<StrengthSection sessions={[]} prs={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'מחשבון 1RM' }));
    expect(screen.getByRole('dialog', { name: /מחשבון 1RM/ })).toBeInTheDocument();
  });

  it('opens OneRepMaxCalculatorSheet prefilled with tracked lift from the populated list', () => {
    const sessions = [makeSession('s1', 1, [{ name: 'לחיצת כתפיים', weight: 55, reps: 8 }])];
    renderWithMotion(<StrengthSection sessions={sessions} prs={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'מחשבון 1RM' }));
    expect(screen.getByRole('dialog', { name: /מחשבון 1RM/ })).toBeInTheDocument();
    expect(screen.getByText('1RM משוער · לחיצת כתפיים')).toBeInTheDocument();
    expect(screen.getByLabelText('משקל עבודה (ק״ג)')).toHaveValue(55);
    expect(screen.getByLabelText('חזרות בסט')).toHaveValue(8);
  });
});
