/**
 * Runs the speech model in its own process (Electron utilityProcess), so a slow
 * or crashing model can't freeze the calendar. Loads one model and keeps it.
 */
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { OfflineRecognizer } from 'sherpa-onnx-node'
import type { ModelFiles } from './modelFiles'

import { SPEECH_SAMPLE_RATE as SAMPLE_RATE } from '@shared/speech'

export type ToWorker =
  | { type: 'load'; dir: string; files: ModelFiles; threads: number; vocabPath: string }
  | { type: 'transcribe'; id: number; samples: Float32Array; hints: string[] }
export type FromWorker =
  | { type: 'ready' }
  | { type: 'text'; id: number; text: string }
  | { type: 'error'; id?: number; message: string }

let recognizer: OfflineRecognizer | null = null
/** the letters the model can write; null when it doesn't take hints */
let letters: Set<string> | null = null

function load({ dir, files, threads, vocabPath }: Extract<ToWorker, { type: 'load' }>): void {
  const encoder = join(dir, files.encoder)
  const decoder = join(dir, files.decoder)
  const tokens = join(dir, files.tokens)
  const modelConfig: Record<string, unknown> = { tokens, numThreads: threads, provider: 'cpu', debug: 0 }
  const config: Record<string, unknown> = { featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 }, modelConfig }

  if (files.family === 'moonshine') modelConfig.moonshine = { encoder, mergedDecoder: decoder }
  else if (files.family === 'whisper') modelConfig.whisper = { encoder, decoder }
  else {
    modelConfig.transducer = { encoder, decoder, joiner: join(dir, files.joiner!) }
    modelConfig.modelType = 'nemo_transducer'
    // Name hints need a vocabulary with scores, which the models don't ship. Equal
    // scores make it match the longest token.
    const pieces = readFileSync(tokens, 'utf8').split('\n').filter((line) => line.trim())
    writeFileSync(vocabPath, pieces.map((line) => `${line.split(' ')[0]}\t-1.0\n`).join(''))
    modelConfig.modelingUnit = 'bpe'
    modelConfig.bpeVocab = vocabPath
    config.decodingMethod = 'modified_beam_search'
    config.hotwordsScore = 2.0
    letters = new Set(pieces.flatMap((line) => [...line.split(' ')[0]]))
  }
  recognizer = new OfflineRecognizer(config)
  transcribe(new Float32Array(SAMPLE_RATE), []) // the first run is the slow one
}

function transcribe(samples: Float32Array, hints: string[]): string {
  // one hint it can't spell would make it ignore them all
  const known = letters ? hints.filter((h) => [...h].every((c) => letters!.has(c))) : []
  const stream = known.length > 0 ? recognizer!.createStream(known.join('/')) : recognizer!.createStream()
  stream.acceptWaveform({ sampleRate: SAMPLE_RATE, samples })
  recognizer!.decode(stream)
  return recognizer!.getResult(stream).text.trim()
}

const reply = (message: FromWorker): void => process.parentPort.postMessage(message)

process.parentPort.on('message', ({ data }: { data: ToWorker }) => {
  try {
    if (data.type === 'load') {
      load(data)
      reply({ type: 'ready' })
    } else {
      reply({ type: 'text', id: data.id, text: transcribe(data.samples, data.hints) })
    }
  } catch (err) {
    reply({ type: 'error', id: data.type === 'transcribe' ? data.id : undefined, message: String(err) })
  }
})
