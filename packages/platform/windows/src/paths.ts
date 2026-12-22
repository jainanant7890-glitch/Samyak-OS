import { isAbsolute, join, resolve } from 'node:path'
import type { StoragePaths } from '@samyak/core/api-types'

/**
 * Windows app data root: %APPDATA%\SAMYAK.
 * SAMYAK_USER_DATA_DIR (absolute path) overrides it for portable builds and tests.
 */
export function resolveWindowsUserDataDir(
  appDataDir: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  const override = env.SAMYAK_USER_DATA_DIR
  if (override && isAbsolute(override)) return resolve(override)
  return join(appDataDir, 'SAMYAK')
}

/** Storage layout under the Windows userData directory. Logs live in userData\logs. */
export function getWindowsPaths(userDataDir: string): StoragePaths {
  const baseDir = resolve(userDataDir)
  return {
    baseDir,
    configDir: join(baseDir, 'config'),
    dataDir: join(baseDir, 'data'),
    stateDir: join(baseDir, 'state'),
    cacheDir: join(baseDir, 'cache'),
    logsDir: join(baseDir, 'logs')
  }
}
