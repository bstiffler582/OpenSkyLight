// Compares local speech-to-text models on recordings of quick-add sentences: how
// often each one gets the request right, how long it takes, and its memory use.
//
//   node scripts/speech-compare.mjs record            read the sentences into the microphone
//   node scripts/speech-compare.mjs                   compare every model (first run downloads ~1.7 GB)
//     --models moonshine-base,parakeet-v2             only these
//     --threads 4                                     CPU threads per model (default 4)
//     --dir <folder>                                  recordings (default speech.local/recordings)
//
// Everything it downloads, records or writes goes in speech.local/, which git ignores.
// To use your own names and sentences, copy speech-sentences.json there and edit it.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { cpus } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const SELF = fileURLToPath(import.meta.url)
const ROOT = resolve(dirname(SELF), '..')
const LOCAL = join(ROOT, 'speech.local')
const ENGINE = join(LOCAL, 'engine')
const ENGINE_VERSION = '2.0.4'
const RATE = 16000
const require = createRequire(import.meta.url)

// --- models -------------------------------------------------------------------

// Pinned revisions on Hugging Face; the checksums cover every large file.
const transducer = { encoder: 'encoder.int8.onnx', decoder: 'decoder.int8.onnx', joiner: 'joiner.int8.onnx' }
const MODELS = [
  {
    id: 'moonshine-tiny',
    license: 'MIT',
    repo: 'csukuangfj2/sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27',
    rev: 'd1e6c30921780b8508d04b492dfb3ce8a51605d4',
    config: { moonshine: { encoder: 'encoder_model.ort', mergedDecoder: 'decoder_model_merged.ort' } },
    sha256: {
      'encoder_model.ort': '94e90a4654fc45cdfedb77c4c08e1739f48862998e58fada384b25118134f221',
      'decoder_model_merged.ort': 'cf524c4862d36e9e5ab032eddc73637efd822d70e868ac575cf1a46e1e4708a0'
    }
  },
  {
    id: 'moonshine-base',
    license: 'MIT',
    repo: 'csukuangfj2/sherpa-onnx-moonshine-base-en-quantized-2026-02-27',
    rev: '8f4d6c58c03d40bcea40043bb7120a878f2bbef6',
    config: { moonshine: { encoder: 'encoder_model.ort', mergedDecoder: 'decoder_model_merged.ort' } },
    sha256: {
      'encoder_model.ort': '7c66495948d0d08ec1af454cd4b5514862ae6511e94712a60e6d83eaec8dc8cf',
      'decoder_model_merged.ort': 'd9d7b333af34bc552580576ddcf248a1c6c839e0d3b43b09afb9376ed009899d'
    }
  },
  {
    id: 'whisper-base',
    license: 'MIT',
    repo: 'csukuangfj/sherpa-onnx-whisper-base.en',
    rev: '59eea950fc76df2453efb57e6c0fd334548e8ffe',
    config: { whisper: { encoder: 'base.en-encoder.int8.onnx', decoder: 'base.en-decoder.int8.onnx' } },
    tokens: 'base.en-tokens.txt',
    sha256: {
      'base.en-encoder.int8.onnx': 'ef6b936f4c9b1d90a3b68634b60c4ed8576b26172b33c2535ec0e933c9edb823',
      'base.en-decoder.int8.onnx': 'f7162ad6db2dbef16cfaeaa7f945b9d7dd9c1b8d472f6aca82f2273d185e4d41'
    }
  },
  {
    id: 'parakeet-v2',
    license: 'CC-BY-4.0',
    repo: 'csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8',
    rev: '84b478d541cdbf0c296a7ab5f1e20a6f8f998114',
    config: { transducer, modelType: 'nemo_transducer' },
    sha256: {
      'encoder.int8.onnx': '92a10bd9c23936ea0566c29f963bc57c2a5df4261b6a8921c39abea66557ca8b',
      'decoder.int8.onnx': '4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41',
      'joiner.int8.onnx': '77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428'
    }
  },
  {
    id: 'parakeet-ultra',
    license: 'CC-BY-4.0',
    repo: 'csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-ultra-int8',
    rev: '402e1190ce85b9793118ee223db21fb0d12f52db',
    config: { transducer, modelType: 'nemo_transducer' },
    sha256: {
      'encoder.int8.onnx': 'b43072e1b721f18a3df03fcfeb763ff7c4debdf29843598a3aba2f703e2780a3',
      'decoder.int8.onnx': '1fab98fe6c12aded87d2da66272cc9e148d0a0044ce3850a12fe56302ec4a922',
      'joiner.int8.onnx': '8a71aaccfdba3d451775507a889afd2257d2e754463fd81095a8c8f290f924c2'
    }
  }
]
// Cohere Transcribe 2.0 Nano (Apache-2.0) is worth adding once a sherpa-onnx-node newer
// than 2.0.4 is out: 2.0.4 loads it but hears nothing.

// Parakeet can also be told which names to expect (the family's and the lists').
for (const id of ['parakeet-v2', 'parakeet-ultra']) {
  const at = MODELS.findIndex((m) => m.id === id)
  MODELS.splice(at + 1, 0, { ...MODELS[at], id: `${id}+names`, hints: true })
}

const modelDir = (m) => join(LOCAL, 'models', basename(m.repo))

async function sha256(file) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(file), hash)
  return hash.digest('hex')
}

async function download(m) {
  const dir = modelDir(m)
  mkdirSync(dir, { recursive: true })
  for (const file of [m.tokens ?? 'tokens.txt', ...Object.keys(m.sha256)]) {
    const path = join(dir, file)
    if (existsSync(path)) continue // only complete, checked files get their final name
    const res = await fetch(`https://huggingface.co/${m.repo}/resolve/${m.rev}/${file}`)
    if (!res.ok) throw new Error(`Downloading ${m.id} ${file}: HTTP ${res.status}`)
    const mb = Math.round(Number(res.headers.get('content-length') ?? 0) / 1e6)
    console.log(`  downloading ${m.id}: ${file}${mb ? ` (${mb} MB)` : ''}`)
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${path}.part`))
    if (m.sha256[file] && (await sha256(`${path}.part`)) !== m.sha256[file]) {
      rmSync(`${path}.part`)
      throw new Error(`${m.id} ${file}: checksum mismatch`)
    }
    renameSync(`${path}.part`, path)
  }
}

function installEngine() {
  const pkg = join(ENGINE, 'node_modules', 'sherpa-onnx-node', 'package.json')
  if (existsSync(pkg) && JSON.parse(readFileSync(pkg, 'utf8')).version === ENGINE_VERSION) return
  console.log('  installing the speech engine')
  mkdirSync(ENGINE, { recursive: true })
  writeFileSync(join(ENGINE, 'package.json'), '{ "private": true }\n')
  // one command string: npm is a .cmd file on Windows, which needs a shell
  const npm = spawnSync(`npm install --ignore-scripts --no-audit --no-fund sherpa-onnx-node@${ENGINE_VERSION}`, {
    cwd: ENGINE,
    shell: true,
    stdio: ['ignore', 'ignore', 'inherit']
  })
  if (npm.status !== 0) throw new Error('Could not install sherpa-onnx-node')
}

// --- one model, in its own process so load time and memory are its own -----------

async function runModel(job) {
  const m = MODELS.find((x) => x.id === job.model)
  const dir = modelDir(m)
  const at = (file) => join(dir, file)
  const sherpa = createRequire(join(ENGINE, 'package.json'))('sherpa-onnx-node')

  const modelConfig = { tokens: at(m.tokens ?? 'tokens.txt'), numThreads: job.threads, provider: 'cpu', debug: 0 }
  for (const [key, value] of Object.entries(m.config))
    modelConfig[key] =
      typeof value === 'string' ? value : Object.fromEntries(Object.entries(value).map(([k, file]) => [k, at(file)]))
  const config = { featConfig: { sampleRate: RATE, featureDim: 80 }, modelConfig }
  if (m.hints) {
    // the release has no bpe.vocab; equal scores make it match the longest token
    const vocab = readFileSync(modelConfig.tokens, 'utf8').split('\n').filter((l) => l.trim())
    modelConfig.bpeVocab = at('bpe.vocab')
    writeFileSync(modelConfig.bpeVocab, vocab.map((l) => `${l.split(' ')[0]}\t-1.0\n`).join(''))
    modelConfig.modelingUnit = 'bpe'
    config.decodingMethod = 'modified_beam_search'
    config.hotwordsScore = 2.0
  }

  let start = performance.now()
  const recognizer = new sherpa.OfflineRecognizer(config)
  const loadMs = performance.now() - start
  const transcribe = (samples) => {
    const stream = m.hints ? recognizer.createStream(job.hints.join('/')) : recognizer.createStream()
    stream.acceptWaveform({ sampleRate: RATE, samples })
    recognizer.decode(stream)
    return recognizer.getResult(stream).text.trim()
  }

  const clips = job.clips.map((file) => new Float32Array(new Uint8Array(readFileSync(file)).buffer))
  transcribe(clips[0]) // the first run is slower; the app would do this at startup
  const results = clips.map((samples) => {
    start = performance.now()
    const text = transcribe(samples)
    return { text, ms: performance.now() - start }
  })
  process.send({ loadMs, peakMB: process.resourceUsage().maxRSS / 1024, results })
}

function spawnModel(job) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [SELF, '--worker'], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] })
    let answer
    child.on('message', (m) => (answer = m))
    child.on('error', fail)
    child.on('close', (code) => (answer ? done(answer) : fail(new Error(`stopped with exit code ${code}`))))
    child.send(job)
  })
}

// --- scoring --------------------------------------------------------------------

async function loadParser() {
  const { build } = await import('esbuild')
  const outfile = join(LOCAL, 'parser.mjs')
  await build({
    stdin: {
      contents: `export { parseQuickAdd } from './src/shared/quickAdd'; export { DateTime } from 'luxon'`,
      resolveDir: ROOT
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile
  })
  return import(pathToFileURL(outfile).href)
}

/** What the app would do, leaving out the sentence itself and differences in case, spaces or punctuation. */
function essence(request) {
  const plain = (v) =>
    typeof v === 'string'
      ? v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
      : Array.isArray(v)
        ? v.map(plain)
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'text' && k !== 'check').map(([k, x]) => [k, plain(x)]))
          : v
  return plain(request)
}

/** Which parts of the request differ: ["title", "date"] */
function differences(want, got) {
  if (want.kind !== got.kind) return [`understood as ${got.kind}, not ${want.kind}`]
  const a = want.draft ?? want
  const b = got.draft ?? got
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
}

const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)]

// --- comparing --------------------------------------------------------------------

function loadSentences() {
  const own = join(LOCAL, 'speech-sentences.json')
  return JSON.parse(readFileSync(existsSync(own) ? own : join(ROOT, 'scripts', 'speech-sentences.json'), 'utf8'))
}

const findRecording = (dir, id) =>
  existsSync(dir) ? readdirSync(dir).find((f) => basename(f, extname(f)) === id) : undefined

async function compare({ models: wanted, threads, dir }) {
  const unknown = wanted?.filter((id) => !MODELS.some((m) => m.id === id)) ?? []
  if (unknown.length) throw new Error(`Unknown model ${unknown.join(', ')}. Choose from: ${MODELS.map((m) => m.id).join(', ')}`)
  const models = MODELS.filter((m) => !wanted || wanted.includes(m.id))
  const set = loadSentences()
  const cases = set.sentences.flatMap((s) => {
    const file = findRecording(dir, s.id)
    return file ? [{ ...s, file: join(dir, file) }] : []
  })
  if (cases.length === 0) throw new Error(`No recordings in ${dir}. Make some with: node scripts/speech-compare.mjs record`)
  console.log(`${cases.length} of ${set.sentences.length} sentences recorded`)

  installEngine()
  for (const m of models) await download(m)

  // everything the models hear: 16 kHz mono floats, from whatever format was recorded
  const ffmpeg = require('ffmpeg-static')
  const pcmDir = join(LOCAL, 'pcm')
  mkdirSync(pcmDir, { recursive: true })
  let audioSeconds = 0
  for (const c of cases) {
    c.pcm = join(pcmDir, `${c.id}.f32`)
    const run = spawnSync(ffmpeg, ['-v', 'error', '-y', '-i', c.file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', c.pcm], { encoding: 'utf8' })
    if (run.status !== 0) throw new Error(`Could not read ${c.file}: ${run.stderr || run.error}`)
    audioSeconds += statSync(c.pcm).size / 4 / RATE
  }

  // a fixed clock, so "tomorrow" means the same in every run
  const { parseQuickAdd, DateTime } = await loadParser()
  const options = {
    people: set.people.map((name) => ({ id: name, name })),
    lists: set.lists.map((l) => ({ id: l.name, ...l })),
    now: DateTime.fromISO('2026-06-10T15:00', { zone: 'America/Chicago' })
  }
  const request = (text) => essence(parseQuickAdd(text, options))
  for (const c of cases) c.want = request(c.text)

  // single words: "Costco run" as one hint would not help with "the Costco list"
  const names = [...set.people, ...set.lists.map((l) => l.name)].join(' ')
  const hints = [...new Set(names.match(/[\p{L}\p{N}']{3,}/gu))]

  const report = { date: new Date().toISOString(), cpu: cpus()[0].model.trim(), threads, clips: cases.length, models: [] }
  for (const m of models) {
    console.log(`  running ${m.id}`)
    try {
      const run = await spawnModel({
        model: m.id,
        threads,
        clips: cases.map((c) => c.pcm),
        hints
      })
      if (run.results.every((r) => !r.text)) throw new Error('heard nothing in any recording')
      const results = cases.map((c, i) => {
        const { text, ms } = run.results[i]
        const got = request(text)
        return { id: c.id, said: c.text, heard: text, ms: Math.round(ms), wrong: differences(c.want, got), want: c.want, got }
      })
      const times = results.map((r) => r.ms)
      report.models.push({
        id: m.id,
        license: m.license,
        right: results.filter((r) => r.wrong.length === 0).length,
        medianMs: percentile(times, 0.5),
        slowestMs: Math.max(...times),
        loadMs: Math.round(run.loadMs),
        peakMB: Math.round(run.peakMB),
        downloadMB: Math.round(Object.keys(m.sha256).reduce((n, f) => n + statSync(join(modelDir(m), f)).size, 0) / 1e6),
        results
      })
    } catch (e) {
      console.error(`  ${m.id} failed: ${e.message}`)
      report.models.push({ id: m.id, error: e.message })
    }
  }

  console.log(`\n${report.cpu}, ${threads} threads, clips average ${(audioSeconds / cases.length).toFixed(1)} s\n`)
  const ran = report.models.filter((m) => !m.error)
  for (const m of ran) {
    const misses = m.results.filter((r) => r.wrong.length)
    if (misses.length) console.log(m.id)
    for (const r of misses) console.log(`  ${r.id} said:  ${r.said}\n     heard: ${r.heard || '(nothing)'}\n     wrong: ${r.wrong.join(', ')}`)
  }
  console.log()
  console.table(
    Object.fromEntries(
      ran.map((m) => [
        m.id,
        {
          'right request': `${m.right}/${cases.length}`,
          'typical wait (ms)': m.medianMs,
          'longest wait (ms)': m.slowestMs,
          'load (ms)': m.loadMs,
          'memory (MB)': m.peakMB,
          'download (MB)': m.downloadMB
        }
      ])
    )
  )
  const out = join(LOCAL, 'results', `${report.date.replace(/[:.]/g, '-')}.json`)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(report, null, 2))
  console.log(`Every transcript: ${out}`)
  if (ran.length < report.models.length) process.exitCode = 1
}

// --- recording --------------------------------------------------------------------

const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Record sentences</title>
<style>
  body { font: 18px system-ui, sans-serif; max-width: 720px; margin: 8vh auto; padding: 0 24px; color: #222; background: #faf8f5 }
  #text { font-size: 34px; line-height: 1.3; min-height: 3.9em; margin: 24px 0 }
  button { font: inherit; padding: 12px 22px; border-radius: 10px; border: 1px solid #bbb; background: #fff; cursor: pointer; margin-right: 8px }
  #rec { background: #2f6f5e; color: #fff; border-color: #2f6f5e }
  #rec.on { background: #b3362b; border-color: #b3362b }
  audio { display: block; margin-top: 24px; width: 100% } audio:not([src]) { visibility: hidden }
  #note { color: #666 }
</style>
<div id="count"></div><div id="text"></div>
<button id="rec">Record</button><button id="back">Back</button><button id="next">Next</button>
<audio id="play" controls></audio>
<p id="note" role="status">Press Record (or the space bar), say the sentence the way you normally would, then press it again.</p>
<script>
const $ = (id) => document.getElementById(id)
let items = [], at = 0, recorder = null, busy = false
const note = (t) => { $('note').textContent = t }
function show() {
  const s = items[at], done = items.filter((x) => x.done).length
  $('count').textContent = 'Sentence ' + (at + 1) + ' of ' + items.length + ' · ' + done + ' recorded'
  $('text').textContent = s.text
  $('rec').textContent = s.done ? 'Record again' : 'Record'
  $('back').disabled = at === 0; $('next').disabled = at === items.length - 1
  if (s.done) $('play').src = '/audio/' + s.id + '?' + Date.now(); else $('play').removeAttribute('src')
}
async function toggle() {
  if (busy) return
  if (recorder) { recorder.stop(); return }
  busy = true
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true })
    const parts = [], s = items[at]
    const r = new MediaRecorder(mic, { audioBitsPerSecond: 256000 })
    r.ondataavailable = (e) => parts.push(e.data)
    r.onstop = async () => {
      busy = true; recorder = null; $('rec').classList.remove('on'); mic.getTracks().forEach((t) => t.stop())
      try {
        const res = await fetch('/audio/' + s.id, { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: new Blob(parts) })
        if (!res.ok) throw new Error(await res.text())
        s.done = true
        note(items.every((x) => x.done) ? 'All recorded. You can close this page.' : 'Saved. Press Next, or record it again.')
      } catch (e) { note('Not saved: ' + e.message) }
      busy = false; $('back').disabled = $('next').disabled = false; show()
    }
    r.onstart = () => { $('rec').textContent = 'Stop'; $('rec').classList.add('on'); note('Listening…') }
    $('back').disabled = $('next').disabled = true
    r.start(); recorder = r
  } catch (e) { note('No microphone: ' + e.message) }
  busy = false
}
$('rec').onclick = toggle
$('next').onclick = () => { at++; show() }
$('back').onclick = () => { at--; show() }
addEventListener('keydown', (e) => {
  if (e.repeat) return
  if (e.code === 'Space') { e.preventDefault(); toggle() }
  if (e.code === 'ArrowRight' && !$('next').disabled) $('next').click()
  if (e.code === 'ArrowLeft' && !$('back').disabled) $('back').click()
})
addEventListener('keyup', (e) => { if (e.code === 'Space') e.preventDefault() }) // or a focused button fires too
fetch('/sentences').then((r) => r.json()).then((x) => { items = x; at = Math.max(0, x.findIndex((s) => !s.done)); show() })
</script></html>`

function record({ dir }) {
  const { sentences } = loadSentences()
  mkdirSync(dir, { recursive: true })
  const server = createServer(async (req, res) => {
    const origin = `http://localhost:${server.address().port}`
    // only this page: not other sites open in the same browser
    if (`http://${req.headers.host}` !== origin || (req.headers.origin && req.headers.origin !== origin)) return res.writeHead(403).end()
    const path = req.url.split('?')[0]
    const sentence = sentences.find((s) => path === `/audio/${s.id}`)
    try {
      if (path === '/') res.setHeader('content-type', 'text/html').end(PAGE)
      else if (path === '/sentences') res.end(JSON.stringify(sentences.map((s) => ({ ...s, done: !!findRecording(dir, s.id) }))))
      else if (sentence && req.method === 'POST') {
        const part = join(dir, `${sentence.id}.recording.part`)
        await pipeline(req, createWriteStream(part))
        const old = findRecording(dir, sentence.id)
        if (old) rmSync(join(dir, old))
        renameSync(part, join(dir, `${sentence.id}.webm`))
        res.end()
      } else if (sentence && findRecording(dir, sentence.id)) res.end(readFileSync(join(dir, findRecording(dir, sentence.id))))
      else res.writeHead(404).end()
    } catch (e) {
      console.error(e)
      if (!res.headersSent) res.writeHead(500)
      res.end(e.message)
    }
  })
  server.listen(Number(process.env.PORT ?? 0), 'localhost', () => {
    const url = `http://localhost:${server.address().port}`
    console.log(`Recording page: ${url}\nRecordings go to ${dir}\nPress Ctrl+C here when you're done.`)
    if (process.env.NO_OPEN) return
    const [cmd, ...args] = process.platform === 'win32' ? ['explorer.exe', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url]
    spawn(cmd, args, { stdio: 'ignore' }).on('error', () => {})
  })
}

// --- start --------------------------------------------------------------------------

if (process.argv[2] === '--worker') {
  process.once('message', async (job) => {
    await runModel(job)
    process.disconnect()
  })
} else {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { models: { type: 'string' }, threads: { type: 'string', default: '4' }, dir: { type: 'string' } }
    })
    const threads = Number(values.threads)
    if (!Number.isInteger(threads) || threads < 1) throw new Error('--threads must be a whole number')
    const dir = resolve(values.dir ?? join(LOCAL, 'recordings'))
    if (positionals[0] === 'record') record({ dir })
    else if (positionals.length) throw new Error(`Unknown command ${positionals[0]}`)
    else await compare({ models: values.models?.split(','), threads, dir })
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
