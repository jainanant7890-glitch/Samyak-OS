import { useEffect } from 'react'
import ApprovalModal from './components/ApprovalModal'
import Board from './components/Board'
import Orb from './components/Orb'
import { initApp, useApp } from './store'

function ToastView(): React.JSX.Element | null {
  const toast = useApp((state) => state.toast)
  const setToast = useApp((state) => state.setToast)
  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => setToast(null), 8000)
    return () => window.clearTimeout(timer)
  }, [toast, setToast])
  if (!toast) return null
  return (
    <div className="toast" role="status">
      <span>{toast}</span>
      <button type="button" aria-label="Dismiss" onClick={() => setToast(null)}>
        ×
      </button>
    </div>
  )
}

export default function App(): React.JSX.Element {
  const isOverlay = useApp((state) => state.isOverlay)
  const appInfo = useApp((state) => state.appInfo)

  useEffect(() => {
    void initApp()
  }, [])

  if (isOverlay) {
    return (
      <div className="overlay-root">
        <Orb />
        <ApprovalModal />
        <ToastView />
      </div>
    )
  }

  const isWindows = appInfo?.platform === 'win32'
  const brandName = isWindows ? 'SAMYAK DESKTOP' : 'SAMYAK OS'
  const brandSub = isWindows ? 'by CLECKO · Windows companion' : 'by CLECKO · Linux'

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img src="./logo.svg" alt="" className="brand-mark" />
          <div>
            <div className="brand-name">{brandName}</div>
            <div className="brand-sub">{brandSub}</div>
          </div>
        </div>
        <button
          type="button"
          className="orb-open-button"
          onClick={() => void window.samyak.orb.show()}
        >
          <span className="orb-dot" aria-hidden="true" />
          <span>Open Orb</span>
          <kbd>Ctrl K</kbd>
        </button>
        <span className="version-chip">
          v{appInfo?.version ?? '0.1.0'} · {isWindows ? 'Windows' : 'Linux'}
        </span>
      </header>
      <main className="main-area">
        <Board />
      </main>
      <ApprovalModal />
      <ToastView />
    </div>
  )
}
