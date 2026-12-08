import { useMemo, useState } from 'react'
import { DateTime } from 'luxon'
import { inAllDayBand, splitByPerson, UNASSIGNED_COLUMN } from '@shared/calendarLayout'
import type { OccurrenceDto } from '@shared/types'
import { usePeople, useSettings } from '../../api/hooks'
import { useUi, ZONE } from '../../stores/uiStore'
import { dominantColor, occurrenceColor } from '../../lib/colors'
import { RepeatIcon } from '../../components/icons'
import { FamilyAvatar, PersonAvatar } from '../../components/PersonAvatar'
import { useCalendarData, useViewRange } from './useCalendarData'
import { TimeGrid, TIME_GUTTER_CLASS, type TimeGridColumn } from './TimeGrid'
import { MealsDialog, MealStrip, useMealsForRange } from '../meals/Meals'

/**
 * One day, with a time-grid column for each shown family member (as in the
 * Agenda). The column says whose events they are, so events are plain cards
 * with a stripe of that person's color rather than filled with it.
 */
/** "Tomorrow", "Yesterday", "In 3 days", "5 days ago" */
function relativeDayLabel(day: DateTime, today: DateTime): string {
  const label = day.startOf('day').toRelativeCalendar({ base: today, unit: 'days' }) ?? ''
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function DayView() {
  const range = useViewRange()
  const { byDay, peopleById, calendarsById } = useCalendarData(range)
  const { data: people } = usePeople()
  const { data: settings } = useSettings()
  const hiddenPeople = useUi((s) => s.hiddenPeople)
  const focusedDate = useUi((s) => s.focusedDate)
  const openCreate = useUi((s) => s.openCreate)
  const openEdit = useUi((s) => s.openEdit)
  const timeFormat = settings?.timeFormat ?? '12h'
  const goToday = useUi((s) => s.goToday)
  const day = DateTime.fromISO(focusedDate, { zone: ZONE })
  const today = DateTime.now().setZone(ZONE).startOf('day')
  const isToday = day.hasSame(today, 'day')
  const mealsByDay = useMealsForRange(range)
  const [mealDate, setMealDate] = useState<string | null>(null)

  const columns = useMemo(() => {
    const shown = (people ?? []).filter((p) => !hiddenPeople.includes(p.id))
    const split = splitByPerson(byDay.get(focusedDate) ?? [], shown.map((p) => p.id))
    const dayName = day.toFormat('cccc, LLLL d')
    const cols: (TimeGridColumn & { title: string })[] = shown.map((p) => ({
      key: p.id,
      date: focusedDate,
      occurrences: split.get(p.id) ?? [],
      label: `Add an event for ${p.name} on ${dayName}`,
      accent: () => p.color,
      personIds: [p.id],
      title: p.name
    }))
    // events for no one shown (or a family with no people yet) get a column of their own
    if (split.has(UNASSIGNED_COLUMN) || cols.length === 0) {
      cols.push({
        key: 'unassigned',
        date: focusedDate,
        occurrences: split.get(UNASSIGNED_COLUMN) ?? [],
        label: `Add an event on ${dayName}`,
        accent: (occ: OccurrenceDto) => occurrenceColor(occ, peopleById, calendarsById),
        title: 'Family'
      })
    }
    return cols
  }, [people, hiddenPeople, byDay, focusedDate, day, peopleById, calendarsById])

  const gridColumns = { gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }
  const hasAllDay = columns.some((c) => c.occurrences.some(inAllDayBand))
  const maxWidth = `${8 + columns.length * 26}rem`

  return (
    <div className="mx-auto flex h-full w-full flex-col px-6 pb-6" style={{ maxWidth }}>
      {isToday ? (
        <div className="animate-rise mb-3 text-right text-lg font-bold leading-tight text-ink-soft">
          <span className="text-ink">{day.toFormat('cccc')}</span>, {day.toFormat('LLLL d, yyyy')}
        </div>
      ) : (
        // a day other than today: say so loudly, and make it the way back
        <div className="animate-rise mb-3 flex justify-end">
          <button
            type="button"
            onClick={goToday}
            className="pressable flex items-center gap-2.5 rounded-full bg-ember-soft py-1 pr-1 pl-4 text-lg font-bold leading-tight text-ink"
          >
            <span className="text-ember-deep">{relativeDayLabel(day, today)}</span>
            <span>
              {day.toFormat('cccc')}, <span className="text-ink-soft">{day.toFormat('LLLL d, yyyy')}</span>
            </span>
            <span className="rounded-full bg-ember px-3 py-1 text-sm font-extrabold text-white">Today</span>
          </button>
        </div>
      )}
      <MealsDialog
        date={mealDate}
        meals={mealDate ? (mealsByDay.get(mealDate) ?? []) : []}
        onClose={() => setMealDate(null)}
      />

      {columns.length > 1 && (
        <div className={`animate-rise mb-2 grid gap-x-1.5 ${TIME_GUTTER_CLASS}`} style={gridColumns}>
          {columns.map((c) => {
            const person = peopleById.get(c.key)
            return (
              <div key={c.key} data-day-person={c.title} className="flex min-w-0 items-center gap-2 px-1">
                {person ? (
                  <PersonAvatar person={person} className="h-9 w-9 shrink-0 text-sm" />
                ) : (
                  <FamilyAvatar
                    color={dominantColor(c.occurrences, peopleById, calendarsById)}
                    className="h-9 w-9 text-sm"
                  />
                )}
                <span className="truncate text-lg font-extrabold text-ink">{c.title}</span>
              </div>
            )
          })}
        </div>
      )}

      {hasAllDay && (
        <div className="animate-rise relative mb-3">
          <span className="absolute left-0 w-14 pt-2.5 text-right text-xs font-extrabold uppercase text-ink-faint">
            All day
          </span>
          <div className={`grid gap-x-1.5 ${TIME_GUTTER_CLASS}`} style={gridColumns}>
            {columns.map((c) => (
              <div key={c.key} className="flex min-w-0 flex-col gap-1.5">
                {c.occurrences.filter(inAllDayBand).map((occ) => (
                  <button
                    key={occ.key}
                    type="button"
                    data-day-event
                    onClick={() => openEdit(occ)}
                    className="pressable flex min-h-10 min-w-0 items-center gap-2 rounded-lg bg-card px-3 text-left text-base font-bold text-ink shadow-card"
                    style={{ borderLeft: `5px solid ${c.accent!(occ)}` }}
                  >
                    <span className="truncate">{occ.title}</span>
                    {occ.location && (
                      <span className="min-w-0 shrink truncate text-sm font-normal text-ink-soft">@ {occ.location}</span>
                    )}
                    {occ.isRecurring && <RepeatIcon size={14} className="shrink-0 opacity-70" />}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <TimeGrid
        columns={columns}
        peopleById={peopleById}
        calendarsById={calendarsById}
        timeFormat={timeFormat}
        onCreate={openCreate}
        onEdit={openEdit}
      />

      <div className="animate-rise mt-3 shrink-0">
        <MealStrip date={focusedDate} meals={mealsByDay.get(focusedDate) ?? []} onOpen={setMealDate} compact={false} inline />
      </div>
    </div>
  )
}
