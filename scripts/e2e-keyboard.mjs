// E2E: the on-screen keyboard must not move the dialog it types into — going
// from a text field to a button leaves everything in place, a slow press still
// lands, and tapping outside puts the keyboard away without losing the dialog.
import { cleanupUserData, launchApp, newUserData } from './e2e-lib.mjs'

const userData = newUserData('osl-keyboard-')
const { app, page } = await launchApp({ userData })
try {
  await page.evaluate(async () => {
    for (const [name, color] of [['Emma', '#46A758'], ['Leo', '#0091FF']]) {
      await window.osl.invoke('people:create', { name, color, role: 'child' })
    }
    await window.osl.invoke('calendars:create', { name: 'School', color: '#E5484D' })
  })
  const tray = page.locator('.osl-osk-tray')
  const up = () => tray.waitFor({ state: 'visible', timeout: 5000 })
  const down = () => tray.waitFor({ state: 'detached', timeout: 5000 })
  const settle = () => page.waitForTimeout(500)
  const top = async (locator) => (await locator.boundingBox()).y
  const still = async (what, locator, before) => {
    const after = await top(locator)
    if (Math.abs(after - before) > 1) throw new Error(`${what} moved from ${before} to ${after}`)
  }
  /** press and hold for longer than the keyboard's close delay */
  const slowPress = async (locator) => {
    const box = await locator.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(450)
    await page.mouse.up()
  }

  for (const [width, height] of [[1920, 1080], [1280, 720]]) {
    const size = `${width}x${height}`
    await page.setViewportSize({ width, height })

    // 1. new event: title -> a person, then down to the location and on to a repeat button
    await page.getByRole('button', { name: 'Week', exact: true }).click()
    await page.getByLabel('Add event').click()
    const sheet = page.locator('.animate-sheet-down')
    await up()
    await settle()
    await page.screenshot({ path: `shots/keyboard-event-${height}.png` })
    const emma = sheet.getByRole('button', { name: /Emma/ })
    let y = await top(emma)
    await slowPress(emma)
    await down()
    await settle()
    await still(`${size}: Emma`, emma, y)
    if (!(await emma.getAttribute('class')).includes('text-white')) throw new Error(`${size}: slow press on Emma was lost`)

    await sheet.getByPlaceholder('Location (optional)').click()
    await up()
    await settle()
    const field = await sheet.getByPlaceholder('Location (optional)').boundingBox()
    if (field.y + field.height > (await top(tray))) throw new Error(`${size}: the keyboard covers the location`)
    await page.screenshot({ path: `shots/keyboard-location-${height}.png` })
    const daily = sheet.getByRole('button', { name: 'Daily', exact: true })
    y = await top(daily)
    await slowPress(daily)
    await down()
    await settle()
    await still(`${size}: Daily`, daily, y)
    if (!(await daily.getAttribute('class')).includes('bg-ink')) throw new Error(`${size}: slow press on Daily was lost`)

    // near misses around the keys keep the keyboard up, still typing into the field
    const title = sheet.getByPlaceholder("What's happening?")
    await title.click()
    await up()
    await settle()
    const area = await tray.boundingBox()
    const numbers = await tray.locator('.hg-button-numbers').boundingBox()
    const misses = {
      'below 123': [numbers.x + numbers.width / 2, numbers.y + numbers.height + 6],
      'left of 123': [numbers.x - 12, numbers.y + numbers.height / 2],
      'between keys': [numbers.x + numbers.width + 2, numbers.y + numbers.height / 2],
      'above the keys': [area.x + area.width / 2, area.y + 5],
      'far right': [area.x + area.width - 10, area.y + area.height / 2]
    }
    for (const [where, [x, y]] of Object.entries(misses)) {
      await page.mouse.click(x, y)
      await page.waitForTimeout(350)
      if (!(await tray.isVisible())) throw new Error(`${size}: a tap ${where} closed the keyboard`)
    }
    await tray.locator('.hg-button-numbers').click()
    await tray.locator('[data-skbtn="7"]').click()
    if ((await title.inputValue()) !== '7') throw new Error(`${size}: typing after a near miss gave "${await title.inputValue()}"`)

    // 2. tapping outside with the keyboard up only puts the keyboard away
    await sheet.getByPlaceholder("What's happening?").click()
    await up()
    await page.mouse.click(10, 300)
    await down()
    if (!(await sheet.isVisible())) throw new Error(`${size}: the sheet closed with the keyboard`)
    await page.mouse.click(10, 300)
    await sheet.waitFor({ state: 'detached', timeout: 5000 })

    // 3. a small dialog: new list
    await page.getByRole('button', { name: 'Lists', exact: true }).click()
    await page.getByRole('button', { name: /New list/ }).first().click()
    await up()
    await settle()
    await page.screenshot({ path: `shots/keyboard-list-${height}.png` })
    const cancel = page.locator('.animate-pop').getByRole('button', { name: 'Cancel', exact: true })
    const heading = page.getByRole('heading', { name: 'New list' })
    y = await top(heading)
    await tray.locator('.hg-button-done').click()
    await down()
    await settle()
    await still(`${size}: New list`, heading, y)
    await cancel.click()
    await heading.waitFor({ state: 'detached', timeout: 5000 })
  }

  console.log('KEYBOARD E2E PASS: nothing moves when it opens or closes, slow presses land, near misses keep it up, tapping outside keeps the dialog')
} finally {
  await app.close()
  cleanupUserData(userData)
}
