import React from 'react';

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
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0A0C] text-[#F4F4F6] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#131318] border border-[#262630] rounded-2xl p-6">
            <h2 className="font-mona text-2xl font-bold tracking-[-0.02em] text-[#F43F5E] mb-2">
              Unable to Load View
            </h2>
            <p className="text-sm text-[#A1A1AA] mb-4 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2 text-sm font-medium bg-[#F43F5E] hover:bg-[#E11D48] text-white rounded-full transition-colors"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
