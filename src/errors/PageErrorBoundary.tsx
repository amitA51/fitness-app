import { AlertTriangle, RefreshCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { captureException } from '../lib/sentryLazy';
import { logger } from '../utils/logger';

interface PageErrorBoundaryProps {
  children: ReactNode;
  pageLabel: string;
  onReset?: () => void;
}

interface PageErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class PageErrorBoundary extends Component<PageErrorBoundaryProps, PageErrorBoundaryState> {
  state: PageErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): PageErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logger.app.error(`PageErrorBoundary [${this.props.pageLabel}]`, {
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
        tags: { page: this.props.pageLabel },
      });
    } catch {
      // Sentry not initialized
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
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
        className="min-h-[60vh] min-h-[60dvh] flex flex-col items-center justify-center px-6 py-10 text-center bg-[var(--fs-bg)] text-[var(--fs-ink)]"
      >
        <div className="size-14 rounded-2xl flex items-center justify-center mb-4 border border-[var(--color-border)] bg-[var(--color-error-muted)]">
          <AlertTriangle size={24} aria-hidden="true" className="text-[var(--color-error-fg)]" />
        </div>
        <h2 className="text-[19px] font-bold text-[var(--fs-ink)] mb-1.5 leading-snug">
          משהו השתבש ב{this.props.pageLabel}
        </h2>
        <p className="text-[14px] text-[var(--fs-muted)] max-w-[300px] leading-relaxed mb-6">
          ייתכן שהפעולה לא הושלמה. אפשר לנסות שוב או לרענן את הדף.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={this.handleReset}
            className="btn-primary focus-ring inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-[15px] whitespace-nowrap active:scale-[0.98]"
          >
            <RefreshCcw size={16} aria-hidden="true" />
            נסו שוב
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            className="btn-secondary focus-ring inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 text-[15px] whitespace-nowrap active:scale-[0.98]"
          >
            רענון הדף
          </button>
        </div>
      </div>
    );
  }
}

export default PageErrorBoundary;
