import { Component } from 'react'

/*
  One panel's crash stays inside that panel.

  The screen-wide boundary in main.jsx keeps a crash from blanking the app, but
  it replaces the whole product. A panel that throws while rendering one answer
  should not do that either, and it must not leave its own box empty: the
  person pressed a control, so something has to answer. This renders the panel's
  own red sentence with a Try again that clears the error and runs the work
  again.
*/
export default class PanelBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
    this.reset = this.reset.bind(this)
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    // The detail stays in the console; the person gets the panel's sentence.
    console.error('BriefReady panel failed to render:', error, info?.componentStack)
  }

  reset() {
    this.setState({ error: null })
  }

  render() {
    if (this.state.error) return this.props.fallback(this.reset, this.state.error)
    return this.props.children
  }
}
