import { randomUUID } from 'node:crypto'
import { AtomicJsonStore } from './atomic-store'
import { ActivityEntry } from './api-types'

interface ActivityData {
  version: 1
  entries: ActivityEntry[]
}

const MAX_ENTRIES = 1000

export class ActivityLog {
  private readonly store: AtomicJsonStore<ActivityData>
  private listeners: Array<(entry: ActivityEntry) => void> = []

  constructor(filePath: string) {
    this.store = new AtomicJsonStore<ActivityData>(filePath, () => ({
      version: 1,
      entries: []
    }))
  }

  onChange(listener: (entry: ActivityEntry) => void): () => void {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((item) => item !== listener)
    }
  }

  add(kind: string, message: string, detail?: string): ActivityEntry {
    const data = this.store.read()
    const entries = Array.isArray(data.entries) ? data.entries : []
    const entry: ActivityEntry = {
      id: randomUUID(),
      at: new Date().toISOString(),
      kind,
      message,
      ...(detail ? { detail: detail.slice(0, 2000) } : {})
    }
    entries.push(entry)
    this.store.write({
      version: 1,
      entries: entries.slice(-MAX_ENTRIES)
    })
    for (const listener of this.listeners) {
      try {
        listener(entry)
      } catch {
        // Activity listeners must never break logging.
      }
    }
    return entry
  }

  list(limit = 200): ActivityEntry[] {
    const data = this.store.read()
    const entries = Array.isArray(data.entries) ? data.entries : []
    const safeLimit = Math.max(1, Math.min(limit, MAX_ENTRIES))
    return entries.slice(-safeLimit).reverse()
  }
}
