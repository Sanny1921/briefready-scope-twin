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
    const message = this.state.error?.message || 'Unknown error'
    return (
      <div style={{ minHeight: '100vh', background: '#f7f9fc', color: '#192b45', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' }}>
        <div style={{ maxWidth: 460, width: '100%', background: '#fff', border: '1px solid #dbe3ee', borderRadius: 14, padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <span style={{ width: 26, height: 26, borderRadius: 8, background: '#f47716', display: 'inline-block' }} />
            <strong style={{ fontSize: 15 }}>BriefReady hit a problem on this screen</strong>
          </div>
          <p style={{ fontSize: 13.5, lineHeight: 1.5, color: '#41546f', margin: '0 0 14px' }}>
            The page is still here. Your brief is saved on this device, so nothing you typed is lost.
          </p>
          <div style={{ fontFamily: '"IBM Plex Mono", ui-monospace, monospace', fontSize: 11.5, color: '#8b1f1f', background: '#fdf1f1', border: '1px solid #f3d2d2', borderRadius: 8, padding: '8px 10px', marginBottom: 16, wordBreak: 'break-word' }}>
            {message}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={this.retry} style={{ background: '#f47716', color: '#fff', border: 0, borderRadius: 8, padding: '9px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              Try again
            </button>
            <button type="button" onClick={this.startOver} style={{ background: '#fff', color: '#192b45', border: '1px solid #dbe3ee', borderRadius: 8, padding: '9px 14px', fontSize: 13, cursor: 'pointer' }}>
              Start over
            </button>
          </div>
        </div>
      </div>
    )
  }
}
