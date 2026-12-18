/** Speech-to-text models the app can download, and what the UI says about them. */
export type SpeechModelId = 'parakeet-ultra' | 'moonshine-base'

export const SPEECH_MODELS: Record<SpeechModelId, { label: string; hint: string; downloadMB: number }> = {
  'parakeet-ultra': {
    label: 'Parakeet',
    hint: 'Most accurate, also with children. Uses about 900 MB of memory.',
    downloadMB: 670
  },
  'moonshine-base': {
    label: 'Moonshine',
    hint: 'Faster and smaller, but mishears more. Uses about 400 MB of memory.',
    downloadMB: 141
  }
}

export interface VoiceSettings {
  enabled: boolean
  model: SpeechModelId | 'custom'
  /** the folder of a 'custom' model */
  folder: string | null
}

export type SpeechStatus =
  | { state: 'off' }
  | { state: 'downloading'; receivedMB: number; totalMB: number }
  | { state: 'loading' }
  | { state: 'ready' }
  | { state: 'error'; message: string }

export const SPEECH_SAMPLE_RATE = 16000
export const MAX_SPEECH_SECONDS = 30

/**
 * Decides when someone has finished talking, from the loudness of the microphone
 * (RMS, 0 to 1) measured every FRAME_MS. Speech is whatever stands out from the
 * quietest level heard so far, so it copes with a noisy kitchen.
 */
export const FRAME_MS = 50
const SPEECH_FRAMES = 4
/** children pause mid-sentence, so wait a good while */
const DONE_AFTER_MS = 1800
const NOTHING_AFTER_MS = 8000

export function createEndpointer() {
  let floor = Infinity
  let level = 0
  let loud = 0
  let spoke = false
  let quietMs = 0
  let totalMs = 0
  return {
    /** 'done': they finished a sentence; 'silent': nobody said anything */
    push(rms: number): 'listening' | 'done' | 'silent' {
      totalMs += FRAME_MS
      level = level === 0 ? rms : level * 0.6 + rms * 0.4
      floor = Math.min(floor, level)
      if (level > Math.max(0.008, floor * 3)) {
        loud++
        quietMs = 0
        if (loud >= SPEECH_FRAMES) spoke = true
      } else {
        loud = 0
        quietMs += FRAME_MS
      }
      if (spoke) return quietMs >= DONE_AFTER_MS || totalMs >= MAX_SPEECH_SECONDS * 1000 ? 'done' : 'listening'
      return totalMs >= NOTHING_AFTER_MS ? 'silent' : 'listening'
    },
    spoke: () => spoke
  }
}
