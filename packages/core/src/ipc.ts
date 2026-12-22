import { z } from 'zod'
import { IPC, InvokeChannel, MEMORY_TYPES } from './api-types'

const empty = z.object({}).strict()

const httpUrl = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine((value) => {
    try {
      const url = new URL(value)
      return url.protocol === 'http:' || url.protocol === 'https:'
    } catch {
      return false
    }
  }, 'URL must use http or https')

const id = z.string().min(1).max(200)
const planId = z.object({ planId: id }).strict()

const tags = z.array(z.string().trim().min(1).max(40)).max(12)
const memoryType = z.enum(MEMORY_TYPES)

const providerPatch = z
  .object({
    baseURL: httpUrl.optional(),
    model: z.string().trim().min(1).max(120).optional(),
    fallbackBaseURL: z.union([z.literal(''), httpUrl]).optional(),
    fallbackModel: z.union([z.literal(''), z.string().trim().max(120)]).optional()
  })
  .strict()

const chatMessage = z
  .object({
    role: z.enum(['system', 'user', 'assistant']),
    content: z.string().min(1).max(20000)
  })
  .strict()

/** One validator per allowlisted invoke channel. */
export const INVOKE_SCHEMAS: Record<InvokeChannel, z.ZodTypeAny> = {
  [IPC.appInfo]: empty,
  [IPC.settingsGet]: empty,
  [IPC.settingsUpdate]: z
    .object({ provider: providerPatch.optional(), launchAtLogin: z.boolean().optional() })
    .strict(),
  [IPC.providerSetApiKey]: z.object({ apiKey: z.string().trim().min(8).max(500) }).strict(),
  [IPC.providerClearApiKey]: empty,
  [IPC.providerChat]: z
    .object({ messages: z.array(chatMessage).min(1).max(50) })
    .strict(),
  [IPC.providerSummarize]: z.object({ documentId: id }).strict(),
  [IPC.memoryList]: z.object({ query: z.string().max(200).optional() }).strict(),
  [IPC.memoryCreate]: z
    .object({
      type: memoryType,
      content: z.string().trim().min(1).max(4000),
      tags: tags.optional(),
      pinned: z.boolean().optional()
    })
    .strict(),
  [IPC.memoryUpdate]: z
    .object({
      id,
      type: memoryType.optional(),
      content: z.string().trim().min(1).max(4000).optional(),
      tags: tags.optional(),
      pinned: z.boolean().optional()
    })
    .strict(),
  [IPC.memoryRemove]: z.object({ id }).strict(),
  [IPC.memoryPin]: z.object({ id, pinned: z.boolean() }).strict(),
  [IPC.memoryForget]: z.object({ id }).strict(),
  [IPC.memoryClearAll]: z.object({ confirm: z.literal(true) }).strict(),
  [IPC.memoryExport]: empty,
  [IPC.memorySetPaused]: z.object({ paused: z.boolean() }).strict(),
  [IPC.brainListFolders]: empty,
  [IPC.brainAddFolder]: empty,
  [IPC.brainRemoveFolder]: z.object({ id }).strict(),
  [IPC.brainReindex]: z.object({ folderId: id.optional() }).strict(),
  [IPC.brainSearch]: z
    .object({
      query: z.string().trim().min(1).max(1000),
      limit: z.number().int().min(1).max(50).optional()
    })
    .strict(),
  [IPC.actionsProposeOrganize]: z
    .object({
      goal: z.string().trim().min(1).max(500),
      documentIds: z.array(id).min(1).max(100),
      folderId: id,
      operation: z.enum(['move', 'copy']),
      subfolder: z.string().trim().min(1).max(60).optional()
    })
    .strict(),
  [IPC.actionsListApprovals]: empty,
  [IPC.actionsApprove]: planId,
  [IPC.actionsReject]: planId,
  [IPC.actionsUndo]: planId,
  [IPC.actionsJournal]: empty,
  [IPC.activityList]: z.object({ limit: z.number().int().min(1).max(500).optional() }).strict(),
  [IPC.conversationsList]: empty,
  [IPC.conversationsDelete]: z.object({ id }).strict(),
  [IPC.conversationsClear]: z.object({ confirm: z.literal(true) }).strict(),
  [IPC.orbShow]: empty,
  [IPC.orbHide]: empty,
  [IPC.systemOpenPath]: z.object({ path: z.string().min(1).max(4096) }).strict()
}

export function isAllowedInvokeChannel(channel: string): channel is InvokeChannel {
  return Object.prototype.hasOwnProperty.call(INVOKE_SCHEMAS, channel)
}

/**
 * Validate an IPC payload against the channel allowlist.
 * Unknown channels and unexpected fields are rejected.
 */
export function validateInvokePayload(channel: string, payload: unknown): unknown {
  if (!isAllowedInvokeChannel(channel)) {
    throw new Error(`IPC channel is not allowlisted: ${channel}`)
  }
  return INVOKE_SCHEMAS[channel].parse(payload ?? {})
}
