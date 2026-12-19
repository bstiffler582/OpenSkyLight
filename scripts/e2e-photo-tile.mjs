// E2E: the Home photo tile — swiped by touch and by mouse, snaps back on a
// short pull, wraps past the ends, and while the home screen is being
// customized a drag moves the tile instead.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanupUserData, launchApp, newUserData } from './e2e-lib.mjs'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)
const photoDir = mkdtempSync(join(tmpdir(), 'osl-photos-'))
for (const name of ['a', 'b', 'c']) writeFileSync(join(photoDir, `${name}.png`), PNG)
const userData = newUserData('osl-phototile-')
const { app, page } = await launchApp({ userData })
try {
  const set = await page.evaluate(
    (folder) =>
      window.osl.invoke('settings:set', {
        patch: {
          screensaver: { folder, idleMinutes: 10 },
          homeLayout: [{ id: 'p1', type: 'photo', x: 0, y: 0, w: 6, h: 4 }]
        }
      }),
    photoDir
  )
  if (!set.ok) throw new Error(`settings: ${JSON.stringify(set)}`)
  await page.reload()

  const tile = page.locator('[data-tile-type="photo"]')
  const current = () => tile.locator('img[data-current]').getAttribute('src')
  await tile.locator('img').nth(2).waitFor({ timeout: 10000 })
  await page.waitForTimeout(600) // the tile's entrance animation
  const box = await tile.boundingBox()
  const y = box.y + box.height / 2
  const mid = box.x + box.width / 2
  const expect = async (want, what) => {
    await page.waitForTimeout(450)
    const got = await current()
    if (got !== want) throw new Error(`${what}: showing ${got}, expected ${want}`)
    const at = await tile.locator('img[data-current]').boundingBox()
    if (Math.abs(at.x - box.x) > 1) throw new Error(`${what}: the photo stopped ${at.x - box.x}px off`)
  }

  const cdp = await page.context().newCDPSession(page)
  const touch = (type, x, ty) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: ty }] })
  const touchSwipe = async (dx, pause = 16) => {
    await touch('touchStart', mid, y)
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', mid + (dx * i) / 10, y)
      await page.waitForTimeout(pause)
    }
    await touch('touchEnd')
  }
  const mouseSwipe = async (dx) => {
    await page.mouse.move(mid, y)
    await page.mouse.down()
    await page.mouse.move(mid + dx, y, { steps: 10 })
    await page.mouse.up()
  }

  const first = await current()
  await touchSwipe(-box.width * 0.4)
  await page.waitForTimeout(450)
  const second = await current()
  if (second === first) throw new Error('a swipe left did not turn the photo')
  await touchSwipe(box.width * 0.4)
  await expect(first, 'swipe back')
  await touchSwipe(-box.width * 0.1, 60) // short and slow
  await expect(first, 'short pull')
  await mouseSwipe(-box.width * 0.4)
  await expect(second, 'mouse swipe')
  await mouseSwipe(-box.width * 0.4)
  await page.waitForTimeout(450)
  const third = await current()
  if (third === first || third === second) throw new Error('the third photo never came up')
  await mouseSwipe(-box.width * 0.4)
  await expect(first, 'past the end')
  await mouseSwipe(box.width * 0.4)
  await expect(third, 'back past the start')

  // none of those swipes was a tap; a tap starts the screensaver, and the tap
  // that closes it (over the tile) doesn't start it again
  const saver = page.locator('[data-screensaver]')
  if (await saver.count()) throw new Error('a swipe started the screensaver')
  const touchTap = async () => {
    await touch('touchStart', mid, y)
    await page.waitForTimeout(60)
    await touch('touchEnd')
  }
  for (const [how, tap] of [['touch', touchTap], ['mouse', () => page.mouse.click(mid, y)]]) {
    await tap()
    await saver.waitFor({ timeout: 5000 }).catch(() => {
      throw new Error(`a ${how} tap did not start the screensaver`)
    })
    await page.waitForTimeout(400)
    await tap()
    await saver.waitFor({ state: 'detached', timeout: 5000 })
    await page.waitForTimeout(600)
    if (await saver.count()) throw new Error(`closing the screensaver by ${how} started it again`)
  }
  await expect(third, 'after the screensaver')

  // customizing: the same drag moves the tile and leaves the photo alone
  await page.getByLabel('Customize home screen').click()
  await page.getByRole('button', { name: 'Done' }).waitFor({ timeout: 5000 })
  await page.waitForTimeout(400)
  const before = await tile.boundingBox()
  const shown = await current() // edit mode remounts the tile, which shuffles again
  await page.mouse.move(before.x + 200, before.y + 150)
  await page.mouse.down()
  await page.mouse.move(before.x + 200 + before.width * 0.6, before.y + 150, { steps: 12 })
  await page.waitForTimeout(120)
  await page.mouse.up()
  await page.waitForTimeout(400)
  if ((await tile.boundingBox()).x - before.x < 100) throw new Error('dragging in edit mode did not move the tile')
  if ((await current()) !== shown) throw new Error('dragging in edit mode turned the photo')

  if (await saver.count()) throw new Error('dragging in edit mode started the screensaver')

  console.log('PHOTO TILE E2E PASS: touch and mouse swipes, tap for the screensaver, snap back, wrap-around, edit mode still drags the tile')
} finally {
  await app.close()
  cleanupUserData(userData)
  rmSync(photoDir, { recursive: true, force: true })
}
