import type { CalendarDto, OccurrenceDto, PersonDto } from '@shared/types'
import { FALLBACK_COLOR } from '@shared/eventColors'

export { occurrenceColors, stripedFill, textOn, visibleWithFilters } from '@shared/eventColors'

/** Primary display color for an occurrence: first assigned person's color, else its calendar's. */
export function occurrenceColor(
  occ: OccurrenceDto,
  peopleById: Map<string, PersonDto>,
  calendarsById: Map<string, CalendarDto>
): string {
  for (const pid of occ.personIds) {
    const person = peopleById.get(pid)
    if (person) return person.color
  }
  return calendarsById.get(occ.calendarId)?.color ?? FALLBACK_COLOR
}


/** The color most of these occurrences show in (ties go to the first seen); null when there are none. */
export function dominantColor(
  occs: OccurrenceDto[],
  peopleById: Map<string, PersonDto>,
  calendarsById: Map<string, CalendarDto>
): string | null {
  const counts = new Map<string, number>()
  for (const occ of occs) {
    const color = occurrenceColor(occ, peopleById, calendarsById)
    counts.set(color, (counts.get(color) ?? 0) + 1)
  }
  let best: string | null = null
  for (const [color, n] of counts) if (best === null || n > counts.get(best)!) best = color
  return best
}
