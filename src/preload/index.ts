import { contextBridge, ipcRenderer } from 'electron'
import { EVENT_CHANNELS, IPC, type SamyakApi, type Unsubscribe } from '@samyak/core/api-types'

function subscribe<T>(channel: string, callback: (payload: T) => void): Unsubscribe {
  const listener = (_event: unknown, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const invoke = <T>(channel: string, payload: unknown = {}): Promise<T> =>
  ipcRenderer.invoke(channel, payload) as Promise<T>

/**
 * Typed, narrow bridge. The renderer never gets ipcRenderer, Node APIs, or filesystem access.
 * Only allowlisted channels with fixed payload shapes are reachable from this API.
 */
const api: SamyakApi = {
  app: {
    info: () => invoke(IPC.appInfo)
  },
  settings: {
    get: () => invoke(IPC.settingsGet),
    update: (patch) =>
      invoke(IPC.settingsUpdate, {
        ...(patch.provider ? { provider: patch.provider } : {}),
        ...(typeof patch.launchAtLogin === 'boolean' ? { launchAtLogin: patch.launchAtLogin } : {})
      }),
    setApiKey: (apiKey) => invoke(IPC.providerSetApiKey, { apiKey }),
    clearApiKey: () => invoke(IPC.providerClearApiKey)
  },
  provider: {
    chat: (messages) => invoke(IPC.providerChat, { messages }),
    summarize: (documentId) => invoke(IPC.providerSummarize, { documentId })
  },
  memory: {
    list: (query) => invoke(IPC.memoryList, query ? { query } : {}),
    create: (input) => invoke(IPC.memoryCreate, input),
    update: (input) => invoke(IPC.memoryUpdate, input),
    remove: (id) => invoke(IPC.memoryRemove, { id }),
    pin: (id, pinned) => invoke(IPC.memoryPin, { id, pinned }),
    forget: (id) => invoke(IPC.memoryForget, { id }),
    clearAll: () => invoke(IPC.memoryClearAll, { confirm: true }),
    export: () => invoke(IPC.memoryExport),
    setPaused: (paused) => invoke(IPC.memorySetPaused, { paused })
  },
  brain: {
    listFolders: () => invoke(IPC.brainListFolders),
    addFolder: () => invoke(IPC.brainAddFolder),
    removeFolder: (id) => invoke(IPC.brainRemoveFolder, { id }),
    reindex: (folderId) => invoke(IPC.brainReindex, folderId ? { folderId } : {}),
    search: (query, limit) =>
      invoke(IPC.brainSearch, { query, ...(limit !== undefined ? { limit } : {}) })
  },
  actions: {
    proposeOrganize: (input) => invoke(IPC.actionsProposeOrganize, input),
    listApprovals: () => invoke(IPC.actionsListApprovals),
    approve: (planId) => invoke(IPC.actionsApprove, { planId }),
    reject: (planId) => invoke(IPC.actionsReject, { planId }),
    undo: (planId) => invoke(IPC.actionsUndo, { planId }),
    journal: () => invoke(IPC.actionsJournal)
  },
  activity: {
    list: (limit) => invoke(IPC.activityList, limit !== undefined ? { limit } : {})
  },
  conversations: {
    list: () => invoke(IPC.conversationsList),
    remove: (id) => invoke(IPC.conversationsDelete, { id }),
    clearAll: () => invoke(IPC.conversationsClear, { confirm: true })
  },
  orb: {
    show: async () => {
      await invoke(IPC.orbShow)
    },
    hide: async () => {
      await invoke(IPC.orbHide)
    }
  },
  system: {
    openPath: (path) => invoke(IPC.systemOpenPath, { path })
  },
  events: {
    onProviderChunk: (cb) => subscribe(EVENT_CHANNELS.providerChunk, cb),
    onProviderDone: (cb) => subscribe(EVENT_CHANNELS.providerDone, cb),
    onProviderError: (cb) => subscribe(EVENT_CHANNELS.providerError, cb),
    onActivity: (cb) => subscribe(EVENT_CHANNELS.activity, cb),
    onApprovalsChanged: (cb) => subscribe(EVENT_CHANNELS.approvalsChanged, () => cb()),
    onOrbVisibility: (cb) =>
      subscribe(EVENT_CHANNELS.orbVisibility, (payload: { visible: boolean }) =>
        cb(payload.visible === true)
      )
  }
}

contextBridge.exposeInMainWorld('samyak', api)
