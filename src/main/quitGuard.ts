import { app, BrowserWindow, powerMonitor } from 'electron'
import type { AuthService } from './services/authService'

/**
 * Keeps kids from closing the kiosk (Alt+F4, Cmd+Q, ...) without the parent PIN.
 * A blocked close asks the renderer to show the PIN pad; the renderer then calls
 * `app:quit` with the PIN, and main verifies it before letting the quit through.
 *
 * Applies in kiosk and windowed runs alike, whenever a PIN is set. The OS
 * shutting down, a signal (Ctrl+C in a dev terminal, systemd) and the
 * updater's install-and-relaunch always get through.
 */
let allowed = false

/** Lets the next quit through unguarded (updater, OS shutdown, a verified PIN). */
export function allowQuit(): void {
  allowed = true
}

export function installQuitGuard(auth: AuthService, broadcast: (channel: string, payload: unknown) => void): void {
  const guarded = (): boolean =>
    !allowed && auth.pinSet() && BrowserWindow.getAllWindows().some((w) => !w.isDestroyed())

  const askForPin = (): void => broadcast('push:quitRequested', {})

  app.on('browser-window-created', (_event, win) => {
    win.on('close', (event) => {
      if (!guarded()) return
      event.preventDefault()
      askForPin()
    })
    // Windows logoff/shutdown: never hold up the session ending
    win.on('session-end', allowQuit)
  })

  // macOS Cmd+Q (and any other app.quit()) arrives here before the windows close
  app.on('before-quit', (event) => {
    if (!guarded()) return
    event.preventDefault()
    askForPin()
  })

  // Linux/macOS shutdown, and systemd or a terminal stopping the app
  powerMonitor.on('shutdown', allowQuit)
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      allowQuit()
      app.quit()
    })
  }
}

/** Quits if the PIN is right (or none is set). */
export function quitWithPin(auth: AuthService, pin: string): { valid: boolean } {
  if (auth.pinSet() && !auth.verifyPin(pin)) return { valid: false }
  quitNow()
  return { valid: true }
}

/** Quits unguarded, once the reply to the renderer has gone out. */
export function quitNow(): void {
  allowQuit()
  setImmediate(() => app.quit())
}
