import { useState } from 'react'
import { MEMORY_TYPES, type MemoryType } from '@samyak/core/api-types'
import { useApp } from '../store'

export default function MemoryPanel(): React.JSX.Element {
  const memories = useApp((state) => state.memories)
  const settings = useApp((state) => state.settings)
  const addMemory = useApp((state) => state.addMemory)
  const updateMemory = useApp((state) => state.updateMemory)
  const pinMemory = useApp((state) => state.pinMemory)
  const forgetMemory = useApp((state) => state.forgetMemory)
  const clearAllMemories = useApp((state) => state.clearAllMemories)
  const toggleMemoryPaused = useApp((state) => state.toggleMemoryPaused)
  const exportMemories = useApp((state) => state.exportMemories)

  const [type, setType] = useState<MemoryType>('preference')
  const [content, setContent] = useState('')
  const [tags, setTags] = useState('')
  const [pinned, setPinned] = useState(false)
  const [filter, setFilter] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editContent, setEditContent] = useState('')
  const [editTags, setEditTags] = useState('')

  const paused = settings?.memoryPaused ?? false
  const visible = filter.trim()
    ? memories.filter((record) =>
        [record.content, record.type, ...record.tags]
          .join(' ')
          .toLowerCase()
          .includes(filter.trim().toLowerCase())
      )
    : memories

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!content.trim()) return
    await addMemory(
      type,
      content,
      tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      pinned
    )
    setContent('')
    setTags('')
    setPinned(false)
  }

  const startEdit = (id: string, currentContent: string, currentTags: string[]): void => {
    setEditingId(id)
    setEditContent(currentContent)
    setEditTags(currentTags.join(', '))
  }

  const saveEdit = async (id: string): Promise<void> => {
    await updateMemory(
      id,
      editContent,
      editTags.split(',').map((tag) => tag.trim()).filter(Boolean)
    )
    setEditingId(null)
  }

  return (
    <div className="panel">
      <div className="panel-section">
        <div className="row between wrap">
          <div>
            <h2>Typed memory</h2>
            <p className="muted small">
              Local records: fact, preference, project, person, event. Export or delete them at any
              time.
            </p>
          </div>
          <div className="row wrap">
            <button type="button" className="secondary" onClick={() => void toggleMemoryPaused()}>
              {paused ? 'Resume memory' : 'Pause memory'}
            </button>
            <button type="button" className="secondary" onClick={() => void exportMemories()}>
              Export JSON
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => void clearAllMemories()}
              disabled={memories.length === 0}
            >
              Clear all
            </button>
          </div>
        </div>
        {paused && (
          <p className="warn small">
            Memory is paused. Records stay on disk, but no memory is sent to the AI as context.
          </p>
        )}
        <form className="memory-form" onSubmit={(event) => void submit(event)}>
          <div className="row wrap">
            <select value={type} onChange={(event) => setType(event.target.value as MemoryType)}>
              {MEMORY_TYPES.map((memoryType) => (
                <option key={memoryType} value={memoryType}>
                  {memoryType}
                </option>
              ))}
            </select>
            <input
              className="grow"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="tags, comma separated"
            />
            <label className="check">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(event) => setPinned(event.target.checked)}
              />
              Pin
            </label>
          </div>
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="e.g. Prefer a dark desktop and concise answers."
            rows={2}
          />
          <button type="submit" className="primary" disabled={!content.trim()}>
            Save memory
          </button>
        </form>
      </div>

      <div className="panel-section">
        <div className="row between">
          <h2>Records</h2>
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter memories"
            aria-label="Filter memories"
          />
        </div>
        {visible.length === 0 && <p className="muted">No memory records.</p>}
        <div className="card-grid">
          {visible.map((record) => (
            <article className="card" key={record.id}>
              <div className="row between">
                <div className="row">
                  <span className="badge">{record.type}</span>
                  {record.pinned && <span className="badge status-executed">pinned</span>}
                </div>
                <span className="muted small">
                  {new Date(record.updatedAt).toLocaleString()}
                </span>
              </div>
              {editingId === record.id ? (
                <div className="edit-box">
                  <textarea
                    value={editContent}
                    onChange={(event) => setEditContent(event.target.value)}
                    rows={3}
                  />
                  <input
                    value={editTags}
                    onChange={(event) => setEditTags(event.target.value)}
                    placeholder="tags, comma separated"
                  />
                  <div className="row">
                    <button
                      type="button"
                      className="primary"
                      onClick={() => void saveEdit(record.id)}
                    >
                      Save changes
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setEditingId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p>{record.content}</p>
                  {record.tags.length > 0 && (
                    <div className="chips">
                      {record.tags.map((tag) => (
                        <span className="chip" key={tag}>
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="row">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void pinMemory(record.id, !record.pinned)}
                    >
                      {record.pinned ? 'Unpin' : 'Pin'}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => startEdit(record.id, record.content, record.tags)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => void forgetMemory(record.id)}
                    >
                      Forget
                    </button>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
      </div>
    </div>
  )
}
