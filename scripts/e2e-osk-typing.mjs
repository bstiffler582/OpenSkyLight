// E2E: the on-screen keyboard types where the cursor is. Reopening an event to
// fix its title, by touch and by mouse: backspace works straight away, and the
// cursor shown is always the place the next key acts on.
import { cleanupUserData, launchApp, newUserData } from './e2e-lib.mjs'

const userData = newUserData('osl-osktyping-')
const { app, page } = await launchApp({ userData })
const problems = []
try {
  await page.evaluate(async () => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const at = (h) => new Date(new Date().setHours(h, 0, 0, 0)).toISOString()
    const cal = (await window.osl.invoke('calendars:list', undefined)).data[0].id
    const res = await window.osl.invoke('events:create', {
      calendarId: cal, title: 'Soccer practice', start: at(10), end: at(12), tz: zone, allDay: false, personIds: [], recurrence: null
    })
    if (!res.ok) throw new Error(res.error.message)
  })
  await page.reload()
  await page.waitForSelector('[data-app-ready="true"]', { timeout: 15000 })
  await page.getByRole('button', { name: 'Day', exact: true }).click()

  const cdp = await page.context().newCDPSession(page)
  const touchAt = async (x, y) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await page.waitForTimeout(60)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(120)
  }
  const title = page.getByPlaceholder("What's happening?")
  const tray = page.locator('.osl-osk-tray')
  const state = () => title.evaluate((el) => ({ value: el.value, from: el.selectionStart, to: el.selectionEnd }))

  for (const [how, at] of [['touch', touchAt], ['mouse', async (x, y) => { await page.mouse.click(x, y); await page.waitForTimeout(120) }]]) {
    const tap = async (locator, dx) => {
      const b = await locator.boundingBox()
      await at(b.x + (dx ?? b.width / 2), b.y + b.height / 2)
    }
    const key = (k) => tap(tray.locator(`[data-skbtn="${k}"]`))
    const check = (what, got, value, cursor) => {
      if (got.value !== value || got.from !== cursor || got.to !== cursor) {
        problems.push(`${how}, ${what}: "${got.value}" cursor ${got.from}-${got.to}; expected "${value}" cursor ${cursor}`)
      }
    }
    const reopen = async () => {
      if (await page.locator('[data-hangs]').count()) {
        await page.getByRole('button', { name: 'Cancel', exact: true }).click()
        await page.waitForTimeout(400)
      }
      await page.locator('[data-day-event]').first().click()
      await title.waitFor({ timeout: 5000 })
      await page.waitForTimeout(500)
    }

    for (const again of ['first open', 'reopened']) {
      await reopen()
      await tap(title) // past the end of the text
      await tray.waitFor({ timeout: 5000 })
      await page.waitForTimeout(400)
      await key('{bksp}')
      check(`${again}, backspace`, await state(), 'Soccer practic', 14)
      await key('{bksp}')
      check(`${again}, backspace twice`, await state(), 'Soccer practi', 13)
    }

    // in the middle: tapped there, then typing and deleting
    await reopen()
    await tap(title, 60)
    await page.waitForTimeout(400)
    const { from } = await state()
    if (from < 2 || from > 12) throw new Error(`the tap put the cursor at ${from}`)
    const full = 'Soccer practice'
    await key('x')
    check('typing mid-word', await state(), full.slice(0, from) + 'x' + full.slice(from), from + 1)
    await key('y')
    check('typing mid-word again', await state(), full.slice(0, from) + 'xy' + full.slice(from), from + 2)
    await key('{bksp}')
    await key('{bksp}')
    await key('{bksp}')
    check('deleting mid-word', await state(), full.slice(0, from - 1) + full.slice(from), from - 1)

    // deleting back to the start used to show the cursor at the end, where backspace then did nothing
    await reopen()
    await tap(title, 35)
    await page.waitForTimeout(400)
    const near = (await state()).from
    if (near < 1 || near > 4) throw new Error(`the tap near the start put the cursor at ${near}`)
    for (let i = 0; i < near; i++) await key('{bksp}')
    check('deleting to the start', await state(), full.slice(near), 0)
    await tap(title)
    await key('{bksp}')
    check('then from the end', await state(), full.slice(near, -1), full.length - near - 1)

    // the cursor moved with a real keyboard, and a selection
    await reopen()
    await tap(title)
    await page.waitForTimeout(300)
    await page.keyboard.press('Home')
    await page.keyboard.press('ArrowRight')
    await key('{bksp}')
    check('after arrow keys', await state(), full.slice(1), 0)
    await page.keyboard.press('Control+a')
    await key('{bksp}')
    check('everything selected', await state(), '', 0)
    await key('a')
    await key('{numbers}')
    await key('1')
    await key('2')
    await key('{space}')
    check('letters, numbers, space', await state(), 'a12 ', 4)
    // (held keys repeat)
    const b = await tray.locator('[data-skbtn="{bksp}"]').boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(1200)
    await page.mouse.up()
    check('backspace held', await state(), '', 0)
    await page.mouse.move(5, 5)
  }
  if (problems.length) throw new Error(`\n  ${problems.join('\n  ')}`)
  console.log('OSK TYPING E2E PASS: backspace on a reopened event, typing mid-word, selections, held keys')
} finally {
  await app.close()
  cleanupUserData(userData)
}
