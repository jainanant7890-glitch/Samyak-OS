import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname } from 'node:path'

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean
  encryptString(plainText: string): Buffer
  decryptString(encrypted: Buffer): string
}

export interface SecretBackendContext {
  backend: string
  encryptionAvailable: boolean
  platform: NodeJS.Platform
}

export interface SecretBackendStatus {
  available: boolean
  reason?: string
}

export type SecretBackendPolicy = (context: SecretBackendContext) => SecretBackendStatus

interface SecretFile {
  version: 1
  backend: string
  data: string
}

/**
 * Shared encrypted secret store. Platform adapters supply the backend policy
 * (Linux Secret Service/KWallet, Windows DPAPI). Only ciphertext is written to
 * disk; there is no plaintext fallback.
 */
export class EncryptedSecretStore {
  constructor(
    private readonly filePath: string,
    protected readonly safeStorage: SafeStorageLike,
    private readonly getBackend: () => string,
    private readonly policy: SecretBackendPolicy
  ) {}

  backend(): string {
    try {
      return this.getBackend() || 'unknown'
    } catch {
      return 'unknown'
    }
  }

  private context(): SecretBackendContext {
    let encryptionAvailable = false
    try {
      encryptionAvailable = this.safeStorage.isEncryptionAvailable()
    } catch {
      encryptionAvailable = false
    }
    return {
      backend: this.backend(),
      encryptionAvailable,
      platform: process.platform
    }
  }

  status(): { available: boolean; backend: string; reason?: string } {
    const context = this.context()
    const result = this.policy(context)
    return {
      available: result.available,
      backend: context.backend,
      ...(result.reason ? { reason: result.reason } : {})
    }
  }

  isAvailable(): boolean {
    return this.status().available
  }

  private assertAvailable(): void {
    const status = this.status()
    if (!status.available) {
      throw new Error(status.reason ?? 'Secure secret storage is not available.')
    }
  }

  hasApiKey(): boolean {
    return this.getApiKey() !== null
  }

  getApiKey(): string | null {
    if (!existsSync(this.filePath)) return null
    if (!this.isAvailable()) return null
    try {
      const file = JSON.parse(readFileSync(this.filePath, 'utf8')) as SecretFile
      if (file.version !== 1 || typeof file.data !== 'string') return null
      const value = this.safeStorage.decryptString(Buffer.from(file.data, 'base64'))
      return value || null
    } catch {
      return null
    }
  }

  setApiKey(apiKey: string): void {
    const value = apiKey.trim()
    if (value.length < 8) throw new Error('The API key is too short.')
    this.assertAvailable()
    const encrypted = this.safeStorage.encryptString(value)
    const payload: SecretFile = {
      version: 1,
      backend: this.backend(),
      data: encrypted.toString('base64')
    }
    mkdirSync(dirname(this.filePath), { recursive: true })
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`
    writeFileSync(tmp, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 })
    try {
      chmodSync(tmp, 0o600)
    } catch {
      // chmod is best-effort on non-POSIX filesystems.
    }
    renameSync(tmp, this.filePath)
    try {
      chmodSync(this.filePath, 0o600)
    } catch {
      // chmod is best-effort on non-POSIX filesystems.
    }
  }

  clearApiKey(): void {
    rmSync(this.filePath, { force: true })
  }
}
