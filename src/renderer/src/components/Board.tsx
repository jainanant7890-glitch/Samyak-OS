import ActivityPanel from './ActivityPanel'
import ApprovalsPanel from './ApprovalsPanel'
import BrainPanel from './BrainPanel'
import ConversationsPanel from './ConversationsPanel'
import HomePanel from './HomePanel'
import MemoryPanel from './MemoryPanel'
import SettingsPanel from './SettingsPanel'
import { useApp, type BoardTab } from '../store'

const NAV: Array<{ id: BoardTab; label: string; hint: string }> = [
  { id: 'today', label: 'Home / Today', hint: 'Overview and quick actions' },
  { id: 'brain', label: 'Second Brain', hint: 'Indexed folders and search' },
  { id: 'memory', label: 'Memory', hint: 'Typed local memory' },
  { id: 'conversations', label: 'AI / Conversations', hint: 'Saved local transcripts' },
  { id: 'approvals', label: 'Approvals & Activity', hint: 'Plans, undo, and activity log' },
  { id: 'settings', label: 'Settings & Privacy', hint: 'Provider, keys, autostart, data' }
]

export default function Board(): React.JSX.Element {
  const boardTab = useApp((state) => state.boardTab)
  const setBoardTab = useApp((state) => state.setBoardTab)
  const approvals = useApp((state) => state.approvals)
  const folders = useApp((state) => state.folders)
  const memories = useApp((state) => state.memories)
  const conversations = useApp((state) => state.conversations)
  const appInfo = useApp((state) => state.appInfo)

  const current = NAV.find((item) => item.id === boardTab) ?? NAV[0]

  return (
    <section className="board">
      <aside className="sidebar">
        <nav className="sidebar-nav" aria-label="Board views">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={boardTab === item.id ? 'active' : ''}
              onClick={() => setBoardTab(item.id)}
              title={item.hint}
            >
              <span>{item.label}</span>
              {item.id === 'approvals' && approvals.length > 0 && (
                <span className="count">{approvals.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="muted small">
            {folders.reduce((sum, folder) => sum + folder.documentCount, 0)} docs indexed
          </div>
          <div className="muted small">{memories.length} memories · {conversations.length} chats</div>
          <div className="muted small">
            {appInfo?.platform === 'win32' ? 'SAMYAK Desktop for Windows' : 'SAMYAK OS · Linux'} · v
            {appInfo?.version ?? '0.1.0'}
          </div>
        </div>
      </aside>

      <div className="board-content">
        <div className="board-head">
          <div>
            <h1>{current?.label}</h1>
            <p className="muted">{current?.hint}</p>
          </div>
          <div className="board-stats">
            <span className="stat">
              <strong>{approvals.length}</strong> pending
            </span>
            <span className="stat">
              <strong>{folders.reduce((sum, folder) => sum + folder.documentCount, 0)}</strong> docs
            </span>
            <span className="stat">
              <strong>{memories.length}</strong> memories
            </span>
          </div>
        </div>
        <div className="board-body">
          {boardTab === 'today' && <HomePanel />}
          {boardTab === 'brain' && <BrainPanel />}
          {boardTab === 'memory' && <MemoryPanel />}
          {boardTab === 'conversations' && <ConversationsPanel />}
          {boardTab === 'approvals' && (
            <>
              <ApprovalsPanel />
              <ActivityPanel />
            </>
          )}
          {boardTab === 'settings' && <SettingsPanel />}
        </div>
      </div>
    </section>
  )
}
