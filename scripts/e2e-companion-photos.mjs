// E2E: sending photos from the companion app to the screensaver folder. A
// phone-sized window (standing in for the phone browser) opens the Photos tab,
// uploads two photos with the same name and one fake image, and the files land
// in the folder under unique names, the fake is refused, the thumbnails render
// under the page's CSP, and the kiosk's screensaver lists the new photos.
import { _electron as electron } from 'playwright-core'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const userData = mkdtempSync(join(tmpdir(), 'osl-cphotos-'))
const photoFolder = mkdtempSync(join(tmpdir(), 'osl-cphotos-folder-'))
mkdirSync('shots', { recursive: true })
const PORT = 8425

// a real 1x1 PNG, so the thumbnail actually decodes
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

const app = await electron.launch({
  executablePath: electronPath,
  args: ['out/main/index.js', '--windowed'],
  env: { ...process.env, OSL_USER_DATA: userData }
})

try {
  const page = await app.firstWindow()
  await page.waitForSelector('[data-tile-type="todayEvents"]', { timeout: 15000 })

  const token = await page.evaluate(
    async ({ port, folder }) => {
      const inv = async (ch, p) => {
        const res = await window.osl.invoke(ch, p)
        if (!res.ok) throw new Error(`${ch}: ${res.error?.message}`)
        return res.data
      }
      await inv('settings:set', { patch: { companion: { enabled: true, port }, screensaver: { folder, idleMinutes: 60 } } })
      await new Promise((r) => setTimeout(r, 500)) // listen() is async
      return (await inv('companion:issueToken', undefined)).url.split('#t=')[1]
    },
    { port: PORT, folder: photoFolder }
  )

  await app.evaluate(({ BrowserWindow }, { port, token }) => {
    const win = new BrowserWindow({ width: 390, height: 760, show: true })
    void win.loadURL(`http://127.0.0.1:${port}/#t=${token}`)
  }, { port: PORT, token })
  const phone = await app.waitForEvent('window', { timeout: 10000 })
  const cspErrors = []
  phone.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) cspErrors.push(m.text())
  })

  await phone.getByRole('button', { name: /Photos/ }).click()
  await phone.waitForSelector('text=0 photos in the screensaver', { timeout: 10000 })

  await phone.locator('input[type=file]').setInputFiles([
    { name: 'image.png', mimeType: 'image/png', buffer: PNG },
    { name: 'image.png', mimeType: 'image/png', buffer: PNG },
    { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not really a photo') }
  ])
  await phone.waitForSelector('text=Not a supported image', { timeout: 10000 })
  await phone.waitForFunction(() => document.body.innerText.split('Added to the screensaver').length - 1 === 2, null, {
    timeout: 10000
  })
  await phone.waitForSelector('text=2 photos in the screensaver', { timeout: 10000 })

  const files = readdirSync(photoFolder).sort()
  if (files.join('|') !== 'image (2).png|image.png') throw new Error(`folder holds ${files.join(', ')}`)

  // the two real photos show thumbnails; the fake one can't, and is hidden rather than broken
  const thumbs = await phone.locator('img').evaluateAll((imgs) =>
    imgs.map((i) => (i.naturalWidth > 0 ? 'shown' : i.style.visibility === 'hidden' ? 'hidden' : 'broken'))
  )
  if (thumbs.sort().join(',') !== 'hidden,shown,shown') throw new Error(`thumbnails: ${thumbs.join(', ')}`)
  if (cspErrors.length) throw new Error(`CSP blocked something: ${cspErrors[0]}`)

  // the kiosk's screensaver now has both photos to show
  const listed = await page.evaluate(async () => (await window.osl.invoke('screensaver:listPhotos', undefined)).data)
  if (listed.length !== 2) throw new Error(`screensaver lists ${listed.length} photos`)

  await phone.screenshot({ path: 'shots/companion-photos.png' })
  console.log('COMPANION PHOTOS E2E PASS: upload from the phone, unique names, fakes refused, thumbnails, screensaver sees them')
} finally {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
  rmSync(photoFolder, { recursive: true, force: true })
}
