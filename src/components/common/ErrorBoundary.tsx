import { Component, type ReactNode } from 'react'
import { getErrorMessage, reportAppError } from '../../errorHandling'

interface ErrorBoundaryProps {
  children: ReactNode
  area: string
  onClose?: () => void
}

interface ErrorBoundaryState {
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error): void {
    reportAppError(error, this.props.area)
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <div
        role="alert"
        className="flex h-full min-h-0 flex-col items-center justify-center gap-3 p-6 text-center text-[var(--nx-text-primary)]"
      >
        <h2 className="text-sm font-semibold">{this.props.area} encountered a problem</h2>
        <p className="max-w-lg break-words text-xs text-[var(--nx-text-secondary)]">
          {getErrorMessage(this.state.error)}
        </p>
        {this.props.onClose ? (
          <button
            type="button"
            onClick={this.props.onClose}
            className="rounded-lg border border-[var(--nx-surface-border)] px-3 py-1.5 text-xs hover:bg-[var(--nx-surface-glass)]"
          >
            Close app
          </button>
        ) : (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg bg-[var(--nx-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--nx-text-on-accent)]"
          >
            Reload NexOS
          </button>
        )}
      </div>
    )
  }
}
