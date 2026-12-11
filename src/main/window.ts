import { BrowserWindow, shell } from 'electron'
import { join } from 'path'

export function createMainWindow(): BrowserWindow {
  const isDev = !!process.env['ELECTRON_RENDERER_URL']
  // Dev runs windowed by default; production runs kiosk fullscreen.
  // Override with --kiosk (force kiosk in dev) or --windowed (force windowed in prod).
  const windowed = process.argv.includes('--windowed') || (isDev && !process.argv.includes('--kiosk'))

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    fullscreen: !windowed,
    kiosk: !windowed,
    autoHideMenuBar: true,
    backgroundColor: '#F7F3EC',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => win.show())
  // Pinch-zoom on a touchscreen must not scale the kiosk UI
  win.webContents.setVisualZoomLevelLimits(1, 1)
  // Any external link goes to the system browser, never inside the kiosk
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.argv.includes('--touch')) emulateTouch(win)

  if (isDev) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL']!)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

const WINDOWED_SIZE = { width: 1280, height: 800 }

/** Whether the main window is currently in kiosk (locked fullscreen) mode. */
export function isKioskMode(): boolean {
  const [win] = BrowserWindow.getAllWindows()
  return win ? win.isKiosk() : false
}

/**
 * Switches the main window between kiosk fullscreen and a normal resizable window
 * at runtime. Not persisted: the next launch uses the default (or --kiosk / --windowed).
 */
export function setKioskMode(kiosk: boolean): boolean {
  const [win] = BrowserWindow.getAllWindows()
  if (!win) return false
  if (win.isKiosk() === kiosk) return kiosk
  if (kiosk) {
    win.setKiosk(true)
    win.setFullScreen(true)
  } else {
    win.setKiosk(false)
    win.setFullScreen(false)
    // a window that started in kiosk has no prior bounds to restore to
    win.setSize(WINDOWED_SIZE.width, WINDOWED_SIZE.height)
    win.center()
  }
  win.focus()
  return win.isKiosk()
}

/**
 * --touch: DevTools-style touch emulation for trying the kiosk without a
 * touchscreen. The mouse sends touch events (taps, swipes, long-press, no hover)
 * and the pointer is hidden. Same protocol commands as DevTools' device toolbar.
 */
function emulateTouch(win: BrowserWindow): void {
  const dbg = win.webContents.debugger
  const apply = async (): Promise<void> => {
    try {
      if (!dbg.isAttached()) dbg.attach('1.3')
      await dbg.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
      await dbg.sendCommand('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' })
      await win.webContents.insertCSS('*, *::before, *::after { cursor: none !important; }')
    } catch (err) {
      console.error('[touch] emulation failed:', err)
    }
  }
  // after every load (reloads, dev hot restarts)
  win.webContents.on('dom-ready', () => void apply())
}
