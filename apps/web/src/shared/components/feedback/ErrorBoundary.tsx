import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Alert } from './Alert';
import { Button } from '@/shared/components/ui/Button';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message,
    };
  }

  public override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Future phases can forward boundary exceptions to telemetry
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-lg px-4 py-12">
          <Alert variant="danger" title="Something went wrong">
            <p className="mb-3">
              {this.state.errorMessage ?? 'An unexpected UI error occurred.'}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => this.setState({ hasError: false, errorMessage: null })}
            >
              Try again
            </Button>
          </Alert>
        </div>
      );
    }

    return this.props.children;
  }
}
