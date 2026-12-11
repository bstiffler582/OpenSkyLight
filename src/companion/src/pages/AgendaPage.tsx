import { useState } from 'react'
import { DateTime } from 'luxon'
import type { OccurrenceDto } from '@shared/types'
import { useOccurrences, usePeople } from '../api/hooks'
import { Card, EmptyNote, GhostButton, PersonAvatar } from '../components/ui'
import { EventEditor, type EditorTarget } from './EventEditor'

/** Days shown, starting today */
const AGENDA_DAYS = 14

export function AgendaPage() {
  const start = DateTime.now().startOf('day')
  const end = start.plus({ days: AGENDA_DAYS })
  const { data: occurrences = [], isPending } = useOccurrences(start.toISO()!, end.toISO()!)
  const { data: people = [] } = usePeople()
  const [editing, setEditing] = useState<EditorTarget | null>(null)

  const byDay = new Map<string, OccurrenceDto[]>()
  for (const occ of occurrences) {
    const day = DateTime.fromISO(occ.start).toISODate()!
    byDay.set(day, [...(byDay.get(day) ?? []), occ])
  }
  const days = [...byDay.keys()].sort()

  return (
    <div className="flex flex-col gap-4">
      <GhostButton onClick={() => setEditing({ mode: 'create' })}>+ New event</GhostButton>
      {isPending && <EmptyNote>Loading…</EmptyNote>}
      {!isPending && days.length === 0 && <EmptyNote>Nothing on the calendar in the next two weeks.</EmptyNote>}
      {days.map((day) => {
        const d = DateTime.fromISO(day)
        const isToday = day === start.toISODate()
        return (
          <Card key={day}>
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
        )
      })}
      <p className="pb-2 text-center text-sm font-semibold text-ink-faint">Tap an event to edit it.</p>
      {editing && <EventEditor target={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
