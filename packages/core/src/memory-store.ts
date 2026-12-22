import { randomUUID } from 'node:crypto'
import { AtomicJsonStore } from './atomic-store'
import {
  CreateMemoryInput,
  MEMORY_TYPES,
  MemoryRecord,
  MemoryType,
  UpdateMemoryInput
} from './api-types'

interface MemoryData {
  version: 1
  settings: { paused: boolean }
  records: MemoryRecord[]
}

const MAX_CONTENT = 4000
const MAX_TAGS = 12
const MAX_TAG_LEN = 40

function cleanContent(content: string): string {
  if (typeof content !== 'string') throw new Error('Memory content must be text.')
  const trimmed = content.trim()
  if (!trimmed) throw new Error('Memory content cannot be empty.')
  if (trimmed.length > MAX_CONTENT) {
    throw new Error(`Memory content is longer than ${MAX_CONTENT} characters.`)
  }
  return trimmed
}

function cleanTags(tags: string[] | undefined): string[] {
  if (tags === undefined) return []
  if (!Array.isArray(tags)) throw new Error('Memory tags must be a list.')
  const cleaned: string[] = []
  for (const tag of tags) {
    if (typeof tag !== 'string') throw new Error('Each memory tag must be text.')
    const value = tag.trim().toLowerCase()
    if (!value) continue
    if (value.length > MAX_TAG_LEN) {
      throw new Error(`A memory tag is longer than ${MAX_TAG_LEN} characters.`)
    }
    if (!cleaned.includes(value)) cleaned.push(value)
  }
  if (cleaned.length > MAX_TAGS) throw new Error(`Use no more than ${MAX_TAGS} memory tags.`)
  return cleaned
}

function cleanType(type: unknown): MemoryType {
  if (typeof type !== 'string' || !(MEMORY_TYPES as readonly string[]).includes(type)) {
    throw new Error(`Memory type must be one of: ${MEMORY_TYPES.join(', ')}.`)
  }
  return type as MemoryType
}

/**
 * Typed local memory. Records are stored atomically as JSON.
 * Pausing memory stops memory from being injected into AI context; management still works.
 */
export class MemoryStore {
  private readonly store: AtomicJsonStore<MemoryData>

  constructor(filePath: string) {
    this.store = new AtomicJsonStore<MemoryData>(filePath, () => ({
      version: 1,
      settings: { paused: false },
      records: []
    }))
  }

  private read(): MemoryData {
    const data = this.store.read()
    if (!data || data.version !== 1 || !Array.isArray(data.records)) {
      return { version: 1, settings: { paused: false }, records: [] }
    }
    return data
  }

  private write(data: MemoryData): void {
    this.store.write(data)
  }

  list(query?: string): MemoryRecord[] {
    const records = [...this.read().records]
    const needle = (query ?? '').trim().toLowerCase()
    const filtered = needle
      ? records.filter((record) =>
          [record.content, record.type, ...record.tags].some((field) =>
            field.toLowerCase().includes(needle)
          )
        )
      : records
    return filtered.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      return b.updatedAt.localeCompare(a.updatedAt)
    })
  }

  get(id: string): MemoryRecord | undefined {
    return this.read().records.find((record) => record.id === id)
  }

  create(input: CreateMemoryInput): MemoryRecord {
    const data = this.read()
    const now = new Date().toISOString()
    const record: MemoryRecord = {
      id: randomUUID(),
      type: cleanType(input.type),
      content: cleanContent(input.content),
      tags: cleanTags(input.tags),
      pinned: input.pinned === true,
      createdAt: now,
      updatedAt: now
    }
    data.records.push(record)
    this.write(data)
    return record
  }

  update(id: string, patch: UpdateMemoryInput): MemoryRecord {
    const data = this.read()
    const record = data.records.find((item) => item.id === id)
    if (!record) throw new Error('Memory record not found.')
    if (patch.type !== undefined) record.type = cleanType(patch.type)
    if (patch.content !== undefined) record.content = cleanContent(patch.content)
    if (patch.tags !== undefined) record.tags = cleanTags(patch.tags)
    if (patch.pinned !== undefined) {
      if (typeof patch.pinned !== 'boolean') throw new Error('Pinned must be a boolean.')
      record.pinned = patch.pinned
    }
    record.updatedAt = new Date().toISOString()
    this.write(data)
    return record
  }

  pin(id: string, pinned: boolean): MemoryRecord {
    return this.update(id, { pinned })
  }

  remove(id: string): boolean {
    const data = this.read()
    const before = data.records.length
    data.records = data.records.filter((record) => record.id !== id)
    if (data.records.length === before) return false
    this.write(data)
    return true
  }

  /** Explicit user-requested removal of one record. */
  forget(id: string): boolean {
    return this.remove(id)
  }

  clearAll(confirm: boolean): number {
    if (confirm !== true) throw new Error('Clearing all memory requires explicit confirmation.')
    const data = this.read()
    const count = data.records.length
    data.records = []
    this.write(data)
    return count
  }

  isPaused(): boolean {
    return this.read().settings.paused === true
  }

  setPaused(paused: boolean): boolean {
    const data = this.read()
    data.settings.paused = paused === true
    this.write(data)
    return data.settings.paused
  }

  /** Memories that may be sent to the AI provider as context. Empty when paused. */
  contextMemories(limit = 20): MemoryRecord[] {
    if (this.isPaused()) return []
    return this.list().slice(0, Math.max(0, Math.min(limit, 100)))
  }

  exportData(): string {
    const data = this.read()
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        product: 'SAMYAK OS by CLECKO',
        version: data.version,
        settings: data.settings,
        records: data.records
      },
      null,
      2
    )
  }
}
