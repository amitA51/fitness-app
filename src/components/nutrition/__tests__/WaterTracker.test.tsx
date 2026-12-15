import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WaterTracker } from '../WaterTracker';

const addWaterEntryMock = vi.fn().mockResolvedValue({});
const getWaterTotalForDateMock = vi.fn().mockResolvedValue(0);

vi.mock('../../../services/waterService', () => ({
  WATER_UPDATED_EVENT: 'water-updated',
  addWaterEntry: (...args: unknown[]) => addWaterEntryMock(...args),
  getGlassSize: () => 250,
  getWaterGoal: () => 2500,
  getWaterTotalForDate: (...args: unknown[]) => getWaterTotalForDateMock(...args),
}));

vi.mock('../../../utils/haptics', () => ({
  triggerHapticEffect: vi.fn(),
}));

vi.mock('../../../components/ui/GlobalToast', () => ({
  showToast: vi.fn(),
}));

describe('WaterTracker', () => {
  beforeEach(() => {
    addWaterEntryMock.mockClear();
    getWaterTotalForDateMock.mockResolvedValue(0);
  });

  it('renders +250 ml and +500 ml quick-add buttons with clear Hebrew labels', async () => {
    render(<WaterTracker selectedDate="2026-05-13" isToday />);

    const add250 = screen.getByRole('button', { name: 'הוספת 250 מ״ל' });
    const add500 = screen.getByRole('button', { name: 'הוספת 500 מ״ל' });
    const removeBtn = screen.getByRole('button', { name: 'הסרת כוס מים' });

    expect(add250).toBeInTheDocument();
    expect(add500).toBeInTheDocument();
    expect(removeBtn).toBeDisabled();

    fireEvent.click(add250);
    await waitFor(() => {
      expect(addWaterEntryMock).toHaveBeenCalledWith(250, '2026-05-13');
    });
    expect(screen.getByText('250')).toBeInTheDocument();

    fireEvent.click(add500);
    await waitFor(() => {
      expect(addWaterEntryMock).toHaveBeenCalledWith(500, '2026-05-13');
    });
    expect(screen.getByText('750')).toBeInTheDocument();

    fireEvent.click(add500);
    await waitFor(() => {
      expect(addWaterEntryMock).toHaveBeenCalledWith(500, '2026-05-13');
    });
    expect(screen.getByText('1.25')).toBeInTheDocument();
    expect(screen.getByText('ליטר')).toBeInTheDocument();

    expect(removeBtn).not.toBeDisabled();
    fireEvent.click(removeBtn);
    await waitFor(() => {
      expect(addWaterEntryMock).toHaveBeenCalledWith(-250, '2026-05-13');
    });
    expect(screen.getByText('1')).toBeInTheDocument();
  });
});
