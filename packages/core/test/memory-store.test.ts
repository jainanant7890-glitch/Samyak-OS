import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MemoryStore } from '../src/memory-store'
import { tempDir } from './helpers'

describe('MemoryStore', () => {
  it('creates, edits, pins, searches, pauses, forgets, clears, and exports typed records', () => {
    const dir = tempDir()
    const file = join(dir, 'memory.json')
    const store = new MemoryStore(file)

    const pref = store.create({
      type: 'preference',
      content: '  Prefer concise answers  ',
      tags: ['Style', 'style', 'ui']
    })
    expect(pref.content).toBe('Prefer concise answers')
    expect(pref.tags).toEqual(['style', 'ui'])
    expect(pref.pinned).toBe(false)

    const fact = store.create({ type: 'fact', content: 'The laptop has 32 GB RAM', tags: ['hardware'] })
    const event = store.create({ type: 'event', content: 'Installed SAMYAK OS on 2026-12-21' })
    const project = store.create({ type: 'project', content: 'Thesis about compilers' })
    const person = store.create({ type: 'person', content: 'Maya reviews the design' })
    expect([fact.type, event.type, project.type, person.type]).toEqual([
      'fact',
      'event',
      'project',
      'person'
    ])

    const updated = store.update(pref.id, { content: 'Prefer very concise answers' })
    expect(updated.content).toBe('Prefer very concise answers')
    store.pin(fact.id, true)

    const list = store.list()
    expect(list[0].id).toBe(fact.id)
    expect(store.list('CONCISE').map((record) => record.id)).toEqual([pref.id])
    expect(store.list('hardware').map((record) => record.id)).toEqual([fact.id])

    expect(store.contextMemories().length).toBe(5)
    expect(store.setPaused(true)).toBe(true)
    expect(store.isPaused()).toBe(true)
    expect(store.contextMemories()).toEqual([])
    expect(store.list()).toHaveLength(5)
    store.setPaused(false)

    const exported = JSON.parse(store.exportData())
    expect(exported.records).toHaveLength(5)
    expect(exported.product).toContain('SAMYAK OS')

    expect(store.forget(pref.id)).toBe(true)
    expect(store.get(pref.id)).toBeUndefined()
    expect(store.remove('missing-id')).toBe(false)

    expect(() => store.clearAll(false)).toThrow(/confirmation/i)
    expect(store.clearAll(true)).toBe(4)
    expect(store.list()).toEqual([])

    const onDisk = JSON.parse(readFileSync(file, 'utf8'))
    expect(onDisk.version).toBe(1)
    expect(onDisk.records).toEqual([])
  })

  it('rejects invalid input and improves a corrupt file', () => {
    const dir = tempDir()
    const file = join(dir, 'memory.json')
    const store = new MemoryStore(file)
    expect(() => store.create({ type: 'fact', content: '   ' })).toThrow(/empty/i)
    expect(() =>
      store.create({ type: 'bogus' as never, content: 'x' })
    ).toThrow(/type must be one of/i)
    expect(() => store.update('missing', { content: 'x' })).toThrow(/not found/i)

    writeFileSync(file, '{ not json')
    expect(store.list()).toEqual([])
    const backups = readdirSync(dir).filter((name) => name.startsWith('memory.json.corrupt-'))
    expect(backups.length).toBe(1)
    store.create({ type: 'fact', content: 'Recovered store works' })
    expect(JSON.parse(readFileSync(file, 'utf8')).records).toHaveLength(1)
    expect(existsSync(file)).toBe(true)
  })
})
