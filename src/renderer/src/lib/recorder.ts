import { createEndpointer, FRAME_MS, SPEECH_SAMPLE_RATE } from '@shared/speech'

export interface Recording {
  /** Finish now, as if the speaker had stopped. */
  finish(): void
  /** Throw it away; nothing more is called. */
  cancel(): void
}

/**
 * Records one sentence from the microphone and stops by itself when the speaker
 * does. `onDone` gets 16 kHz mono samples, or null when nobody said anything.
 */
export async function recordSentence(on: {
  level: (level: number) => void
  /** recording has ended and is being prepared */
  stopped: () => void
  done: (samples: Float32Array | null) => void
  error: (err: Error) => void
}): Promise<Recording> {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true })
  const ctx = new AudioContext()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 2048
  ctx.createMediaStreamSource(mic).connect(analyser)
  const recorder = new MediaRecorder(mic, { audioBitsPerSecond: 128_000 })
  const parts: Blob[] = []
  const endpointer = createEndpointer()
  const frame = new Float32Array(analyser.fftSize)
  let cancelled = false

  const release = (): void => {
    window.clearInterval(timer)
    for (const track of mic.getTracks()) track.stop()
    void ctx.close()
  }
  const stop = (): void => {
    if (recorder.state !== 'inactive') recorder.stop()
  }
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(frame)
    const rms = Math.sqrt(frame.reduce((sum, v) => sum + v * v, 0) / frame.length)
    on.level(Math.min(1, rms * 8))
    if (endpointer.push(rms) !== 'listening') stop()
  }, FRAME_MS)

  recorder.ondataavailable = (e) => parts.push(e.data)
  recorder.onstop = async () => {
    release()
    if (cancelled) return
    on.stopped()
    try {
      // decoding in a 16 kHz context also resamples
      const bytes = await new Blob(parts).arrayBuffer()
      const audio = await new OfflineAudioContext(1, 1, SPEECH_SAMPLE_RATE).decodeAudioData(bytes)
      if (cancelled) return
      on.done(endpointer.spoke() ? audio.getChannelData(0).slice() : null)
    } catch (err) {
      if (!cancelled) on.error(err as Error)
    }
  }
  recorder.start()
  return {
    finish: stop,
    cancel: () => {
      cancelled = true
      stop()
    }
  }
}
