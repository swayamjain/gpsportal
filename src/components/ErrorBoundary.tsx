import * as React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/primitives';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected rendering error',
    };
  }

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-page)] p-6 text-[var(--text-primary)]">
        <div className="max-w-md w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[var(--status-danger)] shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <h1 className="text-[15px] font-semibold">Portal encountered an error</h1>
              <p className="text-[13px] text-[var(--text-secondary)] mt-1">
                Your saved submissions and mill profiles remain safely stored in this browser.
              </p>
              <p className="text-[12px] font-mono-tabular text-[var(--text-muted)] mt-2 break-words">
                {this.state.errorMessage}
              </p>
            </div>
          </div>
          <div className="flex justify-end">
            <Button
              variant="primary"
              size="sm"
              onClick={() => window.location.reload()}
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              Reload Portal
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
