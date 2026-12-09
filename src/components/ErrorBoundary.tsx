import { Component, type ReactNode } from 'react';

/** Shows a plain message instead of a blank screen if something fails (e.g. phone storage unavailable). */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="safe-top mx-auto max-w-xl space-y-3 p-6">
        <h1 className="text-2xl font-bold text-fairway-900">Something went wrong</h1>
        <p className="text-stone-700">
          The app couldn’t load your data. This can happen in a private browsing window, or if the phone is out of storage.
        </p>
        <p className="text-sm text-stone-500">{this.state.error.message}</p>
        <button type="button" className="min-h-12 rounded-xl bg-fairway-800 px-4 font-semibold text-white" onClick={() => location.reload()}>
          Try again
        </button>
      </div>
    );
  }
}
