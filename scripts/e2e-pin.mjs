// E2E: set a parental PIN through the UI, verify settings lock behind it,
// reject a wrong PIN, and accept the right one. Then exit from Settings.
import { _electron as electron } from 'playwright-core'
import { launchApp, waitForBoot } from './e2e-lib.mjs'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const userData = mkdtempSync(join(tmpdir(), 'osl-pin-'))

const app = await electron.launch({
  executablePath: electronPath,
  args: ['out/main/index.js', '--windowed'],
  env: { ...process.env, OSL_USER_DATA: userData }
})

try {
  const page = await app.firstWindow()
  await waitForBoot(page)

  const pad = () => page.locator('.animate-pop').last()
  const tap = async (key) => pad().getByRole('button', { name: key, exact: true }).click()
  const enterPin = async (digits) => {
    for (const d of digits) await tap(d)
    await tap('OK')
  }

  // 1. no PIN yet — settings open directly; set PIN 2468 (entered twice)
  await page.getByLabel('Settings').click()
  await page.getByRole('button', { name: 'General', exact: true }).click()
  await page.getByRole('button', { name: 'Set PIN' }).click()
  await enterPin('2468')
  await page.waitForSelector('text=Enter it once more', { timeout: 5000 })
  await enterPin('2468')
  await page.waitForSelector('text=Change PIN', { timeout: 5000 })
  await page.getByLabel('Close').click()

  // 2. gear now prompts for the PIN
  await page.getByLabel('Settings').click()
  await page.waitForSelector('text=Enter parent PIN', { timeout: 5000 })

  // 3. wrong PIN is rejected
  await enterPin('9999')
  await page.waitForSelector('text=Wrong PIN', { timeout: 5000 })

  // 4. correct PIN opens settings
  await enterPin('2468')
  await page.waitForSelector('text=Settings', { timeout: 5000 })
  await page.waitForSelector('text=Family', { timeout: 5000 })

  // 5. with a PIN set, quitting goes through the quit guard: quit with the PIN
  const closed = app.waitForEvent('close')
  const quit = await page.evaluate(() => window.osl.invoke('app:quit', { pin: '2468' }))
  if (!quit.ok || !quit.data.valid) throw new Error(`app:quit with PIN failed: ${JSON.stringify(quit)}`)
  await Promise.race([closed, new Promise((_, rej) => setTimeout(() => rej(new Error('app did not quit with PIN')), 10000))])

} finally {
  // the quit guard blocks a plain close() while a PIN is set; kill instead so a
  // failed run never hangs on the "enter PIN to exit" prompt
  // (app.process() throws once the app has already quit)
  try {
    const proc = app.process()
    if (proc.exitCode === null && proc.signalCode === null) proc.kill()
  } catch {}
  await app.close().catch(() => {})
}

// 6. relaunched with the PIN still set: Settings → General → Exit app quits
// without asking for it twice, and the channel behind it refuses while locked
const second = await launchApp({ userData })
try {
  const { page } = second
  const refused = await page.evaluate(() => window.osl.invoke('app:exit', undefined))
  if (refused.ok || refused.error.code !== 'LOCKED') throw new Error(`app:exit while locked: ${JSON.stringify(refused)}`)

  await page.getByLabel('Settings').click()
  await page.waitForSelector('text=Enter parent PIN', { timeout: 5000 })
  const pad = page.locator('.animate-pop').last()
  for (const key of ['2', '4', '6', '8', 'OK']) await pad.getByRole('button', { name: key, exact: true }).click()
  await page.getByRole('button', { name: 'General', exact: true }).click()
  const exit = page.getByRole('button', { name: 'Exit app', exact: true })
  await exit.scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'shots/settings-exit.png' })
  await exit.click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.getByText('Exit the app?').waitFor({ state: 'detached', timeout: 5000 })
  await exit.click()
  await page.getByText('Exit the app?').waitFor({ timeout: 5000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'shots/settings-exit-confirm.png' })
  const closed = second.app.waitForEvent('close')
  await page.getByRole('button', { name: 'Exit', exact: true }).click()
  await Promise.race([closed, new Promise((_, rej) => setTimeout(() => rej(new Error('Exit app did not quit')), 10000))])

  console.log('PIN E2E PASS: lock set, wrong PIN rejected, correct PIN unlocks, PIN quits, exit from Settings')
} finally {
  // still running only if a step failed: quit with the PIN so nothing is left behind
  await second.page.evaluate(() => window.osl.invoke('app:quit', { pin: '2468' })).catch(() => {})
  await second.app.close().catch(() => {})
  rmSync(userData, { recursive: true, force: true })
}
