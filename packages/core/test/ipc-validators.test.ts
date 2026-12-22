import { describe, expect, it } from 'vitest'
import { IPC } from '../src/api-types'
import { INVOKE_SCHEMAS, isAllowedInvokeChannel, validateInvokePayload } from '../src/ipc'

describe('IPC allowlist and validators', () => {
  it('has exactly one schema for every allowlisted invoke channel', () => {
    const channels = Object.values(IPC).sort()
    const schemaKeys = Object.keys(INVOKE_SCHEMAS).sort()
    expect(schemaKeys).toEqual(channels)
    for (const channel of channels) {
      expect(isAllowedInvokeChannel(channel)).toBe(true)
    }
  })

  it('accepts valid payloads', () => {
    expect(validateInvokePayload(IPC.appInfo, undefined)).toEqual({})
    expect(validateInvokePayload(IPC.memoryCreate, { type: 'fact', content: 'Hello' })).toMatchObject({
      type: 'fact'
    })
    expect(validateInvokePayload(IPC.memoryUpdate, { id: 'abc', pinned: true })).toMatchObject({
      id: 'abc',
      pinned: true
    })
    expect(
      validateInvokePayload(IPC.settingsUpdate, {
        provider: { baseURL: 'http://127.0.0.1:11434/v1', model: 'llama3.1', fallbackBaseURL: '' }
      })
    ).toBeTruthy()
    expect(
      validateInvokePayload(IPC.brainSearch, { query: 'pdfs from last month', limit: 5 })
    ).toMatchObject({ query: 'pdfs from last month' })
    expect(validateInvokePayload(IPC.memoryClearAll, { confirm: true })).toEqual({ confirm: true })
    expect(
      validateInvokePayload(IPC.actionsProposeOrganize, {
        goal: 'Organize',
        documentIds: ['a'],
        folderId: 'f',
        operation: 'move'
      })
    ).toBeTruthy()
    expect(validateInvokePayload(IPC.settingsUpdate, { launchAtLogin: true })).toEqual({
      launchAtLogin: true
    })
    expect(validateInvokePayload(IPC.orbShow, {})).toEqual({})
    expect(validateInvokePayload(IPC.orbHide, undefined)).toEqual({})
    expect(validateInvokePayload(IPC.conversationsList, {})).toEqual({})
    expect(validateInvokePayload(IPC.conversationsClear, { confirm: true })).toEqual({
      confirm: true
    })
  })

  it('rejects unknown channels, extra fields, and invalid values', () => {
    expect(() => validateInvokePayload('samyak:rm-rf', {})).toThrow(/not allowlisted/i)
    expect(() => validateInvokePayload('shell:exec', { command: 'ls' })).toThrow(/not allowlisted/i)

    expect(() => validateInvokePayload(IPC.memoryClearAll, {})).toThrow()
    expect(() => validateInvokePayload(IPC.memoryClearAll, { confirm: false })).toThrow()
    expect(() => validateInvokePayload(IPC.memoryRemove, { id: 'x', extra: true })).toThrow()
    expect(() => validateInvokePayload(IPC.memoryCreate, { type: 'secret', content: 'x' })).toThrow()
    expect(() => validateInvokePayload(IPC.memoryCreate, { type: 'fact', content: '' })).toThrow()
    expect(() =>
      validateInvokePayload(IPC.settingsUpdate, { provider: { baseURL: 'file:///etc/passwd' } })
    ).toThrow()
    expect(() =>
      validateInvokePayload(IPC.actionsProposeOrganize, {
        goal: 'x',
        documentIds: ['a'],
        folderId: 'f',
        operation: 'delete'
      })
    ).toThrow()
    expect(() => validateInvokePayload(IPC.providerChat, { messages: [] })).toThrow()
    expect(() => validateInvokePayload(IPC.conversationsClear, {})).toThrow()
    expect(() => validateInvokePayload(IPC.settingsUpdate, { launchAtLogin: 'yes' })).toThrow()
    expect(() => validateInvokePayload(IPC.orbShow, { extra: 1 })).toThrow()
    expect(() =>
      validateInvokePayload(IPC.providerChat, {
        messages: [{ role: 'user', content: 'hi' }],
        extra: 1
      })
    ).toThrow()
  })
})
