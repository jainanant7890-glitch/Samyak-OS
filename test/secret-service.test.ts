import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SecretServiceStore, type SafeStorageLike } from '../src/main/linux/secret-service'
import { tempDir } from '../packages/core/test/helpers'

class FakeSafeStorage implements SafeStorageLike {
  encryptString(plainText: string): Buffer {
    return Buffer.from(`enc:${Buffer.from(plainText, 'utf8').toString('base64')}`, 'utf8')
  }
  decryptString(encrypted: Buffer): string {
    const raw = encrypted.toString('utf8')
    if (!raw.startsWith('enc:')) throw new Error('bad ciphertext')
    return Buffer.from(raw.slice(4), 'base64').toString('utf8')
  }
  isEncryptionAvailable(): boolean {
    return true
  }
}

class NoEncryptionStorage extends FakeSafeStorage {
  isEncryptionAvailable(): boolean {
    return false
  }
}

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')

function setPlatform(value: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { value, configurable: true })
}

afterEach(() => {
  if (originalPlatform) Object.defineProperty(process, 'platform', originalPlatform)
})

describe('SecretServiceStore', () => {
  it('refuses the insecure basic_text backend on Linux and writes no fallback file', () => {
    setPlatform('linux')
    const dir = tempDir()
    const file = join(dir, 'secret.bin')
    const store = new SecretServiceStore(file, new FakeSafeStorage(), () => 'basic_text')
    const status = store.status()
    expect(status.available).toBe(false)
    expect(status.reason).toMatch(/Secret Service|KWallet/i)
    expect(() => store.setApiKey('sk-test-key-123456')).toThrow(/Secret Service|KWallet/i)
    expect(existsSync(file)).toBe(false)
  })

  it('uses Secret Service / KWallet backends on Linux and never stores plaintext', () => {
    setPlatform('linux')
    for (const backend of ['gnome_libsecret', 'kwallet6']) {
      const dir = tempDir()
      const file = join(dir, 'secret.bin')
      const store = new SecretServiceStore(file, new FakeSafeStorage(), () => backend)
      expect(store.isAvailable()).toBe(true)
      expect(store.hasApiKey()).toBe(false)
      store.setApiKey('  sk-live-secret-value-123  ')
      expect(store.getApiKey()).toBe('sk-live-secret-value-123')
      expect(store.hasApiKey()).toBe(true)
      const raw = readFileSync(file, 'utf8')
      expect(raw).not.toContain('sk-live-secret-value-123')
      const parsed = JSON.parse(raw)
      expect(parsed.backend).toBe(backend)
      expect(parsed.version).toBe(1)
      store.clearApiKey()
      expect(store.getApiKey()).toBeNull()
      expect(existsSync(file)).toBe(false)
    }
  })

  it('rejects unknown or unavailable backends and short keys', () => {
    setPlatform('linux')
    const dir = tempDir()
    const unknown = new SecretServiceStore(join(dir, 'a.bin'), new FakeSafeStorage(), () => 'unknown')
    expect(unknown.isAvailable()).toBe(false)

    const good = new SecretServiceStore(join(dir, 'b.bin'), new FakeSafeStorage(), () => 'gnome_libsecret')
    expect(() => good.setApiKey('short')).toThrow(/too short/i)

    const unavailable = new SecretServiceStore(
      join(dir, 'c.bin'),
      new NoEncryptionStorage(),
      () => 'gnome_libsecret'
    )
    expect(unavailable.isAvailable()).toBe(false)
  })
})
