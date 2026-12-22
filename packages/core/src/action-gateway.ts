import { createHash, randomUUID } from 'node:crypto'
import {
  copyFileSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync
} from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { ActivityLog } from './activity-log'
import { AtomicJsonStore } from './atomic-store'
import {
  JournalEntry,
  OrganizerItem,
  OrganizerPlan,
  ProposeOrganizeInput
} from './api-types'
import { isPathInside } from './path-utils'
import { SecondBrain } from './second-brain'

interface PlanData {
  version: 1
  plans: OrganizerPlan[]
}

interface JournalData {
  version: 1
  entries: JournalEntry[]
}

const MAX_PLANS = 200
const MAX_JOURNAL = 2000
const SUBFOLDER_STOPWORDS = new Set([
  'about',
  'from',
  'into',
  'with',
  'that',
  'this',
  'these',
  'those',
  'them',
  'files',
  'file',
  'pdf',
  'pdfs',
  'documents',
  'document',
  'folder',
  'organize',
  'organise',
  'move',
  'copy',
  'last',
  'month',
  'and',
  'or',
  'the',
  'a',
  'an',
  'my',
  'our',
  'them',
  'each',
  'that',
  'this'
])

function safeSubfolder(raw: string, fallback = 'Organized'): string {
  let value = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]/g, ' ')
    .replace(/\.\.+/g, ' ')
    .replace(/[<>:"|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  value = value.replace(/^\.+/, '').trim()
  if (!value) return fallback
  value = value.slice(0, 60).trim()
  return value
}

function deriveSubfolder(goal: string): string {
  const match = /\babout\s+([a-z0-9][a-z0-9 &+-]{1,48})/i.exec(goal)
  if (!match) return 'Organized'
  const words = match[1]
    .split(/\s+/)
    .map((word) => word.toLowerCase())
    .filter((word) => word && !SUBFOLDER_STOPWORDS.has(word))
  if (words.length === 0) return 'Organized'
  return safeSubfolder(
    words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' '),
    'Organized'
  )
}

function sha256File(filePath: string): string {
  const hash = createHash('sha256')
  hash.update(readFileSync(filePath))
  return hash.digest('hex')
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function moveFile(from: string, to: string): void {
  try {
    renameSync(from, to)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EXDEV') {
      copyFileSync(from, to, constants.COPYFILE_EXCL)
      unlinkSync(from)
      return
    }
    throw error
  }
}

/**
 * Single approval gateway for mutating file actions.
 * Flow: propose (dry-run) -> pending approval -> approve (execute + journal) -> undo.
 * Nothing mutates the filesystem before approve() succeeds.
 */
export class ActionGateway {
  private readonly planStore: AtomicJsonStore<PlanData>
  private readonly journalStore: AtomicJsonStore<JournalData>

  constructor(
    private readonly secondBrain: SecondBrain,
    private readonly activity: ActivityLog,
    plansPath: string,
    journalPath: string
  ) {
    this.planStore = new AtomicJsonStore<PlanData>(plansPath, () => ({ version: 1, plans: [] }))
    this.journalStore = new AtomicJsonStore<JournalData>(journalPath, () => ({
      version: 1,
      entries: []
    }))
  }

  private readPlans(): OrganizerPlan[] {
    const data = this.planStore.read()
    return Array.isArray(data.plans) ? data.plans : []
  }

  private writePlans(plans: OrganizerPlan[]): void {
    this.planStore.write({ version: 1, plans: plans.slice(-MAX_PLANS) })
  }

  private readJournal(): JournalEntry[] {
    const data = this.journalStore.read()
    return Array.isArray(data.entries) ? data.entries : []
  }

  private writeJournal(entries: JournalEntry[]): void {
    this.journalStore.write({ version: 1, entries: entries.slice(-MAX_JOURNAL) })
  }

  private savePlan(plan: OrganizerPlan): void {
    const plans = this.readPlans()
    const index = plans.findIndex((item) => item.id === plan.id)
    if (index >= 0) plans[index] = plan
    else plans.push(plan)
    this.writePlans(plans)
  }

  private uniqueDestination(directory: string, fileName: string, taken: Set<string>): string {
    const ext = extname(fileName)
    const stem = ext ? fileName.slice(0, -ext.length) : fileName
    let counter = 1
    while (counter < 10000) {
      const name = counter === 1 ? fileName : `${stem} (${counter})${ext}`
      const candidate = join(directory, name)
      if (!existsSync(candidate) && !taken.has(candidate.toLowerCase())) {
        taken.add(candidate.toLowerCase())
        return candidate
      }
      counter += 1
    }
    throw new Error('Could not find a free destination file name.')
  }

  proposeOrganize(input: ProposeOrganizeInput): OrganizerPlan {
    const goal = (input.goal ?? '').trim()
    if (!goal) throw new Error('A goal is required.')
    if (goal.length > 500) throw new Error('The goal is too long.')
    if (input.operation !== 'move' && input.operation !== 'copy') {
      throw new Error('Operation must be move or copy.')
    }
    const ids = [...new Set(input.documentIds ?? [])]
    if (ids.length === 0) throw new Error('Select at least one document.')
    if (ids.length > 100) throw new Error('Select no more than 100 documents.')

    const folder = this.secondBrain.listFolders().find((item) => item.id === input.folderId)
    if (!folder) throw new Error('Choose a folder that is indexed in Second Brain.')

    const subfolder = input.subfolder
      ? safeSubfolder(input.subfolder, '')
      : deriveSubfolder(goal)
    if (!subfolder) throw new Error('The destination subfolder is not valid.')

    const destinationDir = join(folder.path, subfolder)
    if (!isPathInside(folder.path, destinationDir)) {
      throw new Error('Destination must stay inside the indexed folder.')
    }

    const taken = new Set<string>()
    const items: OrganizerItem[] = []
    for (const id of ids) {
      const document = this.secondBrain.getDocument(id)
      if (!document) throw new Error('A selected document is not in the index.')
      if (document.folderId !== folder.id) {
        throw new Error('All selected documents must come from the same indexed folder.')
      }
      if (!isPathInside(folder.path, document.path)) {
        throw new Error('A selected document is outside its indexed folder.')
      }
      const to = this.uniqueDestination(destinationDir, basename(document.path), taken)
      items.push({
        id: randomUUID(),
        from: document.path,
        to,
        operation: input.operation,
        reason: `${input.operation === 'move' ? 'Move' : 'Copy'} into "${subfolder}" to satisfy the goal.`
      })
    }

    const plan: OrganizerPlan = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      goal,
      folderId: folder.id,
      folderRoot: folder.path,
      operation: input.operation,
      subfolder,
      items,
      status: 'pending'
    }
    this.savePlan(plan)
    this.activity.add(
      'action.proposed',
      `Dry-run plan ready: ${input.operation} ${items.length} file(s) into "${subfolder}"`,
      `Goal: ${goal}\n${items.map((item) => `${item.from} -> ${item.to}`).join('\n')}`
    )
    return plan
  }

  listApprovals(): OrganizerPlan[] {
    return this.readPlans()
      .filter((plan) => plan.status === 'pending')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  getPlan(planId: string): OrganizerPlan | undefined {
    return this.readPlans().find((plan) => plan.id === planId)
  }

  reject(planId: string): OrganizerPlan {
    const plans = this.readPlans()
    const plan = plans.find((item) => item.id === planId)
    if (!plan) throw new Error('Plan not found.')
    if (plan.status !== 'pending') throw new Error('Only a pending plan can be rejected.')
    plan.status = 'rejected'
    this.writePlans(plans)
    this.activity.add('action.rejected', `Rejected ${plan.operation} plan for "${plan.subfolder}"`)
    return plan
  }

  approve(planId: string): OrganizerPlan {
    const plans = this.readPlans()
    const plan = plans.find((item) => item.id === planId)
    if (!plan) throw new Error('Plan not found.')
    if (plan.status !== 'pending') throw new Error('Only a pending plan can be approved.')

    const journal = this.readJournal()
    const approvedAt = new Date().toISOString()
    let done = 0
    let failed = 0
    const errors: string[] = []

    // Mark the plan in-progress first so an interrupted run can still be undone.
    plan.approvedAt = approvedAt
    plan.status = 'partially-failed'
    plan.lastError = 'Execution in progress or interrupted; review the journal.'
    this.writePlans(plans)

    for (const item of plan.items) {
      const entry: JournalEntry = {
        id: randomUUID(),
        planId: plan.id,
        at: new Date().toISOString(),
        operation: item.operation,
        from: item.from,
        to: item.to,
        status: 'failed'
      }
      try {
        if (
          !isPathInside(plan.folderRoot, item.from) ||
          !isPathInside(plan.folderRoot, item.to)
        ) {
          throw new Error('Path is outside the approved folder.')
        }
        if (!existsSync(item.from) || !statSync(item.from).isFile()) {
          throw new Error('Source file no longer exists.')
        }
        if (existsSync(item.to)) {
          throw new Error('Destination already exists.')
        }
        mkdirSync(dirname(item.to), { recursive: true })
        entry.sha256 = sha256File(item.from)
        if (item.operation === 'move') {
          moveFile(item.from, item.to)
        } else {
          copyFileSync(item.from, item.to, constants.COPYFILE_EXCL)
        }
        entry.status = 'done'
        done += 1
      } catch (error) {
        entry.status = 'failed'
        entry.error = errorMessage(error)
        failed += 1
        errors.push(`${basename(item.from)}: ${entry.error}`)
      }
      journal.push(entry)
      // Persist after every file step so a crash never loses a completed move/copy.
      this.writeJournal(journal)
    }

    plan.executedAt = new Date().toISOString()
    if (failed === 0) {
      plan.status = 'executed'
      delete plan.lastError
    } else if (done > 0) {
      plan.status = 'partially-failed'
      plan.lastError = errors.join('; ')
    } else {
      plan.status = 'failed'
      plan.lastError = errors.join('; ')
    }
    this.writeJournal(journal)
    this.writePlans(plans)
    this.activity.add(
      'action.approved',
      `Approved and executed ${plan.operation} plan: ${done} done, ${failed} failed`,
      `Plan ${plan.id}${plan.lastError ? `\nErrors: ${plan.lastError}` : ''}`
    )
    return plan
  }

  undo(planId: string): OrganizerPlan {
    const plans = this.readPlans()
    const plan = plans.find((item) => item.id === planId)
    if (!plan) throw new Error('Plan not found.')
    if (plan.status !== 'executed' && plan.status !== 'partially-failed') {
      throw new Error('Only an executed plan can be undone.')
    }
    const journal = this.readJournal()
    const entries = journal
      .filter(
        (entry) =>
          entry.planId === planId && entry.status === 'done' && entry.undoneAt === undefined
      )
      .reverse()
    if (entries.length === 0) throw new Error('This plan has no executed steps to undo.')

    const errors: string[] = []
    const touchedDirs = new Set<string>()
    for (const entry of entries) {
      try {
        if (!isPathInside(plan.folderRoot, entry.from) || !isPathInside(plan.folderRoot, entry.to)) {
          throw new Error('Journal path is outside the approved folder.')
        }
        if (entry.operation === 'move') {
          if (!existsSync(entry.to)) throw new Error('Moved file is missing.')
          if (existsSync(entry.from)) throw new Error('Original location is occupied.')
          mkdirSync(dirname(entry.from), { recursive: true })
          moveFile(entry.to, entry.from)
        } else {
          if (!existsSync(entry.to)) throw new Error('Copied file is missing.')
          if (entry.sha256 && sha256File(entry.to) !== entry.sha256) {
            throw new Error('Copied file was changed; it was not removed.')
          }
          unlinkSync(entry.to)
        }
        entry.undoneAt = new Date().toISOString()
        delete entry.undoError
        touchedDirs.add(dirname(entry.to))
      } catch (error) {
        entry.undoError = errorMessage(error)
        errors.push(`${basename(entry.to)}: ${entry.undoError}`)
      }
      // Persist after every step so a retry skips already-undone entries.
      this.writeJournal(journal)
    }

    for (const dir of touchedDirs) {
      for (let depth = 0; depth < 2; depth += 1) {
        const target = depth === 0 ? dir : dirname(dir)
        if (!isPathInside(plan.folderRoot, target)) break
        try {
          rmdirSync(target)
        } catch {
          break
        }
      }
    }

    this.writeJournal(journal)
    if (errors.length === 0) {
      plan.status = 'undone'
      plan.undoneAt = new Date().toISOString()
      delete plan.lastError
      this.activity.add('action.undone', `Undid plan and restored ${entries.length} file(s)`, `Plan ${plan.id}`)
    } else {
      plan.lastError = `Undo incomplete: ${errors.join('; ')}`
      this.activity.add('action.undo-incomplete', 'Undo completed with errors', plan.lastError)
    }
    this.writePlans(plans)
    return plan
  }

  journal(): JournalEntry[] {
    return [...this.readJournal()].reverse()
  }
}
