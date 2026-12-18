import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let formattedDetail = this.state.errorMessage;
    try {
      const parsed = JSON.parse(this.state.errorMessage) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        formattedDetail = `${parsed.error}${parsed.path ? ` (Path: ${parsed.path})` : ''}`;
      }
    } catch {
      // Non-JSON error message; display as-is.
    }

    return (
      <div className="min-h-screen na-shell-bg flex items-center justify-center p-6">
        <div className="w-full max-w-lg na-glass-panel rounded-3xl p-8">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B83B4B] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-semibold text-[#1E1B1A]">
                Application Error Encountered
              </h1>
              <p className="mt-2 text-sm text-[#5A524D] leading-relaxed">
                {formattedDetail}
              </p>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={this.handleReload}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Reload Workspace
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
