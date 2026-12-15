import { AlertTriangle, RefreshCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { captureException } from '../lib/sentryLazy';
import { logger } from '../utils/logger';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class RootErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logger.app.error('RootErrorBoundary caught error', {
      message: error.message,
      stack: info.componentStack,
    });

    try {
      captureException(error, {
        contexts: {
          react: {
            componentStack: info.componentStack,
          },
        },
      });
    } catch {
      // Sentry not initialized
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div
        dir="rtl"
        lang="he"
        role="alert"
        className="min-h-screen min-h-[100dvh] flex flex-col items-center justify-center p-6 text-center bg-[var(--fs-bg)] text-[var(--fs-ink)]"
        style={{ fontFamily: 'var(--font-hebrew, system-ui, sans-serif)' }}
      >
        <div className="size-20 rounded-3xl flex items-center justify-center mb-6 border border-[var(--color-border)] bg-[var(--color-error-muted)]">
          <AlertTriangle size={38} aria-hidden="true" className="text-[var(--color-error-fg)]" />
        </div>
        <h1 className="text-2xl font-bold text-[var(--fs-ink)] mb-3 leading-tight">
          אירעה שגיאה קריטית
        </h1>
        <p className="text-base text-[var(--fs-muted)] max-w-[400px] leading-relaxed mb-8">
          אירעה בעיה בלתי צפויה וייתכן שהפעולה האחרונה לא הושלמה. נסו שוב או רעננו את הדף.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={this.handleReset}
            className="btn-primary focus-ring inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 text-base font-semibold whitespace-nowrap active:scale-[0.98]"
          >
            <RefreshCcw size={18} aria-hidden="true" />
            נסו שוב
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            className="btn-secondary focus-ring inline-flex items-center justify-center min-h-[44px] px-6 py-3 text-base font-semibold whitespace-nowrap border-2 border-[var(--fs-edge)] active:scale-[0.98]"
          >
            רענון הדף
          </button>
        </div>
      </div>
    );
  }
}
