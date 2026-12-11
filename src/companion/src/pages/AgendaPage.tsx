import { useEffect, useRef, useState } from 'react'
import { DateTime } from 'luxon'
import type { OccurrenceDto } from '@shared/types'
import { useCalendarPrefs, useOccurrences, usePeople } from '../api/hooks'
import { Card, EmptyNote, GhostButton, PersonAvatar } from '../components/ui'
import { EventEditor, type EditorTarget } from './EventEditor'

/** This week and next, as full calendar weeks starting on the kiosk's week-start day. */
function agendaRange(weekStartsOn: 0 | 1): { start: DateTime; end: DateTime } {
  const today = DateTime.now().startOf('day')
  // luxon weekday: 1 = Monday … 7 = Sunday
  const back = (today.weekday - (weekStartsOn === 0 ? 7 : 1) + 7) % 7
  const start = today.minus({ days: back })
  return { start, end: start.plus({ weeks: 2 }) }
}

export function AgendaPage() {
  const { data: prefs } = useCalendarPrefs()
  const today = DateTime.now().startOf('day')
  const { start, end } = agendaRange(prefs?.weekStartsOn ?? 0)
  const { data: occurrences = [], isPending: occPending } = useOccurrences(start.toISO()!, end.toISO()!, !!prefs)
  const isPending = !prefs || occPending
  const { data: people = [] } = usePeople()
  const [editing, setEditing] = useState<EditorTarget | null>(null)

  const byDay = new Map<string, OccurrenceDto[]>()
  for (const occ of occurrences) {
    // an event that began before this week is listed on the week's first day
    const day = DateTime.max(DateTime.fromISO(occ.start), start).toISODate()!
    byDay.set(day, [...(byDay.get(day) ?? []), occ])
  }
  const days = [...byDay.keys()].sort()

  // Open on today (or the next day with events) rather than the start of the
  // week — once, so the 20s refresh doesn't yank the list while scrolling.
  const todayIso = today.toISODate()!
  const focusDay = days.find((d) => d >= todayIso) ?? days[days.length - 1]
  const focusRef = useRef<HTMLDivElement>(null)
  const scrolled = useRef(false)
  useEffect(() => {
    if (scrolled.current || isPending) return
    scrolled.current = true
    // nothing earlier this week: leave the page at the top, with + New event in view
    if (focusDay === undefined || focusDay === days[0]) return
    requestAnimationFrame(() => focusRef.current?.scrollIntoView({ block: 'start' }))
  }, [isPending, focusDay, days])

  return (
    <div className="flex flex-col gap-4">
      <GhostButton onClick={() => setEditing({ mode: 'create' })}>+ New event</GhostButton>
      {isPending && <EmptyNote>Loading…</EmptyNote>}
      {!isPending && days.length === 0 && <EmptyNote>Nothing on the calendar this week or next.</EmptyNote>}
      {days.map((day) => {
        const d = DateTime.fromISO(day)
        const isToday = day === today.toISODate()
        return (
          <div key={day} ref={day === focusDay ? focusRef : undefined} className="scroll-mt-3">
            <Card>
              <h2 className="mb-1 font-display text-xl font-semibold">
                {isToday ? 'Today' : d.toFormat('cccc')}
                <span className="ml-2 text-base font-bold text-ink-faint">{d.toFormat('LLL d')}</span>
              </h2>
              {byDay
                .get(day)!
                .sort((a, b) => a.start.localeCompare(b.start))
                .map((occ) => (
                  <button
                    type="button"
                    key={occ.key}
                    onClick={() => occ.kind !== 'birthday' && setEditing({ mode: 'edit', occurrence: occ })}
                    className="pressable flex w-full items-center gap-3 border-b border-line/60 py-2 text-left last:border-0"
                  >
                    <span className="w-16 shrink-0 text-sm font-extrabold text-ink-faint">
                      {occ.allDay ? 'All day' : DateTime.fromISO(occ.start).toFormat('h:mma').toLowerCase()}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-base font-semibold">{occ.title}</span>
                    <span className="flex shrink-0 -space-x-1.5">
                      {occ.personIds
                        .map((id) => people.find((p) => p.id === id))
                        .filter((p) => p !== undefined)
                        .map((p) => (
                          <PersonAvatar key={p.id} name={p.name} color={p.color} size="sm" />
                        ))}
                    </span>
                  </button>
                ))}
            </Card>
          </div>
        )
      })}
      <p className="pb-2 text-center text-sm font-semibold text-ink-faint">Tap an event to edit it.</p>
      {editing && <EventEditor target={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
