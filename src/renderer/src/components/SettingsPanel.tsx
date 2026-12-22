import { useEffect, useState } from 'react'
import { errorText, useApp } from '../store'

export default function SettingsPanel(): React.JSX.Element {
  const settings = useApp((state) => state.settings)
  const appInfo = useApp((state) => state.appInfo)
  const loadSettings = useApp((state) => state.loadSettings)
  const setToast = useApp((state) => state.setToast)

  const [baseURL, setBaseURL] = useState('')
  const [model, setModel] = useState('')
  const [fallbackBaseURL, setFallbackBaseURL] = useState('')
  const [fallbackModel, setFallbackModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [saving, setSaving] = useState(false)

  const isWindows = appInfo?.platform === 'win32'

  useEffect(() => {
    if (!settings) return
    setBaseURL(settings.provider.baseURL)
    setModel(settings.provider.model)
    setFallbackBaseURL(settings.provider.fallbackBaseURL ?? '')
    setFallbackModel(settings.provider.fallbackModel ?? '')
  }, [settings])

  const saveProvider = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    setSaving(true)
    try {
      await window.samyak.settings.update({
        provider: {
          baseURL,
          model,
          fallbackBaseURL,
          fallbackModel
        }
      })
      await loadSettings()
      setToast('Provider settings saved.')
    } catch (error) {
      setToast(errorText(error))
    } finally {
      setSaving(false)
    }
  }

  const saveKey = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!apiKey.trim()) return
    setSaving(true)
    try {
      await window.samyak.settings.setApiKey(apiKey.trim())
      setApiKey('')
      await loadSettings()
      setToast(
        isWindows
          ? 'API key stored with Windows DPAPI. It never returns to the window.'
          : 'API key stored in the OS credential store. It never returns to the window.'
      )
    } catch (error) {
      setToast(errorText(error))
    } finally {
      setSaving(false)
    }
  }

  const clearKey = async (): Promise<void> => {
    setSaving(true)
    try {
      await window.samyak.settings.clearApiKey()
      await loadSettings()
      setToast('Stored API key removed.')
    } catch (error) {
      setToast(errorText(error))
    } finally {
      setSaving(false)
    }
  }

  const toggleAutostart = async (enabled: boolean): Promise<void> => {
    setSaving(true)
    try {
      await window.samyak.settings.update({ launchAtLogin: enabled })
      await loadSettings()
      setToast(enabled ? 'Launch at login enabled.' : 'Launch at login disabled.')
    } catch (error) {
      setToast(errorText(error))
    } finally {
      setSaving(false)
    }
  }

  const openFolder = async (path: string): Promise<void> => {
    const result = await window.samyak.system.openPath(path)
    if (!result.ok) setToast(result.error ?? 'Could not open the folder.')
  }

  return (
    <div className="panel">
      <div className="panel-section">
        <h2>AI provider</h2>
        <p className="muted small">
          One OpenAI-compatible adapter. Works with OpenAI-compatible cloud APIs and local servers
          such as Ollama (<span className="mono">http://127.0.0.1:11434/v1</span>) or LM Studio (
          <span className="mono">http://127.0.0.1:1234/v1</span>). A fallback endpoint is tried when
          the primary fails; each fallback is logged in Activity.
        </p>
        <form className="memory-form" onSubmit={(event) => void saveProvider(event)}>
          <div className="form-grid">
            <label>
              Base URL
              <input value={baseURL} onChange={(event) => setBaseURL(event.target.value)} required />
            </label>
            <label>
              Model
              <input value={model} onChange={(event) => setModel(event.target.value)} required />
            </label>
            <label>
              Fallback base URL (optional)
              <input
                value={fallbackBaseURL}
                onChange={(event) => setFallbackBaseURL(event.target.value)}
                placeholder="e.g. http://127.0.0.1:11434/v1"
              />
            </label>
            <label>
              Fallback model (optional)
              <input
                value={fallbackModel}
                onChange={(event) => setFallbackModel(event.target.value)}
                placeholder="e.g. llama3.1"
              />
            </label>
          </div>
          <button type="submit" className="primary" disabled={saving}>
            Save provider
          </button>
        </form>
      </div>

      <div className="panel-section">
        <h2>API key</h2>
        <p className="small">
          Status:{' '}
          {settings?.apiKeySet ? (
            <span className="badge status-executed">key stored</span>
          ) : (
            <span className="badge">no key stored</span>
          )}{' '}
          <span className="muted">storage backend: {settings?.keyStorage ?? 'unknown'}</span>
        </p>
        <p className="muted small">
          {isWindows
            ? 'On Windows the key is encrypted with the Electron secure storage API (DPAPI). If DPAPI is unavailable, saving is disabled and no plaintext fallback is used.'
            : 'On Linux the key is encrypted with the Electron secure storage API backed by the Secret Service or KWallet. The insecure basic_text backend is refused.'}{' '}
          The key is sent once from this form to the main process and never sent back to the window.
          Local servers that need no key can leave this empty.
        </p>
        <form className="row wrap" onSubmit={(event) => void saveKey(event)}>
          <input
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder="Paste API key"
            autoComplete="off"
            className="grow"
          />
          <button type="submit" className="primary" disabled={saving || !apiKey.trim()}>
            Store key
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => void clearKey()}
            disabled={saving || !settings?.apiKeySet}
          >
            Remove key
          </button>
        </form>
      </div>

      <div className="panel-section">
        <h2>Startup</h2>
        {isWindows ? (
          <label className="check">
            <input
              type="checkbox"
              checked={settings?.launchAtLogin ?? false}
              disabled={saving}
              onChange={(event) => void toggleAutostart(event.target.checked)}
            />
            Launch SAMYAK Desktop at sign-in (off by default, opt-in only)
          </label>
        ) : (
          <p className="muted small">
            Launch at login on Linux is managed by the samyak-session package (systemd user unit and
            XDG autostart).
          </p>
        )}
        <p className="muted small">
          Global shortcut: Ctrl+K toggles Orb. If registration fails, use the Open Orb button or the
          tray menu (Show Board, Toggle Orb, Quit).
        </p>
      </div>

      <div className="panel-section">
        <h2>Privacy</h2>
        <p className="small">
          No telemetry, no analytics, and no automatic upload of files or chats. Data leaves the
          machine only when you send a prompt to the AI provider you configured. Second Brain reads
          only folders you pick and never changes files during indexing.
        </p>
        <p className="muted small">
          File changes need approval in Board → Approvals &amp; Activity and can be undone from the
          mutation journal. v0.1 uses journaled move/copy instead of delete. For future deletes,
          Windows Recycle Bin (shell.trashItem) restore depends on Windows, not SAMYAK.
        </p>
      </div>

      <div className="panel-section">
        <h2>App data and logs</h2>
        {appInfo && (
          <>
            <dl className="info-grid">
              <dt>Product</dt>
              <dd>{appInfo.product}</dd>
              <dt>Version</dt>
              <dd>{appInfo.version}</dd>
              <dt>System</dt>
              <dd>{appInfo.osRelease}</dd>
              <dt>Config</dt>
              <dd className="mono">{appInfo.paths.config}</dd>
              <dt>Data</dt>
              <dd className="mono">{appInfo.paths.data}</dd>
              <dt>State</dt>
              <dd className="mono">{appInfo.paths.state}</dd>
              <dt>Logs</dt>
              <dd className="mono">{appInfo.paths.logs}</dd>
            </dl>
            <div className="row wrap">
              <button
                type="button"
                className="secondary"
                onClick={() => void openFolder(appInfo.paths.logs)}
              >
                Open logs folder
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => void openFolder(appInfo.paths.config)}
              >
                Open config folder
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => void openFolder(appInfo.paths.data)}
              >
                Open data folder
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
