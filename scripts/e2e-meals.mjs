// E2E: the meals dialog shows the day that was opened — nothing typed for one
// weekday (saved or cancelled) turns up in another, or gets saved to it.
import { cleanupUserData, launchApp, newUserData } from './e2e-lib.mjs'

const userData = newUserData('osl-meals-')
const { app, page } = await launchApp({ userData })
try {
  await page.getByRole('button', { name: 'Week', exact: true }).click()
  const dinner = page.getByPlaceholder("What's for dinner?")
  const lunch = page.getByPlaceholder("What's for lunch?")
  const dialog = page.locator('[data-hangs]')
  const strips = page.locator('button.border-dashed')
  await strips.nth(6).waitFor({ timeout: 5000 })
  const open = async (i, wantLunch, wantDinner, what) => {
    await strips.nth(i).click()
    await dinner.waitFor({ timeout: 5000 })
    const got = [await lunch.inputValue(), await dinner.inputValue()]
    if (got[0] !== wantLunch || got[1] !== wantDinner) throw new Error(`${what}: shows ${JSON.stringify(got)}`)
  }
  const close = async (button) => {
    await dialog.getByRole('button', { name: button, exact: true }).click()
    await dialog.waitFor({ state: 'detached', timeout: 5000 })
    await page.waitForTimeout(300)
  }

  await open(1, '', '', 'a new week')
  await dinner.fill('Tacos')
  await close('Save')
  await open(2, '', '', 'an empty day after saving another')
  await lunch.fill('Soup')
  await close('Cancel')
  await open(2, '', '', 'the same day after Cancel')
  await close('Save') // nothing typed, so nothing may be saved
  await open(1, '', 'Tacos', 'the saved day')
  await close('Cancel')

  const { data } = await page.evaluate(() => window.osl.invoke('meals:list', undefined))
  if (data.length !== 1 || data[0].text !== 'Tacos') throw new Error(`saved meals: ${JSON.stringify(data)}`)
  console.log('MEALS E2E PASS: each day opens with its own meals, after Save and after Cancel')
} finally {
  await app.close()
  cleanupUserData(userData)
}
