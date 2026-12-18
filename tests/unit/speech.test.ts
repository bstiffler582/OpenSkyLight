import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ utilityProcess: {} }))

import { detectModelFiles } from '../../src/main/speech/modelFiles'
import { downloadModel, isDownloaded } from '../../src/main/speech/modelDownload'
import { hintWords } from '../../src/main/speech/speechService'
import { createEndpointer, FRAME_MS } from '../../src/shared/speech'

describe('speech model folders', () => {
  it('recognises each layout, preferring the small files', () => {
    expect(
      detectModelFiles(['README.md', 'encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt'])
    ).toMatchObject({ family: 'transducer', joiner: 'joiner.int8.onnx' })
    expect(detectModelFiles(['encoder_model.ort', 'decoder_model_merged.ort', 'tokens.txt'])).toMatchObject({
      family: 'moonshine',
      decoder: 'decoder_model_merged.ort'
    })
    expect(
      detectModelFiles([
        'base.en-encoder.onnx',
        'base.en-encoder.int8.onnx',
        'base.en-decoder.onnx',
        'base.en-decoder.int8.onnx',
        'base.en-tokens.txt'
      ])
    ).toEqual({
      family: 'whisper',
      tokens: 'base.en-tokens.txt',
      encoder: 'base.en-encoder.int8.onnx',
      decoder: 'base.en-decoder.int8.onnx'
    })
  })
  it('turns down anything else', () => {
    expect(detectModelFiles([])).toBeNull()
    expect(detectModelFiles(['model.onnx', 'tokens.txt'])).toBeNull()
    expect(detectModelFiles(['encoder.onnx', 'decoder.onnx', 'joiner.onnx'])).toBeNull()
  })
})

describe('speech model download', () => {
  const content = Buffer.from('0123456789'.repeat(1000))
  const source = {
    repo: 'a/b',
    rev: 'c',
    files: [{ name: 'tokens.txt', bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') }]
  }
  let server: Server
  let host: string
  let dir: string
  let ranges: (string | undefined)[]
  let body: Buffer
  const run = (signal = new AbortController().signal, onProgress = (): void => {}): Promise<void> =>
    downloadModel(source, dir, signal, onProgress, host)

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'osl-model-'))
    ranges = []
    body = content
    server = createServer((req, res) => {
      ranges.push(req.headers.range)
      const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0)
      res.writeHead(from ? 206 : 200).end(body.subarray(from))
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    host = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  })
  afterEach(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('downloads once', async () => {
    const onProgress = vi.fn()
    await run(undefined, onProgress)
    expect(readFileSync(join(dir, 'tokens.txt'))).toEqual(content)
    expect(onProgress).toHaveBeenLastCalledWith(content.length, content.length)
    expect(isDownloaded(source, dir)).toBe(true)
    await run()
    expect(ranges).toEqual([undefined])
  })
  it('carries on with an interrupted file', async () => {
    writeFileSync(join(dir, 'tokens.txt.part'), content.subarray(0, 4000))
    await run()
    expect(ranges).toEqual(['bytes=4000-'])
    expect(readFileSync(join(dir, 'tokens.txt'))).toEqual(content)
  })
  it('rejects a damaged file, and starts over next time', async () => {
    body = Buffer.from(content.map((b) => b ^ 1))
    await expect(run()).rejects.toThrow('damaged')
    expect(existsSync(join(dir, 'tokens.txt.part'))).toBe(false)
    expect(isDownloaded(source, dir)).toBe(false)
    body = content
    await run()
    expect(isDownloaded(source, dir)).toBe(true)
  })
  it('stops when cancelled', async () => {
    const abort = new AbortController()
    abort.abort()
    await expect(run(abort.signal)).rejects.toThrow()
    expect(isDownloaded(source, dir)).toBe(false)
  })
})

describe('names to listen for', () => {
  it('splits them into words and leaves out the tiny ones', () => {
    expect(hintWords(['Grandma Sue', 'Jo', 'Zoë'], ['Costco run', 'To-Do'])).toEqual([
      'Grandma',
      'Sue',
      'Jo',
      'Zoë',
      'Costco',
      'run'
    ])
  })
})

describe('end of speech', () => {
  /** feeds [loudness, ms] stretches; returns the verdict and when it came */
  const listen = (...parts: [number, number][]): [string, number] => {
    const e = createEndpointer()
    let ms = 0
    for (const [rms, length] of parts)
      for (let i = 0; i < length; i += FRAME_MS) {
        ms += FRAME_MS
        const verdict = e.push(rms)
        if (verdict !== 'listening') return [verdict, ms]
      }
    return ['listening', ms]
  }
  it('waits through a pause, then stops after the sentence', () => {
    const [verdict, ms] = listen([0.002, 500], [0.1, 1500], [0.002, 1200], [0.1, 1500], [0.002, 5000])
    expect(verdict).toBe('done')
    expect(ms).toBeGreaterThan(6300)
    expect(ms).toBeLessThan(7300)
  })
  it('works over a steady background noise', () => {
    expect(listen([0.02, 500], [0.15, 2000], [0.02, 4000])[0]).toBe('done')
  })
  it('gives up when nobody talks', () => {
    expect(listen([0.003, 20000])).toEqual(['silent', 8000])
  })
  it('stops in the end even if it never gets quiet', () => {
    expect(listen([0.002, 500], [0.1, 60000])).toEqual(['done', 30000])
  })
})
