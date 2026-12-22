import type { OpenPathResult } from '@samyak/core/api-types'

export interface ShellLike {
  openPath(path: string): Promise<string>
  openExternal(url: string): Promise<void>
  trashItem?(path: string): Promise<void>
}

/** Only http(s) URLs may be handed to the OS browser. */
export function isAllowedExternalUrl(raw: string): boolean {
  if (typeof raw !== 'string' || raw.length > 2048) return false
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Opens a path after the caller validated it against the allowlist.
 * Uses Electron shell.openPath only (no shell string, no external command interpreter).
 */
export async function openPathWithShell(
  shell: Pick<ShellLike, 'openPath'>,
  target: string
): Promise<OpenPathResult> {
  try {
    const error = await shell.openPath(target)
    return error ? { ok: false, error } : { ok: true }
  } catch (error) {
    return { ok: false, error: message(error) }
  }
}

/** Opens only http(s) URLs with Electron shell.openExternal. */
export async function openExternalValidated(
  shell: Pick<ShellLike, 'openExternal'>,
  url: string
): Promise<OpenPathResult> {
  if (!isAllowedExternalUrl(url)) {
    return { ok: false, error: 'Only http and https URLs are allowed.' }
  }
  try {
    await shell.openExternal(url)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: message(error) }
  }
}

/**
 * Sends a file to the Recycle Bin with Electron shell.trashItem.
 * Recycle Bin dependent: restore is controlled by Windows, not by SAMYAK.
 * v0.1 file plans use journaled move/copy/undo instead of delete.
 */
export async function trashWithShell(
  shell: Pick<ShellLike, 'trashItem'>,
  target: string
): Promise<OpenPathResult> {
  if (!shell.trashItem) return { ok: false, error: 'Recycle Bin support is not available.' }
  try {
    await shell.trashItem(target)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: message(error) }
  }
}
