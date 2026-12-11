import { DateTime } from 'luxon'
import { isoUtc } from './dates'
import type { OccurrenceDto } from './types'

/**
 * A person's birthday is stored as `YYYY-MM-DD`, or `--MM-DD` when the year
 * isn't known (the ISO 8601 / vCard form for a date without a year).
 */
export const BIRTHDAY_RE = /^(?:(\d{4})-|--)(\d{2})-(\d{2})$/

/** Pseudo calendar id carried by birthday occurrences; no calendar row has it. */
export const BIRTHDAY_CALENDAR_ID = 'birthdays'

export interface ParsedBirthday {
  year: number | null
  month: number
  day: number
}

export function parseBirthday(value: string | null | undefined): ParsedBirthday | null {
  if (!value) return null
  const m = BIRTHDAY_RE.exec(value)
  if (!m) return null
  const year = m[1] === undefined ? null : Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  // validate against a leap year so Feb 29 is allowed without a year
  if (!DateTime.fromObject({ year: year ?? 2000, month, day }).isValid) return null
  return { year, month, day }
}

export function formatBirthdayValue(b: ParsedBirthday): string {
  const mm = String(b.month).padStart(2, '0')
  const dd = String(b.day).padStart(2, '0')
  return `${b.year === null ? '--' : `${String(b.year).padStart(4, '0')}-`}${mm}-${dd}`
}

function ordinal(n: number): string {
  const rem100 = n % 100
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`
  const suffix = ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
  return `${n}${suffix}`
}

export function birthdayTitle(name: string, age: number | null): string {
  return age !== null && age > 0 ? `🎂 ${name}'s ${ordinal(age)} birthday` : `🎂 ${name}'s birthday`
}

export function isBirthdayOccurrence(occ: Pick<OccurrenceDto, 'kind'>): boolean {
  return occ.kind === 'birthday'
}

/**
 * All-day, read-only occurrences for each person's birthday that overlaps
 * [windowStart, windowEnd) (UTC ISO instants). Days are laid out in `zone`, the
 * same way all-day events are. A Feb 29 birthday falls on Feb 28 in other years.
 */
export function birthdayOccurrences(
  people: { id: string; name: string; birthday: string | null }[],
  windowStart: string,
  windowEnd: string,
  zone: string
): OccurrenceDto[] {
  const from = DateTime.fromISO(windowStart, { zone: 'utc' })
  const to = DateTime.fromISO(windowEnd, { zone: 'utc' })
  if (!from.isValid || !to.isValid || to <= from) return []
  const firstYear = from.setZone(zone).year - 1
  const lastYear = to.setZone(zone).year

  const out: OccurrenceDto[] = []
  for (const person of people) {
    const b = parseBirthday(person.birthday)
    if (!b) continue
    for (let year = firstYear; year <= lastYear; year++) {
      if (b.year !== null && year < b.year) continue
      let date = DateTime.fromObject({ year, month: b.month, day: b.day }, { zone })
      if (!date.isValid) date = DateTime.fromObject({ year, month: 2, day: 28 }, { zone }) // Feb 29 off-year
      const start = date.startOf('day')
      const end = start.plus({ days: 1 })
      if (!(start < to && end > from)) continue
      const startIso = isoUtc(start)
      const id = `birthday:${person.id}`
      out.push({
        key: `${id}|${startIso}`,
        eventId: id,
        masterId: id,
        calendarId: BIRTHDAY_CALENDAR_ID,
        title: birthdayTitle(person.name, b.year === null ? null : year - b.year),
        location: null,
        start: startIso,
        end: isoUtc(end),
        allDay: true,
        isRecurring: true,
        readOnly: true,
        occurrenceStart: startIso,
        personIds: [person.id],
        kind: 'birthday'
      })
    }
  }
  return out
}
