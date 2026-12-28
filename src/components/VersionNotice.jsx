import { useEffect, useState } from 'react'

/*
  A tab left open keeps the bundle it was loaded with, so a fix that is live on
  the server can look broken in that tab for as long as it stays open. This asks
  the server which bundle it is serving now, and says so when it is not this
  one, instead of leaving a person to wonder whether the fix ever landed.

  It reads the asset name out of index.html, which changes with every build. A
  failed check says nothing: this is a courtesy, not a health probe.
*/

const ASSET = /assets\/(index-[A-Za-z0-9_-]+\.js)/

function ownBundle() {
  const match = String(import.meta.url || '').match(ASSET)
  return match ? match[1] : ''
}

export default function VersionNotice() {
  const [stale, setStale] = useState(false)

  useEffect(() => {
    const own = ownBundle()
    if (!own) return undefined
    let live = true
    const check = async () => {
      try {
        const response = await fetch(`/?build=${Date.now()}`, { cache: 'no-store' })
        if (!response.ok) return
        const html = await response.text()
        const match = html.match(ASSET)
        if (live && match && match[1] !== own) setStale(true)
      } catch (problem) {
        // Offline, or the check was blocked: the app works, so say nothing.
      }
    }
    check()
    const onFocus = () => check()
    window.addEventListener('focus', onFocus)
    const timer = setInterval(check, 300000)
    return () => {
      live = false
      window.removeEventListener('focus', onFocus)
      clearInterval(timer)
    }
  }, [])

  if (!stale) return null

  return (
    <div className="version-notice" role="status">
      <span>A newer version of BriefReady is live.</span>
      <button type="button" className="version-notice-btn" onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  )
}
