// OverlayErrorBoundary - Lightweight error boundary for individual overlays
// Catches errors in overlays/modals without crashing the entire workout

import { AlertTriangle } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { logger } from '../../../utils/logger';

interface Props {
  children: ReactNode;
  /** What to show when the overlay crashes */
  fallbackLabel?: string;
  /** Called when user dismisses the error */
  onDismiss?: () => void;
}

interface State {
  hasError: boolean;
}

/**
 * Lightweight boundary for overlays. If a tutorial/settings/coach crashes,
 * the user can dismiss and continue their workout.
 */
class OverlayErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): Partial<State> {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logger.ui.error(`${this.props.fallbackLabel || 'Overlay'}: ${error.message}`, error);
    logger.ui.error('Stack', info.componentStack);
  }

  handleDismiss = (): void => {
    this.setState({ hasError: false });
    this.props.onDismiss?.();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          role="alert"
          className="fixed inset-0 z-error-boundary flex items-center justify-center p-6"
          style={{ background: 'var(--color-scrim)' }}
        >
          <div
            className="p-6 max-w-sm w-full text-center"
            style={{
              background: 'var(--fs-surface)',
              borderRadius: 'var(--radius-2xl)',
              border: '1px solid var(--color-border)',
              boxShadow: 'var(--shadow-elevated)',
            }}
          >
            <div
              className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full"
              style={{ background: 'var(--color-error-muted)' }}
              aria-hidden="true"
            >
              <AlertTriangle size={24} style={{ color: 'var(--color-error-fg)' }} />
            </div>
            <h3
              className="font-bold text-lg mb-2"
              style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-body)' }}
            >
              {this.props.fallbackLabel || 'שגיאה'}
            </h3>
            <p className="text-sm mb-5" style={{ color: 'var(--fs-muted)' }}>
              משהו השתבש. האימון שלכם לא נפגע.
            </p>
            <button
              type="button"
              onClick={this.handleDismiss}
              className="w-full min-h-[44px] px-5 py-3 rounded-full font-bold active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
              style={{
                background: 'var(--btn-primary-bg)',
                color: 'var(--btn-primary-text)',
                fontFamily: 'var(--font-body)',
              }}
            >
              סגירה וחזרה לאימון
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default OverlayErrorBoundary;
