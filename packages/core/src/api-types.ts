/**
 * Shared API types and IPC channel names for SAMYAK OS.
 * This file must stay free of Node.js imports: the renderer imports it as types only.
 */

export const MEMORY_TYPES = ['fact', 'preference', 'project', 'person', 'event'] as const
export type MemoryType = (typeof MEMORY_TYPES)[number]

export interface MemoryRecord {
  id: string
  type: MemoryType
  content: string
  tags: string[]
  pinned: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateMemoryInput {
  type: MemoryType
  content: string
  tags?: string[]
  pinned?: boolean
}

export interface UpdateMemoryInput {
  type?: MemoryType
  content?: string
  tags?: string[]
  pinned?: boolean
}

export interface IndexedFolder {
  id: string
  path: string
  addedAt: string
  documentCount: number
  lastIndexedAt?: string
}

export interface IndexedDocument {
  id: string
  folderId: string
  path: string
  name: string
  ext: string
  size: number
  mtimeMs: number
  indexedAt: string
  text: string
  excerpt: string
}

export interface SearchResult {
  document: IndexedDocument
  score: number
  matchedTerms: string[]
  snippet: string
}

export interface ParsedQueryView {
  extensions: string[]
  dateFrom?: string
  dateTo?: string
  dateLabel?: string
  keywords: string[]
}

export interface SearchResponse {
  query: string
  parsed: ParsedQueryView
  results: SearchResult[]
  totalIndexed: number
}

export type OrganizerOperation = 'move' | 'copy'

export interface OrganizerItem {
  id: string
  from: string
  to: string
  operation: OrganizerOperation
  reason: string
}

export type PlanStatus =
  | 'pending'
  | 'rejected'
  | 'executed'
  | 'partially-failed'
  | 'failed'
  | 'undone'

export interface OrganizerPlan {
  id: string
  createdAt: string
  goal: string
  folderId: string
  folderRoot: string
  operation: OrganizerOperation
  subfolder: string
  items: OrganizerItem[]
  status: PlanStatus
  approvedAt?: string
  executedAt?: string
  undoneAt?: string
  lastError?: string
}

export interface ProposeOrganizeInput {
  goal: string
  documentIds: string[]
  folderId: string
  operation: OrganizerOperation
  subfolder?: string
}

export interface JournalEntry {
  id: string
  planId: string
  at: string
  operation: OrganizerOperation
  from: string
  to: string
  status: 'done' | 'failed'
  error?: string
  sha256?: string
  undoneAt?: string
  undoError?: string
}

export interface ActivityEntry {
  id: string
  at: string
  kind: string
  message: string
  detail?: string
}

export interface ProviderSettings {
  baseURL: string
  model: string
  fallbackBaseURL?: string
  fallbackModel?: string
}

export interface SettingsPatch {
  provider?: Partial<ProviderSettings>
  launchAtLogin?: boolean
}

export interface PublicSettings {
  provider: ProviderSettings
  apiKeySet: boolean
  keyStorage: string
  memoryPaused: boolean
  launchAtLogin: boolean
  version: string
}

export interface AppInfo {
  product: string
  version: string
  platform: string
  osRelease: string
  paths: {
    config: string
    data: string
    cache: string
    state: string
    logs: string
  }
}

/** Storage layout shared by the Linux and Windows platform adapters. */
export interface StoragePaths {
  baseDir: string
  configDir: string
  dataDir: string
  cacheDir: string
  stateDir: string
  logsDir: string
}

export type OrbState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'acting'
  | 'error'
  | 'sleeping'

export interface Conversation {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messages: ChatMessage[]
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface SummarizeResponse {
  streamId: string
  documentId: string
  path: string
  name: string
}

export interface ProviderChunkEvent {
  streamId: string
  delta: string
  documentId?: string
}

export interface ProviderDoneEvent {
  streamId: string
  content: string
  model: string
  providerIndex: number
  fallbackUsed: boolean
  documentId?: string
}

export interface ProviderErrorEvent {
  streamId: string
  message: string
  documentId?: string
}

export interface OpenPathResult {
  ok: boolean
  error?: string
}

export type Unsubscribe = () => void

export interface SamyakApi {
  app: {
    info(): Promise<AppInfo>
  }
  settings: {
    get(): Promise<PublicSettings>
    update(patch: SettingsPatch): Promise<PublicSettings>
    setApiKey(apiKey: string): Promise<PublicSettings>
    clearApiKey(): Promise<PublicSettings>
  }
  provider: {
    chat(messages: ChatMessage[]): Promise<{ streamId: string }>
    summarize(documentId: string): Promise<SummarizeResponse>
  }
  memory: {
    list(query?: string): Promise<MemoryRecord[]>
    create(input: CreateMemoryInput): Promise<MemoryRecord>
    update(input: UpdateMemoryInput & { id: string }): Promise<MemoryRecord>
    remove(id: string): Promise<boolean>
    pin(id: string, pinned: boolean): Promise<MemoryRecord>
    forget(id: string): Promise<boolean>
    clearAll(): Promise<number>
    export(): Promise<string>
    setPaused(paused: boolean): Promise<boolean>
  }
  brain: {
    listFolders(): Promise<IndexedFolder[]>
    addFolder(): Promise<{ folder?: IndexedFolder; cancelled?: boolean }>
    removeFolder(id: string): Promise<IndexedFolder[]>
    reindex(folderId?: string): Promise<IndexedFolder[]>
    search(query: string, limit?: number): Promise<SearchResponse>
  }
  actions: {
    proposeOrganize(input: ProposeOrganizeInput): Promise<OrganizerPlan>
    listApprovals(): Promise<OrganizerPlan[]>
    approve(planId: string): Promise<OrganizerPlan>
    reject(planId: string): Promise<OrganizerPlan>
    undo(planId: string): Promise<OrganizerPlan>
    journal(): Promise<JournalEntry[]>
  }
  activity: {
    list(limit?: number): Promise<ActivityEntry[]>
  }
  conversations: {
    list(): Promise<Conversation[]>
    remove(id: string): Promise<boolean>
    clearAll(): Promise<number>
  }
  orb: {
    show(): Promise<void>
    hide(): Promise<void>
  }
  system: {
    openPath(path: string): Promise<OpenPathResult>
  }
  events: {
    onProviderChunk(cb: (event: ProviderChunkEvent) => void): Unsubscribe
    onProviderDone(cb: (event: ProviderDoneEvent) => void): Unsubscribe
    onProviderError(cb: (event: ProviderErrorEvent) => void): Unsubscribe
    onActivity(cb: (entry: ActivityEntry) => void): Unsubscribe
    onApprovalsChanged(cb: () => void): Unsubscribe
    onOrbVisibility(cb: (visible: boolean) => void): Unsubscribe
  }
}

/** Allowlisted IPC invoke channels. Nothing outside this list is registered. */
export const IPC = {
  appInfo: 'samyak:app-info',
  settingsGet: 'samyak:settings-get',
  settingsUpdate: 'samyak:settings-update',
  providerSetApiKey: 'samyak:provider-set-api-key',
  providerClearApiKey: 'samyak:provider-clear-api-key',
  providerChat: 'samyak:provider-chat',
  providerSummarize: 'samyak:provider-summarize',
  memoryList: 'samyak:memory-list',
  memoryCreate: 'samyak:memory-create',
  memoryUpdate: 'samyak:memory-update',
  memoryRemove: 'samyak:memory-remove',
  memoryPin: 'samyak:memory-pin',
  memoryForget: 'samyak:memory-forget',
  memoryClearAll: 'samyak:memory-clear-all',
  memoryExport: 'samyak:memory-export',
  memorySetPaused: 'samyak:memory-set-paused',
  brainListFolders: 'samyak:brain-list-folders',
  brainAddFolder: 'samyak:brain-add-folder',
  brainRemoveFolder: 'samyak:brain-remove-folder',
  brainReindex: 'samyak:brain-reindex',
  brainSearch: 'samyak:brain-search',
  actionsProposeOrganize: 'samyak:actions-propose-organize',
  actionsListApprovals: 'samyak:actions-list-approvals',
  actionsApprove: 'samyak:actions-approve',
  actionsReject: 'samyak:actions-reject',
  actionsUndo: 'samyak:actions-undo',
  actionsJournal: 'samyak:actions-journal',
  activityList: 'samyak:activity-list',
  conversationsList: 'samyak:conversations-list',
  conversationsDelete: 'samyak:conversations-delete',
  conversationsClear: 'samyak:conversations-clear',
  orbShow: 'samyak:orb-show',
  orbHide: 'samyak:orb-hide',
  systemOpenPath: 'samyak:system-open-path'
} as const

export type InvokeChannel = (typeof IPC)[keyof typeof IPC]

export const EVENT_CHANNELS = {
  providerChunk: 'samyak:event-provider-chunk',
  providerDone: 'samyak:event-provider-done',
  providerError: 'samyak:event-provider-error',
  activity: 'samyak:event-activity',
  approvalsChanged: 'samyak:event-approvals-changed',
  orbVisibility: 'samyak:event-orb-visibility'
} as const

export type EventChannel = (typeof EVENT_CHANNELS)[keyof typeof EVENT_CHANNELS]

export const PRODUCT_NAME = 'SAMYAK OS by CLECKO'
export const DESKTOP_PRODUCT_NAME = 'SAMYAK Desktop by CLECKO'
export const PRODUCT_VERSION = '0.1.0'
export const DEFAULT_PROVIDER_BASE_URL = 'https://api.openai.com/v1'
export const DEFAULT_PROVIDER_MODEL = 'gpt-4o-mini'
