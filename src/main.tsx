import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected rendering error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#e8e3dc] dark:bg-[#0f0f0f] p-6">
          <div className="max-w-md w-full bg-[#f3efe8] dark:bg-[#171717] border border-[#cfc8bc] dark:border-[#2a2a2e] rounded-md p-6 space-y-3">
            <h1 className="text-base font-serif font-semibold text-[#141414] dark:text-[#f4f3ef]">
              Meridian Workbench Recovery
            </h1>
            <p className="text-xs text-[#4a4640] dark:text-[#a8a59e]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium text-white bg-[#9f1d35] dark:bg-[#c81e3a] rounded hover:opacity-90 cursor-pointer"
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

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
