import { isAbsolute, relative, resolve } from 'node:path'

/** True when child is strictly inside parent (never equal, never outside). */
export function isPathInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child))
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

export function isSamePath(a: string, b: string): boolean {
  return relative(resolve(a), resolve(b)) === ''
}
