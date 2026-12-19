// E2E: star charts from a paired phone — add a chart, mark it until it fills,
// undo, reset, edit and delete, with the display (locked by a parent PIN)
// following along live. A phone-sized window stands in for the phone.
import { cleanupUserData, launchApp, newUserData } from './e2e-lib.mjs'

const PORT = 8426
const userData = newUserData('osl-companion-stars-')
const { app, page } = await launchApp({ userData })
try {
  const token = await page.evaluate(async (port) => {
    const inv = async (channel, payload) => {
      const res = await window.osl.invoke(channel, payload)
      if (!res.ok) throw new Error(`${channel}: ${res.error.message}`)
      return res.data
    }
    const emma = await inv('people:create', { name: 'Emma', color: '#46A758', role: 'child' })
    await inv('people:create', { name: 'Leo', color: '#0091FF', role: 'child' })
    await inv('chores:create', { title: 'Make bed', personId: emma.id, starsValue: 1, recurrence: { freq: 'daily' } })
    await inv('settings:set', { patch: { companion: { enabled: true, port } } })
    await new Promise((r) => setTimeout(r, 500)) // listen() is async
    const { url } = await inv('companion:issueToken', undefined)
    await inv('auth:setPin', { pin: '2468' })
    await inv('auth:lock', undefined)
    return url.split('#t=')[1]
  }, PORT)
  await page.getByRole('button', { name: 'Stars', exact: true }).click()

  const opened = app.waitForEvent('window', { timeout: 10000 })
  await app.evaluate(({ BrowserWindow }, url) => {
    void new BrowserWindow({ width: 390, height: 900, show: true }).loadURL(url)
  }, `http://127.0.0.1:${PORT}/#t=${token}`)
  const phone = await opened
  await phone.getByRole('button', { name: /Stars/ }).click()

  // 1. a chart for both kids: 2 marks, 5 bonus stars
  await phone.getByRole('button', { name: '+ New star chart' }).click()
  await phone.getByPlaceholder('e.g. Kind to others').fill('Kind to others')
  const form = phone.locator('form')
  await form.getByRole('button', { name: /Emma/ }).click()
  await form.getByRole('button', { name: /Leo/ }).click()
  for (let i = 0; i < 3; i++) await form.getByLabel('Fewer times').click()
  await phone.screenshot({ path: 'shots/companion-star-chart-editor.png' })
  await form.getByRole('button', { name: 'Add star chart' }).click()

  // 2. both screens follow each mark, with no PIN asked of the phone
  const onPhone = phone.getByTestId('star-chart').first()
  const onDisplay = page.getByTestId('star-chart').first()
  const both = async (text) => {
    await onPhone.getByText(text).waitFor({ timeout: 5000 })
    await onDisplay.getByText(text).waitFor({ timeout: 5000 })
  }
  await both('0 of 2 · 2 to go')
  const add = phone.getByLabel('Add a mark to Kind to others for Emma')
  await add.click()
  await both('1 of 2 · 1 to go')
  await phone.screenshot({ path: 'shots/companion-star-charts.png' })
  await add.click()
  await both('Full! +5 bonus')
  const balance = phone.locator('.tabular-nums').first()
  await balance.getByText('★ 7').waitFor({ timeout: 5000 })
  await phone.screenshot({ path: 'shots/companion-star-charts-full.png' })

  // 3. undo takes the stars back, unless they've been spent
  await phone.getByLabel('Undo the last mark on Kind to others for Emma').click()
  await both('1 of 2 · 1 to go')
  await balance.getByText('★ 1').waitFor({ timeout: 5000 })
  await add.click()
  await both('Full! +5 bonus')
  for (const left of [6, 5]) {
    await phone.getByLabel('Remove a star from Emma').click()
    await balance.getByText(`★ ${left}`).waitFor({ timeout: 5000 })
  }
  await balance.getByText('★ 5').waitFor({ timeout: 5000 })
  await phone.getByLabel('Undo the last mark on Kind to others for Emma').click()
  await onPhone.getByText('already been spent').waitFor({ timeout: 5000 })

  // 4. reset keeps the stars
  await phone.getByLabel('Reset Kind to others for Emma').click()
  await both('0 of 2 · 2 to go')
  await balance.getByText('★ 5').waitFor({ timeout: 5000 })

  // 5. edit, then delete (Leo's chart stays)
  await phone.getByLabel('Edit Kind to others for Emma').click()
  await form.getByLabel('More times').click()
  await form.getByRole('button', { name: 'Save' }).click()
  await both('0 of 3 · 3 to go')
  await phone.getByLabel('Edit Kind to others for Emma').click()
  await form.getByRole('button', { name: 'Delete' }).click()
  await form.getByRole('button', { name: 'Tap again to delete' }).click()
  await phone.getByLabel('Edit Kind to others for Emma').waitFor({ state: 'detached', timeout: 5000 })
  if ((await phone.getByTestId('star-chart').count()) !== 1) throw new Error("Leo's chart should remain")

  // the display itself is still locked throughout
  if (await page.evaluate(async () => (await window.osl.invoke('starCharts:list', undefined)).data.length) !== 1) {
    throw new Error('display should list one chart')
  }
  const locked = await page.evaluate(async () => {
    const [chart] = (await window.osl.invoke('starCharts:list', undefined)).data
    return (await window.osl.invoke('starCharts:mark', { id: chart.id })).error?.code
  })
  if (locked !== 'LOCKED') throw new Error(`marking on the display should be locked, got ${locked}`)

  console.log('COMPANION STAR CHARTS E2E PASS: added, marked, filled and paid, undone, reset, edited, deleted, display in step and locked')
} finally {
  // a set PIN makes close() wait on the "PIN to exit" prompt, so clear it first
  await page
    .evaluate(async () => {
      await window.osl.invoke('auth:verifyPin', { pin: '2468' })
      await window.osl.invoke('auth:setPin', { pin: null })
    })
    .catch(() => {})
  await app.close().catch(() => {})
  cleanupUserData(userData)
}
