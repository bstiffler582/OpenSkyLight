// E2E: quick add — a sentence opens the event editor filled in, guesses are
// pointed out, "Try again" keeps the sentence, and nothing is saved until Save.
// Lists and timers happen right away, with Undo, and a timer rings on any screen.
import { launchApp, newUserData, cleanupUserData } from './e2e-lib.mjs'

const userData = newUserData('osl-quick-add-')
const { app, page } = await launchApp({ userData })
// a 1280-wide display, the smallest supported; on a smaller screen (GitHub's
// Windows machines) the window itself comes out narrower
await page.setViewportSize({ width: 1264, height: 761 })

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
const sentence = page.getByPlaceholder('What would you like to add?')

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

  // --- lists: create with items, add, undo, and an unknown list ---
  const lists = async () =>
    (await page.evaluate(() => window.osl.invoke('lists:getAll', undefined))).data.map((l) => [
      l.name,
      l.items.map((i) => i.text)
    ])
  const say = async (text) => {
    await quickAdd.click()
    await sentence.fill(text)
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
  }
  const before = await lists()
  const added = async () => (await lists()).slice(before.length)
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await say('create a new shopping list with ketchup, mustard and pickles')
  await page.waitForSelector('text=Created the list Shopping')
  expect(await added(), [['Shopping', ['Ketchup', 'Mustard', 'Pickles']]], 'new list')
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'shots/quick-add-list.png' })

  await say("add 'monkeys' to the animal list")
  await page.waitForSelector('text=There’s no “Animal” list yet.')
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'shots/quick-add-problem.png' })
  await page.getByRole('button', { name: 'Create “Animal”' }).click()
  await page.waitForSelector('text=Created the list Animal with Monkeys')
  await say('add zebras and lions to the animal list')
  await page.waitForSelector('text=Added Zebras and Lions to Animal')
  expect((await added())[1], ['Animal', ['Monkeys', 'Zebras', 'Lions']], 'added items')
  await page.getByText('Added Zebras and Lions to Animal').locator('..').getByRole('button', { name: 'Undo' }).click()
  await page.waitForFunction(() => !document.querySelector('main')?.textContent?.includes('Zebras'))
  expect((await added())[1], ['Animal', ['Monkeys']], 'after undo')

  // --- timers: shown and ringing away from the home screen ---
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  await say('start a 5 minute timer')
  await page.waitForSelector('[data-timer]')
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'shots/quick-add-timer.png' })
  // on a wide display it moves into the header, clear of the meals row
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.waitForSelector('header [data-timer]')
  await page.getByRole('button', { name: 'Week', exact: true }).click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'shots/quick-add-timer-wide.png' })
  expect(await page.locator('[data-timer]').count(), 1, 'timer displays')
  await page.setViewportSize({ width: 1264, height: 761 })
  await page.waitForSelector('header [data-timer]', { state: 'detached' })
  await page.clock.install({ time: Date.now() })
  await page.evaluate(() => {
    window.__chimes = 0
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      window.__chimes++
      return start.apply(this, args)
    }
  })
  await page.clock.runFor(299_000)
  expect(await page.evaluate(() => window.__chimes), 0, 'chimes before the end')
  await page.clock.runFor(4_000)
  await page.waitForSelector('[data-timer] >> text=Done!')
  if (!(await page.evaluate(() => window.__chimes))) throw new Error('timer ended without ringing')
  await page.getByLabel('Dismiss timer').click()
  await page.waitForSelector('[data-timer]', { state: 'detached' })

  console.log('QUICK ADD E2E PASS: events via the editor, lists and timers right away with undo, alarm on any screen')
} finally {
  await app.close()
  cleanupUserData(userData)
}
