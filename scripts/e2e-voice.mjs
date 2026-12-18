// E2E: voice — switched on in settings, it downloads a model (the small one, 141 MB),
// then a spoken sentence fills in the event editor or a list. Also: the model is kept
// across restarts, silence, a custom model folder, and a folder that isn't a model.
//   node scripts/e2e-voice.mjs              the built app
//   node scripts/e2e-voice.mjs --packaged   dist/win-unpacked
// Windows only: the sentences are spoken by its built-in voices into a fake microphone.
import { spawnSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { launchApp, newUserData, cleanupUserData } from './e2e-lib.mjs'

if (process.platform !== 'win32') {
  console.log('VOICE E2E SKIPPED: needs the Windows voices')
  process.exit(0)
}
const packaged = process.argv.includes('--packaged')
const userData = newUserData('osl-voice-')
const modelDir = join(userData, 'speech', 'moonshine-base')

/** Windows reads `text` into a WAV file; no text gives silence. */
function speak(name, text) {
  const file = join(userData, `${name}.wav`)
  const script = `Add-Type -AssemblyName System.Speech
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $s.SetOutputToWaveFile($env:OSL_WAV)
    $b = New-Object System.Speech.Synthesis.PromptBuilder
    $b.AppendBreak([TimeSpan]::FromSeconds(1))
    $b.AppendText($env:OSL_TEXT)
    $b.AppendBreak([TimeSpan]::FromSeconds(12))
    $s.Speak($b); $s.Dispose()`
  const run = spawnSync('powershell', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
    env: { ...process.env, OSL_WAV: file, OSL_TEXT: text }
  })
  if (run.status !== 0) throw new Error(`Could not make ${file}: ${run.stderr}`)
  return file
}
const launch = (wav) =>
  launchApp({
    userData,
    packaged,
    args: ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`]
  })
const expect = (got, want, what) => {
  if (JSON.stringify(got) !== JSON.stringify(want))
    throw new Error(`${what}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`)
}
const invoke = async (page, channel, payload) => {
  const res = await page.evaluate(([c, p]) => window.osl.invoke(c, p), [channel, payload])
  if (!res.ok) throw new Error(`${channel}: ${res.error.message}`)
  return res.data
}
const status = (page) => invoke(page, 'speech:getStatus')
async function waitForState(page, state, timeout = 60_000) {
  const end = Date.now() + timeout
  for (;;) {
    const now = await status(page)
    if (now.state === state) return now
    if (now.state === 'error' || Date.now() > end) throw new Error(`waiting for ${state}: ${JSON.stringify(now)}`)
    await page.waitForTimeout(200)
  }
}
const mic = (page) => page.getByLabel('Quick add')

let app
try {
  const event = speak('event', 'Dentist appointment for Emma tomorrow at 2 pm')
  const list = speak('list', 'Add milk and eggs to the grocery list')
  const silence = speak('silence', '')

  // --- off by default: typed, as before ---
  let page
  ;({ app, page } = await launch(event))
  await invoke(page, 'people:create', { name: 'Emma', color: '#46A758', role: 'child' })
  await invoke(page, 'lists:create', { name: 'Groceries', color: '#46A758', kind: 'grocery' })
  await page.reload()
  await page.waitForSelector('[data-app-ready="true"]')
  await mic(page).click()
  await page.getByPlaceholder('What would you like to add?').waitFor()
  expect(await page.locator('[data-listening]').count(), 0, 'listening while off')
  await page.getByRole('button', { name: 'Cancel' }).click()

  // --- switch it on: downloads, then gets ready ---
  await page.getByLabel('Settings').click()
  await page.getByRole('button', { name: 'General', exact: true }).click()
  await page.getByRole('button', { name: 'Moonshine', exact: true }).click()
  await page.getByRole('switch', { name: 'Voice' }).click()
  await page.waitForSelector('text=Downloading the speech model')
  await page.screenshot({ path: 'shots/voice-downloading.png' })
  await waitForState(page, 'ready', 10 * 60_000)
  await page.waitForSelector('text=Ready. Tap the microphone and talk.')
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'shots/voice-ready.png' })
  await page.getByLabel('Close').click()

  // --- an event: the editor opens by itself after the sentence ---
  await mic(page).click()
  await page.waitForSelector('[data-listening="listening"]')
  await page.waitForTimeout(2000)
  await page.screenshot({ path: 'shots/voice-listening.png' })
  await page.waitForSelector('text=New event', { timeout: 20_000 })
  expect(await page.getByPlaceholder("What's happening?").inputValue(), 'Dentist appointment', 'title')
  await page.screenshot({ path: 'shots/voice-event.png' })
  await app.close()

  // --- after a restart: no second download; a list item needs no more taps ---
  const before = statSync(join(modelDir, 'decoder_model_merged.ort')).mtimeMs
  ;({ app, page } = await launch(list))
  await waitForState(page, 'ready')
  expect(statSync(join(modelDir, 'decoder_model_merged.ort')).mtimeMs, before, 'model file')
  await mic(page).click()
  await page.waitForSelector('text=Added Milk and Eggs to Groceries', { timeout: 20_000 })
  await page.waitForSelector('[data-listening]', { state: 'detached' })
  await app.close()

  // --- silence ---
  ;({ app, page } = await launch(silence))
  await waitForState(page, 'ready')
  await mic(page).click()
  await page.waitForSelector('text=I didn’t hear anything.', { timeout: 15_000 })
  await page.screenshot({ path: 'shots/voice-silence.png' })
  await page.getByRole('button', { name: 'Type instead' }).click()
  await page.getByPlaceholder('What would you like to add?').waitFor()
  await page.getByRole('button', { name: 'Cancel' }).click()

  // --- your own model folder ---
  const custom = (folder) =>
    invoke(page, 'settings:set', { patch: { voice: { enabled: true, model: 'custom', folder } } })
  await custom(modelDir)
  await waitForState(page, 'ready')
  await custom(resolve('src'))
  const wrong = await status(page)
  expect(wrong.state, 'error', 'state for a folder without a model')
  if (!wrong.message.includes('doesn’t hold a speech model')) throw new Error(`message: ${wrong.message}`)
  await invoke(page, 'settings:set', { patch: { voice: { enabled: false, model: 'custom', folder: null } } })
  expect(await status(page), { state: 'off' }, 'switched off')

  console.log('VOICE E2E PASS: download, speech to event and list, kept after a restart, silence, custom folder')
} finally {
  await app?.close().catch(() => {})
  cleanupUserData(userData)
}
