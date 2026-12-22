import {
  BrowserWindow,
  Notification,
  app,
  dialog,
  ipcMain,
  type IpcMainInvokeEvent,
  type OpenDialogOptions
} from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import {
  EVENT_CHANNELS,
  IPC,
  PRODUCT_VERSION,
  isAllowedInvokeChannel,
  validateInvokePayload,
  type ActivityEntry,
  type AppInfo,
  type ChatMessage,
  type InvokeChannel,
  type ProviderChunkEvent,
  type ProviderDoneEvent,
  type ProviderErrorEvent,
  type PublicSettings
} from '@samyak/core'
import { WINDOWS_AUTOSTART_ARG } from '@samyak/platform-windows'
import type { Services } from './services'
import { openTargetPath, productName } from './platform-runtime'

type Handler = (payload: any, event: IpcMainInvokeEvent) => Promise<unknown> | unknown

export interface OrbControls {
  show(): void
  hide(): void
}

function sanitizeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .slice(0, 500)
}

function readOsRelease(): string {
  try {
    const raw = readFileSync('/etc/os-release', 'utf8')
    const match = /^PRETTY_NAME="?([^"\n]+)"?/m.exec(raw)
    return match ? match[1] : 'Linux'
  } catch {
    if (process.platform === 'win32') {
      const release = process.getSystemVersion?.() ?? ''
      return release ? `Windows ${release}` : 'Windows'
    }
    return `${process.platform} (development host)`
  }
}

function applyAutostart(enabled: boolean): void {
  // Opt-in only. Autostart is never enabled without an explicit user action.
  if (process.platform === 'win32') {
    app.setLoginItemSettings({ openAtLogin: enabled, args: [WINDOWS_AUTOSTART_ARG] })
  } else if (process.platform === 'darwin') {
    app.setLoginItemSettings({ openAtLogin: enabled })
  }
  // Linux autostart is managed by the samyak-session package (systemd user unit / XDG autostart).
}

export function registerIpc(
  services: Services,
  getWindow: () => BrowserWindow | null,
  rendererDir: string,
  orb: OrbControls
): void {
  const eventOrigin = (() => {
    const devUrl = process.env.ELECTRON_RENDERER_URL
    if (!devUrl) return null
    try {
      return new URL(devUrl).origin
    } catch {
      return null
    }
  })()

  const isTrustedSender = (event: IpcMainInvokeEvent): boolean => {
    const frame = event.senderFrame
    if (!frame) return false
    const url = frame.url
    try {
      const parsed = new URL(url)
      if (eventOrigin && parsed.origin === eventOrigin) return true
      if (parsed.protocol !== 'file:') return false
      const framePath = fileURLToPath(url)
      return framePath.startsWith(rendererDir + (process.platform === 'win32' ? '\\' : '/'))
    } catch {
      return false
    }
  }

  const send = (channel: string, payload: unknown): void => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
  }

  const notify = (title: string, body: string): void => {
    try {
      if (Notification.isSupported()) {
        new Notification({ title, body, silent: false }).show()
      }
    } catch {
      // Notifications are best-effort and never block an action.
    }
  }

  const publicSettings = (): PublicSettings => ({
    provider: services.settings.get(),
    apiKeySet: services.secrets.hasApiKey(),
    keyStorage: services.secrets.backend(),
    memoryPaused: services.memory.isPaused(),
    launchAtLogin: services.settings.getLaunchAtLogin(),
    version: PRODUCT_VERSION
  })

  const startStream = (
    messages: ChatMessage[],
    meta: { documentId?: string; conversationId?: string } = {}
  ): string => {
    const streamId = randomUUID()
    const documentId = meta.documentId
    const conversationId = meta.conversationId
    void (async () => {
      try {
        const result = await services.provider.streamChat(messages, (streamEvent) => {
          if (streamEvent.type === 'delta') {
            const payload: ProviderChunkEvent = {
              streamId,
              delta: streamEvent.text,
              ...(documentId ? { documentId } : {})
            }
            send(EVENT_CHANNELS.providerChunk, payload)
          }
        })
        if (conversationId) {
          services.conversations.append(conversationId, {
            role: 'assistant',
            content: result.content
          })
        }
        const done: ProviderDoneEvent = {
          streamId,
          content: result.content,
          model: result.model,
          providerIndex: result.providerIndex,
          fallbackUsed: result.fallbackUsed,
          ...(documentId ? { documentId } : {})
        }
        send(EVENT_CHANNELS.providerDone, done)
      } catch (error) {
        const failure: ProviderErrorEvent = {
          streamId,
          message: sanitizeError(error),
          ...(documentId ? { documentId } : {})
        }
        send(EVENT_CHANNELS.providerError, failure)
      }
    })()
    return streamId
  }

  const handle = (channel: InvokeChannel, handler: Handler): void => {
    ipcMain.handle(channel, async (event, rawPayload) => {
      if (!isTrustedSender(event)) {
        throw new Error('Untrusted IPC sender.')
      }
      if (!isAllowedInvokeChannel(channel)) {
        throw new Error('IPC channel is not allowlisted.')
      }
      const payload = validateInvokePayload(channel, rawPayload)
      try {
        return await handler(payload, event)
      } catch (error) {
        throw new Error(sanitizeError(error))
      }
    })
  }

  services.activity.onChange((entry: ActivityEntry) => {
    send(EVENT_CHANNELS.activity, entry)
  })

  handle(IPC.appInfo, (): AppInfo => ({
    product: productName(),
    version: PRODUCT_VERSION,
    platform: process.platform,
    osRelease: readOsRelease(),
    paths: {
      config: services.paths.configDir,
      data: services.paths.dataDir,
      cache: services.paths.cacheDir,
      state: services.paths.stateDir,
      logs: services.paths.logsDir
    }
  }))

  handle(IPC.settingsGet, () => publicSettings())
  handle(IPC.settingsUpdate, (payload) => {
    services.settings.update({
      ...(payload.provider ? { provider: payload.provider } : {}),
      ...(typeof payload.launchAtLogin === 'boolean' ? { launchAtLogin: payload.launchAtLogin } : {})
    })
    if (typeof payload.launchAtLogin === 'boolean') {
      applyAutostart(payload.launchAtLogin)
      services.activity.add(
        'settings.autostart',
        payload.launchAtLogin ? 'Launch at login enabled by user' : 'Launch at login disabled by user'
      )
    } else {
      services.activity.add('settings.updated', 'AI provider settings updated')
    }
    return publicSettings()
  })
  handle(IPC.providerSetApiKey, (payload) => {
    services.secrets.setApiKey(payload.apiKey)
    services.activity.add('security.key-set', 'API key stored in the OS credential store')
    return publicSettings()
  })
  handle(IPC.providerClearApiKey, () => {
    services.secrets.clearApiKey()
    services.activity.add('security.key-cleared', 'API key removed from the OS credential store')
    return publicSettings()
  })

  handle(IPC.providerChat, (payload): { streamId: string } => {
    const memoryContext = services.memory.contextMemories(20)
    const systemLines = [
      `You are SAMYAK, the local assistant inside ${productName()}.`,
      'Be concise and accurate. You cannot change files directly; file changes need a dry-run plan and user approval in the Board.',
      'Never claim to have moved, copied, deleted, or read files unless the app gave you the content.'
    ]
    if (memoryContext.length > 0) {
      systemLines.push(
        'User-approved memories (may be incomplete):\n' +
          memoryContext.map((record) => `- [${record.type}] ${record.content}`).join('\n')
      )
    }
    const userMessages = (payload.messages as ChatMessage[]).filter((message) => message.role === 'user')
    const lastUser = userMessages[userMessages.length - 1]
    const conversation = services.conversations.start(lastUser?.content ?? 'Conversation')
    const messages: ChatMessage[] = [
      { role: 'system', content: systemLines.join('\n\n') },
      ...(payload.messages as ChatMessage[])
    ]
    const streamId = startStream(messages, { conversationId: conversation.id })
    return { streamId }
  })

  handle(IPC.providerSummarize, (payload) => {
    const document = services.brain.getDocument(payload.documentId)
    if (!document) throw new Error('Document is not in the Second Brain index.')
    const messages = services.brain.summarizeMessages(document)
    const streamId = startStream(messages, { documentId: document.id })
    return {
      streamId,
      documentId: document.id,
      path: document.path,
      name: document.name
    }
  })

  handle(IPC.memoryList, (payload) => services.memory.list(payload.query))
  handle(IPC.memoryCreate, (payload) => {
    const record = services.memory.create(payload)
    services.activity.add('memory.created', `Saved ${record.type} memory`)
    return record
  })
  handle(IPC.memoryUpdate, (payload) => {
    const { id, ...patch } = payload
    return services.memory.update(id, patch)
  })
  handle(IPC.memoryRemove, (payload) => {
    const removed = services.memory.remove(payload.id)
    if (removed) services.activity.add('memory.forgotten', 'Memory record removed')
    return removed
  })
  handle(IPC.memoryPin, (payload) => services.memory.pin(payload.id, payload.pinned))
  handle(IPC.memoryForget, (payload) => {
    const removed = services.memory.forget(payload.id)
    if (removed) services.activity.add('memory.forgotten', 'Memory record forgotten at user request')
    return removed
  })
  handle(IPC.memoryClearAll, () => {
    const count = services.memory.clearAll(true)
    services.activity.add('memory.cleared', `Cleared all memory (${count} records)`)
    return count
  })
  handle(IPC.memoryExport, () => services.memory.exportData())
  handle(IPC.memorySetPaused, (payload) => {
    const paused = services.memory.setPaused(payload.paused)
    services.activity.add('memory.paused', paused ? 'Memory paused' : 'Memory resumed')
    return paused
  })

  handle(IPC.brainListFolders, () => services.brain.listFolders())
  handle(IPC.brainAddFolder, async () => {
    const win = getWindow()
    const options: OpenDialogOptions = {
      title: 'Choose a folder for Second Brain',
      buttonLabel: 'Index this folder',
      properties: ['openDirectory']
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return { cancelled: true }
    const selected = result.filePaths[0]
    const folder = services.brain.addFolder(selected)
    services.activity.add(
      'brain.folder-added',
      `Indexed folder "${basename(folder.path)}" (${folder.documentCount} documents)`
    )
    return { folder }
  })
  handle(IPC.brainRemoveFolder, (payload) => {
    const folders = services.brain.removeFolder(payload.id)
    services.activity.add('brain.folder-removed', 'Removed folder from Second Brain index')
    return folders
  })
  handle(IPC.brainReindex, (payload) => {
    const folders = services.brain.reindex(payload.folderId)
    const total = folders.reduce((sum, folder) => sum + folder.documentCount, 0)
    services.activity.add('brain.reindexed', `Re-indexed ${folders.length} folder(s), ${total} documents`)
    return folders
  })
  handle(IPC.brainSearch, (payload) => services.brain.search(payload.query, payload.limit ?? 25))

  handle(IPC.actionsProposeOrganize, (payload) => {
    const plan = services.gateway.proposeOrganize(payload)
    send(EVENT_CHANNELS.approvalsChanged, null)
    notify(productName(), 'A file organization plan is waiting for your approval.')
    return plan
  })
  handle(IPC.actionsListApprovals, () => services.gateway.listApprovals())
  handle(IPC.actionsApprove, (payload) => {
    const plan = services.gateway.approve(payload.planId)
    send(EVENT_CHANNELS.approvalsChanged, null)
    notify(
      productName(),
      plan.status === 'executed'
        ? `Plan complete: ${plan.items.length} file(s) ${plan.operation === 'move' ? 'moved' : 'copied'}.`
        : 'Plan finished with issues. Open the Board for details.'
    )
    return plan
  })
  handle(IPC.actionsReject, (payload) => {
    const plan = services.gateway.reject(payload.planId)
    send(EVENT_CHANNELS.approvalsChanged, null)
    return plan
  })
  handle(IPC.actionsUndo, (payload) => {
    const plan = services.gateway.undo(payload.planId)
    send(EVENT_CHANNELS.approvalsChanged, null)
    notify(
      productName(),
      plan.status === 'undone'
        ? 'Plan undone. Files are back in place.'
        : 'Undo incomplete. Open the Board for details.'
    )
    return plan
  })
  handle(IPC.actionsJournal, () => services.gateway.journal())
  handle(IPC.activityList, (payload) => services.activity.list(payload.limit ?? 200))

  handle(IPC.conversationsList, () => services.conversations.list())
  handle(IPC.conversationsDelete, (payload) => services.conversations.remove(payload.id))
  handle(IPC.conversationsClear, () => {
    const count = services.conversations.clearAll(true)
    services.activity.add('conversations.cleared', `Cleared ${count} conversation(s)`)
    return count
  })

  handle(IPC.orbShow, () => {
    orb.show()
  })
  handle(IPC.orbHide, () => {
    orb.hide()
  })

  handle(IPC.systemOpenPath, async (payload): Promise<{ ok: boolean; error?: string }> => {
    const target = payload.path
    const folders = services.brain.listFolders()
    const documents = services.brain.listDocuments()
    const allowedFolder = folders.some((folder) => folder.path === target)
    const allowedDocument = documents.some((document) => document.path === target)
    const allowedStorage = [
      services.paths.baseDir,
      services.paths.configDir,
      services.paths.dataDir,
      services.paths.cacheDir,
      services.paths.stateDir,
      services.paths.logsDir
    ].includes(target)
    if (!allowedFolder && !allowedDocument && !allowedStorage) {
      return { ok: false, error: 'Path is not in the indexed and app-data allowlist.' }
    }
    if (!existsSync(target)) return { ok: false, error: 'Path no longer exists.' }
    return openTargetPath(target)
  })
}
