// Captures the README screenshots for this fork: every view (Home, Day — today
// and another day — Week, Month, Agenda, Stars, Lists), the Star charts tile,
// manual stars and a
// family member's birthday in Settings, the time picker, and the companion
// app's Agenda and Stars at phone size.
// Seeds a family through the real IPC layer. Output: docs/screenshots/fork-*.png
import { launchApp, newUserData, cleanupUserData } from './e2e-lib.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const outDir = 'docs/screenshots'
mkdirSync(outDir, { recursive: true })
const userData = newUserData('osl-fork-shots-')
const { app, page } = await launchApp({ userData })

try {
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.setContentSize(1600, 960)
    win.center()
  })

  await page.evaluate(async () => {
    const inv = async (ch, p) => {
      const res = await window.osl.invoke(ch, p)
      if (!res.ok) throw new Error(`${ch}: ${res.error?.message}`)
      return res.data
    }
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const at = (dayOffset, h, m = 0) => {
      const d = new Date()
      d.setDate(d.getDate() + dayOffset)
      d.setHours(h, m, 0, 0)
      return d.toISOString()
    }

    // birthdays a few days out, so they show in the Week, Month and Agenda shots
    const monthDay = (off) => {
      const d = new Date()
      d.setDate(d.getDate() + off)
      return d.toLocaleDateString('en-CA').slice(5) // MM-DD
    }
    const emma = await inv('people:create', { name: 'Emma', color: '#46A758', role: 'child', birthday: `--${monthDay(9)}` })
    const leo = await inv('people:create', {
      name: 'Leo', color: '#0091FF', role: 'child', birthday: `${new Date().getFullYear() - 7}-${monthDay(3)}`
    })
    const sam = await inv('people:create', { name: 'Sam', color: '#E5484D', role: 'parent' })
    const alex = await inv('people:create', { name: 'Alex', color: '#8E4EC6', role: 'parent' })
    const all = [emma.id, leo.id, sam.id, alex.id]

    const cal = (await inv('calendars:list', undefined))[0].id
    const timed = (title, day, h, m, endDay, eh, em, people, location = null) =>
      inv('events:create', {
        calendarId: cal, title, start: at(day, h, m), end: at(endDay, eh, em), tz: zone,
        allDay: false, personIds: people, recurrence: null, location
      })
    const ev = (title, day, h, m, durMin, people, location = null) => {
      const end = h * 60 + m + durMin
      return timed(title, day, h, m, day, Math.floor(end / 60), end % 60, people, location)
    }
    const allDay = (title, day, lastDay, people, location = null) =>
      inv('events:create', {
        calendarId: cal, title, start: at(day, 0), end: at(lastDay + 1, 0), tz: zone,
        allDay: true, personIds: people, recurrence: null, location
      })

    // today: overlapping events sit side by side on the time grid
    await ev('Morning run', 0, 6, 30, 45, [alex.id])
    await ev('Dentist — Leo', 0, 9, 0, 60, [leo.id, sam.id], 'Bright Smiles')
    await ev('Team call', 0, 9, 30, 60, [alex.id])
    await ev('Lunch with Grandma', 0, 12, 0, 90, [sam.id, emma.id], 'Corner Café')
    await ev('Soccer practice', 0, 15, 30, 90, [emma.id], 'City Park')
    await ev('Piano lesson', 0, 16, 0, 45, [leo.id])
    await ev('Family movie night', 0, 18, 30, 120, all)
    await allDay('Spirit week', 0, 0, [emma.id, leo.id])

    // the rest of the week
    await ev('Swim class', 1, 16, 0, 60, [leo.id], 'Rec Center')
    await ev('Science fair setup', 1, 14, 0, 120, [emma.id])
    await ev('Book club', 1, 19, 0, 90, [sam.id])
    await ev('Half day — early pickup', 2, 12, 0, 30, [emma.id, leo.id])
    await ev('Date night', 2, 18, 0, 180, [sam.id, alex.id])
    await ev('Orthodontist', 3, 8, 0, 60, [emma.id, sam.id])
    await ev('Soccer game', 3, 10, 0, 90, [emma.id], 'Riverside Fields')
    await ev('Birthday party (Ava)', 4, 13, 0, 150, [emma.id], 'Jump Zone')
    await ev('Piano lesson', 4, 16, 0, 45, [leo.id])
    await ev('Pancake breakfast', 5, 8, 0, 90, all)
    // longer than a day: these span across days in Week and Month
    await timed('Grandparents in town', 1, 15, 0, 3, 11, 0, all)
    await allDay('Camping trip', 4, 6, all, 'Lake Dillon')
    await allDay('Alex — work trip', 9, 11, [alex.id])
    await allDay('Science fair', 12, 12, [emma.id])
    await ev('Parent–teacher conference', 8, 15, 0, 30, [sam.id, alex.id])
    await ev('Swim meet', 10, 9, 0, 180, [leo.id], 'Aquatic Center')
    // nobody assigned: shows in the Agenda's Family column
    await ev('Trash pickup', 1, 7, 0, 30, [])
    await allDay('School holiday', 7, 7, [])

    // stars: some earned, some given by hand
    await inv('stars:adjust', { personId: emma.id, delta: 12 })
    await inv('stars:adjust', { personId: leo.id, delta: 7 })
    await inv('rewards:create', { title: 'Pick the movie', costStars: 10 })
    await inv('rewards:create', { title: 'Ice cream trip', costStars: 15 })
    const chore = (title, p, stars, routine) =>
      inv('chores:create', { title, personId: p, starsValue: stars, recurrence: { freq: 'daily' }, routine })
    const todayIso = new Date().toLocaleDateString('en-CA')
    const c1 = await chore('Make bed', emma.id, 1, 'morning')
    await chore('Brush teeth', emma.id, 1, 'morning')
    await chore('Feed the dog', emma.id, 2, 'evening')
    const c2 = await chore('Make bed', leo.id, 1, 'morning')
    await chore('Set the table', leo.id, 2, 'evening')
    await chore('Take out trash', leo.id, 2, 'evening')
    await inv('chores:complete', { choreId: c1.id, date: todayIso })
    await inv('chores:complete', { choreId: c2.id, date: todayIso })

    // star charts: in progress, full, and barely started
    const chart = async (title, people, goal, stars, marks) => {
      const made = await inv('starCharts:create', { title, personIds: people.map((p) => p.id), goal, starsAward: stars })
      for (const [i, c] of made.entries()) {
        for (let n = 0; n < marks[i]; n++) await inv('starCharts:mark', { id: c.id })
      }
    }
    await chart('Kind to others', [emma, leo], 5, 5, [3, 5])
    await chart('Good listener', [emma, leo], 5, 5, [4, 1])
    await chart('Brave at new things', [emma], 10, 10, [6])
    await chart('Tries new foods', [leo], 8, 5, [3])

    // lists
    const groceries = await inv('lists:create', { name: 'Groceries', color: '#46A758', kind: 'grocery' })
    for (const t of ['Milk', 'Eggs', 'Tortillas', 'Avocados', 'Cheddar', 'Apples', 'Coffee']) {
      await inv('listItems:add', { listId: groceries.id, text: t })
    }
    const gItems = (await inv('lists:getAll', undefined)).find((l) => l.id === groceries.id).items
    await inv('listItems:toggle', { id: gItems[0].id })
    await inv('listItems:toggle', { id: gItems[1].id })
    const todos = await inv('lists:create', { name: 'Weekend projects', color: '#0091FF', kind: 'todo' })
    for (const t of ['Fix the gate latch', 'Plant tomatoes', 'Clean the garage']) {
      await inv('listItems:add', { listId: todos.id, text: t })
    }

    // weekly meals around today (the Day view shows them along the bottom)
    const meal = (off, slot, text) => {
      const d = new Date()
      d.setDate(d.getDate() + off)
      return inv('meals:set', { weekday: d.getDay(), slot, text })
    }
    await meal(0, 'breakfast', 'Pancakes')
    await meal(0, 'lunch', 'Turkey wraps')
    await meal(0, 'dinner', 'Taco night')
    await meal(1, 'dinner', 'Sheet-pan salmon')
    await meal(2, 'dinner', 'Pizza Friday')
    await meal(-1, 'dinner', 'Spaghetti')

    // weather location for the Home screen (a live Open-Meteo fetch)
    await inv('settings:set', { patch: { weather: { lat: 39.7392, lon: -104.9903, label: 'Denver' } } })
    // light theme whatever the time of day the shots are taken
    await inv('settings:set', { patch: { theme: 'light' } })
  })

  await page.reload()
  await page.waitForSelector('[data-app-ready="true"]', { timeout: 15000 })
  await page.waitForTimeout(3000) // let the weather settle

  const shot = (name) => page.screenshot({ path: join(outDir, name) })
  // the day grid follows the current time; start it at 7am so the shots don't depend on when they're taken
  const scrollGridTo7am = async () => {
    await page.evaluate(() => {
      const grid = document.querySelector('[data-time-grid]')
      if (grid) grid.scrollTop = (grid.scrollHeight / 24) * 7 - 12
    })
    await page.waitForTimeout(300)
  }
  const go = async (tab) => {
    await page.getByRole('button', { name: tab, exact: true }).click()
    await page.waitForTimeout(1000)
  }

  await go('Home')
  await shot('fork-home.png')
  await go('Day')
  await scrollGridTo7am()
  await shot('fork-day.png')
  // another day: the date is highlighted, with a way back to today
  await page.getByLabel('Next').click()
  await page.waitForTimeout(1000)
  await shot('fork-day-other.png')
  await page.getByLabel('Previous').click()
  await page.waitForTimeout(500)
  await go('Week')
  await shot('fork-week.png')
  await go('Month')
  await shot('fork-month.png')
  await go('Agenda')
  await shot('fork-agenda.png')
  await go('Stars')
  await shot('fork-stars-page.png')
  await go('Lists')
  await shot('fork-lists.png')

  await page.getByLabel('Settings').click()
  await page.locator('.animate-sheet-down').getByRole('button', { name: 'Stars', exact: true }).click()
  await page.waitForTimeout(800)
  await shot('fork-stars.png')

  // a family member's birthday
  await page.locator('.animate-sheet-down').getByRole('button', { name: 'Family', exact: true }).click()
  await page.waitForTimeout(500)
  await page.locator('.animate-sheet-down').getByText('Leo', { exact: true }).click()
  await page.waitForTimeout(800)
  await shot('fork-family.png')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByLabel('Close').first().click()
  await page.waitForTimeout(500)

  // the time picker: hour, minute and am/pm columns
  await go('Week')
  await page.getByLabel('Add event').click()
  await page.waitForTimeout(800)
  await page.getByText('New event', { exact: true }).click() // tap off the title to put the keyboard away
  await page.waitForTimeout(400)
  await page.getByText('Starts', { exact: true }).locator('xpath=following-sibling::button[1]').click()
  await page.waitForTimeout(800)
  await shot('fork-time-picker.png')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.waitForTimeout(400)

  // the Star charts tile, on a Home screen with the week's agenda taken off to make room
  const layout = await page.evaluate(async () => {
    const { homeLayout } = (await window.osl.invoke('settings:getAll', undefined)).data
    const tile = { id: 'shot-starCharts', type: 'starCharts', x: 4, y: 0, w: 4, h: 3 }
    const next = [...homeLayout.filter((t) => t.type !== 'weekAgenda'), tile]
    const res = await window.osl.invoke('settings:set', { patch: { homeLayout: next } })
    if (!res.ok) throw new Error(`homeLayout: ${res.error?.message}`)
    return homeLayout
  })
  await go('Home')
  await page.locator('[data-tile-type="starCharts"]').screenshot({ path: join(outDir, 'fork-star-charts-tile.png') })
  await page.evaluate((homeLayout) => window.osl.invoke('settings:set', { patch: { homeLayout } }), layout)

  // the companion app's Agenda and Stars, in a phone-sized window
  const port = 8431
  const token = await page.evaluate(async (port) => {
    const inv = async (ch, p) => {
      const res = await window.osl.invoke(ch, p)
      if (!res.ok) throw new Error(`${ch}: ${res.error?.message}`)
      return res.data
    }
    await inv('settings:set', { patch: { companion: { enabled: true, port } } })
    await new Promise((r) => setTimeout(r, 500))
    return (await inv('companion:issueToken', undefined)).url.split('#t=')[1]
  }, port)
  const phoneOpened = app.waitForEvent('window', { timeout: 10000 })
  await app.evaluate(({ BrowserWindow }, { port, token }) => {
    const win = new BrowserWindow({ width: 390, height: 760, show: true })
    void win.loadURL(`http://127.0.0.1:${port}/#t=${token}`)
  }, { port, token })
  const phone = await phoneOpened
  await phone.waitForSelector('text=Today', { timeout: 10000 })
  await phone.waitForTimeout(1200)
  await phone.screenshot({ path: join(outDir, 'fork-companion-agenda.png') })
  await phone.getByRole('button', { name: /Stars/ }).click()
  await phone.getByText('Kind to others').first().waitFor({ timeout: 10000 })
  await phone.waitForTimeout(600)
  await phone.screenshot({ path: join(outDir, 'fork-companion-stars.png') })

  console.log('Fork screenshots written to', outDir)
} finally {
  await app.close()
  cleanupUserData(userData)
}
