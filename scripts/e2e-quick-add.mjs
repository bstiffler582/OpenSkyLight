// E2E: quick add — a sentence opens the event editor filled in, guesses are
// pointed out, "Try again" keeps the sentence, and nothing is saved until Save.
import { launchApp, newUserData, cleanupUserData } from './e2e-lib.mjs'

const userData = newUserData('osl-quick-add-')
const { app, page } = await launchApp({ userData })

const expect = (got, want, what) => {
  if (JSON.stringify(got) !== JSON.stringify(want))
    throw new Error(`${what}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`)
}
const allEvents = () =>
  page.evaluate(async () => {
    const day = 86_400_000
    const res = await window.osl.invoke('events:getOccurrences', {
      start: new Date(Date.now() - day).toISOString(),
      end: new Date(Date.now() + 30 * day).toISOString()
    })
    return res.data
  })
const title = page.getByPlaceholder("What's happening?")
const quickAdd = page.getByLabel('Quick add')
const sentence = page.getByPlaceholder('Describe the event')

try {
  await page.evaluate(async () => {
    const people = [['Tommy', '#0091FF'], ['Emma', '#46A758'], ['Olivia', '#D6409F'], ['Mom', '#6E56CF'], ['Dad', '#F76B15']]
    for (const [name, color] of people) await window.osl.invoke('people:create', { name, color, role: 'child' })
    await window.osl.invoke('settings:set', { patch: { theme: 'light' } })
  })
  await page.reload()
  await page.waitForSelector('[data-app-ready="true"]')
  await page.getByRole('button', { name: 'Week', exact: true }).click()

  // the header must still fit the smallest supported width
  const overflow = await page.evaluate(() => {
    const header = document.querySelector('header')
    return header.scrollWidth - header.clientWidth
  })
  await page.screenshot({ path: 'shots/quick-add-header.png' })
  if (overflow > 0) throw new Error(`header overflows by ${overflow}px`)

  // --- am/pm left out: filled in, with the time pointed out ---
  await quickAdd.click()
  await sentence.fill("add Tommy's baseball practice tomorrow at 9:30 at Riverside Park")
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'shots/quick-add-box.png' })
  await sentence.press('Enter')
  await page.waitForSelector('text=New event')
  expect(await title.inputValue(), 'Baseball practice', 'title')
  expect(await page.getByPlaceholder('Location (optional)').inputValue(), 'Riverside Park', 'location')
  expect(await page.locator('[data-check]').count(), 1, 'guesses pointed out')
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'shots/quick-add-editor.png' })
  expect((await allEvents()).length, 0, 'events before saving')

  // --- try again: same sentence, ready to correct ---
  await page.getByRole('button', { name: 'Try again' }).click()
  expect(await sentence.inputValue(), "add Tommy's baseball practice tomorrow at 9:30 at Riverside Park", 'kept sentence')
  await sentence.fill("add Tommy's baseball practice tomorrow at 9:30am at Riverside Park")
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.waitForSelector('text=New event')
  expect(await page.locator('[data-check]').count(), 0, 'nothing left to check')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForSelector('text=Added “Baseball practice”')

  const [event, ...others] = await allEvents()
  expect(others.length, 0, 'extra events')
  const want = new Date()
  want.setDate(want.getDate() + 1)
  want.setHours(9, 30, 0, 0)
  expect(new Date(event.start).getTime(), want.getTime(), 'start')
  expect(event.personIds.length, 1, 'people')
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'shots/quick-add-saved.png' })

  console.log('QUICK ADD E2E PASS: sentence -> filled-in editor -> guesses shown -> try again -> saved')
} finally {
  await app.close()
  cleanupUserData(userData)
}
