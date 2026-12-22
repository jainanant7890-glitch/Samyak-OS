import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ActionGateway } from '../src/action-gateway'
import { ActivityLog } from '../src/activity-log'
import { SecondBrain } from '../src/second-brain'
import { makePdf, tempDir, writeFixture } from './helpers'

function setup() {
  const root = tempDir()
  const folder = join(root, 'papers')
  const files = [
    writeFixture(folder, 'a.pdf', makePdf('Computer science paper alpha')),
    writeFixture(folder, 'b.pdf', makePdf('Computer science paper beta'))
  ]
  for (const file of files) {
    const date = new Date(2026, 10, 10)
    utimesSync(file, date, date)
  }
  const brain = new SecondBrain(join(root, 'brain.json'), join(root, 'index.json'))
  const indexed = brain.addFolder(folder)
  const activity = new ActivityLog(join(root, 'activity.json'))
  const gateway = new ActionGateway(
    brain,
    activity,
    join(root, 'plans.json'),
    join(root, 'journal.json')
  )
  const docs = brain.listDocuments()
  return { root, folder, files, brain, indexed, activity, gateway, docs }
}

describe('ActionGateway approval and undo state machine', () => {
  it('proposes a dry-run plan, moves on approval, and undoes completely', () => {
    const { folder, gateway, docs, activity, brain } = setup()
    const [first, second] = docs

    const plan = gateway.proposeOrganize({
      goal: 'Organize my computer science papers from last month',
      documentIds: docs.map((doc) => doc.id),
      folderId: docs[0].folderId,
      operation: 'move'
    })
    expect(plan.status).toBe('pending')
    expect(plan.subfolder).toBe('Organized')
    expect(plan.items).toHaveLength(2)
    expect(plan.items[0].to).toBe(join(folder, 'Organized', first.name))
    expect(plan.items[1].to).toBe(join(folder, 'Organized', second.name))

    // Dry run: nothing changed before approval.
    expect(existsSync(first.path)).toBe(true)
    expect(existsSync(plan.items[0].to)).toBe(false)
    expect(gateway.listApprovals().map((item) => item.id)).toEqual([plan.id])

    const executed = gateway.approve(plan.id)
    expect(executed.status).toBe('executed')
    expect(existsSync(first.path)).toBe(false)
    expect(existsSync(plan.items[0].to)).toBe(true)
    expect(readFileSync(plan.items[0].to, 'utf8')).toContain('alpha')
    expect(gateway.listApprovals()).toEqual([])
    expect(gateway.journal().every((entry) => entry.status === 'done')).toBe(true)

    const undone = gateway.undo(plan.id)
    expect(undone.status).toBe('undone')
    expect(existsSync(first.path)).toBe(true)
    expect(existsSync(second.path)).toBe(true)
    expect(existsSync(plan.items[0].to)).toBe(false)
    expect(existsSync(join(folder, 'Organized'))).toBe(false)
    expect(gateway.journal().every((entry) => entry.undoneAt !== undefined)).toBe(true)

    const kinds = activity.list().map((entry) => entry.kind)
    expect(kinds).toContain('action.proposed')
    expect(kinds).toContain('action.approved')
    expect(kinds).toContain('action.undone')

    // Index still holds absolute document paths; a reindex refreshes moved state.
    expect(brain.reindex()[0].documentCount).toBe(2)
  })

  it('uses topic-derived subfolders, avoids collisions, and rejects traversal names', () => {
    const { folder, gateway, docs } = setup()
    const plan = gateway.proposeOrganize({
      goal: 'Find my PDFs about computer science and organize them',
      documentIds: [docs[0].id],
      folderId: docs[0].folderId,
      operation: 'copy'
    })
    expect(plan.subfolder).toBe('Computer Science')
    expect(plan.items[0].to).toBe(join(folder, 'Computer Science', docs[0].name))

    const traversal = gateway.proposeOrganize({
      goal: 'Organize notes',
      documentIds: [docs[0].id],
      folderId: docs[0].folderId,
      operation: 'move',
      subfolder: '../outside/'
    })
    expect(traversal.subfolder).toBe('outside')
    expect(traversal.items[0].to.startsWith(folder)).toBe(true)
    expect(traversal.items[0].to).not.toContain('..')

    // Pre-existing destination file gets a numbered name.
    mkdirSync(join(folder, 'Organized'), { recursive: true })
    writeFileSync(join(folder, 'Organized', 'a.pdf'), 'existing file')
    const collisionPlan = gateway.proposeOrganize({
      goal: 'Organize notes',
      documentIds: [docs[0].id],
      folderId: docs[0].folderId,
      operation: 'move'
    })
    expect(collisionPlan.items[0].to).toBe(join(folder, 'Organized', 'a (2).pdf'))
  })

  it('enforces valid state transitions and undo safety', () => {
    const { gateway, docs } = setup()
    const plan = gateway.proposeOrganize({
      goal: 'Organize papers',
      documentIds: [docs[0].id],
      folderId: docs[0].folderId,
      operation: 'copy'
    })

    expect(() => gateway.undo(plan.id)).toThrow(/Only an executed plan/i)
    expect(() => gateway.approve(plan.id)).not.toThrow()
    expect(() => gateway.approve(plan.id)).toThrow(/Only a pending plan/i)
    expect(() => gateway.reject(plan.id)).toThrow(/Only a pending plan/i)

    const rejectedTarget = gateway.proposeOrganize({
      goal: 'Organize papers',
      documentIds: [docs[1].id],
      folderId: docs[1].folderId,
      operation: 'move'
    })
    expect(gateway.reject(rejectedTarget.id).status).toBe('rejected')
    expect(() => gateway.approve(rejectedTarget.id)).toThrow(/Only a pending plan/i)

    // Copy undo keeps the source and removes the copy.
    const copyPlan = gateway.proposeOrganize({
      goal: 'Organize papers',
      documentIds: [docs[1].id],
      folderId: docs[1].folderId,
      operation: 'copy',
      subfolder: 'Copies'
    })
    const executedCopy = gateway.approve(copyPlan.id)
    expect(executedCopy.status).toBe('executed')
    expect(existsSync(copyPlan.items[0].to)).toBe(true)
    expect(existsSync(copyPlan.items[0].from)).toBe(true)

    // A modified copy must not be silently removed by undo.
    writeFileSync(copyPlan.items[0].to, 'changed after copy')
    const unsafeUndo = gateway.undo(copyPlan.id)
    expect(unsafeUndo.status).toBe('executed')
    expect(unsafeUndo.lastError).toMatch(/changed/i)
    expect(existsSync(copyPlan.items[0].to)).toBe(true)
  })

  it('rejects cross-folder documents and empty selections', () => {
    const { root, folder, gateway, docs, brain } = setup()
    const otherFolder = join(root, 'other')
    writeFixture(otherFolder, 'other.pdf', makePdf('Computer science other'))
    const other = brain.addFolder(otherFolder)
    const [first, second] = docs

    expect(() =>
      gateway.proposeOrganize({
        goal: 'Mix folders',
        documentIds: [first.id, second.id],
        folderId: first.folderId,
        operation: 'move',
        subfolder: 'x'
      })
    ).not.toThrow()

    const otherDoc = brain.listDocuments().find((doc) => doc.folderId === other.id)
    expect(() =>
      gateway.proposeOrganize({
        goal: 'Wrong folder',
        documentIds: [otherDoc!.id],
        folderId: first.folderId,
        operation: 'move'
      })
    ).toThrow(/same indexed folder/i)

    expect(() =>
      gateway.proposeOrganize({
        goal: 'Empty',
        documentIds: [],
        folderId: first.folderId,
        operation: 'move'
      })
    ).toThrow(/at least one/i)
    expect(folder).toBeTruthy()
  })
})
