import { useState } from 'react'
import { errorText, useApp } from '../store'

export default function BrainPanel(): React.JSX.Element {
  const folders = useApp((state) => state.folders)
  const loadFolders = useApp((state) => state.loadFolders)
  const searchQuery = useApp((state) => state.searchQuery)
  const searchResponse = useApp((state) => state.searchResponse)
  const searchLoading = useApp((state) => state.searchLoading)
  const setToast = useApp((state) => state.setToast)
  const runSearch = useApp((state) => state.runSearch)
  const [query, setQuery] = useState(searchQuery || 'pdf last month')
  const [working, setWorking] = useState(false)

  const addFolder = async (): Promise<void> => {
    setWorking(true)
    try {
      const result = await window.samyak.brain.addFolder()
      if (result.cancelled) {
        setToast('Folder selection cancelled.')
      } else if (result.folder) {
        await loadFolders()
        setToast(`Indexed ${result.folder.documentCount} document(s). Files were not changed.`)
      }
    } catch (error) {
      setToast(errorText(error))
    } finally {
      setWorking(false)
    }
  }

  const reindex = async (): Promise<void> => {
    setWorking(true)
    try {
      const updated = await window.samyak.brain.reindex()
      await loadFolders()
      const total = updated.reduce((sum, folder) => sum + folder.documentCount, 0)
      setToast(`Re-indexed ${updated.length} folder(s), ${total} document(s).`)
    } catch (error) {
      setToast(errorText(error))
    } finally {
      setWorking(false)
    }
  }

  const removeFolder = async (id: string, label: string): Promise<void> => {
    if (!window.confirm(`Remove "${label}" from the index? Files on disk are not deleted.`)) return
    try {
      await window.samyak.brain.removeFolder(id)
      await loadFolders()
      setToast('Folder removed from the index. Files on disk are unchanged.')
    } catch (error) {
      setToast(errorText(error))
    }
  }

  const openPath = async (path: string): Promise<void> => {
    const result = await window.samyak.system.openPath(path)
    if (!result.ok) setToast(result.error ?? 'Could not open the path.')
  }

  const submitSearch = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!query.trim()) return
    setWorking(true)
    try {
      await runSearch(query.trim())
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className="panel">
      <div className="panel-section">
        <div className="row between">
          <div>
            <h2>Indexed folders</h2>
            <p className="muted small">
              Second Brain reads only folders you pick. It never moves, rewrites, or uploads files
              during indexing.
            </p>
          </div>
          <div className="row">
            <button type="button" className="primary" onClick={() => void addFolder()} disabled={working}>
              Add folder…
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => void reindex()}
              disabled={working || folders.length === 0}
            >
              Re-index all
            </button>
          </div>
        </div>
        {folders.length === 0 && (
          <p className="muted">
            No folders indexed yet. Add a folder to enable PDF search and summaries.
          </p>
        )}
        <div className="card-grid">
          {folders.map((folder) => (
            <article className="card" key={folder.id}>
              <div className="row between">
                <strong>{folder.path.split(/[\\/]/).filter(Boolean).pop() ?? folder.path}</strong>
                <span className="badge">{folder.documentCount} docs</span>
              </div>
              <div className="mono small path">{folder.path}</div>
              <p className="muted small">
                {folder.lastIndexedAt
                  ? `Last indexed ${new Date(folder.lastIndexedAt).toLocaleString()}`
                  : 'Not indexed yet'}
              </p>
              <div className="row">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void openPath(folder.path)}
                >
                  Open in file manager
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void removeFolder(folder.id, folder.path)}
                >
                  Remove from index
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>

      <div className="panel-section">
        <h2>Search the index</h2>
        <form className="row" onSubmit={(event) => void submitSearch(event)}>
          <input
            className="grow"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="e.g. PDFs from last month about computer science"
          />
          <button type="submit" className="primary" disabled={working || searchLoading}>
            Search
          </button>
        </form>
        {searchResponse && (
          <div className="search-meta chips">
            <span className="chip">{searchResponse.results.length} result(s)</span>
            {searchResponse.parsed.dateLabel && (
              <span className="chip">Date: {searchResponse.parsed.dateLabel}</span>
            )}
            {searchResponse.parsed.extensions.map((ext) => (
              <span className="chip" key={ext}>
                Type: {ext}
              </span>
            ))}
            {searchResponse.parsed.keywords.map((keyword) => (
              <span className="chip" key={keyword}>
                Topic: {keyword}
              </span>
            ))}
          </div>
        )}
        <div className="card-grid">
          {(searchResponse?.results ?? []).map((result) => (
            <article className="card" key={result.document.id}>
              <div className="row between">
                <strong>{result.document.name}</strong>
                <span className="badge">score {result.score}</span>
              </div>
              <div className="mono small path">{result.document.path}</div>
              <p className="muted small">
                Modified {new Date(result.document.mtimeMs).toLocaleString()} ·{' '}
                {Math.max(1, Math.round(result.document.size / 1024))} KB
              </p>
              {result.snippet && <p className="snippet">{result.snippet}</p>}
              <div className="row">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void openPath(result.document.path)}
                >
                  Open file
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  )
}
