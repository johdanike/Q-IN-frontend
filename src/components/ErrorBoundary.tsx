import { Component, type ErrorInfo, type ReactNode } from 'react'
import { clearSavedPageData } from '../lib/persist'

interface Props {
  children: ReactNode
  /** Clears the error when this changes, so moving to another page recovers. */
  resetKey?: string
}

interface State {
  error: Error | null
}

/** Shows a way back instead of a blank or broken app when something on a page fails. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('A page failed to show:', error, info)
  }

  componentDidUpdate(previous: Props) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div role="alert" className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">This page could not be shown</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-400">
          Reload to get a fresh copy. You stay signed in, and nothing saved on the server is lost.
        </p>
        <button
          type="button"
          onClick={() => {
            clearSavedPageData()
            window.location.reload()
          }}
          className="mt-5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-700"
        >
          Reload the page
        </button>
        <p className="mt-5 break-words text-[12px] text-slate-500 dark:text-slate-400">Details: {error.message}</p>
      </div>
    )
  }
}
