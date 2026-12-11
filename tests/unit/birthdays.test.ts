import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { birthdayOccurrences, birthdayTitle, formatBirthdayValue, parseBirthday } from '../../src/shared/birthdays'
import { personUpdateSchema } from '../../src/shared/ipc/schemas'
import { openDatabase } from '../../src/main/db/client'
import { createAvatarFiles } from '../../src/main/services/avatarFiles'
import { createEventService } from '../../src/main/services/eventService'
import { createPeopleService } from '../../src/main/services/peopleService'
import { createCalendarService } from '../../src/main/services/calendarService'

const CHI = 'America/Chicago'

describe('parseBirthday', () => {
  it('reads dates with and without a year', () => {
    expect(parseBirthday('2018-03-04')).toEqual({ year: 2018, month: 3, day: 4 })
    expect(parseBirthday('--12-25')).toEqual({ year: null, month: 12, day: 25 })
    expect(parseBirthday('--02-29')).toEqual({ year: null, month: 2, day: 29 })
  })

  it('rejects impossible or malformed dates', () => {
    for (const bad of ['2019-02-29', '--13-01', '--04-31', '03-04', '', null, 'x']) {
      expect(parseBirthday(bad)).toBeNull()
    }
  })

  it('round-trips through formatBirthdayValue', () => {
    for (const v of ['2018-03-04', '--07-09']) expect(formatBirthdayValue(parseBirthday(v)!)).toBe(v)
  })

  it('is enforced by the IPC schema', () => {
    expect(personUpdateSchema.safeParse({ id: 'a', birthday: '--02-30' }).success).toBe(false)
    expect(personUpdateSchema.safeParse({ id: 'a', birthday: '2015-06-01' }).success).toBe(true)
    expect(personUpdateSchema.safeParse({ id: 'a', birthday: null }).success).toBe(true)
  })
})

describe('birthdayTitle', () => {
  it('includes the age when known', () => {
    expect(birthdayTitle('Ava', 8)).toBe("🎂 Ava's 8th birthday")
    expect(birthdayTitle('Ava', 1)).toBe("🎂 Ava's 1st birthday")
    expect(birthdayTitle('Ava', 22)).toBe("🎂 Ava's 22nd birthday")
    expect(birthdayTitle('Ava', 13)).toBe("🎂 Ava's 13th birthday")
    expect(birthdayTitle('Ava', null)).toBe("🎂 Ava's birthday")
  })
})

describe('birthdayOccurrences', () => {
  const window = { start: '2026-02-26T06:00:00Z', end: '2026-04-01T05:00:00Z' }

  it('makes one all-day, read-only occurrence per birthday in the window, in the local zone', () => {
    const occs = birthdayOccurrences(
      [
        { id: 'p1', name: 'Ava', birthday: '2018-03-04' },
        { id: 'p2', name: 'Sam', birthday: '--06-01' },
        { id: 'p3', name: 'Mo', birthday: null }
      ],
      window.start,
      window.end,
      CHI
    )
    expect(occs).toHaveLength(1)
    expect(occs[0]).toMatchObject({
      title: "🎂 Ava's 8th birthday",
      start: '2026-03-04T06:00:00Z',
      end: '2026-03-05T06:00:00Z',
      allDay: true,
      readOnly: true,
      personIds: ['p1'],
      kind: 'birthday'
    })
  })

  it('puts Feb 29 birthdays on Feb 28 in common years', () => {
    const [occ] = birthdayOccurrences([{ id: 'p', name: 'Leap', birthday: '2016-02-29' }], window.start, window.end, CHI)
    expect(occ.start).toBe('2026-02-28T06:00:00Z')
    expect(occ.title).toBe("🎂 Leap's 10th birthday")
  })

  it('skips years before the person was born', () => {
    expect(birthdayOccurrences([{ id: 'p', name: 'Baby', birthday: '2027-03-04' }], window.start, window.end, CHI)).toEqual(
      []
    )
  })

  it('covers windows that span a new year', () => {
    const occs = birthdayOccurrences(
      [
        { id: 'a', name: 'A', birthday: '--12-31' },
        { id: 'b', name: 'B', birthday: '--01-01' }
      ],
      '2026-12-28T06:00:00Z',
      '2027-01-04T06:00:00Z',
      CHI
    )
    expect(occs.map((o) => o.start)).toEqual(['2026-12-31T06:00:00Z', '2027-01-01T06:00:00Z'])
  })
})

describe('birthdays in the event feed', () => {
  let dir: string | null = null
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = null
  })

  it('shows birthdays alongside events and drops them when the person is removed', () => {
    const handle = openDatabase(':memory:')
    dir = mkdtempSync(join(tmpdir(), 'osl-bday-'))
    const people = createPeopleService(handle.db, createAvatarFiles(dir))
    const events = createEventService(handle.db)
    const ava = people.create({ name: 'Ava', color: '#E5484D', role: 'child', birthday: '--06-15' })
    expect(ava.birthday).toBe('--06-15')

    const window = { start: '2026-06-01T00:00:00Z', end: '2026-07-01T00:00:00Z' }
    let occs = events.getOccurrences(window)
    expect(occs.filter((o) => o.kind === 'birthday')).toHaveLength(1)

    // still shown when every calendar is hidden
    for (const c of createCalendarService(handle.db).list()) {
      createCalendarService(handle.db).update({ id: c.id, visible: false })
    }
    occs = events.getOccurrences(window)
    expect(occs).toHaveLength(1)

    expect(people.update({ id: ava.id, birthday: null }).birthday).toBeNull()
    expect(events.getOccurrences(window)).toHaveLength(0)

    people.update({ id: ava.id, birthday: '2020-06-15' })
    people.remove(ava.id)
    expect(events.getOccurrences(window)).toHaveLength(0)
  })
})
