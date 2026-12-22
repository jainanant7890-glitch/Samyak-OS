import { useApp } from '../store'

export default function ApprovalModal(): React.JSX.Element | null {
  const modalPlanId = useApp((state) => state.modalPlanId)
  const plans = useApp((state) => state.plans)
  const busy = useApp((state) => state.busy)
  const approvePlan = useApp((state) => state.approvePlan)
  const rejectPlan = useApp((state) => state.rejectPlan)
  const setModalPlanId = useApp((state) => state.setModalPlanId)

  if (!modalPlanId) return null
  const plan = plans[modalPlanId]
  if (!plan || plan.status !== 'pending') return null

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Approve file plan">
      <div className="modal">
        <div className="modal-head">
          <div>
            <h2>Approve file changes?</h2>
            <p className="muted small">Dry-run plan. No files have been changed yet.</p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close and keep pending"
            onClick={() => setModalPlanId(null)}
            disabled={busy}
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          <p className="small">
            <strong>Goal:</strong> {plan.goal}
          </p>
          <p className="small">
            <strong>Action:</strong> {plan.operation === 'move' ? 'Move' : 'Copy'} {plan.items.length}{' '}
            file(s) into <span className="mono">{plan.folderRoot}</span>
            {' / '}
            <span className="mono">{plan.subfolder}</span>
          </p>
          <ul className="plan-items">
            {plan.items.map((item) => (
              <li key={item.id}>
                <div className="mono small">{item.from}</div>
                <div className="arrow small">↓</div>
                <div className="mono small">{item.to}</div>
              </li>
            ))}
          </ul>
          <p className="muted small">
            Approving executes the plan and records it in the journal. You can undo it completely
            from Board → Approvals.
          </p>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => void rejectPlan(plan.id)}
            disabled={busy}
          >
            Reject
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => void approvePlan(plan.id)}
            disabled={busy}
          >
            {busy ? 'Working…' : `Approve & ${plan.operation}`}
          </button>
        </div>
      </div>
    </div>
  )
}
