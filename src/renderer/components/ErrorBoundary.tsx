import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  sectionName: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error) {
    console.error(`[G-SMART FLASH] Section "${this.props.sectionName}" error:`, error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="card-panel p-6 max-w-xl mx-auto my-8 border-red-500/40 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-bold text-white">
                Section Error ({this.props.sectionName})
              </h2>
              <p className="text-xs text-slate-300 mt-1">
                An unexpected error occurred while rendering this module.
              </p>
              <pre className="mt-3 p-3 rounded-lg bg-surface-950 border border-slate-800 text-[11px] font-mono text-red-300 whitespace-pre-wrap break-all">
                {this.state.errorMessage}
              </pre>
            </div>
          </div>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            className="btn-primary text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry Section
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
