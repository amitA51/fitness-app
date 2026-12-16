import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildCardioSession } from '../../../../utils/cardio/session';
import { PaceCalculatorSheet } from '../PaceCalculatorSheet';

const DAY = 24 * 60 * 60 * 1000;

const run = (daysAgo: number, km: number, sec: number, runType?: 'race' | 'tempo' | 'easy') =>
  buildCardioSession({
    activity: 'run',
    startTime: new Date(Date.now() - daysAgo * DAY).toISOString(),
    durationSec: sec,
    distanceKm: km,
    runType: runType ?? null,
  });

describe('PaceCalculatorSheet', () => {
  it('defaults cleanly to 5 km in 25:00 and displays all 5 Riegel predictions + VDOT', () => {
    render(<PaceCalculatorSheet isOpen onClose={vi.fn()} sessions={[]} />);

    const dialog = screen.getByRole('dialog', { name: 'מחשבון קצב ומרוצים' });
    expect(dialog).toBeInTheDocument();

    // Default 5K 25:00 -> 5:00 pace & VDOT 38.3
    expect(within(dialog).getAllByText('5:00').length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getByText(/VDOT 38\.\d/)).toBeInTheDocument();

    // All 5 predicted distances render inside the predictions list
    const list = within(dialog).getByRole('list', { name: 'תחזיות זמני סיום למרוצים' });
    expect(within(list).getByText('1 ק״מ')).toBeInTheDocument();
    expect(within(list).getByText('5 ק״מ')).toBeInTheDocument();
    expect(within(list).getByText('10 ק״מ')).toBeInTheDocument();
    expect(within(list).getByText('חצי מרתון')).toBeInTheDocument();
    expect(within(list).getByText('מרתון')).toBeInTheDocument();
    expect(within(list).getByText('25:00')).toBeInTheDocument();
  });

  it('auto-seeds from the athlete’s best recent run in history', () => {
    const sessions = [run(3, 10, 45 * 60, 'race'), run(10, 5, 28 * 60)];
    render(<PaceCalculatorSheet isOpen onClose={vi.fn()} sessions={sessions} />);

    const dialog = screen.getByRole('dialog', { name: 'מחשבון קצב ומרוצים' });
    expect(within(dialog).getByText('נטען מהריצה הטובה האחרונה')).toBeInTheDocument();
    // 10K in 45:00 = 4:30/km
    expect(within(dialog).getAllByText('4:30').length).toBeGreaterThanOrEqual(1);
  });

  it('updates predictions live when changing distance presets and time inputs', () => {
    render(<PaceCalculatorSheet isOpen onClose={vi.fn()} sessions={[]} />);

    const dialog = screen.getByRole('dialog', { name: 'מחשבון קצב ומרוצים' });
    const minInput = within(dialog).getByLabelText('דקות');
    fireEvent.change(minInput, { target: { value: '20' } });

    // 5K in 20:00 -> 4:00/km & VDOT ~49.8
    expect(within(dialog).getAllByText('4:00').length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getByText(/VDOT 49\.\d/)).toBeInTheDocument();

    // Clearing time shows inline validation alert
    fireEvent.change(minInput, { target: { value: '0' } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/הזינו זמן ריצה סביר/);
  });

  it('shows all 5 VDOT training pace zones in the Zones tab', () => {
    render(<PaceCalculatorSheet isOpen onClose={vi.fn()} sessions={[]} />);

    const dialog = screen.getByRole('dialog', { name: 'מחשבון קצב ומרוצים' });
    fireEvent.click(within(dialog).getByRole('tab', { name: 'אזורי אימון' }));

    const list = within(dialog).getByRole('list', { name: 'אזורי קצב אימון לפי VDOT' });
    expect(within(list).getByText('ריצה קלה')).toBeInTheDocument();
    expect(within(list).getByText('קצב מרתון')).toBeInTheDocument();
    expect(within(list).getByText('סף אנאירובי')).toBeInTheDocument();
    expect(within(list).getByText('אינטרוולים VO2max')).toBeInTheDocument();
    expect(within(list).getByText('חזרות מהירות')).toBeInTheDocument();
  });

  it('jumps from a prediction row into cumulative per-km splits preview', () => {
    render(<PaceCalculatorSheet isOpen onClose={vi.fn()} sessions={[]} />);

    const dialog = screen.getByRole('dialog', { name: 'מחשבון קצב ומרוצים' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'הצגת פיצולי קצב עבור 5 ק״מ' }));

    expect(within(dialog).getByRole('tab', { name: 'פיצולי קצב' })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    const table = within(dialog).getByRole('table', { name: 'פיצולי קצב ל-5 ק״מ' });
    const rows = within(table).getAllByRole('row');
    // 1 header row + 5 km split rows
    expect(rows).toHaveLength(6);
    expect(within(rows[1]!).getAllByText('5:00')).toHaveLength(2);
    expect(within(rows[2]!).getByText('10:00')).toBeInTheDocument();
    expect(within(rows[3]!).getByText(/אמצע הדרך/)).toBeInTheDocument();
    expect(within(rows[5]!).getByText('25:00')).toBeInTheDocument();
    expect(within(rows[5]!).getByText(/סיום/)).toBeInTheDocument();
    // Exactly one halfway marker across the table
    expect(within(table).getAllByText(/אמצע הדרך/)).toHaveLength(1);
  });
});
