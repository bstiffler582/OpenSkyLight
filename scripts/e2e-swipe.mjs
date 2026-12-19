// E2E: swiping the calendar, by touch and by mouse — month up/down, week and
// day left/right — and what must not turn the page: short pulls, scrolling the
// hours, a pinch, and swipes inside a dialog. A swipe never opens what's under it.
import { cleanupUserData, launchApp, newUserData } from './e2e-lib.mjs'

const userData = newUserData('osl-swipe-')
const { app, page } = await launchApp({ userData })
try {
  const label = () =>
    page.getByRole('button', { name: 'Previous', exact: true }).locator('xpath=following-sibling::button[1]').innerText()
  const cdp = await page.context().newCDPSession(page)
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const touch = async ([x, y], dx, dy) => {
    await send('touchStart', [{ x, y }])
    for (let i = 1; i <= 10; i++) {
      await send('touchMove', [{ x: x + (dx * i) / 10, y: y + (dy * i) / 10 }])
      await page.waitForTimeout(16)
    }
    await send('touchEnd', [])
    await page.waitForTimeout(450)
  }
  const mouse = async ([x, y], dx, dy) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(450)
  }
  const noDialog = async (what) => {
    if (await page.locator('[data-hangs]').count()) throw new Error(`${what} opened a dialog`)
  }
  const is = async (want, what) => {
    const got = await label()
    if (got !== want) throw new Error(`${what}: at "${got}", expected "${want}"`)
    await noDialog(what)
  }

  for (const [view, fwd] of [['Month', [0, -200]], ['Week', [-300, 0]], ['Day', [-300, 0]]]) {
    await page.getByRole('button', { name: view, exact: true }).click()
    await page.waitForTimeout(700)
    const box = await page.locator('[data-swipe]').boundingBox()
    const mid = [box.x + box.width / 2, box.y + box.height / 2]
    const back = fwd.map((n) => -n)
    const start = await label()
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    const next = await label()
    await page.getByRole('button', { name: 'Previous', exact: true }).click()
    await page.getByRole('button', { name: 'Previous', exact: true }).click()
    const previous = await label()
    await page.getByRole('button', { name: 'Next', exact: true }).click()

    for (const [how, swipe] of [['touch', touch], ['mouse', mouse]]) {
      await swipe(mid, ...fwd)
      await is(next, `${view} ${how} forward`)
      await swipe(mid, ...back)
      await is(start, `${view} ${how} back`)
      await swipe(mid, ...back)
      await is(previous, `${view} ${how} back again`)
      await swipe(mid, ...fwd)
      await is(start, `${view} ${how} forward again`)
      await swipe(mid, ...fwd.map((n) => Math.sign(n) * 40))
      await is(start, `${view} ${how} short pull`)
      await swipe(mid, fwd[1], fwd[0]) // across the axis
      await is(start, `${view} ${how} the other way`).catch((err) => {
        // a mouse drag up the hours is still a click on them, as it always was
        if (how === 'touch' || view === 'Month') throw err
      })
      if (await page.locator('[data-hangs]').count()) {
        await page.keyboard.press('Escape')
        const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
        if (await cancel.count()) await cancel.click()
      }
      if ((await label()) !== start) throw new Error(`${view} ${how}: across the axis turned the page`)
    }
    const transform = await page.locator('[data-swipe]').evaluate((el) => el.style.transform)
    if (transform) throw new Error(`${view}: left shifted by ${transform}`)

    if (view !== 'Month') {
      // dragging the hours up still scrolls them
      const grid = page.locator('[data-time-grid]')
      const top = await grid.evaluate((el) => (el.scrollTop = 100))
      await touch(mid, 0, -150)
      if ((await grid.evaluate((el) => el.scrollTop)) <= top) throw new Error(`${view}: touch no longer scrolls the hours`)
      await is(start, `${view} scroll`)
      // two fingers moving apart sideways zoom, and don't turn the page
      // (Day and Week share the zoom, so start from zoomed out)
      const out = page.getByRole('button', { name: 'Zoom out (more hours)' })
      while (await out.isEnabled()) await out.click()
      const hourHeight = () => grid.evaluate((el) => el.scrollHeight)
      const tall = await hourHeight()
      const [x, y] = mid
      await send('touchStart', [{ x: x - 40, y, id: 1 }])
      await send('touchStart', [{ x: x - 40, y, id: 1 }, { x: x + 40, y, id: 2 }])
      for (let i = 1; i <= 10; i++) {
        await send('touchMove', [{ x: x - 40 - i * 12, y, id: 1 }, { x: x + 40 + i * 12, y, id: 2 }])
        await page.waitForTimeout(16)
      }
      await send('touchEnd', [])
      await page.waitForTimeout(500)
      if ((await hourHeight()) <= tall) throw new Error(`${view}: pinch no longer zooms`)
      await is(start, `${view} pinch`)
    }
    // a plain tap still works
    if (view === 'Month') {
      await page.getByRole('button', { name: /^Add an event on/ }).nth(10).click()
      await page.locator('[data-hangs]').waitFor({ timeout: 5000 })
      await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    }
  }

  // the Day view's meals dialog is inside the swiped area
  const day = await label()
  const area = await page.locator('[data-swipe]').boundingBox()
  await page.mouse.click(area.x + area.width / 2, area.y + area.height - 45)
  const dialog = page.locator('[data-swipe] [data-hangs]')
  await dialog.waitFor({ timeout: 5000 })
  await page.waitForTimeout(400)
  const d = await dialog.boundingBox()
  await touch([d.x + d.width / 2, d.y + 30], -250, 0)
  if ((await label()) !== day) throw new Error('a swipe inside a dialog turned the page')

  console.log('SWIPE E2E PASS: month up/down, week and day left/right; short pulls, scrolling, pinch, dialogs left alone')
} finally {
  await app.close()
  cleanupUserData(userData)
}
