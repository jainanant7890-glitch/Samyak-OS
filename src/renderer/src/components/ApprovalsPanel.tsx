import { useApp } from '../store'

function statusClass(status: string): string {
  if (status === 'executed') return 'badge status-executed'
  if (status === 'pending') return 'badge status-pending'
  if (status === 'undone') return 'badge status-undone'
  if (status === 'rejected') return 'badge'
  return 'badge status-error'
}

export default function ApprovalsPanel(): React.JSX.Element {
  const approvals = useApp((state) => state.approvals)
  const plans = useApp((state) => state.plans)
  const journal = useApp((state) => state.journal)
  const busy = useApp((state) => state.busy)
  const approvePlan = useApp((state) => state.approvePlan)
  const rejectPlan = useApp((state) => state.rejectPlan)
  const undoPlan = useApp((state) => state.undoPlan)
  const setModalPlanId = useApp((state) => state.setModalPlanId)

  const recentPlans = Object.values(plans)
    .filter((plan) => plan.status !== 'pending')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10)

  return (
    <div className="panel">
      <div className="panel-section">
        <h2>Waiting for approval</h2>
        {approvals.length === 0 && (
          <p className="muted">
            No pending plans. Run PDF organizer demo in Orb to create a dry-run plan.
          </p>
        )}
        <div className="card-grid">
          {approvals.map((plan) => (
            <article className="card" key={plan.id}>
              <div className="row between">
                <strong>
                  {plan.operation === 'move' ? 'Move' : 'Copy'} {plan.items.length} file(s) →{' '}
                  {plan.subfolder}
                </strong>
                <span className="badge status-pending">pending</span>
              </div>
              <p className="muted small">Goal: {plan.goal}</p>
              <ul className="plan-items">
                {plan.items.map((item) => (
                  <li key={item.id}>
                    <span className="mono small">{item.from}</span>
                    <span className="arrow"> → </span>
                    <span className="mono small">{item.to}</span>
                  </li>
                ))}
              </ul>
              <div className="row">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setModalPlanId(plan.id)}
                >
                  Review
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => void approvePlan(plan.id)}
                >
                  Approve &amp; {plan.operation}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => void rejectPlan(plan.id)}
                >
                  Reject
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>

      <div className="panel-section">
        <h2>Recent plans</h2>
        {recentPlans.length === 0 && <p className="muted">No executed or rejected plans yet.</p>}
        <div className="card-grid">
          {recentPlans.map((plan) => (
            <article className="card" key={plan.id}>
              <div className="row between">
                <strong>
                  {plan.operation === 'move' ? 'Move' : 'Copy'} {plan.items.length} → {plan.subfolder}
                </strong>
                <span className={statusClass(plan.status)}>{plan.status}</span>
              </div>
              <p className="muted small">
                {new Date(plan.createdAt).toLocaleString()} · {plan.folderRoot}
              </p>
              {plan.lastError && <p className="warn small">{plan.lastError}</p>}
              {['executed', 'partially-failed'].includes(plan.status) && (
                <div className="row">
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => void undoPlan(plan.id)}
                  >
                    Undo this plan
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      </div>

      <div className="panel-section">
        <h2>Mutation journal</h2>
        {journal.length === 0 && <p className="muted">No file mutations recorded.</p>}
        {journal.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Action</th>
                  <th>From</th>
                  <th>To</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {journal.slice(0, 50).map((entry) => (
                  <tr key={entry.id}>
                    <td className="small">{new Date(entry.at).toLocaleString()}</td>
                    <td>{entry.operation}</td>
                    <td className="mono small">{entry.from}</td>
                    <td className="mono small">{entry.to}</td>
                    <td className="small">
                      {entry.status === 'failed'
                        ? `failed: ${entry.error ?? ''}`
                        : entry.undoneAt
                          ? `undone${entry.undoError ? ` (${entry.undoError})` : ''}`
                          : 'done'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
