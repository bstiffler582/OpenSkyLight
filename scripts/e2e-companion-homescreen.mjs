// E2E: a paired iPhone's pairing must reach the home screen app. iOS gives that
// app its own empty storage and opens the address Safari showed when it was
// added. Stood in for here by windows with separate storage and a faked
// navigator.standalone; a real iPhone is still the final word.
import { cleanupUserData, launchApp, newUserData } from './e2e-lib.mjs'

const PORT = 8427
const base = `http://127.0.0.1:${PORT}/`
const userData = newUserData('osl-homescreen-')
const { app, page } = await launchApp({ userData })
try {
  await app.context().addInitScript(() => {
    const ua = navigator.userAgent
    if (ua.includes('FakeSafari') || ua.includes('FakeHomeApp')) {
      Object.defineProperty(navigator, 'standalone', { value: ua.includes('FakeHomeApp') })
    }
  })
  const issue = () =>
    page.evaluate(async () => (await window.osl.invoke('companion:issueToken', undefined)).data.url.split('#t=')[1])
  await page.evaluate(async (port) => {
    await window.osl.invoke('settings:set', { patch: { companion: { enabled: true, port } } })
    await new Promise((r) => setTimeout(r, 500)) // listen() is async
  }, PORT)

  const open = async (url, partition, userAgent) => {
    const opened = app.waitForEvent('window', { timeout: 10000 })
    await app.evaluate(({ BrowserWindow }, { url, partition, userAgent }) => {
      const win = new BrowserWindow({ width: 390, height: 760, webPreferences: { partition } })
      void win.loadURL(url, { userAgent })
    }, { url, partition, userAgent })
    return opened
  }
  const paired = (w) => w.getByRole('button', { name: /Agenda/ }).waitFor({ timeout: 5000 })
  const notPaired = (w) => w.getByText("isn't paired").waitFor({ timeout: 5000 })
  const manifests = (w) => w.locator('link[rel="manifest"]').count()

  // 1. Safari: paired by QR, the address keeps the token, and after a visit to the plain address too
  const first = await issue()
  const safari = await open(`${base}#t=${first}`, 'safari', 'FakeSafari')
  await paired(safari)
  await safari.goto('about:blank')
  await safari.goto(base)
  await paired(safari)
  if (safari.url() !== `${base}#t=${first}`) throw new Error(`Safari address lost the token: ${safari.url()}`)
  if (await manifests(safari)) throw new Error('iPhones must not get the manifest: its start_url replaces the address')

  // 2. the icon opens that address with empty storage: paired
  const homeApp = await open(safari.url(), 'homeapp', 'FakeHomeApp')
  await paired(homeApp)

  // 3. unpaired on the display: the icon's old token is refused; a pasted new link pairs it, and sticks
  await page.evaluate(() => window.osl.invoke('companion:unpairAll', undefined))
  await homeApp.reload()
  await notPaired(homeApp)
  await homeApp.screenshot({ path: 'shots/companion-homescreen-pair.png' })
  const second = await issue()
  await homeApp.getByPlaceholder('Paste the address').fill(base)
  await homeApp.getByRole('button', { name: 'Pair', exact: true }).click()
  await homeApp.getByText('has no pairing in it').waitFor({ timeout: 5000 })
  await homeApp.getByPlaceholder('Paste the address').fill(`${base}#t=${second}`)
  await homeApp.getByRole('button', { name: 'Pair', exact: true }).click()
  await paired(homeApp)
  await homeApp.goto('about:blank')
  await homeApp.goto(`${base}#t=${first}`) // the icon still opens its old address
  await paired(homeApp)
  await homeApp.waitForTimeout(500)
  await paired(homeApp)

  // 4. other browsers: token scrubbed from the address, manifest linked
  const android = await open(`${base}#t=${second}`, 'android', 'FakeAndroid')
  await paired(android)
  if (android.url() !== base) throw new Error(`token left in the address: ${android.url()}`)
  if ((await manifests(android)) !== 1) throw new Error('expected the manifest')

  console.log('COMPANION HOME SCREEN E2E PASS: pairing carries over, re-pairing by pasted link sticks, other browsers unchanged')
} finally {
  await app.close()
  cleanupUserData(userData)
}
