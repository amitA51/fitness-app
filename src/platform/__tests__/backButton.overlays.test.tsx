// Integration: the real Sheet / ConfirmDialog / PageHeader register into the
// dismiss stack, and one back press closes only the top-most of them.
import { render } from '@testing-library/react';
import { LazyMotion, domMax } from 'framer-motion';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import PageHeader from '../../components/ui/PageHeader';
import { Sheet } from '../../components/ui/Sheet';
import { decideBack, performBack, readBackContext } from '../backButton';
import { resetDismissStackForTests } from '../dismissStack';

const wrap = (node: ReactNode) => render(<LazyMotion features={domMax}>{node}</LazyMotion>);

const pressBack = (minimize = vi.fn()) => performBack(decideBack(readBackContext(true)), minimize);

afterEach(() => {
  resetDismissStackForTests();
});

describe('Android back with the shared overlays', () => {
  it('closes an open sheet instead of running the page back action', () => {
    const onSheetClose = vi.fn();
    const onPageBack = vi.fn();
    wrap(
      <>
        <PageHeader title="הגדרות" onBack={onPageBack} />
        <Sheet isOpen onClose={onSheetClose} title="בחירה">
          <p>תוכן</p>
        </Sheet>
      </>
    );
    pressBack();
    expect(onSheetClose).toHaveBeenCalledTimes(1);
    expect(onPageBack).not.toHaveBeenCalled();
  });

  it('closes only the confirm dialog that sits on top of a sheet', () => {
    const onSheetClose = vi.fn();
    const onCancel = vi.fn();
    wrap(
      <>
        <Sheet isOpen onClose={onSheetClose} title="תבנית">
          <p>תוכן</p>
        </Sheet>
        <ConfirmDialog
          isOpen
          title="למחוק?"
          description="אי אפשר לבטל."
          onConfirm={vi.fn()}
          onCancel={onCancel}
        />
      </>
    );
    pressBack();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSheetClose).not.toHaveBeenCalled();
  });

  it('does not cancel a confirm dialog while its action is pending', () => {
    const onCancel = vi.fn();
    wrap(
      <ConfirmDialog
        isOpen
        isPending
        title="שומר"
        description="רגע."
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />
    );
    pressBack();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('runs the PageHeader back action when nothing is open', () => {
    const onPageBack = vi.fn();
    wrap(<PageHeader title="ריצה" onBack={onPageBack} />);
    pressBack();
    expect(onPageBack).toHaveBeenCalledTimes(1);
  });

  it('a closed sheet leaves nothing on the stack', () => {
    const onClose = vi.fn();
    const minimize = vi.fn();
    const { rerender } = wrap(
      <Sheet isOpen onClose={onClose} title="בחירה">
        <p>תוכן</p>
      </Sheet>
    );
    rerender(
      <LazyMotion features={domMax}>
        <Sheet isOpen={false} onClose={onClose} title="בחירה">
          <p>תוכן</p>
        </Sheet>
      </LazyMotion>
    );
    window.history.replaceState(null, '', '/');
    document.body.classList.add('app-shell');
    pressBack(minimize);
    document.body.classList.remove('app-shell');
    expect(onClose).not.toHaveBeenCalled();
    expect(minimize).toHaveBeenCalledTimes(1);
  });
});
