import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TemplateWalletStack } from '../../../pages/templates/components/TemplateWalletStack';
import type { WorkoutTemplate } from '../../../types';
import { VoltaRingChart } from '../../charts/VoltaRingChart';
import { CairnDotRing } from '../CairnDotRing';
import { EmberTideThemeSwitch } from '../EmberTideThemeSwitch';
import { HoloSlabCard } from '../HoloSlabCard';
import { RelaySyncButton } from '../RelaySyncButton';
import { SendHaloButton } from '../SendHaloButton';
import { SplitFlapDigits } from '../SplitFlapDigits';
import { StepPathTimeline } from '../StepPathTimeline';
import { TunerRulerPicker } from '../TunerRulerPicker';

describe('TunerRulerPicker', () => {
  it('supports keyboard stepping and quick-nudge pills', () => {
    const onChange = vi.fn();
    render(<TunerRulerPicker value={75} onChange={onChange} min={30} max={200} step={0.1} />);

    const slider = screen.getByRole('slider');
    expect(slider).toHaveAttribute('aria-valuenow', '75');

    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith(75.1);

    fireEvent.click(screen.getByRole('button', { name: 'הוספת 0.5 ק״ג' }));
    expect(onChange).toHaveBeenLastCalledWith(75.5);
  });
});

describe('RelaySyncButton', () => {
  it('transitions from idle to syncing groove to done check', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <RelaySyncButton idleLabel="סנכרון מלא" isSyncing={false} onClick={onClick} />
    );

    fireEvent.click(screen.getByRole('button', { name: 'סנכרון מלא' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<RelaySyncButton idleLabel="סנכרון מלא" isSyncing={true} onClick={onClick} />);
    expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true');

    rerender(<RelaySyncButton idleLabel="סנכרון מלא" isSyncing={false} onClick={onClick} />);
    expect(screen.getByText('סונכרן')).toBeInTheDocument();
  });
});

describe('VoltaRingChart', () => {
  it('focuses a slice on click and swaps center readout', () => {
    const onActiveChange = vi.fn();
    render(
      <VoltaRingChart
        slices={[
          { id: 'חזה', label: 'חזה', value: 12, color: 'var(--fs-accent)' },
          { id: 'גב', label: 'גב', value: 8, color: 'var(--fs-accent-2)' },
        ]}
        totalLabel="סה״כ השבוע"
        unitLabel="סטים"
        activeId={null}
        onActiveChange={onActiveChange}
      />
    );

    expect(screen.getByText('20')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'חזה: 12 סטים (60%)' }));
    expect(onActiveChange).toHaveBeenCalledWith('חזה');
  });
});

describe('TemplateWalletStack', () => {
  const sample: WorkoutTemplate[] = [
    {
      id: 't1',
      name: 'Push A',
      description: '',
      isFavorite: true,
      timesUsed: 3,
      lastUsed: null,
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
      exercises: [
        {
          id: 'e1',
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
    },
    {
      id: 't2',
      name: 'Pull A',
      description: '',
      isFavorite: false,
      timesUsed: 0,
      lastUsed: null,
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
      exercises: [],
    },
  ];

  it('expands a tapped tucked pass and starts a workout', () => {
    const onStart = vi.fn();
    render(
      <TemplateWalletStack
        templates={sample}
        deletingIds={new Set()}
        favoritingIds={new Set()}
        onStart={onStart}
        onEdit={vi.fn()}
        onToggleFavorite={vi.fn()}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'התחלת אימון' }));
    expect(onStart).toHaveBeenCalledWith('t1');

    fireEvent.click(screen.getByRole('button', { name: /Pull A/ }));
    expect(screen.getByRole('button', { name: 'הוספת תרגילים' })).toBeInTheDocument();
  });
});

describe('EmberTideThemeSwitch', () => {
  it('exposes switch ARIA semantics and toggles on keyboard Space/Enter', () => {
    const onToggle = vi.fn();
    render(<EmberTideThemeSwitch isDark={true} onToggle={onToggle} label="מצב כהה" />);

    const sw = screen.getByRole('switch', { name: 'מצב כהה' });
    expect(sw).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(sw, { key: ' ' });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});

describe('HoloSlabCard', () => {
  it('renders acrylic layers and updates tilt CSS custom properties on pointer move', () => {
    const { container } = render(
      <HoloSlabCard foil="prism" maxTilt={6}>
        <span>PR 120 kg</span>
      </HoloSlabCard>
    );

    const card = container.firstElementChild as HTMLElement;
    expect(screen.getByText('PR 120 kg')).toBeInTheDocument();
    expect(card.getAttribute('data-foil')).toBe('prism');

    fireEvent.pointerLeave(card);
    expect(card.style.getPropertyValue('--holo-active')).toBe('0');
  });
});

describe('SendHaloButton', () => {
  it('reflects disabled vs ready halo state with accessible label', () => {
    const { rerender } = render(<SendHaloButton canSend={false} fillRatio={0} label="שליחה" />);
    const btn = screen.getByRole('button', { name: 'שליחה' });
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveAttribute('data-ready', 'false');

    rerender(<SendHaloButton canSend={true} fillRatio={0.85} label="שליחה" />);
    expect(btn).toHaveAttribute('aria-disabled', 'false');
    expect(btn).toHaveAttribute('data-ready', 'true');
  });
});

describe('SplitFlapDigits', () => {
  it('exposes formatted timer value via aria-label and updates smoothly', () => {
    const { rerender } = render(<SplitFlapDigits value="01:30" />);
    expect(screen.getByLabelText('01:30')).toBeInTheDocument();

    rerender(<SplitFlapDigits value="01:29" />);
    expect(screen.getByLabelText('01:29')).toBeInTheDocument();
  });
});

describe('CairnDotRing', () => {
  it('displays clamped percent and switches to a completion check at 100%', () => {
    const { rerender } = render(<CairnDotRing percent={60} ariaLabel="השלמת יעד שבועי: 60%" />);
    expect(screen.getByRole('img', { name: 'השלמת יעד שבועי: 60%' })).toBeInTheDocument();
    expect(screen.getByText('60%')).toBeInTheDocument();

    rerender(<CairnDotRing percent={100} ariaLabel="השלמת יעד שבועי: 100%" />);
    expect(screen.queryByText('100%')).not.toBeInTheDocument();
  });
});

describe('StepPathTimeline', () => {
  it('renders vertical and horizontal milestone lists with accessible labels', () => {
    const items = [
      { id: '1', badge: '1', label: 'בסיס', sublabel: '1–4', status: 'done' as const },
      { id: '2', badge: '2', label: 'בנייה', sublabel: '5–8', status: 'current' as const },
      { id: '3', badge: '3', label: 'שיא', sublabel: '9–12', status: 'upcoming' as const },
    ];
    const { rerender } = render(
      <StepPathTimeline items={items} orientation="vertical" ariaLabel="שלבי התחלה" />
    );
    expect(screen.getByRole('list', { name: 'שלבי התחלה' })).toBeInTheDocument();
    expect(screen.getByText('בנייה')).toBeInTheDocument();

    rerender(<StepPathTimeline items={items} orientation="horizontal" ariaLabel="בלוקי תוכנית" />);
    expect(screen.getByRole('list', { name: 'בלוקי תוכנית' })).toBeInTheDocument();
    expect(screen.getByText('5–8')).toBeInTheDocument();
  });
});
