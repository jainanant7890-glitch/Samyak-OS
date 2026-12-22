import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import type { StoragePaths } from '@samyak/core/api-types'

export interface XdgPaths {
  home: string
  config: string
  data: string
  cache: string
  state: string
}

function xdgDir(envName: string, fallback: string): string {
  const value = process.env[envName]
  if (value && isAbsolute(value)) return resolve(value)
  return resolve(fallback)
}

/** XDG base directories. Relative values are ignored as required by the XDG spec. */
export function getXdgPaths(): XdgPaths {
  const home = resolve(homedir())
  return {
    home,
    config: xdgDir('XDG_CONFIG_HOME', join(home, '.config')),
    data: xdgDir('XDG_DATA_HOME', join(home, '.local', 'share')),
    cache: xdgDir('XDG_CACHE_HOME', join(home, '.cache')),
    state: xdgDir('XDG_STATE_HOME', join(home, '.local', 'state'))
  }
}

export interface SamyakPaths extends StoragePaths {
  xdg: XdgPaths
}

export function getSamyakPaths(): SamyakPaths {
  const xdg = getXdgPaths()
  const configDir = join(xdg.config, 'samyak-os')
  const dataDir = join(xdg.data, 'samyak-os')
  const cacheDir = join(xdg.cache, 'samyak-os')
  const stateDir = join(xdg.state, 'samyak-os')
  return {
    xdg,
    baseDir: stateDir,
    configDir,
    dataDir,
    cacheDir,
    stateDir,
    logsDir: join(stateDir, 'logs')
  }
}
