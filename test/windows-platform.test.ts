import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  AtomicJsonStore,
  ConversationStore,
  SettingsStore,
  type SafeStorageLike
} from '@samyak/core'
import {
  WINDOWS_APP_USER_MODEL_ID,
  WINDOWS_ORB_SHORTCUT,
  WINDOWS_TRAY_MENU_LABELS,
  createWindowsSecretStore,
  getWindowsPaths,
  isAllowedExternalUrl,
  openExternalValidated,
  openPathWithShell,
  resolveWindowsUserDataDir,
  trashWithShell,
  windowsSecretPolicy
} from '@samyak/platform-windows'
import {
  getSamyakPaths,
  hasExecutable,
  linuxSecretPolicy
} from '@samyak/platform-linux'
import { tempDir } from '../packages/core/test/helpers'

class FakeSafeStorage implements SafeStorageLike {
  constructor(private readonly available = true) {}
  isEncryptionAvailable(): boolean {
    return this.available
  }
  encryptString(plainText: string): Buffer {
    return Buffer.from(`dpapi:${Buffer.from(plainText, 'utf8').toString('base64')}`, 'utf8')
  }
  decryptString(encrypted: Buffer): string {
    const raw = encrypted.toString('utf8')
    if (!raw.startsWith('dpapi:')) throw new Error('bad ciphertext')
    return Buffer.from(raw.slice(6), 'base64').toString('utf8')
  }
}

describe('Windows platform adapter', () => {
  it('uses %APPDATA%\\SAMYAK layout with logs under the userData folder', () => {
    const base = tempDir('samyak-win-paths-')
    const defaultDir = resolveWindowsUserDataDir(base, {})
    expect(defaultDir).toBe(join(base, 'SAMYAK'))

    const override = resolve(join(base, 'portable-data'))
    expect(resolveWindowsUserDataDir(base, { SAMYAK_USER_DATA_DIR: override })).toBe(override)
    // A relative override is ignored.
    expect(resolveWindowsUserDataDir(base, { SAMYAK_USER_DATA_DIR: 'relative' })).toBe(defaultDir)

    const paths = getWindowsPaths(defaultDir)
    expect(paths.baseDir).toBe(defaultDir)
    expect(paths.configDir).toBe(join(defaultDir, 'config'))
    expect(paths.dataDir).toBe(join(defaultDir, 'data'))
    expect(paths.stateDir).toBe(join(defaultDir, 'state'))
    expect(paths.cacheDir).toBe(join(defaultDir, 'cache'))
    expect(paths.logsDir).toBe(join(defaultDir, 'logs'))
  })

  it('refuses insecure or unavailable secret backends and stores only ciphertext with DPAPI', () => {
    expect(windowsSecretPolicy({ backend: 'dpapi', encryptionAvailable: true, platform: 'win32' })).toEqual({
      available: true
    })
    const unavailable = windowsSecretPolicy({
      backend: 'dpapi',
      encryptionAvailable: false,
      platform: 'win32'
    })
    expect(unavailable.available).toBe(false)
    expect(unavailable.reason).toMatch(/DPAPI/i)
    expect(unavailable.reason).toMatch(/no plaintext fallback/i)
    for (const backend of ['basic_text', 'unknown', '']) {
      const result = windowsSecretPolicy({ backend, encryptionAvailable: true, platform: 'win32' })
      expect(result.available).toBe(false)
    }

    const dir = tempDir('samyak-win-secret-')
    const file = join(dir, 'secret.bin')
    const store = createWindowsSecretStore(file, new FakeSafeStorage())
    expect(store.backend()).toBe('dpapi')
    expect(store.isAvailable()).toBe(true)
    store.setApiKey('sk-windows-test-key-12345')
    expect(store.getApiKey()).toBe('sk-windows-test-key-12345')
    const raw = readFileSync(file, 'utf8')
    expect(raw).not.toContain('sk-windows-test-key-12345')
    expect(JSON.parse(raw).backend).toBe('dpapi')
    store.clearApiKey()
    expect(store.getApiKey()).toBeNull()

    const disabledFile = join(dir, 'disabled.bin')
    const disabled = createWindowsSecretStore(disabledFile, new FakeSafeStorage(false))
    expect(disabled.isAvailable()).toBe(false)
    expect(() => disabled.setApiKey('sk-should-not-save-12345')).toThrow(/DPAPI|plaintext/i)
    expect(existsSync(disabledFile)).toBe(false)
  })

  it('validates URLs and uses Electron shell adapters for open/trash', async () => {
    expect(isAllowedExternalUrl('https://example.com/docs')).toBe(true)
    expect(isAllowedExternalUrl('http://127.0.0.1:11434')).toBe(true)
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false)
    expect(isAllowedExternalUrl('file:///C:/Windows/System32/cmd.exe')).toBe(false)
    expect(isAllowedExternalUrl('ms-settings:privacy')).toBe(false)
    expect(isAllowedExternalUrl('not a url')).toBe(false)

    const externalCalls: string[] = []
    const openCalls: string[] = []
    const trashCalls: string[] = []
    const fakeShell = {
      openPath: async (target: string) => {
        openCalls.push(target)
        return target.endsWith('missing.pdf') ? 'File not found' : ''
      },
      openExternal: async (url: string) => {
        externalCalls.push(url)
      },
      trashItem: async (target: string) => {
        trashCalls.push(target)
      }
    }

    expect((await openExternalValidated(fakeShell, 'javascript:alert(1)')).ok).toBe(false)
    expect(externalCalls).toEqual([])
    expect((await openExternalValidated(fakeShell, 'https://example.com')).ok).toBe(true)
    expect(externalCalls).toEqual(['https://example.com'])

    const target = join(tempDir(), 'file.pdf')
    expect(await openPathWithShell(fakeShell, target)).toEqual({ ok: true })
    expect(openCalls).toEqual([target])
    const missing = await openPathWithShell(fakeShell, join(tempDir(), 'missing.pdf'))
    expect(missing.ok).toBe(false)
    expect(missing.error).toMatch(/not found/i)

    expect(await trashWithShell(fakeShell, target)).toEqual({ ok: true })
    expect(trashCalls).toEqual([target])
    expect((await trashWithShell({}, target)).ok).toBe(false)
  })

  it('exposes Windows shell integration constants', () => {
    expect(WINDOWS_APP_USER_MODEL_ID).toBe('com.clecko.samyak.desktop')
    expect(WINDOWS_ORB_SHORTCUT).toBe('CommandOrControl+K')
    expect([...WINDOWS_TRAY_MENU_LABELS]).toEqual(['Show Board', 'Toggle Orb', 'Quit'])
  })
})

describe('Linux adapter contract still holds', () => {
  it('keeps XDG paths and the Secret Service/KWallet policy', () => {
    const dir = tempDir('samyak-linux-paths-')
    const previous = { ...process.env }
    try {
      process.env.XDG_CONFIG_HOME = join(dir, 'config')
      process.env.XDG_DATA_HOME = join(dir, 'data')
      process.env.XDG_STATE_HOME = join(dir, 'state')
      process.env.XDG_CACHE_HOME = join(dir, 'cache')
      const paths = getSamyakPaths()
      expect(paths.configDir).toBe(join(dir, 'config', 'samyak-os'))
      expect(paths.dataDir).toBe(join(dir, 'data', 'samyak-os'))
      expect(paths.stateDir).toBe(join(dir, 'state', 'samyak-os'))
      expect(paths.logsDir).toBe(join(dir, 'state', 'samyak-os', 'logs'))
    } finally {
      process.env = previous
    }

    expect(linuxSecretPolicy({ backend: 'basic_text', encryptionAvailable: true, platform: 'linux' }).available).toBe(false)
    expect(linuxSecretPolicy({ backend: 'unknown', encryptionAvailable: true, platform: 'linux' }).available).toBe(false)
    expect(linuxSecretPolicy({ backend: 'gnome_libsecret', encryptionAvailable: true, platform: 'linux' }).available).toBe(true)
    expect(linuxSecretPolicy({ backend: 'kwallet6', encryptionAvailable: true, platform: 'linux' }).available).toBe(true)
    expect(hasExecutable('../xdg-open')).toBe(false)
  })
})

describe('Shared storage migrations and conversations', () => {
  it('migrates v1 settings to v2 and persists launchAtLogin (default off)', () => {
    const dir = tempDir('samyak-settings-')
    const file = join(dir, 'settings.json')
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        provider: { baseURL: 'http://127.0.0.1:11434/v1', model: 'llama3.1' }
      })
    )
    const store = new SettingsStore(file)
    expect(store.get()).toEqual({ baseURL: 'http://127.0.0.1:11434/v1', model: 'llama3.1' })
    expect(store.getLaunchAtLogin()).toBe(false)
    expect(JSON.parse(readFileSync(file, 'utf8')).version).toBe(2)

    store.setLaunchAtLogin(true)
    expect(store.getLaunchAtLogin()).toBe(true)
    store.update({ provider: { model: 'qwen2.5' } })
    expect(store.get().model).toBe('qwen2.5')
    expect(store.getLaunchAtLogin()).toBe(true)
    store.update({ launchAtLogin: false })
    expect(store.getLaunchAtLogin()).toBe(false)
    expect(() => store.update({ provider: { baseURL: 'file:///etc/passwd' } })).toThrow(/http/i)
  })

  it('runs versioned migrations once and writes the migrated data atomically', () => {
    const dir = tempDir('samyak-migrate-')
    const file = join(dir, 'store.json')
    writeFileSync(file, JSON.stringify({ version: 1, value: 'old' }))
    let migrations = 0
    const store = new AtomicJsonStore<{ version: number; value: string }>(
      file,
      () => ({ version: 2, value: 'default' }),
      {
        migrate: (data) => {
          const parsed = data as { version?: number; value?: string }
          if (parsed.version === 2) return data as { version: number; value: string }
          migrations += 1
          return { version: 2, value: `${parsed.value}-migrated` }
        }
      }
    )
    expect(store.read()).toEqual({ version: 2, value: 'old-migrated' })
    expect(store.read()).toEqual({ version: 2, value: 'old-migrated' })
    expect(migrations).toBe(1)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ version: 2, value: 'old-migrated' })
  })

  it('stores conversations locally and deletes them on request', () => {
    const dir = tempDir('samyak-conv-')
    const store = new ConversationStore(join(dir, 'conversations.json'))
    const first = store.start('Find my PDFs from last month about computer science')
    expect(first.title).toBe('Find my PDFs from last month about computer science')
    store.append(first.id, { role: 'assistant', content: 'Here is the summary.' })
    const second = store.start('Explain indexed folders')
    store.append(first.id, { role: 'user', content: 'Follow up' })
    expect(store.list()[0].id).toBe(first.id)
    expect(store.list()[0].messages).toHaveLength(3)
    expect(store.remove(second.id)).toBe(true)
    expect(store.remove('missing')).toBe(false)
    expect(() => store.clearAll(false)).toThrow(/confirmation/i)
    expect(store.clearAll(true)).toBe(1)
    expect(store.list()).toEqual([])
  })
})
