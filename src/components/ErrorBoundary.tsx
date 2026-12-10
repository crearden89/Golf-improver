import { Component, type ReactNode } from 'react';
import { Button } from './ui';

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
        <h1 className="border-b-2 border-ink pb-1.5 font-display text-[2.5rem] font-bold uppercase leading-[0.95] tracking-tight text-ink">
          Something went wrong
        </h1>
        <p>The app couldn’t load your data. This can happen in a private browsing window, or if the phone is out of storage.</p>
        <p className="text-sm text-pencil">{this.state.error.message}</p>
        <Button onClick={() => location.reload()}>Try again</Button>
      </div>
    );
  }
}
