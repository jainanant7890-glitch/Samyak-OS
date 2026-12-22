import { useApp } from '../store'

export default function ActivityPanel(): React.JSX.Element {
  const activity = useApp((state) => state.activity)
  const loadActivity = useApp((state) => state.loadActivity)

  return (
    <div className="panel">
      <div className="panel-section">
        <div className="row between">
          <div>
            <h2>Activity timeline</h2>
            <p className="muted small">Local-only log of searches, plans, approvals, and undo.</p>
          </div>
          <button type="button" className="secondary" onClick={() => void loadActivity()}>
            Refresh
          </button>
        </div>
        {activity.length === 0 && <p className="muted">No activity recorded yet.</p>}
        <ol className="timeline">
          {activity.map((entry) => (
            <li key={entry.id}>
              <div className="row between">
                <strong>{entry.message}</strong>
                <span className="muted small">{new Date(entry.at).toLocaleString()}</span>
              </div>
              <div className="muted small mono">{entry.kind}</div>
              {entry.detail && <pre className="detail">{entry.detail}</pre>}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
