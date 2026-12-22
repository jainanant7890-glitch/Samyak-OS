import { useEffect, useRef, useState } from 'react'
import type { OrbState } from '@samyak/core/api-types'
import { useApp } from '../store'

export const DEMO_QUERY =
  'Find my PDFs from last month about computer science, summarize each with its real path, and suggest how to organize that folder.'

const STATE_LABELS: Record<OrbState, string> = {
  idle: 'Idle',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
  acting: 'Acting',
  error: 'Error',
  sleeping: 'Sleeping'
}

function formatDate(mtimeMs: number): string {
  return new Date(mtimeMs).toLocaleDateString()
}

/**
 * Orb overlay surface: transparent always-on-top capsule window.
 * The state indicator is derived only from real app events (focus, pending request,
 * streaming data, workflow steps, errors, window visibility). There are no fake timers.
 */
export default function Orb(): React.JSX.Element {
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const sendOrb = useApp((state) => state.sendOrb)
  const orbMessages = useApp((state) => state.orbMessages)
  const orbPendingId = useApp((state) => state.orbPendingId)
  const overlayVisible = useApp((state) => state.overlayVisible)
  const workflow = useApp((state) => state.workflow)
  const plans = useApp((state) => state.plans)
  const busy = useApp((state) => state.busy)
  const settings = useApp((state) => state.settings)
  const searchResponse = useApp((state) => state.searchResponse)
  const setModalPlanId = useApp((state) => state.setModalPlanId)
  const saveOrganizerPreference = useApp((state) => state.saveOrganizerPreference)
  const setToast = useApp((state) => state.setToast)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') void window.samyak.orb.hide()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!overlayVisible) return undefined
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60)
    return () => window.clearTimeout(timer)
  }, [overlayVisible])

  const lastMessage = orbMessages[orbMessages.length - 1]
  let orbState: OrbState = 'idle'
  if (!overlayVisible) orbState = 'sleeping'
  else if (lastMessage?.error || workflow.status === 'error') orbState = 'error'
  else if (busy || workflow.status === 'searching' || workflow.status === 'summarizing') {
    orbState = 'acting'
  } else if (orbPendingId) {
    orbState = lastMessage && lastMessage.content.length > 0 ? 'speaking' : 'thinking'
  } else if (focused) orbState = 'listening'

  const submit = (value: string): void => {
    const query = value.trim()
    if (!query || busy) return
    setText('')
    void sendOrb(query)
  }

  const openPath = async (path: string): Promise<void> => {
    const result = await window.samyak.system.openPath(path)
    if (!result.ok) setToast(result.error ?? 'Could not open the path.')
  }

  const plan = workflow.planId ? plans[workflow.planId] : undefined
  const keywords =
    workflow.keywords.length > 0 ? workflow.keywords : searchResponse?.parsed.keywords ?? []

  return (
    <section className="orb-overlay">
      <div className="orb-overlay-bar">
        <div className="orb-overlay-title">
          <img src="./logo.svg" alt="" className="orb-mark" />
          <span>SAMYAK Orb</span>
        </div>
        <div className={`orb-state state-${orbState}`} data-state={orbState} aria-live="polite">
          <span className="orb-state-dot" aria-hidden="true" />
          <span className="orb-state-label">{STATE_LABELS[orbState]}</span>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Hide Orb"
          onClick={() => void window.samyak.orb.hide()}
        >
          ×
        </button>
      </div>

      <form
        className="orb-capsule large"
        onSubmit={(event) => {
          event.preventDefault()
          submit(text)
        }}
      >
        <span className="orb-dot" aria-hidden="true" />
        <input
          ref={inputRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="Ask SAMYAK, or: Find my PDFs from last month about computer science…"
          aria-label="Orb command"
          spellCheck={false}
        />
        <button type="submit" disabled={!text.trim() || busy}>
          Ask
        </button>
      </form>

      <div className="orb-overlay-scroll">
        {orbMessages.length === 0 && (
          <div className="card subtle">
            <div className="row between wrap">
              <h3>Try the PDF organizer demo</h3>
              <button
                type="button"
                className="secondary"
                onClick={() => submit(DEMO_QUERY)}
                disabled={busy}
              >
                Run demo
              </button>
            </div>
            <p className="small mono">{DEMO_QUERY}</p>
            <p className="muted small">
              Searches only folders you added in Board → Second Brain. Shows real absolute paths,
              streams a summary per document, proposes a dry-run plan, then waits for your approval.
              Approval is undoable.
            </p>
            {settings && !settings.apiKeySet && (
              <p className="warn small">
                No AI provider key is stored. Search and the file plan still work; add a provider in
                Board → Settings &amp; Privacy for live summaries.
              </p>
            )}
          </div>
        )}

        <div className="orb-thread">
          {orbMessages.map((message) => (
            <div
              key={message.id}
              className={`bubble ${message.role} ${message.error ? 'error' : ''}`}
            >
              <div className="bubble-role">{message.role === 'user' ? 'You' : 'SAMYAK'}</div>
              <div className="bubble-body">
                {message.content || (message.pending ? '…' : '')}
                {message.pending && <span className="cursor">▍</span>}
              </div>
            </div>
          ))}
        </div>

        {workflow.status !== 'idle' && workflow.status !== 'searching' && (
          <div className="workflow card">
            <div className="workflow-head">
              <h3>PDF workflow</h3>
              <span className={`badge status-${workflow.status}`}>{workflow.status}</span>
            </div>
            <div className="chips">
              {searchResponse?.parsed.dateLabel && (
                <span className="chip">Date: {searchResponse.parsed.dateLabel}</span>
              )}
              {searchResponse?.parsed.extensions.map((ext) => (
                <span className="chip" key={ext}>
                  Type: {ext}
                </span>
              ))}
              {keywords.map((keyword) => (
                <span className="chip" key={keyword}>
                  Topic: {keyword}
                </span>
              ))}
            </div>

            {workflow.message && <p className="error-text">{workflow.message}</p>}

            {workflow.results.length > 0 && (
              <div className="summary-list">
                {workflow.results.map((result) => {
                  const summary = workflow.summaries.find(
                    (entry) => entry.documentId === result.document.id
                  )
                  return (
                    <article className="summary-card" key={result.document.id}>
                      <div className="summary-head">
                        <div>
                          <strong>{result.document.name}</strong>
                          <div className="muted small">
                            Modified {formatDate(result.document.mtimeMs)} ·{' '}
                            {result.matchedTerms.length > 0
                              ? `matches: ${result.matchedTerms.join(', ')}`
                              : 'matched by type and date'}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="link"
                          onClick={() => void openPath(result.document.path)}
                        >
                          Open
                        </button>
                      </div>
                      <div className="path mono" title="Real absolute path">
                        {result.document.path}
                      </div>
                      {result.snippet && <p className="snippet">{result.snippet}</p>}
                      <div className="summary-body">
                        {summary?.status === 'done' && <p>{summary.content}</p>}
                        {summary?.status === 'streaming' && (
                          <p>
                            {summary.content || 'Summarizing…'}
                            <span className="cursor">▍</span>
                          </p>
                        )}
                        {summary?.status === 'pending' && <p className="muted">Waiting for AI…</p>}
                        {summary?.status === 'error' && (
                          <p className="warn small">
                            Summary unavailable: {summary.error}. Configure a provider in Board →
                            Settings &amp; Privacy.
                          </p>
                        )}
                        {!summary && <p className="muted">No summary requested.</p>}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}

            {plan && (
              <div className="plan-box">
                <h4>Suggested organization (dry run)</h4>
                <p className="small">
                  {plan.operation === 'move' ? 'Move' : 'Copy'} {plan.items.length} file(s) into{' '}
                  <span className="mono">{plan.folderRoot}</span> /{' '}
                  <span className="mono">{plan.subfolder}</span>
                </p>
                <ul className="plan-items">
                  {plan.items.map((item) => (
                    <li key={item.id}>
                      <span className="mono">{item.from}</span>
                      <span className="arrow"> → </span>
                      <span className="mono">{item.to}</span>
                    </li>
                  ))}
                </ul>
                <div className="row">
                  {plan.status === 'pending' && (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => setModalPlanId(plan.id)}
                    >
                      Review &amp; approve
                    </button>
                  )}
                  {['executed', 'partially-failed'].includes(plan.status) && (
                    <span className="badge status-executed">
                      {plan.status === 'executed' ? 'executed' : 'partially-failed'}
                    </span>
                  )}
                  {plan.status === 'undone' && <span className="badge">undone</span>}
                  {plan.status === 'rejected' && <span className="badge">rejected</span>}
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void saveOrganizerPreference()}
                    title="Save a typed preference memory about this organizer choice"
                  >
                    Save organizer preference
                  </button>
                </div>
                <p className="muted small">Nothing changes until you approve the plan.</p>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="orb-overlay-foot">
        <span className="muted small">
          Ctrl+K toggle · Esc hide ·{' '}
          {settings?.apiKeySet
            ? 'AI provider key stored securely'
            : 'No AI provider key stored (Board → Settings & Privacy)'}
        </span>
      </div>
    </section>
  )
}
