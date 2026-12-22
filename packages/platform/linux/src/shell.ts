import { spawn } from 'node:child_process'
import { accessSync, constants as fsConstants } from 'node:fs'
import { delimiter, join } from 'node:path'

/** Checks PATH for an executable without using a shell. */
export function hasExecutable(name: string): boolean {
  if (name.includes('/') || name.includes('\\') || name.includes('..')) return false
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  for (const dir of dirs) {
    try {
      accessSync(join(dir, name), fsConstants.X_OK)
      return true
    } catch {
      // Try the next PATH entry.
    }
  }
  return false
}

/**
 * Opens a validated path with xdg-open. The caller must check the allowlist first.
 * No shell is involved and the child process is detached from the app.
 */
export function openPathWithXdg(target: string): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    if (!hasExecutable('xdg-open')) {
      reject(new Error('xdg-open is not installed. Install xdg-utils.'))
      return
    }
    let settled = false
    const child = spawn('xdg-open', [target], { detached: true, stdio: 'ignore' })
    child.once('error', (error) => {
      if (!settled) {
        settled = true
        reject(error)
      }
    })
    child.once('spawn', () => {
      if (!settled) {
        settled = true
        child.unref()
        resolvePromise()
      }
    })
  })
}

export const PROCESS_ALLOWLIST = ['xdg-open', 'notify-send', 'gio'] as const
export const ORB_SHORTCUT = 'CommandOrControl+K'
