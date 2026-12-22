import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import { ActionGateway } from '../src/action-gateway'
import { ActivityLog } from '../src/activity-log'
import { MemoryStore } from '../src/memory-store'
import { ProviderClient, type ProviderStreamEvent } from '../src/provider'
import { SecondBrain } from '../src/second-brain'
import { makePdf, sseResponse, tempDir, writeFixture } from './helpers'

const NOW = new Date(2026, 11, 21, 12, 0, 0)

function setMtime(path: string, date: Date): void {
  utimesSync(path, date, date)
}

describe('Milestone: PDF workflow from search to undo and memory', () => {
  it('runs the full workflow with citations, approvals, undo, activity, and typed memory', async () => {
    const root = tempDir('samyak-milestone-')
    const folder = join(root, 'research')
    mkdirSync(folder, { recursive: true })

    const algPath = writeFixture(
      folder,
      'algorithms.pdf',
      makePdf('Computer science notes about graph algorithms and complexity classes.')
    )
    const dbPath = writeFixture(
      folder,
      'databases.pdf',
      makePdf('Computer science notes about database indexing and query planning.', {
        compress: true
      })
    )
    const oldPath = writeFixture(
      folder,
      'old-paper.pdf',
      makePdf('Computer science paper from October.')
    )
    const textPath = writeFixture(folder, 'notes.txt', 'Computer science notes in plain text.')
    const cookingPath = writeFixture(
      folder,
      'cooking.pdf',
      makePdf('Cooking recipes for pasta and sauces.')
    )

    setMtime(algPath, new Date(2026, 10, 10, 10, 0, 0)) // Nov 10
    setMtime(dbPath, new Date(2026, 10, 18, 10, 0, 0)) // Nov 18
    setMtime(oldPath, new Date(2026, 9, 15, 10, 0, 0)) // Oct 15
    setMtime(textPath, new Date(2026, 10, 20, 10, 0, 0)) // Nov 20
    setMtime(cookingPath, new Date(2026, 10, 12, 10, 0, 0)) // Nov 12

    const brain = new SecondBrain(join(root, 'brain.json'), join(root, 'brain-index.json'))
    const activity = new ActivityLog(join(root, 'activity.json'))
    const gateway = new ActionGateway(
      brain,
      activity,
      join(root, 'plans.json'),
      join(root, 'journal.json')
    )
    const memory = new MemoryStore(join(root, 'memory.json'))
    const indexed = brain.addFolder(folder)
    expect(indexed.documentCount).toBe(5)

    const query =
      'Find my PDFs from last month about computer science, summarize each with its real Linux path, and suggest how to organize that folder.'

    // 1. Search only the indexed folder, applying type, date, and topic filters.
    const search = brain.search(query, 25, NOW)
    expect(search.results.map((result) => result.document.name).sort()).toEqual([
      'algorithms.pdf',
      'databases.pdf'
    ])
    const selected = search.results.map((result) => result.document)
    for (const doc of selected) {
      expect(doc.path).toBe(join(folder, doc.name))
      expect(doc.ext).toBe('.pdf')
      expect(new Date(doc.mtimeMs).getMonth()).toBe(10)
    }

    // 2. Summarize each document via the streaming OpenAI-compatible adapter.
    const requests: string[] = []
    const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ role: string; content: string }>
      }
      const prompt = body.messages.map((message) => message.content).join('\n')
      requests.push(prompt)
      const pathMatch = /Absolute path: ([^\n]+)/.exec(prompt)
      const path = pathMatch ? pathMatch[1] : 'unknown'
      return sseResponse([`[${path}]\n`, 'This computer science document explains core concepts.'])
    }) as typeof fetch

    const provider = new ProviderClient(
      () => [{ baseURL: 'https://provider.invalid/v1', model: 'test-model' }],
      { fetchImpl: fakeFetch }
    )

    const summaries: Array<{ path: string; text: string }> = []
    for (const doc of selected) {
      const events: ProviderStreamEvent[] = []
      const result = await provider.streamChat(brain.summarizeMessages(doc), (event) =>
        events.push(event)
      )
      expect(events.filter((event) => event.type === 'delta').length).toBeGreaterThanOrEqual(2)
      expect(result.content).toContain(doc.path)
      expect(result.content.startsWith(`[${doc.path}]`)).toBe(true)
      summaries.push({ path: doc.path, text: result.content })
    }
    expect(requests.every((prompt) => prompt.includes('algorithms.pdf') || prompt.includes('databases.pdf'))).toBe(true)
    for (const summary of summaries) {
      expect(summary.text).toContain(`[${summary.path}]`)
    }

    // 3. Propose a dry-run plan. No files changed yet.
    const plan = gateway.proposeOrganize({
      goal: query,
      documentIds: selected.map((doc) => doc.id),
      folderId: indexed.id,
      operation: 'move'
    })
    expect(plan.status).toBe('pending')
    expect(plan.subfolder).toBe('Computer Science')
    expect(plan.items.map((item) => item.from).sort()).toEqual([algPath, dbPath].sort())
    expect(plan.items.every((item) => item.to.startsWith(join(folder, 'Computer Science')))).toBe(true)
    expect(plan.items.every((item) => item.to.endsWith('.pdf'))).toBe(true)
    expect(existsSync(algPath)).toBe(true)
    expect(existsSync(dbPath)).toBe(true)
    expect(existsSync(join(folder, 'Computer Science'))).toBe(false)

    // 4. Approve and execute.
    const executed = gateway.approve(plan.id)
    expect(executed.status).toBe('executed')
    expect(existsSync(algPath)).toBe(false)
    expect(existsSync(dbPath)).toBe(false)
    const movedAlg = join(folder, 'Computer Science', 'algorithms.pdf')
    const movedDb = join(folder, 'Computer Science', 'databases.pdf')
    expect(existsSync(movedAlg)).toBe(true)
    expect(existsSync(movedDb)).toBe(true)
    expect(readFileSync(movedAlg, 'utf8')).toContain('algorithms')

    // 5. Undo completely.
    const undone = gateway.undo(plan.id)
    expect(undone.status).toBe('undone')
    expect(existsSync(algPath)).toBe(true)
    expect(existsSync(dbPath)).toBe(true)
    expect(existsSync(movedAlg)).toBe(false)
    expect(existsSync(movedDb)).toBe(false)
    expect(existsSync(join(folder, 'Computer Science'))).toBe(false)
    // Files not in the plan were never touched.
    expect(existsSync(oldPath)).toBe(true)
    expect(existsSync(textPath)).toBe(true)
    expect(existsSync(cookingPath)).toBe(true)

    // 6. Activity log captures the flow.
    const kinds = activity.list(100).map((entry) => entry.kind)
    expect(kinds).toContain('action.proposed')
    expect(kinds).toContain('action.approved')
    expect(kinds).toContain('action.undone')
    const journal = gateway.journal()
    expect(journal.length).toBe(2)
    expect(journal.every((entry) => entry.undoneAt)).toBe(true)

    // 7. Optional preference memory: create, pin, edit, search, pause, forget.
    const preference = memory.create({
      type: 'preference',
      content: `Put computer science PDFs into a "${plan.subfolder}" subfolder after approval.`,
      tags: ['files', 'organizer']
    })
    memory.pin(preference.id, true)
    const edited = memory.update(preference.id, {
      content: 'Ask first, then organize computer science PDFs into "Computer Science".'
    })
    expect(edited.pinned).toBe(true)
    expect(memory.list('computer science')[0].id).toBe(preference.id)
    expect(memory.contextMemories().map((record) => record.id)).toContain(preference.id)
    memory.setPaused(true)
    expect(memory.contextMemories()).toEqual([])
    memory.setPaused(false)
    expect(memory.forget(preference.id)).toBe(true)
    expect(memory.list()).toEqual([])
    expect(JSON.parse(memory.exportData()).records).toEqual([])
  })
})
