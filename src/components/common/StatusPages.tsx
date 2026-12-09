import React from 'react';
import { Check, TriangleAlert } from 'lucide-react';

export interface LoadingPageProps {
  message?: string;
  compact?: boolean;
}

export const LoadingPage: React.FC<LoadingPageProps> = ({
  message = 'Loading…',
  compact = false,
}) => (
  <div
    className={`status-page ${compact ? 'status-page-compact' : ''}`}
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <div className="status-page-card">
      <div className="brand-wordmark status-page-wordmark">agrasandhani.</div>
      <div className="status-page-bar" aria-hidden="true">
        <span />
      </div>
      <p className="muted-text" style={{ margin: 0 }}>
        {message}
      </p>
      <p className="status-page-tagline">Paper, without limits.</p>
    </div>
  </div>
);

export interface ErrorPageProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  onHome?: () => void;
  homeLabel?: string;
  compact?: boolean;
}

export const ErrorPage: React.FC<ErrorPageProps> = ({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
  onHome,
  homeLabel = 'Back to library',
  compact = false,
}) => (
  <div
    className={`status-page ${compact ? 'status-page-compact' : ''}`}
    role="alert"
  >
    <div className="status-page-card">
      <div className="status-page-icon" aria-hidden="true">
        <TriangleAlert size={24} />
      </div>
      <h1 className="status-page-title">{title}</h1>
      <p className="muted-text" style={{ margin: 0 }}>
        {message}
      </p>
      {(onRetry || onHome) && (
        <div className="status-page-actions">
          {onRetry && (
            <button type="button" className="btn btn-primary" onClick={onRetry}>
              {retryLabel}
            </button>
          )}
          {onHome && (
            <button type="button" className="btn btn-secondary" onClick={onHome}>
              {homeLabel}
            </button>
          )}
        </div>
      )}
    </div>
  </div>
);

export interface SuccessPageProps {
  title: string;
  message: string;
  primaryLabel?: string;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  compact?: boolean;
}

export const SuccessPage: React.FC<SuccessPageProps> = ({
  title,
  message,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  compact = false,
}) => (
  <div
    className={`status-page ${compact ? 'status-page-compact' : ''}`}
    role="status"
  >
    <div className="status-page-card">
      <div className="status-page-icon" aria-hidden="true">
        <Check size={26} />
      </div>
      <h1 className="status-page-title">{title}</h1>
      <p className="muted-text" style={{ margin: 0 }}>
        {message}
      </p>
      {(onPrimary || onSecondary) && (
        <div className="status-page-actions">
          {onPrimary && (
            <button type="button" className="btn btn-primary" onClick={onPrimary}>
              {primaryLabel ?? 'Continue'}
            </button>
          )}
          {onSecondary && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onSecondary}
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  </div>
);

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  onHome?: () => void;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('Agrasandhani render error:', error);
  }

  render() {
    if (this.state.error) {
      return (
        <ErrorPage
          title="Something went wrong"
          message={
            this.state.error.message ||
            'The app hit an unexpected problem. Your saved work is kept by autosave.'
          }
          onRetry={() => this.setState({ error: null })}
          onHome={this.props.onHome}
        />
      );
    }
    return this.props.children;
  }
}
