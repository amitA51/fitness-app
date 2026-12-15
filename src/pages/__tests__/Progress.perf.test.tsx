import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as reducedMotionHook from '../../hooks/useReducedMotion';
import ProgressPage from '../Progress';

const glassLensMock = vi.fn(() => <div data-testid="mock-glass-lens" />);
const addWeightModalMock = vi.fn(() => <div data-testid="mock-add-weight-modal" />);
const addMeasurementModalMock = vi.fn(() => <div data-testid="mock-add-measurement-modal" />);
const addRecoveryModalMock = vi.fn(() => <div data-testid="mock-add-recovery-modal" />);

vi.mock('../../components/liquid-glass/glass-lens', () => ({
  default: () => glassLensMock(),
  GlassLens: () => glassLensMock(),
}));

vi.mock('../progress/modals/AddWeightModal', () => ({
  default: () => addWeightModalMock(),
  AddWeightModal: () => addWeightModalMock(),
}));

vi.mock('../progress/modals/AddMeasurementModal', () => ({
  default: () => addMeasurementModalMock(),
  AddMeasurementModal: () => addMeasurementModalMock(),
}));

vi.mock('../progress/modals/AddRecoveryModal', () => ({
  default: () => addRecoveryModalMock(),
  AddRecoveryModal: () => addRecoveryModalMock(),
}));

vi.mock('../../services/dataService', () => ({
  getWorkoutSessions: vi.fn(async () => []),
  getAllWorkoutSessions: vi.fn(async () => []),
}));

afterEach(() => {
  vi.restoreAllMocks();
  glassLensMock.mockClear();
  addWeightModalMock.mockClear();
  addMeasurementModalMock.mockClear();
  addRecoveryModalMock.mockClear();
});

describe('ProgressPage — lazy chunk & mount gating', () => {
  it('has no static import of liquid-glass, secondary tabs, or add modals', () => {
    const source = readFileSync(join(__dirname, '..', 'Progress.tsx'), 'utf8');
    expect(source).not.toMatch(/^import\s+.*liquid-glass/m);
    expect(source).not.toMatch(/^import\s+.*SegmentedControl/m);
    expect(source).not.toMatch(/^import\s+.*WorkoutsTab/m);
    expect(source).not.toMatch(/^import\s+.*BodyTab/m);
    expect(source).not.toMatch(/^import\s+.*RecoveryTab/m);
    expect(source).not.toMatch(/^import\s+.*AddWeightModal/m);
    expect(source).not.toMatch(/^import\s+.*AddMeasurementModal/m);
    expect(source).not.toMatch(/^import\s+.*AddRecoveryModal/m);
  });

  it('does not mount GlassLens or closed modals when reducedMotion is active', async () => {
    vi.spyOn(reducedMotionHook, 'useReducedMotion').mockReturnValue(true);

    render(
      <MemoryRouter>
        <ProgressPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('האימון הראשון פותח את המעקב')).toBeInTheDocument();
    expect(glassLensMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('mock-glass-lens')).not.toBeInTheDocument();
    expect(addWeightModalMock).not.toHaveBeenCalled();
    expect(addMeasurementModalMock).not.toHaveBeenCalled();
    expect(addRecoveryModalMock).not.toHaveBeenCalled();
  });

  it('lazily mounts GlassLens only when reducedMotion is false', async () => {
    vi.spyOn(reducedMotionHook, 'useReducedMotion').mockReturnValue(false);

    render(
      <MemoryRouter>
        <ProgressPage />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('mock-glass-lens')).toBeInTheDocument();
    expect(addWeightModalMock).not.toHaveBeenCalled();
    expect(addMeasurementModalMock).not.toHaveBeenCalled();
    expect(addRecoveryModalMock).not.toHaveBeenCalled();
  });
});
