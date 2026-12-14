import { Component } from "react";

/** Last line of defence: a render error shows a recoverable screen instead of a blank page. */
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    // Surface in the browser console / any error-tracking script the host page adds.
    console.error("Postiva UI crashed:", error, info?.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="grid min-h-screen place-items-center bg-bg px-6">
        <div role="alert" className="max-w-sm text-center">
          <h1 className="text-lg font-medium text-ink">Something went wrong</h1>
          <p className="mt-2 text-sm leading-relaxed text-mute">
            Postiva hit an unexpected error. Your scheduled videos are safe. Reload the page to continue.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button type="button" className="btn" onClick={() => window.location.reload()}>
              Reload page
            </button>
            <a href="/" className="btn-ghost">
              Go to home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
