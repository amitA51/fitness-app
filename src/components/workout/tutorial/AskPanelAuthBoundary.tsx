// AskPanelAuthBoundary — guards only against rendering Ask tab outside AuthProvider.

import React from 'react';

export class AskPanelAuthBoundary extends React.Component<
  { children: React.ReactNode },
  { missingAuth: boolean }
> {
  state = { missingAuth: false };

  static getDerivedStateFromError(error: unknown): { missingAuth: boolean } {
    if (error instanceof Error && error.message.includes('AuthProvider')) {
      return { missingAuth: true };
    }
    throw error;
  }

  render() {
    if (this.state.missingAuth) {
      return <div role="tabpanel" id="coach-panel-ask" aria-labelledby="coach-tab-ask" />;
    }
    return this.props.children;
  }
}
