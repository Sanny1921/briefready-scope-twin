import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import SharedBrief from './components/SharedBrief.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import './fonts.css'
import './index.css'
import './shell.css'
import './guide/guide.css'

// The page must paint from the document alone: the boot screen in index.html is
// styled by an inline <style>, and the app stylesheet is preloaded instead of
// render-blocking, so nothing external can hold the first paint back. That means
// the app could mount before its stylesheet has applied, so wait for it here.
// If the stylesheet never arrives we mount anyway rather than hang on the boot
// screen forever.
function whenStylesReady(run, capMs = 8000) {
  const links = Array.from(document.querySelectorAll('link[rel="preload"][as="style"]'))
  if (links.length === 0) {
    run()
    return
  }
  let done = false
  const go = () => {
    if (done) return
    done = true
    run()
  }
  let pending = links.length
  const one = () => {
    pending -= 1
    if (pending <= 0) go()
  }
  links.forEach((link) => {
    link.addEventListener('load', one)
    link.addEventListener('error', one)
    if (link.rel === 'stylesheet' || link.sheet) one()
  })
  setTimeout(go, capMs)
}

// A shared brief lives at /s/<id> and is the whole page: a client who opens the
// link reads one document, not the app around it.
function sharedId() {
  const match = window.location.pathname.match(/^\/s\/([A-Za-z0-9]{6,40})\/?$/)
  return match ? match[1] : ''
}

whenStylesReady(() => {
  // Tells the boot screen in index.html that the app really took over, so it
  // can say so if it never does.
  document.documentElement.dataset.appReady = '1'
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <ErrorBoundary>
        {sharedId() ? <SharedBrief shareId={sharedId()} /> : <App />}
      </ErrorBoundary>
    </React.StrictMode>,
  )
})
