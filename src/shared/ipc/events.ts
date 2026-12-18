import type { SpeechStatus } from '../speech'

/** Push events from main -> renderer (sync engine, kiosk state). */
export type MainPushEvents = {
  'push:dataChanged': { domain: 'events' | 'people' | 'calendars' | 'settings' }
  'push:syncStatus': { state: 'idle' | 'syncing' | 'error'; message?: string }
  'push:syncConflict': { title: string }
  'push:kioskIdle': { state: 'active' | 'screensaver' }
  'push:sleepState': { sleeping: boolean }
  'push:speechStatus': SpeechStatus
  'push:updateReady': { version: string }
  /** Someone tried to close the kiosk while a PIN is set: ask for it. */
  'push:quitRequested': Record<string, never>
}

export type PushChannel = keyof MainPushEvents

export const PUSH_CHANNEL_PREFIX = 'push:'
