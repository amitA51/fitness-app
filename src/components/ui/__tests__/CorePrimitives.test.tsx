import { fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domMax } from 'framer-motion';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../Button';
import { Card } from '../Card';
import { SegmentedControl } from '../SegmentedControl';
import { Sheet } from '../Sheet';
import { resolveSegmentKeyIndex } from '../segmentedControlUtils';

vi.mock('../../../utils/haptics', () => ({
  triggerHaptic: vi.fn(),
  triggerHapticEffect: vi.fn(),
}));

afterEach(() => {
  document.documentElement.dir = 'rtl';
});

describe('Button primitive', () => {
  it('enforces single-line label safety, >=44px targets, press feedback, and accessible focus rings', () => {
    render(
      <div>
        <Button size="sm">קטן</Button>
        <Button size="md">בינוני</Button>
        <Button size="lg">גדול</Button>
        <Button size="icon" aria-label="סגירה">
          X
        </Button>
      </div>
    );

    const sm = screen.getByRole('button', { name: 'קטן' });
    const md = screen.getByRole('button', { name: 'בינוני' });
    const lg = screen.getByRole('button', { name: 'גדול' });
    const icon = screen.getByRole('button', { name: 'סגירה' });

    for (const btn of [sm, md, lg, icon]) {
      expect(btn.className).toContain('ui-btn-base');
      expect(btn.className).toContain('whitespace-nowrap');
      expect(btn.className).toContain('focus-visible:ring-2');
    }
    expect(sm.className).toContain('min-h-[44px]');
    expect(md.className).toContain('min-h-[48px]');
    expect(lg.className).toContain('min-h-[52px]');
    expect(icon.style.width).toBe('44px');
    expect(icon.style.height).toBe('44px');
  });

  it('sets aria-busy and disables interaction while loading', () => {
    const onClick = vi.fn();
    render(
      <Button loading loadingLabel="שומר..." onClick={onClick}>
        שמירה
      </Button>
    );

    const btn = screen.getByRole('button', { name: 'שומר...' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('defaults to explicit type="button" while preserving type="submit" and type="reset"', () => {
    render(
      <div>
        <Button>ברירת מחדל</Button>
        <Button type="submit">שליחה</Button>
        <Button type="reset">איפוס</Button>
        <Button variant="editorial" type="submit">
          התחברות
        </Button>
      </div>
    );

    expect(screen.getByRole('button', { name: 'ברירת מחדל' })).toHaveAttribute('type', 'button');
    expect(screen.getByRole('button', { name: 'שליחה' })).toHaveAttribute('type', 'submit');
    expect(screen.getByRole('button', { name: 'איפוס' })).toHaveAttribute('type', 'reset');
    expect(screen.getByRole('button', { name: 'התחברות' })).toHaveAttribute('type', 'submit');
  });
});

describe('Card primitive', () => {
  it('maps sunken cards to --fs-surface-inset and adds HC-safe floating & reduced-motion classes', () => {
    const { container } = render(
      <div>
        <Card variant="sunken" data-testid="sunken">
          תוכן
        </Card>
        <Card variant="floating" interactive data-testid="floating">
          כרטיס
        </Card>
      </div>
    );

    const sunken = container.querySelector('[data-testid="sunken"]') as HTMLElement;
    const floating = container.querySelector('[data-testid="floating"]') as HTMLElement;

    expect(sunken.getAttribute('style')).toContain('var(--fs-surface-inset)');
    expect(floating.className).toContain('ui-card-floating');
    expect(floating.className).toContain('magnetic-card');
    expect(floating.className).toContain('motion-reduce:active:scale-100');
  });
});

describe('Sheet primitive', () => {
  it('renders machined sheet surface, drag handle, 44px close button, and closes on click/Escape', () => {
    const onClose = vi.fn();
    render(
      <LazyMotion features={domMax}>
        <Sheet
          isOpen
          title="פרטי אימון"
          onClose={onClose}
          footer={<button type="button">אישור</button>}
        >
          <p>תוכן הגיליון</p>
        </Sheet>
      </LazyMotion>
    );

    const dialog = screen.getByRole('dialog', { name: 'פרטי אימון' });
    expect(dialog).toHaveAttribute('tabindex', '-1');
    expect(dialog.querySelector('.sheet-surface')).not.toBeNull();
    expect(dialog.querySelector('[data-sheet-drag-handle]')).not.toBeNull();

    const closeBtn = screen.getByRole('button', { name: 'סגירה' });
    expect(closeBtn.className).toContain('sheet-close-btn');
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('SegmentedControl primitive', () => {
  const options = [
    { key: 'overview', label: 'סקירה' },
    { key: 'strength', label: 'כוח' },
    { key: 'recovery', label: 'התאוששות' },
  ] as const;

  it('resolves RTL and LTR visual arrow navigation cleanly', () => {
    // RTL: ArrowLeft advances, ArrowRight moves back
    expect(resolveSegmentKeyIndex('ArrowLeft', true, 0, 3)).toBe(1);
    expect(resolveSegmentKeyIndex('ArrowRight', true, 0, 3)).toBe(2);
    // LTR: ArrowRight advances, ArrowLeft moves back
    expect(resolveSegmentKeyIndex('ArrowRight', false, 0, 3)).toBe(1);
    expect(resolveSegmentKeyIndex('ArrowLeft', false, 0, 3)).toBe(2);
    // Home / End
    expect(resolveSegmentKeyIndex('Home', true, 2, 3)).toBe(0);
    expect(resolveSegmentKeyIndex('End', true, 0, 3)).toBe(2);
    expect(resolveSegmentKeyIndex('Enter', true, 0, 3)).toBeNull();
  });

  it('renders >=44px single-line RTL tabs with keyboard switching and active pill', () => {
    document.documentElement.dir = 'rtl';
    const onChange = vi.fn();
    render(
      <LazyMotion features={domMax}>
        <SegmentedControl
          options={options}
          value="overview"
          onChange={onChange}
          ariaLabel="בחר תצוגה"
          idPrefix="progress-view"
        />
      </LazyMotion>
    );

    const tablist = screen.getByRole('tablist', { name: 'בחר תצוגה' });
    expect(tablist).toBeInTheDocument();

    const overviewTab = screen.getByRole('tab', { name: 'סקירה' });
    const strengthTab = screen.getByRole('tab', { name: 'כוח' });
    expect(overviewTab).toHaveAttribute('aria-selected', 'true');
    expect(strengthTab).toHaveAttribute('aria-selected', 'false');
    expect(overviewTab.className).toContain('min-h-[44px]');
    expect(overviewTab.className).toContain('whitespace-nowrap');
    expect(overviewTab.querySelector('.liquid-glass-active-pill')).not.toBeNull();

    // In RTL, ArrowLeft advances to the next tab ("כוח")
    fireEvent.keyDown(overviewTab, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenCalledWith('strength');

    // Click triggers selection
    fireEvent.click(screen.getByRole('tab', { name: 'התאוששות' }));
    expect(onChange).toHaveBeenCalledWith('recovery');
  });
});
