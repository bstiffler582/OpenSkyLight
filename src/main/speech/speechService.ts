import { utilityProcess, type UtilityProcess } from 'electron'
import { mkdirSync, readdirSync } from 'fs'
import { cpus } from 'os'
import { join } from 'path'
import type { SpeechStatus, VoiceSettings } from '@shared/speech'
import { AppError, invalid } from '../services/errors'
import type { SettingsService } from '../services/settingsService'
import { downloadModel, isDownloaded, MODEL_SOURCES } from './modelDownload'
import { detectModelFiles, type ModelFiles } from './modelFiles'
import type { FromWorker, ToWorker } from './speechWorker'

const TRANSCRIBE_TIMEOUT_MS = 60_000
/** a model that ran at least this long before crashing is worth restarting */
const RESTART_AFTER_MS = 60_000

const UNSUPPORTED =
  'This folder doesn’t hold a speech model the app can use. It needs the .onnx or .ort files and tokens.txt of a Parakeet, Moonshine or Whisper model for sherpa-onnx.'

function readModelFolder(dir: string): ModelFiles {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    throw invalid(`Can’t open the model folder ${dir}`)
  }
  const files = detectModelFiles(names)
  if (!files) throw invalid(UNSUPPORTED)
  return files
}

/**
 * Speech to text on this computer. Follows the voice settings: downloads the
 * chosen model if needed, then keeps it loaded in a process of its own.
 */
export function createSpeechService(deps: {
  settings: SettingsService
  broadcast: (channel: string, payload: unknown) => void
  /** where downloaded models live */
  dataDir: string
  workerPath: string
  /** names worth listening for (people, lists) */
  getHints: () => string[]
}) {
  const { settings, broadcast, dataDir, workerPath, getHints } = deps
  let status: SpeechStatus = { state: 'off' }
  let current = '' // the settings being followed
  let worker: UtilityProcess | null = null
  let abort = new AbortController()
  let nextId = 1
  const waiting = new Map<number, { resolve: (text: string) => void; reject: (err: Error) => void }>()

  function setStatus(next: SpeechStatus): void {
    status = next
    broadcast('push:speechStatus', next)
  }

  function stop(): void {
    abort.abort()
    const old = worker
    worker = null // so its exit isn't taken for a crash
    old?.kill()
    for (const w of waiting.values()) w.reject(new AppError('SPEECH', 'Voice was switched off'))
    waiting.clear()
  }

  function startWorker(dir: string, files: ModelFiles): void {
    setStatus({ state: 'loading' })
    mkdirSync(dataDir, { recursive: true })
    const child = utilityProcess.fork(workerPath, [], { serviceName: 'OpenSkyLight speech' })
    worker = child
    let readyAt = 0

    const fail = (message: string): void => {
      if (worker !== child) return
      stop()
      setStatus({ state: 'error', message })
    }
    child.on('message', (m: FromWorker) => {
      if (worker !== child) return
      if (m.type === 'ready') {
        readyAt = Date.now()
        setStatus({ state: 'ready' })
      } else if (m.type === 'text') {
        waiting.get(m.id)?.resolve(m.text)
        waiting.delete(m.id)
      } else {
        console.error('[speech]', m.message)
        if (m.id === undefined) return fail('The speech model couldn’t be loaded')
        waiting.get(m.id)?.reject(new AppError('SPEECH', 'Something went wrong while listening. Please try again.'))
        waiting.delete(m.id)
      }
    })
    child.on('exit', (code) => {
      if (worker !== child) return
      console.error('[speech] process ended with code', code)
      const lasted = readyAt > 0 && Date.now() - readyAt > RESTART_AFTER_MS
      fail(readyAt > 0 ? 'The speech model stopped unexpectedly' : 'The speech model couldn’t be loaded')
      if (lasted) applySettings(true)
    })
    const threads = Math.min(4, Math.max(1, Math.floor(cpus().length / 2)))
    send(child, { type: 'load', dir, files, threads, vocabPath: join(dataDir, 'hints.vocab') })
  }

  const send = (to: UtilityProcess, message: ToWorker): void => to.postMessage(message)

  async function start(voice: VoiceSettings): Promise<void> {
    const { signal } = (abort = new AbortController())
    try {
      let dir: string
      if (voice.model === 'custom') {
        if (!voice.folder) throw invalid('Choose the folder of your speech model')
        dir = voice.folder
      } else {
        const source = MODEL_SOURCES[voice.model]
        dir = join(dataDir, voice.model)
        if (!isDownloaded(source, dir)) {
          let shown = -1
          await downloadModel(source, dir, signal, (received, total) => {
            const receivedMB = Math.floor(received / 1e6)
            if (receivedMB === shown || signal.aborted) return
            shown = receivedMB
            setStatus({ state: 'downloading', receivedMB, totalMB: Math.round(total / 1e6) })
          })
        }
      }
      if (signal.aborted) return
      startWorker(dir, readModelFolder(dir))
    } catch (err) {
      if (signal.aborted) return
      console.error('[speech]', err)
      const code = (err as NodeJS.ErrnoException).code
      const message =
        err instanceof AppError
          ? err.message
          : code === 'ENOSPC'
            ? 'There isn’t enough free disk space for the speech model'
            : 'The speech model couldn’t be downloaded. Check the internet connection and try again.'
      setStatus({ state: 'error', message })
    }
  }

  /** Call at startup and after the settings change; `force` also retries after an error. */
  function applySettings(force = false): void {
    const { voice } = settings.getAll()
    const wanted = JSON.stringify([voice.enabled, voice.model, voice.model === 'custom' && voice.folder])
    if (wanted === current && !force) return
    current = wanted
    stop()
    if (voice.enabled) {
      setStatus({ state: 'loading' })
      void start(voice)
    } else setStatus({ state: 'off' })
  }

  function transcribe(samples: Float32Array): Promise<string> {
    const to = worker
    if (status.state !== 'ready' || !to) throw new AppError('SPEECH', 'Voice isn’t ready yet')
    const id = nextId++
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(id)
        reject(new AppError('SPEECH', 'That took too long. Please try again.'))
        if (worker === to) applySettings(true) // it's stuck
      }, TRANSCRIBE_TIMEOUT_MS)
      const settle = <T>(done: (v: T) => void) => (v: T): void => {
        clearTimeout(timer)
        done(v)
      }
      waiting.set(id, { resolve: settle(resolve), reject: settle(reject) })
      send(to, { type: 'transcribe', id, samples, hints: getHints() })
    })
  }

  return {
    applySettings,
    transcribe,
    getStatus: () => status,
    /** Checks a folder before it's saved as the custom model. */
    checkFolder: (dir: string): void => void readModelFolder(dir),
    shutdown: stop
  }
}

export type SpeechService = ReturnType<typeof createSpeechService>

/** Single words to listen for: "Costco run" as one hint wouldn't help with "the Costco list". */
export function hintWords(people: string[], lists: string[]): string[] {
  const words = (names: string[], min: number): string[] =>
    names.flatMap((n) => n.match(/[\p{L}\p{N}'’]+/gu) ?? []).filter((w) => w.length >= min)
  return [...new Set([...words(people, 2), ...words(lists, 3)])]
}
