import { createServer, type Server } from 'node:http'
import { existsSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import type { ProviderStreamEvent } from '@samyak/core'
import type { Services } from './services'

function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function makePdf(text: string): Buffer {
  const content = `BT /F1 12 Tf 72 720 Td (${escapePdfText(text)}) Tj ET`
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n` +
      `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n` +
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n` +
      `4 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n` +
      `trailer\n<< /Root 1 0 R >>\n%%EOF\n`,
    'latin1'
  )
}

function startMockProvider(): Promise<{ server: Server; baseURL: string }> {
  return new Promise((resolvePromise, reject) => {
    const server = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
      req.on('end', () => {
        if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
          res.writeHead(404)
          res.end()
          return
        }
        let prompt = ''
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
            messages?: Array<{ content?: string }>
          }
          prompt = (body.messages ?? []).map((message) => message.content ?? '').join('\n')
        } catch {
          res.writeHead(400)
          res.end()
          return
        }
        const pathMatch = /Absolute path: ([^\n]+)/.exec(prompt)
        const cited = pathMatch ? pathMatch[1].trim() : 'unknown'
        const text = `[${cited}]\nSmoke provider summary for this computer science document.`
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
        for (const piece of [text.slice(0, 24), text.slice(24)]) {
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`)
        }
        res.write('data: [DONE]\n\n')
        res.end()
      })
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo
      resolvePromise({ server, baseURL: `http://127.0.0.1:${address.port}/v1` })
    })
  })
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

/**
 * Headless end-to-end check through the real main-process services on the current OS:
 * real folders/PDFs, real HTTP SSE provider mock, dry-run, approve, undo, activity, memory.
 */
export async function runSmokeFlow(services: Services): Promise<boolean> {
  const root = join(services.paths.baseDir, 'smoke-flow')
  let server: Server | null = null
  try {
    rmSync(root, { recursive: true, force: true })
    const folder = join(root, 'papers')
    mkdirSync(folder, { recursive: true })

    const now = new Date()
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 12, 10, 0, 0)
    const older = new Date(now.getFullYear(), now.getMonth() - 2, 12, 10, 0, 0)

    const write = (name: string, data: Buffer | string, mtime: Date): string => {
      const file = join(folder, name)
      writeFileSync(file, data)
      utimesSync(file, mtime, mtime)
      return file
    }
    const algPath = write('algorithms.pdf', makePdf('Computer science notes on graph algorithms.'), lastMonth)
    const dbPath = write('databases.pdf', makePdf('Computer science notes on database indexing.'), lastMonth)
    const oldPath = write('old-paper.pdf', makePdf('Computer science paper from two months ago.'), older)
    write('notes.txt', 'Computer science plain text notes.', lastMonth)

    const provider = await startMockProvider()
    server = provider.server
    services.settings.update({
      provider: {
        baseURL: provider.baseURL,
        model: 'smoke-model',
        fallbackBaseURL: '',
        fallbackModel: ''
      }
    })

    const indexed = services.brain.addFolder(folder)
    // Mirrors the brain:add-folder IPC handler, which records this activity entry.
    services.activity.add(
      'brain.folder-added',
      `Added folder to Second Brain index (${indexed.documentCount} documents)`,
      indexed.path
    )
    assert(indexed.documentCount === 4, `Expected 4 indexed documents, got ${indexed.documentCount}`)

    const query =
      'Find my PDFs from last month about computer science, summarize each with its real path, and suggest how to organize that folder.'
    const search = services.brain.search(query, 25, now)
    const docs = search.results.map((result) => result.document)
    assert(docs.length === 2, `Expected 2 matching PDFs, got ${docs.length}`)
    const pathPattern = process.platform === 'win32' ? /^[A-Za-z]:\\/ : /^\//
    for (const doc of docs) {
      assert(pathPattern.test(doc.path), `Path is not an absolute ${process.platform} path: ${doc.path}`)
      assert(doc.path === algPath || doc.path === dbPath, `Unexpected document path: ${doc.path}`)
    }

    const summaries: Array<{ path: string; deltas: number; content: string }> = []
    for (const doc of docs) {
      let deltas = 0
      const result = await services.provider.streamChat(
        services.brain.summarizeMessages(doc),
        (event: ProviderStreamEvent) => {
          if (event.type === 'delta') deltas += 1
        }
      )
      assert(deltas >= 2, `Expected streamed deltas for ${doc.name}, got ${deltas}`)
      assert(
        result.content.startsWith(`[${doc.path}]`),
        `Summary for ${doc.name} does not cite its real path`
      )
      summaries.push({ path: doc.path, deltas, content: result.content })
    }

    const plan = services.gateway.proposeOrganize({
      goal: query,
      documentIds: docs.map((doc) => doc.id),
      folderId: indexed.id,
      operation: 'move'
    })
    assert(plan.status === 'pending', `Plan should be pending, got ${plan.status}`)
    assert(plan.subfolder === 'Computer Science', `Unexpected subfolder: ${plan.subfolder}`)
    assert(existsSync(algPath) && existsSync(dbPath), 'Dry-run must not move files before approval')

    const executed = services.gateway.approve(plan.id)
    assert(executed.status === 'executed', `Approve failed: ${executed.lastError ?? executed.status}`)
    const movedAlg = join(folder, 'Computer Science', 'algorithms.pdf')
    const movedDb = join(folder, 'Computer Science', 'databases.pdf')
    assert(!existsSync(algPath) && existsSync(movedAlg), 'Approved move did not move algorithms.pdf')
    assert(!existsSync(dbPath) && existsSync(movedDb), 'Approved move did not move databases.pdf')

    const undone = services.gateway.undo(plan.id)
    assert(undone.status === 'undone', `Undo failed: ${undone.lastError ?? undone.status}`)
    assert(existsSync(algPath) && existsSync(dbPath), 'Undo did not restore original files')
    assert(!existsSync(movedAlg) && !existsSync(movedDb), 'Undo left moved copies behind')
    assert(existsSync(oldPath), 'Unrelated file was touched')

    const journal = services.gateway.journal().filter((entry) => entry.planId === plan.id)
    assert(journal.length === 2 && journal.every((entry) => entry.status === 'done' && entry.undoneAt), 'Journal is incomplete')

    const kinds = services.activity.list(100).map((entry) => entry.kind)
    for (const kind of ['brain.folder-added', 'action.proposed', 'action.approved', 'action.undone']) {
      assert(kinds.includes(kind), `Activity log missing ${kind}`)
    }

    const preference = services.memory.create({
      type: 'preference',
      content: 'Put computer science PDFs into a "Computer Science" subfolder after approval.',
      tags: ['files', 'organizer']
    })
    services.memory.pin(preference.id, true)
    const edited = services.memory.update(preference.id, {
      content: 'Ask first, then organize computer science PDFs into "Computer Science".'
    })
    assert(edited.pinned && services.memory.list('computer science')[0]?.id === preference.id, 'Memory edit/search failed')
    assert(services.memory.contextMemories().some((record) => record.id === preference.id), 'Memory context missing')
    services.memory.setPaused(true)
    assert(services.memory.contextMemories().length === 0, 'Paused memory still returned context')
    services.memory.setPaused(false)
    assert(services.memory.forget(preference.id) === true && !services.memory.get(preference.id), 'Memory forget failed')

    const summary = {
      platform: process.platform,
      userData: services.paths.baseDir,
      logsDir: services.paths.logsDir,
      indexedCount: indexed.documentCount,
      results: docs.map((doc) => doc.path),
      summaries: summaries.map((item) => ({ path: item.path, deltas: item.deltas })),
      planStatuses: [plan.status, executed.status, undone.status],
      subfolder: plan.subfolder,
      journalEntries: journal.length,
      activityKinds: kinds.slice(0, 8),
      memory: 'create/pin/edit/search/pause/forget ok'
    }
    console.log(`SAMYAK_FLOW ${JSON.stringify(summary)}`)
    console.log('SAMYAK_FLOW_OK')
    return true
  } catch (error) {
    console.error('SAMYAK_FLOW_FAIL', error instanceof Error ? error.message : error)
    return false
  } finally {
    if (server) {
      await new Promise<void>((resolvePromise) => server?.close(() => resolvePromise()))
    }
    try {
      rmSync(root, { recursive: true, force: true })
    } catch {
      // Cleanup is best-effort.
    }
  }
}
