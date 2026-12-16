import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MuscleMap } from '../MuscleMap';

describe('MuscleMap — static mode backwards compatibility', () => {
  it('renders static front/back SVGs with role="img", zero interactive buttons, and compact sizing', () => {
    const { container } = render(<MuscleMap primary={['Chest']} secondary={['Triceps']} />);

    const img = screen.getByRole('img', { name: 'שרירים בעבודה: חזה, יד אחורית' });
    expect(img).toBeInTheDocument();
    expect(img.getAttribute('class')).toContain('w-[78px]');

    // Back view remains decorative (aria-hidden) and no button roles exist in static mode.
    const svgs = container.querySelectorAll('svg');
    expect(svgs).toHaveLength(2);
    expect(svgs[1]).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByTestId('muscle-map-caption-chip')).not.toBeInTheDocument();
  });
});

describe('MuscleMap — interactive region selection & accessibility', () => {
  it('groups bilateral left/right shapes into a single tabbable button per muscle per side', () => {
    const onSelect = vi.fn();
    render(<MuscleMap onSelectRegion={onSelect} size="interactive" />);

    const frontGroup = screen.getByRole('group', { name: 'מפת שרירים: חזית' });
    const backGroup = screen.getByRole('group', { name: 'מפת שרירים: גב' });
    expect(frontGroup.getAttribute('class')).toContain('w-[116px]');
    expect(backGroup.getAttribute('class')).toContain('w-[116px]');

    // Paired muscles render ONCE with both bilateral shapes inside the same button group.
    const chestBtn = screen.getByRole('button', { name: 'חזה' });
    expect(chestBtn).toHaveAttribute('tabindex', '0');
    expect(chestBtn).toHaveAttribute('aria-pressed', 'false');
    expect(chestBtn.querySelectorAll('ellipse')).toHaveLength(2);

    const bicepsBtn = screen.getByRole('button', { name: 'יד קדמית' });
    expect(bicepsBtn.querySelectorAll('ellipse')).toHaveLength(2);

    const quadsBtn = screen.getByRole('button', { name: 'ארבע ראשי' });
    expect(quadsBtn.querySelectorAll('ellipse')).toHaveLength(2);

    const latsBtn = screen.getByRole('button', { name: 'גב רחב' });
    expect(latsBtn.querySelectorAll('ellipse')).toHaveLength(2);

    // 8 front regions + 8 back regions = 16 single-tab-stop groups (not 28+ individual shapes).
    expect(screen.getAllByRole('button')).toHaveLength(16);
  });

  it('activates region selection via click, Enter, and Space while ignoring unrelated keys', () => {
    const onSelect = vi.fn();
    render(<MuscleMap onSelectRegion={onSelect} />);

    const chestBtn = screen.getByRole('button', { name: 'חזה' });
    fireEvent.click(chestBtn);
    expect(onSelect).toHaveBeenNthCalledWith(1, 'chest');

    const quadsBtn = screen.getByRole('button', { name: 'ארבע ראשי' });
    fireEvent.keyDown(quadsBtn, { key: 'Enter' });
    expect(onSelect).toHaveBeenNthCalledWith(2, 'quads');

    const latsBtn = screen.getByRole('button', { name: 'גב רחב' });
    fireEvent.keyDown(latsBtn, { key: ' ' });
    expect(onSelect).toHaveBeenNthCalledWith(3, 'lats');

    fireEvent.keyDown(latsBtn, { key: 'Escape' });
    expect(onSelect).toHaveBeenCalledTimes(3);
  });

  it('marks selectedRegion and primary coarse muscles as pressed and updates the Hebrew caption chip', () => {
    const onSelect = vi.fn();
    const { rerender } = render(<MuscleMap onSelectRegion={onSelect} selectedRegion={null} />);

    const chip = screen.getByTestId('muscle-map-caption-chip');
    expect(chip).toHaveTextContent('בחירת שריר לסינון');
    expect(chip).toHaveAttribute('data-state', 'idle');

    // Hover preview updates the caption chip and clears cleanly on leave.
    const shouldersBtn = screen.getByRole('button', { name: 'כתפיים' });
    fireEvent.mouseEnter(shouldersBtn);
    expect(chip).toHaveTextContent('כתפיים');
    expect(chip).toHaveAttribute('data-state', 'preview');

    fireEvent.mouseLeave(shouldersBtn);
    expect(chip).toHaveTextContent('בחירת שריר לסינון');

    // Keyboard focus also updates the caption chip.
    const trapsBtn = screen.getByRole('button', { name: 'טרפזים' });
    fireEvent.focus(trapsBtn);
    expect(chip).toHaveTextContent('טרפזים');
    fireEvent.blur(trapsBtn);
    expect(chip).toHaveTextContent('בחירת שריר לסינון');

    // Explicit selectedRegion marks aria-pressed="true" and shows region label.
    rerender(<MuscleMap onSelectRegion={onSelect} selectedRegion="biceps" />);
    expect(screen.getByRole('button', { name: 'יד קדמית' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(chip).toHaveTextContent('יד קדמית');
    expect(chip).toHaveAttribute('data-state', 'selected');

    // Coarse primary group ('Legs') highlights all leg regions and labels the coarse group.
    rerender(<MuscleMap onSelectRegion={onSelect} primary={['Legs']} selectedRegion={null} />);
    expect(screen.getByRole('button', { name: 'ארבע ראשי' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'מיתרי הירך' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'ישבן' })).toHaveAttribute('aria-pressed', 'true');
    expect(chip).toHaveTextContent('רגליים');
  });

  it('enforces hover-guard, GPU ease-out, high-contrast, and 3-way reduced-motion rules in muscle-heatmap.css', () => {
    const css = readFileSync(join(__dirname, '..', 'muscle-heatmap.css'), 'utf8');

    expect(css).not.toMatch(/transition\s*:\s*all\b/i);
    expect(css).toContain('var(--ease-out)');
    expect(css).toContain('@media (hover: hover) and (pointer: fine)');
    expect(css).toContain('html.high-contrast');
    expect(css).toContain('html.a11y-contrast-high');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('html.reduce-motion');
    expect(css).toContain('html.a11y-reduce-motion');
  });
});
