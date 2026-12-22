import { app, safeStorage, shell } from 'electron'
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  DESKTOP_PRODUCT_NAME,
  PRODUCT_NAME,
  type EncryptedSecretStore,
  type OpenPathResult,
  type StoragePaths
} from '@samyak/core'
import {
  ORB_SHORTCUT as LINUX_ORB_SHORTCUT,
  getSamyakPaths,
  openPathWithXdg,
  SecretServiceStore
} from '@samyak/platform-linux'
import {
  WINDOWS_APP_USER_MODEL_ID,
  WINDOWS_ORB_SHORTCUT,
  createWindowsSecretStore,
  getWindowsPaths,
  openPathWithShell,
  resolveWindowsUserDataDir
} from '@samyak/platform-windows'

export const isWindows = process.platform === 'win32'

export function productName(): string {
  return isWindows ? DESKTOP_PRODUCT_NAME : PRODUCT_NAME
}

export function orbShortcut(): string {
  return isWindows ? WINDOWS_ORB_SHORTCUT : LINUX_ORB_SHORTCUT
}

/**
 * Selects the platform app-data layout before Electron is ready.
 * Windows: %APPDATA%\SAMYAK (or SAMYAK_USER_DATA_DIR for portable/tests).
 * Linux: Electron cache under the XDG cache directory (XDG paths used for all stores).
 */
export function configureElectronPaths(): void {
  try {
    if (isWindows) {
      const userData = resolveWindowsUserDataDir(app.getPath('appData'))
      mkdirSync(userData, { recursive: true })
      app.setPath('userData', userData)
      app.setPath('sessionData', userData)
      app.setAppUserModelId(WINDOWS_APP_USER_MODEL_ID)
    } else {
      const electronCache = join(getSamyakPaths().cacheDir, 'electron')
      mkdirSync(electronCache, { recursive: true })
      app.setPath('userData', electronCache)
      app.setPath('sessionData', electronCache)
    }
  } catch {
    // If this fails, Electron keeps its default userData path.
  }
}

export function resolveStoragePaths(): StoragePaths {
  if (isWindows) return getWindowsPaths(app.getPath('userData'))
  return getSamyakPaths()
}

function detectLinuxKeyBackend(): string {
  if (process.platform === 'linux') {
    try {
      return safeStorage.getSelectedStorageBackend()
    } catch {
      return 'unknown'
    }
  }
  if (process.platform === 'darwin') return 'macos_keychain'
  return 'unknown'
}

export function createSecretStore(filePath: string): EncryptedSecretStore {
  if (isWindows) {
    return createWindowsSecretStore(filePath, safeStorage, () => 'dpapi')
  }
  return new SecretServiceStore(filePath, safeStorage, detectLinuxKeyBackend)
}

export async function openTargetPath(target: string): Promise<OpenPathResult> {
  if (isWindows) {
    // Validated Electron API only: no shell string, no PowerShell, no cmd.
    return openPathWithShell(shell, target)
  }
  try {
    await openPathWithXdg(target)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export function ensureStorageDirs(paths: StoragePaths): void {
  for (const dir of [paths.baseDir, paths.configDir, paths.dataDir, paths.stateDir, paths.cacheDir, paths.logsDir]) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
  }
}

/** Simple local file log under userData\logs (or the Linux state logs dir). No secrets are logged. */
export function createFileLogger(logsDir: string): (message: string) => void {
  try {
    mkdirSync(logsDir, { recursive: true, mode: 0o700 })
  } catch {
    // Logging is best-effort.
  }
  const logFile = join(logsDir, 'main.log')
  return (message: string) => {
    const safe = message
      .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[redacted]')
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
      .slice(0, 1000)
    try {
      appendFileSync(logFile, `[${new Date().toISOString()}] ${safe}\n`, 'utf8')
    } catch {
      // Logging must never break the app.
    }
  }
}
