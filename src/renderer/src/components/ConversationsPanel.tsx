import { useEffect } from 'react'
import { useApp } from '../store'

export default function ConversationsPanel(): React.JSX.Element {
  const conversations = useApp((state) => state.conversations)
  const loadConversations = useApp((state) => state.loadConversations)
  const removeConversation = useApp((state) => state.removeConversation)
  const clearConversations = useApp((state) => state.clearConversations)
  const setBoardTab = useApp((state) => state.setBoardTab)

  useEffect(() => {
    void loadConversations()
  }, [loadConversations])

  return (
    <div className="panel">
      <div className="panel-section">
        <div className="row between wrap">
          <div>
            <h2>Saved conversations</h2>
            <p className="muted small">
              Orb chat transcripts are saved locally in the app data folder. They leave the machine
              only when sent to your configured AI provider.
            </p>
          </div>
          <div className="row">
            <button
              type="button"
              className="secondary"
              onClick={() => void loadConversations()}
            >
              Refresh
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => void clearConversations()}
              disabled={conversations.length === 0}
            >
              Clear all
            </button>
          </div>
        </div>

        {conversations.length === 0 && (
          <div className="card subtle">
            <p className="muted">
              No conversations yet. Open Orb with Ctrl+K (or the Open Orb button) and ask a question.
              The transcript appears here after the first answer completes.
            </p>
            <button type="button" className="primary" onClick={() => void window.samyak.orb.show()}>
              Open Orb
            </button>
          </div>
        )}

        <div className="conversation-list">
          {conversations.map((conversation) => (
            <article className="card" key={conversation.id}>
              <div className="row between">
                <div>
                  <strong>{conversation.title}</strong>
                  <div className="muted small">
                    {new Date(conversation.updatedAt).toLocaleString()} ·{' '}
                    {conversation.messages.length} message(s)
                  </div>
                </div>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void removeConversation(conversation.id)}
                >
                  Delete
                </button>
              </div>
              <div className="conversation-messages">
                {conversation.messages.slice(-6).map((message, index) => (
                  <div
                    key={`${conversation.id}-${index}`}
                    className={`bubble ${message.role === 'user' ? 'user' : 'assistant'}`}
                  >
                    <div className="bubble-role">
                      {message.role === 'user' ? 'You' : 'SAMYAK'}
                    </div>
                    <div className="bubble-body">{message.content}</div>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
        <button type="button" className="link" onClick={() => setBoardTab('settings')}>
          Provider settings are in Settings &amp; Privacy
        </button>
      </div>
    </div>
  )
}
