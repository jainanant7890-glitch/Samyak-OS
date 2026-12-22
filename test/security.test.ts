import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const ROOT = resolve(__dirname, '..')

const SKIP_DIRS = new Set([
  'node_modules',
  'out',
  'dist',
  '.git',
  '.freebuff',
  'coverage',
  'cache',
  'live-build',
  'release'
])

function walk(dir: string): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (SKIP_DIRS.has(entry)) continue
      out.push(...walk(full))
    } else out.push(full)
  }
  return out
}

function read(path: string): string {
  return readFileSync(path, 'utf8')
}

describe('Security boundaries', () => {
  it('renderer code never uses Node APIs, raw IPC, or secrets', () => {
    const files = walk(join(ROOT, 'src/renderer/src')).filter((file) => /\.(ts|tsx)$/.test(file))
    expect(files.length).toBeGreaterThan(5)
    const forbidden = [
      /\brequire\s*\(/,
      /\bipcRenderer\b/,
      /\bcontextBridge\b/,
      /from\s+['"]node:/,
      /from\s+['"](fs|child_process|electron|path|os|net|http)['"]/,
      /\bprocess\.(env|platform|versions|binding)/,
      /\bsafeStorage\b/,
      /\bapiKey\s*[:=]\s*['"][^'"]+['"]/
    ]
    for (const file of files) {
      const source = read(file)
      for (const pattern of forbidden) {
        expect(pattern.test(source), `${relative(ROOT, file)} matched forbidden pattern ${pattern}`).toBe(false)
      }
    }
  })

  it('preload exposes only the typed samyak bridge, not ipcRenderer or Node', () => {
    const source = read(join(ROOT, 'src/preload/index.ts'))
    expect(source).toContain("contextBridge.exposeInMainWorld('samyak', api)")
    expect(source).not.toMatch(/exposeInMainWorld\([^)]*ipcRenderer/)
    expect(source).not.toMatch(/exposeInMainWorld\([^)]*require/)
    expect(source).not.toMatch(/exposeInMainWorld\([^)]*process/)
    expect(source).not.toMatch(/from\s+['"]node:/)
    expect(source).not.toMatch(/from\s+['"](fs|child_process|net|http|path)['"]/)
    const invokeCalls = source.match(/(?<!ipcRenderer\.)\binvoke\(\s*[A-Za-z0-9_.]+/g) ?? []
    expect(invokeCalls.length).toBeGreaterThan(25)
    expect(invokeCalls.every((call) => /invoke\(IPC\./.test(call))).toBe(true)
    expect(source).not.toMatch(/payload\.channel|\.channel\b/)
  })

  it('BrowserWindow uses context isolation, sandbox, and no Node integration', () => {
    const source = read(join(ROOT, 'src/main/index.ts'))
    expect(source).toMatch(/contextIsolation:\s*true/)
    expect(source).toMatch(/nodeIntegration:\s*false/)
    expect(source).toMatch(/sandbox:\s*true/)
    expect(source).toMatch(/webSecurity:\s*true/)
    expect(source).toMatch(/setWindowOpenHandler\(\(\)\s*=>\s*\(\{\s*action:\s*'deny'\s*\}\)\)/)
    expect(source).toMatch(/setPermissionRequestHandler/)
    expect(source).toMatch(/will-navigate/)
    expect(source).toMatch(/will-attach-webview/)
  })

  it('main process does not use a shell or arbitrary command execution', () => {
    const files = walk(join(ROOT, 'src/main')).filter((file) => file.endsWith('.ts'))
    for (const file of files) {
      const source = read(file)
      expect(source, `${relative(ROOT, file)} uses exec`).not.toMatch(/(?<!\.)\bexec(Sync)?\s*\(/)
      expect(source, `${relative(ROOT, file)} uses shell: true`).not.toMatch(/shell:\s*true/)
      expect(source, `${relative(ROOT, file)} spawns sh`).not.toMatch(/spawn\(\s*['"](sh|bash|cmd)/)
      expect(source, `${relative(ROOT, file)} uses eval`).not.toMatch(/\beval\s*\(/)
    }
  })

  it('Windows adapter uses validated Electron shell APIs only, never child_process or PowerShell', () => {
    const files = walk(join(ROOT, 'packages/platform/windows/src')).filter((file) => file.endsWith('.ts'))
    expect(files.length).toBeGreaterThanOrEqual(4)
    for (const file of files) {
      const source = read(file)
      expect(source).not.toMatch(/child_process/)
      expect(source).not.toMatch(/\bexec(Sync)?\s*\(/)
      expect(source).not.toMatch(/powershell/i)
      expect(source).not.toMatch(/cmd\.exe/i)
      expect(source).not.toMatch(/reg\.exe/i)
    }
    const linuxFiles = walk(join(ROOT, 'packages/platform/linux/src')).filter((file) => file.endsWith('.ts'))
    for (const file of linuxFiles) {
      const source = read(file)
      expect(source).not.toMatch(/win32|AppData|powershell|nsis/i)
    }
  })

  it('contains no Windows script artifacts and keeps Linux packaging free of NSIS/WSL/PowerShell', () => {
    const all = walk(ROOT).filter((file) => !relative(ROOT, file).includes('packages/core/dist'))
    expect(all.some((file) => /\.(ps1|nsi|nsh|bat|cmd|msi|exe)$/i.test(file))).toBe(false)
    const linuxTrack = all.filter((file) => {
      const rel = relative(ROOT, file).replace(/\\/g, '/')
      return (
        rel.startsWith('distro/') ||
        rel.startsWith('packages/platform/linux/') ||
        rel.startsWith('src/main/linux/') ||
        (rel.startsWith('scripts/') && rel.endsWith('.sh'))
      )
    })
    for (const file of linuxTrack) {
      const source = read(file)
      expect(source, `${relative(ROOT, file)} mentions powershell`).not.toMatch(/powershell/i)
      expect(source, `${relative(ROOT, file)} mentions nsis`).not.toMatch(/\bnsis\b/i)
      expect(source, `${relative(ROOT, file)} mentions wsl`).not.toMatch(/\bwsl\b/i)
    }
    const builder = read(join(ROOT, 'electron-builder.yml'))
    expect(builder).toMatch(/target:\s*nsis/)
    expect(builder).toMatch(/target:\s*portable/)
    expect(builder).toMatch(/publish:\s*null/)
  })
})
