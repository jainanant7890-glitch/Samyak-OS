import { create } from 'zustand'
import type {
  ActivityEntry,
  AppInfo,
  ChatMessage,
  Conversation,
  IndexedFolder,
  JournalEntry,
  MemoryRecord,
  MemoryType,
  OrganizerPlan,
  PublicSettings,
  SearchResponse,
  SearchResult
} from '@samyak/core/api-types'

export interface OrbMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  pending?: boolean
  error?: boolean
}

export interface SummaryEntry {
  documentId: string
  name: string
  path: string
  content: string
  status: 'pending' | 'streaming' | 'done' | 'error'
  error?: string
}

export interface WorkflowState {
  status: 'idle' | 'searching' | 'summarizing' | 'proposed' | 'error'
  query: string
  dateLabel?: string
  keywords: string[]
  results: SearchResult[]
  summaries: SummaryEntry[]
  planId?: string
  message?: string
}

export type BoardTab = 'today' | 'brain' | 'memory' | 'conversations' | 'approvals' | 'settings'

const api = (): Window['samyak'] => window.samyak
const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

const queryParams = new URLSearchParams(window.location.search)

export function errorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '')
}

const emptyWorkflow: WorkflowState = {
  status: 'idle',
  query: '',
  keywords: [],
  results: [],
  summaries: []
}

export function isOrganizerRequest(text: string): boolean {
  return /\bpdfs?\b/i.test(text) && /\b(organiz|organis|summari[sz]e)\b/i.test(text)
}

interface AppState {
  isOverlay: boolean
  overlayVisible: boolean
  boardTab: BoardTab
  appInfo: AppInfo | null
  settings: PublicSettings | null
  memories: MemoryRecord[]
  folders: IndexedFolder[]
  approvals: OrganizerPlan[]
  plans: Record<string, OrganizerPlan>
  journal: JournalEntry[]
  activity: ActivityEntry[]
  conversations: Conversation[]
  orbMessages: OrbMessage[]
  orbStreamId: string | null
  orbPendingId: string | null
  workflow: WorkflowState
  modalPlanId: string | null
  busy: boolean
  toast: string | null
  searchQuery: string
  searchResponse: SearchResponse | null
  searchLoading: boolean

  setBoardTab: (tab: BoardTab) => void
  setModalPlanId: (planId: string | null) => void
  setToast: (message: string | null) => void

  loadAppInfo: () => Promise<void>
  loadSettings: () => Promise<void>
  loadMemories: () => Promise<void>
  loadFolders: () => Promise<void>
  loadApprovals: () => Promise<void>
  loadJournal: () => Promise<void>
  loadActivity: () => Promise<void>
  loadConversations: () => Promise<void>

  upsertPlan: (plan: OrganizerPlan) => void
  sendOrb: (text: string) => Promise<void>
  runSearch: (query: string) => Promise<void>
  approvePlan: (planId: string) => Promise<void>
  rejectPlan: (planId: string) => Promise<void>
  undoPlan: (planId: string) => Promise<void>
  removeConversation: (id: string) => Promise<void>
  clearConversations: () => Promise<void>
  addMemory: (type: MemoryType, content: string, tags: string[], pinned: boolean) => Promise<void>
  updateMemory: (id: string, content: string, tags: string[]) => Promise<void>
  pinMemory: (id: string, pinned: boolean) => Promise<void>
  forgetMemory: (id: string) => Promise<void>
  clearAllMemories: () => Promise<void>
  toggleMemoryPaused: () => Promise<void>
  exportMemories: () => Promise<void>
  saveOrganizerPreference: () => Promise<void>
}

let eventsWired = false

function wireEvents(): void {
  if (eventsWired) return
  eventsWired = true
  const events = api().events

  events.onProviderChunk((event) => {
    const state = useApp.getState()
    if (event.documentId) {
      const summaries = state.workflow.summaries.map((entry) =>
        entry.documentId === event.documentId
          ? { ...entry, content: entry.content + event.delta, status: 'streaming' as const }
          : entry
      )
      useApp.setState({ workflow: { ...state.workflow, summaries } })
      return
    }
    if (
      state.orbPendingId &&
      (state.orbStreamId === null || state.orbStreamId === event.streamId)
    ) {
      useApp.setState({
        orbStreamId: event.streamId,
        orbMessages: state.orbMessages.map((message) =>
          message.id === state.orbPendingId
            ? { ...message, content: message.content + event.delta, pending: true }
            : message
        )
      })
    }
  })

  events.onProviderDone((event) => {
    const state = useApp.getState()
    if (event.documentId) {
      const summaries = state.workflow.summaries.map((entry) =>
        entry.documentId === event.documentId
          ? { ...entry, content: event.content, status: 'done' as const }
          : entry
      )
      useApp.setState({ workflow: { ...state.workflow, summaries } })
      return
    }
    if (
      state.orbPendingId &&
      (state.orbStreamId === null || state.orbStreamId === event.streamId)
    ) {
      useApp.setState({
        orbMessages: state.orbMessages.map((message) =>
          message.id === state.orbPendingId
            ? { ...message, content: event.content, pending: false }
            : message
        ),
        orbStreamId: null,
        orbPendingId: null
      })
      void state.loadConversations()
    }
  })

  events.onProviderError((event) => {
    const state = useApp.getState()
    if (event.documentId) {
      const summaries = state.workflow.summaries.map((entry) =>
        entry.documentId === event.documentId
          ? { ...entry, status: 'error' as const, error: event.message }
          : entry
      )
      useApp.setState({ workflow: { ...state.workflow, summaries } })
      return
    }
    if (
      state.orbPendingId &&
      (state.orbStreamId === null || state.orbStreamId === event.streamId)
    ) {
      useApp.setState({
        orbMessages: state.orbMessages.map((message) =>
          message.id === state.orbPendingId
            ? {
                ...message,
                pending: false,
                error: true,
                content: message.content
                  ? `${message.content}\n\n[Error] ${event.message}`
                  : `[Error] ${event.message}`
              }
            : message
        ),
        orbStreamId: null,
        orbPendingId: null
      })
    }
  })

  events.onActivity((entry) => {
    const state = useApp.getState()
    if (state.activity.some((item) => item.id === entry.id)) return
    useApp.setState({ activity: [entry, ...state.activity].slice(0, 200) })
  })

  events.onApprovalsChanged(() => {
    const state = useApp.getState()
    void state.loadApprovals()
    void state.loadJournal()
    void state.loadActivity()
  })

  events.onOrbVisibility((visible) => {
    useApp.setState({ overlayVisible: visible })
  })
}

const isOverlay = queryParams.get('overlay') === '1'

export const useApp = create<AppState>((set, get) => ({
  isOverlay,
  overlayVisible: isOverlay,
  boardTab: 'today',
  appInfo: null,
  settings: null,
  memories: [],
  folders: [],
  approvals: [],
  plans: {},
  journal: [],
  activity: [],
  conversations: [],
  orbMessages: [],
  orbStreamId: null,
  orbPendingId: null,
  workflow: emptyWorkflow,
  modalPlanId: null,
  busy: false,
  toast: null,
  searchQuery: '',
  searchResponse: null,
  searchLoading: false,

  setBoardTab: (boardTab) => set({ boardTab }),
  setModalPlanId: (modalPlanId) => set({ modalPlanId }),
  setToast: (toast) => set({ toast }),

  loadAppInfo: async () => {
    try {
      set({ appInfo: await api().app.info() })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },
  loadSettings: async () => {
    try {
      set({ settings: await api().settings.get() })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },
  loadMemories: async () => {
    try {
      set({ memories: await api().memory.list() })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },
  loadFolders: async () => {
    try {
      set({ folders: await api().brain.listFolders() })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },
  loadApprovals: async () => {
    try {
      const approvals = await api().actions.listApprovals()
      const plans = { ...get().plans }
      for (const plan of approvals) plans[plan.id] = plan
      set((state) => ({
        approvals,
        plans,
        modalPlanId:
          state.modalPlanId && plans[state.modalPlanId]?.status === 'pending'
            ? state.modalPlanId
            : null
      }))
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },
  loadJournal: async () => {
    try {
      set({ journal: await api().actions.journal() })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },
  loadActivity: async () => {
    try {
      set({ activity: await api().activity.list(200) })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },
  loadConversations: async () => {
    try {
      set({ conversations: await api().conversations.list() })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },

  upsertPlan: (plan) => {
    const state = get()
    set({ plans: { ...state.plans, [plan.id]: plan } })
  },

  sendOrb: async (text) => {
    const query = text.trim()
    if (!query || get().busy) return
    const userMessage: OrbMessage = { id: newId(), role: 'user', content: query }
    set((state) => ({
      orbMessages: [...state.orbMessages, userMessage],
      workflow: { ...emptyWorkflow }
    }))

    if (isOrganizerRequest(query)) {
      await get().runSearch(query)
      return
    }

    const history: ChatMessage[] = [...get().orbMessages]
      .filter((message) => !message.error && message.content.trim().length > 0)
      .slice(-20)
      .map((message) => ({ role: message.role, content: message.content }))

    const assistantId = newId()
    set((state) => ({
      orbMessages: [
        ...state.orbMessages,
        { id: assistantId, role: 'assistant', content: '', pending: true }
      ],
      orbPendingId: assistantId
    }))
    try {
      const { streamId } = await api().provider.chat(history)
      set({ orbStreamId: streamId })
    } catch (error) {
      set((state) => ({
        orbMessages: state.orbMessages.map((message) =>
          message.id === assistantId
            ? { ...message, pending: false, error: true, content: `[Error] ${errorText(error)}` }
            : message
        ),
        orbPendingId: null,
        orbStreamId: null
      }))
    }
  },

  runSearch: async (query) => {
    const state = get()
    set({
      workflow: { status: 'searching', query, keywords: [], results: [], summaries: [] },
      searchQuery: query
    })
    const assistantId = newId()
    set((current) => ({
      orbMessages: [
        ...current.orbMessages,
        {
          id: assistantId,
          role: 'assistant',
          content: 'Searching your indexed folders and preparing a dry-run plan…'
        }
      ]
    }))
    try {
      const response = await api().brain.search(query, 10)
      set({
        searchResponse: response,
        workflow: {
          status: response.results.length > 0 ? 'summarizing' : 'error',
          query,
          dateLabel: response.parsed.dateLabel,
          keywords: response.parsed.keywords,
          results: response.results,
          summaries: [],
          message:
            response.results.length > 0
              ? undefined
              : 'No indexed documents matched. Add a folder in Board → Second Brain, then try again.'
        }
      })
      if (response.results.length === 0) {
        set((current) => ({
          orbMessages: current.orbMessages.map((message) =>
            message.id === assistantId
              ? {
                  ...message,
                  error: true,
                  content:
                    'No indexed documents matched. Add a folder in Board → Second Brain, then try again.'
                }
              : message
          )
        }))
        return
      }

      const folderId = response.results[0].document.folderId
      const chosen = response.results
        .filter((result) => result.document.folderId === folderId)
        .slice(0, 5)
      set((current) => ({
        workflow: {
          ...current.workflow,
          results: chosen,
          summaries: chosen.map((result) => ({
            documentId: result.document.id,
            name: result.document.name,
            path: result.document.path,
            content: '',
            status: 'pending'
          }))
        }
      }))

      const summarizeJobs = chosen.map(async (result) => {
        try {
          await api().provider.summarize(result.document.id)
        } catch (error) {
          set((current) => ({
            workflow: {
              ...current.workflow,
              summaries: current.workflow.summaries.map((entry) =>
                entry.documentId === result.document.id
                  ? { ...entry, status: 'error', error: errorText(error) }
                  : entry
              )
            }
          }))
        }
      })

      let plan: OrganizerPlan | null = null
      let planError: string | null = null
      try {
        plan = await api().actions.proposeOrganize({
          goal: query,
          documentIds: chosen.map((result) => result.document.id),
          folderId,
          operation: 'move'
        })
        get().upsertPlan(plan)
        set({ modalPlanId: plan.id, boardTab: 'approvals' })
        void get().loadApprovals()
        void get().loadJournal()
      } catch (error) {
        planError = errorText(error)
      }

      await Promise.allSettled(summarizeJobs)

      set((current) => ({
        workflow: {
          ...current.workflow,
          status: plan ? 'proposed' : 'error',
          planId: plan?.id,
          message: plan
            ? undefined
            : planError ?? 'Could not build a dry-run plan for these documents.'
        }
      }))
      set((current) => ({
        orbMessages: current.orbMessages.map((message) =>
          message.id === assistantId
            ? {
                ...message,
                content: plan
                  ? `Found ${chosen.length} document(s)${
                      response.parsed.dateLabel ? ` from ${response.parsed.dateLabel}` : ''
                    }. Summaries and a dry-run plan are below. Review the plan and approve it to ${
                      plan.operation === 'move' ? 'move' : 'copy'
                    } the files into “${plan.subfolder}”. Nothing has changed yet.`
                  : planError ?? 'Could not build a dry-run plan for these documents.'
              }
            : message
        )
      }))
      void state
    } catch (error) {
      const message = errorText(error)
      set({
        workflow: { status: 'error', query, keywords: [], results: [], summaries: [], message }
      })
      set((current) => ({
        orbMessages: current.orbMessages.map((item) =>
          item.id === assistantId ? { ...item, error: true, content: message } : item
        )
      }))
    }
  },

  approvePlan: async (planId) => {
    set({ busy: true })
    try {
      const plan = await api().actions.approve(planId)
      get().upsertPlan(plan)
      set({
        modalPlanId: null,
        toast:
          plan.status === 'executed'
            ? `Done: ${plan.items.length} file(s) ${plan.operation === 'move' ? 'moved' : 'copied'} into “${plan.subfolder}”. You can undo this in Board → Approvals & Activity.`
            : `Plan finished with issues: ${plan.lastError ?? plan.status}`
      })
      await Promise.all([get().loadApprovals(), get().loadJournal(), get().loadActivity()])
    } catch (error) {
      set({ toast: errorText(error) })
    } finally {
      set({ busy: false })
    }
  },

  rejectPlan: async (planId) => {
    set({ busy: true })
    try {
      const plan = await api().actions.reject(planId)
      get().upsertPlan(plan)
      set({ modalPlanId: null, toast: 'Plan rejected. No files were changed.' })
      await Promise.all([get().loadApprovals(), get().loadJournal(), get().loadActivity()])
    } catch (error) {
      set({ toast: errorText(error) })
    } finally {
      set({ busy: false })
    }
  },

  undoPlan: async (planId) => {
    set({ busy: true })
    try {
      const plan = await api().actions.undo(planId)
      get().upsertPlan(plan)
      set({
        toast:
          plan.status === 'undone'
            ? 'Undo complete. Files are back in their original places.'
            : plan.lastError ?? 'Undo was incomplete.'
      })
      await Promise.all([get().loadApprovals(), get().loadJournal(), get().loadActivity()])
    } catch (error) {
      set({ toast: errorText(error) })
    } finally {
      set({ busy: false })
    }
  },

  removeConversation: async (id) => {
    try {
      await api().conversations.remove(id)
      await get().loadConversations()
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },

  clearConversations: async () => {
    if (!window.confirm('Delete all saved conversations? This cannot be undone.')) return
    try {
      const count = await api().conversations.clearAll()
      await get().loadConversations()
      set({ toast: `Cleared ${count} conversation(s).` })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },

  addMemory: async (type, content, tags, pinned) => {
    try {
      await api().memory.create({
        type,
        content,
        tags: tags.map((tag) => tag.trim()).filter(Boolean),
        pinned
      })
      await get().loadMemories()
      set({ toast: 'Memory saved.' })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },

  updateMemory: async (id, content, tags) => {
    try {
      await api().memory.update({
        id,
        content,
        tags: tags.map((tag) => tag.trim()).filter(Boolean)
      })
      await get().loadMemories()
      set({ toast: 'Memory updated.' })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },

  pinMemory: async (id, pinned) => {
    try {
      await api().memory.pin(id, pinned)
      await get().loadMemories()
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },

  forgetMemory: async (id) => {
    if (!window.confirm('Forget this memory record? This cannot be undone.')) return
    try {
      await api().memory.forget(id)
      await get().loadMemories()
      set({ toast: 'Memory forgotten.' })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },

  clearAllMemories: async () => {
    if (!window.confirm('Delete ALL memory records? This cannot be undone.')) return
    try {
      const count = await api().memory.clearAll()
      await get().loadMemories()
      set({ toast: `Cleared ${count} memory record(s).` })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },

  toggleMemoryPaused: async () => {
    try {
      const paused = !(get().settings?.memoryPaused ?? false)
      await api().memory.setPaused(paused)
      await get().loadSettings()
      set({
        toast: paused
          ? 'Memory paused. Memories are not sent to the AI while paused.'
          : 'Memory active. Pinned and recent memories can be used as AI context.'
      })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },

  exportMemories: async () => {
    try {
      const data = await api().memory.export()
      const blob = new Blob([data], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `samyak-memory-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      set({ toast: 'Memory export downloaded.' })
    } catch (error) {
      set({ toast: errorText(error) })
    }
  },

  saveOrganizerPreference: async () => {
    const plan = get().workflow.planId ? get().plans[get().workflow.planId as string] : null
    if (!plan) return
    await get().addMemory(
      'preference',
      `When I ask to organize PDFs, put them in a "${plan.subfolder}" subfolder and ask for approval first.`,
      ['files', 'organizer'],
      true
    )
  }
}))

export async function initApp(): Promise<void> {
  wireEvents()
  const state = useApp.getState()
  const jobs: Array<Promise<void>> = [
    state.loadAppInfo(),
    state.loadSettings(),
    state.loadMemories(),
    state.loadFolders(),
    state.loadApprovals(),
    state.loadJournal(),
    state.loadActivity()
  ]
  if (!isOverlay) jobs.push(state.loadConversations())
  await Promise.all(jobs)
}
