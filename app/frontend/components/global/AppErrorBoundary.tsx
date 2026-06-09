import React from "react"
import BrandedAppLoader from "./BrandedAppLoader"
import ErrorRecoveryActions from "./ErrorRecoveryActions"

type Props = {
  children: React.ReactNode
}

type State = {
  hasError: boolean
}

/**
 * Catches render-time React errors so we show a fallback UI
 * instead of crashing to a blank screen.
 */
export default class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error: unknown, errorInfo: unknown) {
    // Keep console logging for dev + production debugging.
    console.error("App crashed (caught by ErrorBoundary):", error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      return (
        <>
          {/* Background matches top bar (primary.main) */}
          <BrandedAppLoader message="Something went wrong" enableRecovery={false}>
            <ErrorRecoveryActions />
          </BrandedAppLoader>
        </>
      )
    }

    return this.props.children
  }
}

