// E2E: star charts through the real UI — create one for two kids in Settings,
// mark it behind the parent PIN (a star each) until it fills and pays its bonus,
// undo, then reset it.
import { cleanupUserData, launchApp, newUserData } from './e2e-lib.mjs'

const userData = newUserData('osl-star-charts-')
const { app, page } = await launchApp({ userData })
try {
  await page.setViewportSize({ width: 1600, height: 900 }).catch(() => {})
  await page.evaluate(async () => {
    const inv = async (channel, payload) => {
      const res = await window.osl.invoke(channel, payload)
      if (!res.ok) throw new Error(`${channel}: ${res.error.message}`)
      return res.data
    }
    const emma = await inv('people:create', { name: 'Emma', color: '#46A758', role: 'child' })
    const leo = await inv('people:create', { name: 'Leo', color: '#0091FF', role: 'child' })
    for (const p of [emma, leo]) {
      await inv('chores:create', { title: 'Make bed', personId: p.id, starsValue: 1, recurrence: { freq: 'daily' }, routine: 'morning' })
      await inv('chores:create', { title: 'Set the table', personId: p.id, starsValue: 2, recurrence: { freq: 'daily' }, routine: 'evening' })
    }
  })

  // 1. a chart for both kids: 3 marks, 5 bonus stars
  const sheet = page.locator('.animate-sheet-down')
  await page.getByLabel('Settings').click()
  await sheet.getByRole('button', { name: 'Stars', exact: true }).click()
  await page.getByRole('button', { name: 'Add star chart' }).click()
  await page.getByPlaceholder('e.g. Kind to others').fill('Kind to others')
  const dialog = page.locator('.animate-pop').last()
  await dialog.getByRole('button', { name: 'Emma', exact: true }).click()
  await dialog.getByRole('button', { name: 'Leo', exact: true }).click()
  for (let i = 0; i < 2; i++) await dialog.getByRole('button', { name: '−', exact: true }).first().click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await sheet.getByText('Emma · 0 of 3').waitFor({ timeout: 5000 })
  await sheet.getByText('Leo · 0 of 3').waitFor({ timeout: 5000 })
  await page.screenshot({ path: 'shots/star-charts-settings.png' })
  await page.getByLabel('Close').click()

  await page.evaluate(async () => {
    await window.osl.invoke('auth:setPin', { pin: '2468' })
    await window.osl.invoke('auth:lock', undefined)
  })

  // 2. the Stars page shows both halves
  await page.getByRole('button', { name: 'Stars', exact: true }).click()
  await page.getByRole('heading', { name: 'Star charts' }).waitFor({ timeout: 5000 })
  await page.getByRole('heading', { name: "Today's chores" }).waitFor({ timeout: 5000 })
  const emma = page.getByTestId('star-chart').first()

  // 3. marking asks for the PIN: cancelled = no mark, wrong = refused, right = marked
  const add = page.getByLabel('Add a mark to Kind to others for Emma')
  const pinPrompt = page.getByText('Enter parent PIN')
  const enterPin = async (digits) => {
    const pad = page.locator('.animate-pop.relative').last()
    for (const d of digits) await pad.getByRole('button', { name: d, exact: true }).click()
    await pad.getByRole('button', { name: 'OK', exact: true }).click()
  }
  await add.click()
  await pinPrompt.waitFor({ timeout: 5000 })
  await page.mouse.click(5, 500) // backdrop
  await pinPrompt.waitFor({ state: 'detached', timeout: 5000 })
  await emma.getByText('0 of 3 · 3 to go').waitFor({ timeout: 5000 })
  await add.click()
  await enterPin('9999')
  await page.getByText('Wrong PIN').waitFor({ timeout: 5000 })
  await enterPin('2468')
  await emma.getByText('1 of 3 · 2 to go').waitFor({ timeout: 5000 })

  // 4. unlocked now: two more marks fill it: 3 stars + 5 bonus
  await add.click()
  await emma.getByText('2 of 3 · 1 to go').waitFor({ timeout: 5000 })
  await page.screenshot({ path: 'shots/star-charts.png' })
  await add.click()
  await emma.getByText('Full! +5 bonus').waitFor({ timeout: 5000 })
  const balance = async (want) => {
    const got = await page.evaluate(async () => {
      const kid = (await window.osl.invoke('people:list', undefined)).data.find((p) => p.name === 'Emma')
      const all = (await window.osl.invoke('stars:balances', undefined)).data
      return all.find((b) => b.personId === kid.id)?.balance ?? 0
    })
    if (got !== want) throw new Error(`balance ${got}, expected ${want}`)
  }
  await balance(8)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'shots/star-charts-full.png' })

  // 5. undo takes the star and the bonus back; marking again pays again
  await page.getByLabel('Undo the last mark on Kind to others for Emma').click()
  await emma.getByText('2 of 3 · 1 to go').waitFor({ timeout: 5000 })
  await balance(2)
  await add.click()
  await emma.getByText('Full! +5 bonus').waitFor({ timeout: 5000 })

  // 6. leaving the page locks again, so the reset needs the PIN
  await page.getByRole('button', { name: 'Lists', exact: true }).click()
  // (polled from here: waitForFunction doesn't await an async predicate)
  const unlocked = () => page.evaluate(async () => (await window.osl.invoke('auth:getStatus', undefined)).data.unlocked)
  const deadline = Date.now() + 5000
  while (await unlocked()) {
    if (Date.now() > deadline) throw new Error('still unlocked after leaving the Stars page')
    await page.waitForTimeout(100)
  }
  await page.getByRole('button', { name: 'Stars', exact: true }).click()
  await page.getByLabel('Reset Kind to others for Emma').click()
  await pinPrompt.waitFor({ timeout: 5000 })
  await enterPin('2468')
  await emma.getByText('0 of 3 · 3 to go').waitFor({ timeout: 5000 })
  await balance(8)

  // 7. the Home tile: add it through the sheet, then watch it follow a mark
  await page.evaluate(async () => {
    const inv = async (channel, payload) => {
      const res = await window.osl.invoke(channel, payload)
      if (!res.ok) throw new Error(`${channel}: ${res.error.message}`)
      return res.data
    }
    const ids = (await inv('people:list', undefined)).map((p) => p.id)
    const make = (title, goal, personIds = ids) => inv('starCharts:create', { title, personIds, goal, bonusStars: 5 })
    const good = await make('Good listener', 5)
    await make('Helps without being asked', 10)
    await make('Brave at the dentist and other new places', 5)
    const [reading] = await make('Reading', 20, [ids[0]])
    for (let i = 0; i < 5; i++) await inv('starCharts:mark', { id: good[0].id })
    for (let i = 0; i < 2; i++) await inv('starCharts:mark', { id: good[1].id })
    for (let i = 0; i < 8; i++) await inv('starCharts:mark', { id: reading.id })
    const { homeLayout } = await inv('settings:getAll', undefined)
    await inv('settings:set', { patch: { homeLayout: homeLayout.filter((t) => t.type !== 'weekAgenda') } })
  })
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByLabel('Customize home screen').click()
  // leaving the Stars page locked it again
  await pinPrompt.waitFor({ timeout: 5000 })
  await enterPin('2468')
  await page.getByRole('button', { name: 'Add tile' }).click()
  await page.getByRole('button', { name: /^Star charts/ }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  const tile = page.locator('[data-tile-type="starCharts"]')
  await tile.getByText('Full!').waitFor({ timeout: 5000 })
  await tile.getByText('8/20').waitFor({ timeout: 5000 })
  if ((await tile.getByTestId('star-chart-line').count()) !== 9) throw new Error('tile should show 9 charts')
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'shots/star-charts-tile.png' })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'shots/star-charts-tile-1280.png' })
  // tapping it opens the Stars page
  await tile.click()
  await page.getByRole('heading', { name: 'Star charts' }).waitFor({ timeout: 5000 })

  // 8. smaller and portrait screens
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'shots/star-charts-1280.png' })
  await page.setViewportSize({ width: 1080, height: 1920 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'shots/star-charts-portrait.png' })

  console.log('STAR CHARTS E2E PASS: created for two kids, PIN-gated marks, filled and paid, undone, relocked, reset, shown on the Home tile')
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
