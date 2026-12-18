import { createHash } from 'crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'fs'
import { join } from 'path'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import type { SpeechModelId } from '@shared/speech'
import { AppError } from '../services/errors'

interface ModelSource {
  /** a Hugging Face repository at a fixed revision */
  repo: string
  rev: string
  files: { name: string; bytes: number; sha256: string }[]
}

export const MODEL_SOURCES: Record<SpeechModelId, ModelSource> = {
  'parakeet-ultra': {
    repo: 'csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-ultra-int8',
    rev: '402e1190ce85b9793118ee223db21fb0d12f52db',
    files: [
      { name: 'tokens.txt', bytes: 93939, sha256: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d' },
      { name: 'decoder.int8.onnx', bytes: 11845274, sha256: '1fab98fe6c12aded87d2da66272cc9e148d0a0044ce3850a12fe56302ec4a922' },
      { name: 'joiner.int8.onnx', bytes: 6355277, sha256: '8a71aaccfdba3d451775507a889afd2257d2e754463fd81095a8c8f290f924c2' },
      { name: 'encoder.int8.onnx', bytes: 652282345, sha256: 'b43072e1b721f18a3df03fcfeb763ff7c4debdf29843598a3aba2f703e2780a3' }
    ]
  },
  'moonshine-base': {
    repo: 'csukuangfj2/sherpa-onnx-moonshine-base-en-quantized-2026-02-27',
    rev: '8f4d6c58c03d40bcea40043bb7120a878f2bbef6',
    files: [
      { name: 'tokens.txt', bytes: 549350, sha256: '2870d843e14c1e187bf1913a521562a63b53933814bd7f2145120468f494a049' },
      { name: 'encoder_model.ort', bytes: 31326816, sha256: '7c66495948d0d08ec1af454cd4b5514862ae6511e94712a60e6d83eaec8dc8cf' },
      { name: 'decoder_model_merged.ort', bytes: 109424400, sha256: 'd9d7b333af34bc552580576ddcf248a1c6c839e0d3b43b09afb9376ed009899d' }
    ]
  }
}

async function sha256(path: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

/** A file only gets its final name once it's complete and checked. */
export function isDownloaded(source: ModelSource, dir: string): boolean {
  return source.files.every((f) => existsSync(join(dir, f.name)))
}

/** Downloads whatever is missing; an interrupted file carries on where it stopped. */
export async function downloadModel(
  source: ModelSource,
  dir: string,
  signal: AbortSignal,
  onProgress: (received: number, total: number) => void,
  host = 'https://huggingface.co'
): Promise<void> {
  mkdirSync(dir, { recursive: true })
  const total = source.files.reduce((n, f) => n + f.bytes, 0)
  let finished = 0
  for (const file of source.files) {
    const path = join(dir, file.name)
    if (!existsSync(path)) {
      const part = `${path}.part`
      let have = existsSync(part) ? statSync(part).size : 0
      if (have > file.bytes) have = 0
      if (have < file.bytes) {
        const res = await fetch(`${host}/${source.repo}/resolve/${source.rev}/${file.name}`, {
          signal,
          headers: have > 0 ? { Range: `bytes=${have}-` } : {}
        })
        if (!res.ok || !res.body) throw new AppError('DOWNLOAD', `The download site answered with an error (${res.status})`)
        if (res.status !== 206) have = 0 // it sent the whole file
        let received = have
        const body = Readable.fromWeb(res.body as import('stream/web').ReadableStream)
        body.on('data', (chunk: Buffer) => onProgress(finished + (received += chunk.length), total))
        await pipeline(body, createWriteStream(part, { flags: have > 0 ? 'a' : 'w' }), { signal })
      }
      if ((await sha256(part)) !== file.sha256) {
        rmSync(part, { force: true })
        throw new AppError('DOWNLOAD', 'The download was damaged. Please try again.')
      }
      signal.throwIfAborted()
      renameSync(part, path)
    }
    finished += file.bytes
    onProgress(finished, total)
  }
}
