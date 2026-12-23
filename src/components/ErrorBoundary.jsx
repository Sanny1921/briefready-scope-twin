import { Component } from 'react'

// A crash must never leave a white page. If any screen throws while rendering,
// this keeps the frame and says what happened, with a way out: try the same
// screen again, or start over from an empty brief.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, attempt: 0 }
    this.retry = this.retry.bind(this)
    this.startOver = this.startOver.bind(this)
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    // Keep the detail in the console for us, never in the user's face.
    console.error('BriefReady screen failed to render:', error, info?.componentStack)
  }

  retry() {
    this.setState((prev) => ({ error: null, attempt: prev.attempt + 1 }))
  }

  startOver() {
    try {
      window.localStorage.removeItem('briefready:last-run:v1')
    } catch (error) {
      // storage blocked: reloading is still enough
    }
    window.location.reload()
  }

  render() {
    if (!this.state.error) {
      return <div key={this.state.attempt}>{this.props.children}</div>
    }
    return (
      <div className="crash-screen">
        <div className="crash-card">
          <div className="crash-head">
            <span className="crash-mark" aria-hidden="true" />
            <strong>Something in this screen broke</strong>
          </div>
          <p className="crash-sentence">
            Every analysed brief is saved on this device, so your projects are still in the list. Try the
            screen again, or reload the page.
          </p>
          <div className="failure-actions">
            <button type="button" className="failure-btn failure-btn-primary" onClick={this.retry}>
              Try again
            </button>
            <button type="button" className="failure-btn" onClick={this.startOver}>
              Reload the page
            </button>
          </div>
        </div>
      </div>
    )
  }
}
