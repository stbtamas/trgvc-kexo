import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'An unexpected studio error occurred.';
    if (error?.message) {
      try {
        const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
        if (parsed && parsed.error) {
          message = `Sync permission error (${parsed.operationType || 'request'}): ${parsed.error}`;
        } else {
          message = error.message;
        }
      } catch {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error) {
    console.error('Kexo ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#09090B] text-[#FAFAFA] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl kexo-panel p-6 space-y-4 text-center">
            <div className="w-11 h-11 rounded-xl bg-[#E11D48]/15 border border-[#E11D48]/30 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5 text-[#FB7185]" />
            </div>
            <h1 className="font-display text-lg font-bold text-[#FAFAFA]">
              Studio View Interrupted
            </h1>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Return to Kexo</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
