// Windows smoke runner: launches the built app with a temporary userData folder.
//  1) --smoke      : Board + Orb overlay DOM, secure preload, IPC roundtrip, tray, Ctrl+K registration
//  2) --smoke-flow : full PDF milestone through main services with a local mock AI provider
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

if (process.platform !== 'win32') {
  console.log('smoke:windows requires Windows; use scripts/smoke-xvfb.sh on Linux.')
  process.exit(2)
}

let electronBinary
if (process.env.SAMYAK_PACKAGED_EXE) {
  electronBinary = process.env.SAMYAK_PACKAGED_EXE
} else {
  electronBinary = join(root, 'node_modules', 'electron', 'dist', 'electron.exe')
}
if (!existsSync(electronBinary)) {
  console.log(`Electron binary not found: ${electronBinary}`)
  console.log('Run: node node_modules/electron/install.js')
  process.exit(2)
}
if (!existsSync(join(root, 'out', 'main', 'index.js'))) {
  console.log('Build output missing. Run: npm run build')
  process.exit(2)
}

function run(mode) {
  const userData = mkdtempSync(join(tmpdir(), 'samyak-win-smoke-'))
  console.log(`\n=== SAMYAK ${mode} ===`)
  try {
    const args = process.env.SAMYAK_PACKAGED_EXE ? [mode] : ['.', mode]
    const result = spawnSync(electronBinary, args, {
      cwd: root,
      env: { ...process.env, SAMYAK_USER_DATA_DIR: userData, ELECTRON_ENABLE_LOGGING: '0' },
      encoding: 'utf8',
      timeout: 120000,
      windowsHide: true
    })
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
    const interesting = output
      .split(/\r?\n/)
      .filter((line) => line.includes('SAMYAK_') || /Error|FAIL/.test(line))
      .slice(0, 30)
    for (const line of interesting) console.log(line)
    if (result.status !== 0) {
      console.log(`Exit code: ${result.status}`)
      if (!interesting.some((line) => /FAIL|Error/.test(line))) console.log(output.slice(0, 2000))
      return false
    }
    return true
  } finally {
    try {
      rmSync(userData, { recursive: true, force: true })
    } catch {
      // Cleanup is best-effort; Chromium may hold a file briefly.
    }
  }
}

const smokeOk = run('--smoke')
const flowOk = run('--smoke-flow')
if (!smokeOk || !flowOk) {
  console.log('\nWINDOWS SMOKE FAILED')
  process.exit(1)
}
console.log('\nWINDOWS SMOKE PASSED')
