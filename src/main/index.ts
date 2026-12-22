import { BrowserWindow, Menu, Tray, app, globalShortcut, nativeImage, screen, session } from 'electron'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { PRODUCT_VERSION, type StoragePaths } from '@samyak/core'
import { EVENT_CHANNELS } from '@samyak/core'
import { WINDOWS_TRAY_MENU_LABELS } from '@samyak/platform-windows'
import { registerIpc } from './ipc'
import {
  configureElectronPaths,
  createFileLogger,
  isWindows,
  orbShortcut,
  productName
} from './platform-runtime'
import { createServices, type Services } from './services'
import { runSmokeFlow } from './smoke-flow'

let boardWindow: BrowserWindow | null = null
let orbWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
let orbShowPending = false
let shortcutRegistered = false
let trayCreated = false
let log: (message: string) => void = () => undefined

const isSmoke = process.argv.includes('--smoke')
const isSmokeFlow = process.argv.includes('--smoke-flow')
const startWithOrb = process.argv.includes('--surface=orb') && !isSmoke && !isSmokeFlow

function brandingDir(): string {
  if (app.isPackaged) return join(process.resourcesPath, 'branding')
  return join(__dirname, '../../distro/branding')
}

function iconPath(kind: 'window' | 'tray'): string {
  if (isWindows) return join(brandingDir(), 'samyak-icon.ico')
  return join(brandingDir(), kind === 'tray' ? 'samyak-icon.png' : 'samyak-icon.svg')
}

function secureWebPreferences(): Electron.WebPreferences {
  return {
    preload: join(__dirname, '../preload/index.js'),
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    spellcheck: false
  }
}

function hardenWebContents(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.ELECTRON_RENDERER_URL
    const allowed = devUrl ? url.startsWith(devUrl) : url.startsWith('file://')
    if (!allowed) event.preventDefault()
  })
  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })
}

function loadRenderer(win: BrowserWindow, surface: 'board' | 'orb', overlay: boolean): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    const url = new URL(devUrl)
    url.searchParams.set('surface', surface)
    if (overlay) url.searchParams.set('overlay', '1')
    void win.loadURL(url.toString())
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), {
      query: overlay ? { surface, overlay: '1' } : { surface }
    })
  }
}

function createBoardWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 1020,
    minHeight: 680,
    show: false,
    title: productName(),
    backgroundColor: '#070b16',
    autoHideMenuBar: true,
    icon: iconPath('window'),
    webPreferences: secureWebPreferences()
  })
  hardenWebContents(win)
  const shouldShow = !isSmoke && !isSmokeFlow && !startWithOrb
  win.once('ready-to-show', () => {
    if (shouldShow) win.show()
  })
  loadRenderer(win, 'board', false)
  win.on('closed', () => {
    if (boardWindow === win) boardWindow = null
    if (!isQuitting && !isWindows && process.platform !== 'darwin') {
      isQuitting = true
      app.quit()
    }
  })
  return win
}

function sendOrbVisibility(win: BrowserWindow, visible: boolean): void {
  if (win.isDestroyed() || win.webContents.isDestroyed()) return
  if (win.webContents.isLoading()) return
  win.webContents.send(EVENT_CHANNELS.orbVisibility, { visible })
}

function createOrbWindow(): BrowserWindow {
  if (orbWindow && !orbWindow.isDestroyed()) return orbWindow
  const display = screen.getPrimaryDisplay()
  const area = display.workArea
  const width = Math.min(820, Math.max(420, area.width - 40))
  const height = Math.min(640, Math.max(360, area.height - 96))
  const x = Math.round(area.x + (area.width - width) / 2)
  const y = Math.round(area.y + 64)
  const win = new BrowserWindow({
    width,
    height,
    x,
    y,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    title: `${productName()} Orb`,
    icon: iconPath('window'),
    webPreferences: secureWebPreferences()
  })
  win.setAlwaysOnTop(true, 'floating')
  hardenWebContents(win)
  loadRenderer(win, 'orb', true)
  win.webContents.once('did-finish-load', () => {
    if (orbShowPending) {
      orbShowPending = false
      win.show()
      win.focus()
    }
    sendOrbVisibility(win, win.isVisible())
  })
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      hideOrbOverlay()
    }
  })
  win.on('closed', () => {
    if (orbWindow === win) orbWindow = null
  })
  return win
}

function showOrbOverlay(): void {
  const win = createOrbWindow()
  if (win.webContents.isLoading()) {
    orbShowPending = true
    return
  }
  win.show()
  win.focus()
  sendOrbVisibility(win, true)
  log('Orb overlay shown')
}

function hideOrbOverlay(): void {
  if (!orbWindow || orbWindow.isDestroyed() || !orbWindow.isVisible()) return
  orbWindow.hide()
  sendOrbVisibility(orbWindow, false)
  log('Orb overlay hidden')
}

function toggleOrbOverlay(): void {
  if (orbWindow && !orbWindow.isDestroyed() && orbWindow.isVisible()) {
    hideOrbOverlay()
  } else {
    showOrbOverlay()
  }
}

function showBoard(): void {
  if (!boardWindow || boardWindow.isDestroyed()) boardWindow = createBoardWindow()
  if (boardWindow.isMinimized()) boardWindow.restore()
  boardWindow.show()
  boardWindow.focus()
}

function createTray(): boolean {
  try {
    const image = nativeImage.createFromPath(iconPath('tray'))
    if (image.isEmpty()) {
      log('Tray icon is empty or missing')
      return false
    }
    const instance = new Tray(image)
    const [showLabel, toggleLabel, quitLabel] = WINDOWS_TRAY_MENU_LABELS
    instance.setToolTip(productName())
    instance.setContextMenu(
      Menu.buildFromTemplate([
        { label: showLabel, click: () => showBoard() },
        { label: toggleLabel, click: () => toggleOrbOverlay() },
        { type: 'separator' },
        {
          label: quitLabel,
          click: () => {
            isQuitting = true
            app.quit()
          }
        }
      ])
    )
    instance.on('double-click', () => showBoard())
    instance.on('click', () => {
      if (isWindows) showBoard()
    })
    tray = instance
    return true
  } catch (error) {
    log(`Tray creation failed: ${error instanceof Error ? error.message : String(error)}`)
    return false
  }
}

function waitForWindowLoad(win: BrowserWindow, timeoutMs = 15000): Promise<void> {
  if (!win.webContents.isLoading()) return Promise.resolve()
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error('Window load timed out')), timeoutMs)
    win.webContents.once('did-finish-load', () => {
      clearTimeout(timer)
      resolvePromise()
    })
  })
}

const delay = (ms: number): Promise<void> => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

async function runSmoke(services: Services): Promise<void> {
  try {
    if (!boardWindow) boardWindow = createBoardWindow()
    if (!orbWindow) orbWindow = createOrbWindow()
    await Promise.all([waitForWindowLoad(boardWindow), waitForWindowLoad(orbWindow)])
    await delay(1700)

    const boardResult = (await boardWindow.webContents.executeJavaScript(
      `(async () => {
        const info = await window.samyak.app.info()
        return {
          api: typeof window.samyak,
          requireType: typeof require,
          processType: typeof process,
          title: document.title,
          product: info.product,
          version: info.version,
          platform: info.platform,
          brand: (document.querySelector('.brand-name') || {}).textContent || '',
          hasOrbButton: !!document.querySelector('.orb-open-button'),
          boardVisible: !!document.querySelector('.board'),
          sidebarItems: document.querySelectorAll('.sidebar-nav button').length,
          logsPath: info.paths.logs
        }
      })()`
    )) as Record<string, unknown>

    const orbBefore = orbWindow.isVisible()
    showOrbOverlay()
    await delay(700)
    const orbShown = orbWindow.isVisible()
    const orbResult = (await orbWindow.webContents.executeJavaScript(
      `(async () => {
        const info = await window.samyak.app.info()
        return {
          api: typeof window.samyak,
          requireType: typeof require,
          processType: typeof process,
          orbVisible: !!document.querySelector('.orb-overlay'),
          capsule: !!document.querySelector('.orb-capsule'),
          stateLabel: (document.querySelector('.orb-state-label') || {}).textContent || '',
          overlayClass: document.documentElement.classList.contains('overlay-mode'),
          product: info.product
        }
      })()`
    )) as Record<string, unknown>
    hideOrbOverlay()
    await delay(300)
    const orbHidden = !orbWindow.isVisible()

    const ok =
      boardResult.api === 'object' &&
      boardResult.requireType === 'undefined' &&
      boardResult.processType === 'undefined' &&
      boardResult.boardVisible === true &&
      boardResult.hasOrbButton === true &&
      Number(boardResult.sidebarItems) >= 6 &&
      String(boardResult.brand).includes('SAMYAK') &&
      String(boardResult.product).includes('SAMYAK') &&
      boardResult.version === PRODUCT_VERSION &&
      boardResult.platform === process.platform &&
      typeof boardResult.logsPath === 'string' &&
      String(boardResult.logsPath).length > 0 &&
      orbResult.api === 'object' &&
      orbResult.requireType === 'undefined' &&
      orbResult.processType === 'undefined' &&
      orbResult.orbVisible === true &&
      orbResult.capsule === true &&
      orbResult.overlayClass === true &&
      String(orbResult.stateLabel).length > 0 &&
      orbBefore === false &&
      orbShown === true &&
      orbHidden === true &&
      shortcutRegistered === true &&
      (!isWindows || trayCreated === true)

    const summary = {
      board: boardResult,
      orb: orbResult,
      orbBefore,
      orbShown,
      orbHidden,
      shortcutRegistered,
      trayCreated,
      userData: services.paths.baseDir
    }
    console.log(`SAMYAK_SMOKE ${JSON.stringify(summary)}`)
    console.log(ok ? 'SAMYAK_SMOKE_OK' : 'SAMYAK_SMOKE_FAIL')
    app.exit(ok ? 0 : 1)
  } catch (error) {
    console.error('SAMYAK_SMOKE_FAIL', error)
    app.exit(1)
  }
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  configureElectronPaths()

  app.on('second-instance', () => {
    showBoard()
  })

  void app.whenReady().then(async () => {
    app.setName(isWindows ? 'SAMYAK Desktop' : 'samyak-os')
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false)
    })
    session.defaultSession.setPermissionCheckHandler(() => false)

    const services = createServices()
    log = createFileLogger(services.paths.logsDir)
    log(`${productName()} ${PRODUCT_VERSION} starting on ${process.platform}`)

    if (isSmokeFlow) {
      const ok = await runSmokeFlow(services)
      app.exit(ok ? 0 : 1)
      return
    }

    boardWindow = createBoardWindow()
    orbWindow = createOrbWindow()
    const rendererDir = join(__dirname, '../renderer')
    registerIpc(services, () => boardWindow, rendererDir, {
      show: showOrbOverlay,
      hide: hideOrbOverlay
    })

    trayCreated = createTray()
    shortcutRegistered = globalShortcut.register(orbShortcut(), () => toggleOrbOverlay())
    if (!shortcutRegistered) {
      log('Ctrl+K registration failed; fallback: Board Orb button and tray menu.')
      services.activity.add(
        'system.shortcut-unavailable',
        'Ctrl+K could not be registered. Use the Orb button in the Board or the tray menu.'
      )
    } else {
      log('Global shortcut Ctrl+K registered')
    }

    if (isSmoke) {
      await runSmoke(services)
      return
    }
    if (startWithOrb) showOrbOverlay()

    app.on('activate', () => showBoard())
  })

  app.on('before-quit', () => {
    isQuitting = true
  })

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    if (tray) {
      tray.destroy()
      tray = null
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !isWindows) {
      isQuitting = true
      app.quit()
    }
  })
}

export function unusedStorageTypeGuard(_paths?: StoragePaths): void {
  // Keeps the shared StoragePaths type referenced for declaration clarity.
}
