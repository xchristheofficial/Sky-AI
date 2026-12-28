import { Component, type ErrorInfo, type ReactNode } from 'react';

// A lazy chunk can fail to load: offline for the first time, a blocked request, or a
// deploy that replaced the hashed filename while the page was open. Without a
// boundary that rejection unmounts the whole conversation, so each answer keeps its
// own and falls back to the plain text the question already has.
type Props = { fallback: ReactNode; children: ReactNode };
type State = { failed: boolean };

export default class LazyBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Nothing actionable for the reader; keep the console useful for developers.
    console.warn('Answer renderer unavailable', error.message, info.componentStack);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
