import { useApp } from '../store'

export default function HomePanel(): React.JSX.Element {
  const approvals = useApp((state) => state.approvals)
  const plans = useApp((state) => state.plans)
  const folders = useApp((state) => state.folders)
  const memories = useApp((state) => state.memories)
  const activity = useApp((state) => state.activity)
  const settings = useApp((state) => state.settings)
  const setBoardTab = useApp((state) => state.setBoardTab)
  const setModalPlanId = useApp((state) => state.setModalPlanId)
  const setToast = useApp((state) => state.setToast)

  const recentPlans = Object.values(plans)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 4)

  const openOrb = async (): Promise<void> => {
    try {
      await window.samyak.orb.show()
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <div className="panel">
      <div className="card-grid home-grid">
        <article className="card">
          <h3>Orb</h3>
          <p className="muted small">
            Command capsule overlay. Press Ctrl+K, use the tray menu, or click below.
          </p>
          <div className="row">
            <button type="button" className="primary" onClick={() => void openOrb()}>
              Open Orb
            </button>
          </div>
        </article>

        <article className="card">
          <h3>Second Brain</h3>
          {folders.length === 0 ? (
            <p className="muted small">No folders indexed yet. Add a folder to enable PDF search.</p>
          ) : (
            <p className="muted small">
              {folders.length} folder(s), {folders.reduce((sum, folder) => sum + folder.documentCount, 0)}{' '}
              document(s) indexed. Indexing never changes files.
            </p>
          )}
          <div className="row">
            <button type="button" className="secondary" onClick={() => setBoardTab('brain')}>
              {folders.length === 0 ? 'Add a folder' : 'Manage folders'}
            </button>
          </div>
        </article>

        <article className="card">
          <h3>Approvals</h3>
          {approvals.length === 0 ? (
            <p className="muted small">No plans waiting for approval. File changes always need consent.</p>
          ) : (
            <p className="warn small">
              {approvals.length} dry-run plan(s) waiting for your approval.
            </p>
          )}
          <div className="row">
            {approvals[0] && (
              <button
                type="button"
                className="primary"
                onClick={() => setModalPlanId(approvals[0].id)}
              >
                Review plan
              </button>
            )}
            <button type="button" className="secondary" onClick={() => setBoardTab('approvals')}>
              Approvals &amp; Activity
            </button>
          </div>
        </article>

        <article className="card">
          <h3>Memory &amp; privacy</h3>
          <p className="muted small">
            {memories.length} memory record(s).{' '}
            {settings?.memoryPaused ? 'Memory is paused.' : 'Memory is active.'} No telemetry, no
            automatic upload.
          </p>
          <div className="row">
            <button type="button" className="secondary" onClick={() => setBoardTab('memory')}>
              Manage memory
            </button>
            <button type="button" className="secondary" onClick={() => setBoardTab('settings')}>
              Settings &amp; Privacy
            </button>
          </div>
        </article>
      </div>

      {recentPlans.length > 0 && (
        <div className="panel-section" style={{ marginTop: 18 }}>
          <h2>Recent plans</h2>
          <div className="card-grid">
            {recentPlans.map((plan) => (
              <article className="card" key={plan.id}>
                <div className="row between">
                  <strong>
                    {plan.operation === 'move' ? 'Move' : 'Copy'} {plan.items.length} → {plan.subfolder}
                  </strong>
                  <span className="badge">{plan.status}</span>
                </div>
                <p className="muted small">{new Date(plan.createdAt).toLocaleString()}</p>
              </article>
            ))}
          </div>
        </div>
      )}

      <div className="panel-section" style={{ marginTop: 18 }}>
        <div className="row between">
          <h2>Recent activity</h2>
          <button type="button" className="secondary" onClick={() => setBoardTab('approvals')}>
            Full activity log
          </button>
        </div>
        {activity.length === 0 && <p className="muted">No activity recorded yet.</p>}
        <ol className="timeline">
          {activity.slice(0, 5).map((entry) => (
            <li key={entry.id}>
              <div className="row between">
                <strong>{entry.message}</strong>
                <span className="muted small">{new Date(entry.at).toLocaleString()}</span>
              </div>
              <div className="muted small mono">{entry.kind}</div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
