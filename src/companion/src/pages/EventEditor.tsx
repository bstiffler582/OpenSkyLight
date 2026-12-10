import { useMemo, useState, type ReactNode } from 'react'
import { DateTime } from 'luxon'
import type { EditScope, EventPatch, OccurrenceDto, RecurrenceInput } from '@shared/types'
import { describeRecurrence } from '@shared/recurrence/build'
import { useCalendars, useEventDetail, useEventMutations, usePeople } from '../api/hooks'
import { PersonAvatar, PrimaryButton, TextInput } from '../components/ui'

/** rrule convention: 0 = Monday … 6 = Sunday */
const WEEKDAY_SHORT = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const WEEKDAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const REPEAT_OPTIONS: { value: 'none' | RecurrenceInput['freq']; label: string }[] = [
  { value: 'none', label: 'Never' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' }
]

interface FormState {
  title: string
  calendarId: string
  personIds: string[]
  allDay: boolean
  /** YYYY-MM-DD */
  date: string
  endDate: string
  /** HH:mm */
  startTime: string
  endTime: string
  location: string
  recurrence: RecurrenceInput | null
}

/** What the editor was opened on: a new event, or an existing occurrence. */
export type EditorTarget = { mode: 'create' } | { mode: 'edit'; occurrence: OccurrenceDto }

function occurrenceToForm(occ: OccurrenceDto, location: string, recurrence: RecurrenceInput | null): FormState {
  const start = DateTime.fromISO(occ.start)
  const end = DateTime.fromISO(occ.end)
  const lastDay = end > start ? end.minus({ milliseconds: 1 }) : end
  return {
    title: occ.title,
    calendarId: occ.calendarId,
    personIds: occ.personIds,
    allDay: occ.allDay,
    date: start.toISODate()!,
    endDate: lastDay.toISODate()!,
    startTime: occ.allDay ? '09:00' : start.toFormat('HH:mm'),
    endTime: occ.allDay ? '10:00' : end.toFormat('HH:mm'),
    location,
    recurrence
  }
}

/** Times in the phone's zone (same as the agenda list shows them). */
function formTimes(form: FormState): { start: string; end: string } {
  if (form.allDay) {
    const start = DateTime.fromISO(form.date).startOf('day')
    const last = DateTime.fromISO(form.endDate < form.date ? form.date : form.endDate)
    return { start: start.toUTC().toISO()!, end: last.plus({ days: 1 }).startOf('day').toUTC().toISO()! }
  }
  return {
    start: DateTime.fromISO(`${form.date}T${form.startTime}`).toUTC().toISO()!,
    end: DateTime.fromISO(`${form.date}T${form.endTime}`).toUTC().toISO()!
  }
}

function addMinutes(hhmm: string, minutes: number): string {
  const t = DateTime.fromFormat(hhmm, 'HH:mm').plus({ minutes })
  // keep timed events within the day
  return t.hasSame(DateTime.fromFormat(hhmm, 'HH:mm'), 'day') ? t.toFormat('HH:mm') : '23:59'
}

function Label({ children }: { children: ReactNode }) {
  return <div className="mb-1.5 text-xs font-extrabold tracking-wider text-ink-faint uppercase">{children}</div>
}

const FIELD =
  'min-h-11 w-full min-w-0 rounded-xl border border-line bg-paper px-3 text-base font-semibold outline-none focus:border-ember'
/** iOS Safari gives native date/time inputs a wide intrinsic size and collapses empty ones; see styles.css */
const DATE_FIELD = `${FIELD} osl-datetime`

/** Full-screen event editor for the phone: create, edit and delete events. */
export function EventEditor({ target, onClose }: { target: EditorTarget; onClose: () => void }) {
  const { data: people = [] } = usePeople()
  const { data: calendars = [] } = useCalendars()
  const mutations = useEventMutations()
  const occ = target.mode === 'edit' ? target.occurrence : null
  const { data: detail, isPending: detailPending } = useEventDetail(occ?.eventId ?? null)
  const writable = calendars.filter((c) => !c.readOnly)

  const initial: FormState | null = useMemo(() => {
    if (target.mode === 'create') {
      if (writable.length === 0) return null
      const start = DateTime.now().plus({ hours: 1 }).startOf('hour')
      const sameDay = start.hour < 23
      return {
        title: '',
        calendarId: writable[0].id,
        personIds: [],
        allDay: false,
        date: (sameDay ? start : DateTime.now().plus({ days: 1 })).toISODate()!,
        endDate: (sameDay ? start : DateTime.now().plus({ days: 1 })).toISODate()!,
        startTime: sameDay ? start.toFormat('HH:mm') : '09:00',
        endTime: sameDay ? start.plus({ hours: 1 }).toFormat('HH:mm') : '10:00',
        location: '',
        recurrence: null
      }
    }
    if (!detail) return null
    // for exception rows the rule lives on the master; editing one occurrence never edits the rule
    return occurrenceToForm(occ!, detail.location ?? '', occ!.eventId === occ!.masterId ? detail.recurrence : null)
  }, [target, detail, occ, writable])

  const [form, setForm] = useState<FormState | null>(null)
  const [scopeAsk, setScopeAsk] = useState<'save' | 'delete' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const state = form ?? initial
  const title = target.mode === 'create' ? 'New event' : occ?.readOnly ? 'Event' : 'Edit event'

  const shell = (body: ReactNode): ReactNode => (
    <div className="fixed inset-0 z-50 flex flex-col bg-paper">
      <header
        className="flex items-center gap-2 border-b border-line px-4 pb-3"
        style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}
      >
        <button type="button" onClick={onClose} className="pressable min-h-11 px-1 text-base font-extrabold text-ink-soft">
          Cancel
        </button>
        <h2 className="flex-1 text-center font-display text-xl font-semibold">{title}</h2>
        <span className="w-14" />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        {body}
      </div>
    </div>
  )

  if (!state) {
    if (target.mode === 'create' && calendars.length > 0 && writable.length === 0) {
      return shell(<p className="text-base font-semibold text-ink-faint">All calendars are read-only — add a local calendar on the display.</p>)
    }
    if (target.mode === 'edit' && !detailPending && !detail) {
      return shell(<p className="text-base font-semibold text-ink-faint">This event no longer exists.</p>)
    }
    return shell(<p className="text-base font-semibold text-ink-faint">Loading…</p>)
  }

  const patch = (p: Partial<FormState>): void => setForm({ ...state, ...p })
  const readOnly = occ?.readOnly ?? false
  const isRecurringSeries = occ?.isRecurring ?? false
  const recurrenceChanged = JSON.stringify(state.recurrence) !== JSON.stringify(initial?.recurrence ?? null)
  const valid = state.title.trim() !== '' && (state.allDay || state.endTime > state.startTime)
  // An 'all events' save that moves the occurrences resets individually changed or
  // deleted ones (as on the display), so the scope picker warns first.
  const movesSeries =
    !!initial &&
    (recurrenceChanged ||
      state.allDay !== initial.allDay ||
      state.date !== initial.date ||
      (!state.allDay && state.startTime !== initial.startTime))
  const seriesHasOverrides = !!occ && (occ.eventId !== occ.masterId || (detail?.hasOverrides ?? false))

  const fail = (err: Error): void => setError(err.message)

  const buildChanges = (): EventPatch => {
    const changes: EventPatch = {}
    if (!initial) return changes
    if (state.title !== initial.title) changes.title = state.title.trim()
    if (state.location !== initial.location) changes.location = state.location.trim() || null
    if (JSON.stringify([...state.personIds].sort()) !== JSON.stringify([...initial.personIds].sort()))
      changes.personIds = state.personIds
    const timesChanged =
      state.allDay !== initial.allDay ||
      state.date !== initial.date ||
      state.endDate !== initial.endDate ||
      state.startTime !== initial.startTime ||
      state.endTime !== initial.endTime
    if (timesChanged) {
      const t = formTimes(state)
      changes.start = t.start
      changes.end = t.end
      changes.allDay = state.allDay
      changes.tz = DateTime.local().zoneName
    }
    if (recurrenceChanged) changes.recurrence = state.recurrence
    return changes
  }

  const save = (scope: EditScope = 'all'): void => {
    setError(null)
    if (target.mode === 'create') {
      const t = formTimes(state)
      mutations.create.mutate(
        {
          calendarId: state.calendarId,
          title: state.title.trim(),
          location: state.location.trim() || null,
          start: t.start,
          end: t.end,
          tz: DateTime.local().zoneName,
          allDay: state.allDay,
          personIds: state.personIds,
          recurrence: state.recurrence
        },
        { onSuccess: onClose, onError: fail }
      )
      return
    }
    const changes = buildChanges()
    if (Object.keys(changes).length === 0) {
      onClose()
      return
    }
    mutations.update.mutate(
      { id: scope === 'this' ? occ!.eventId : occ!.masterId, scope, occurrenceStart: occ!.occurrenceStart, changes },
      { onSuccess: onClose, onError: fail }
    )
  }

  const doDelete = (scope: EditScope = 'all'): void => {
    setError(null)
    mutations.remove.mutate(
      { id: scope === 'this' ? occ!.eventId : occ!.masterId, scope, occurrenceStart: occ!.occurrenceStart },
      { onSuccess: onClose, onError: fail }
    )
  }

  const onSave = (): void => {
    if (!valid || readOnly) return
    if (target.mode === 'edit' && isRecurringSeries) setScopeAsk('save')
    else save()
  }

  const onDelete = (): void => {
    if (isRecurringSeries) setScopeAsk('delete')
    else if (!confirmDelete) setConfirmDelete(true)
    else doDelete('all')
  }

  const setRepeat = (value: 'none' | RecurrenceInput['freq']): void =>
    patch({
      recurrence:
        value === 'none'
          ? null
          : {
              freq: value,
              ...(value === 'weekly' ? { byWeekdays: [DateTime.fromISO(state.date).weekday - 1] } : {}),
              ...(state.recurrence?.untilDate ? { untilDate: state.recurrence.untilDate } : {})
            }
    })

  const busy = mutations.create.isPending || mutations.update.isPending || mutations.remove.isPending

  return shell(
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
    >
      {readOnly && (
        <p className="rounded-xl bg-paper-deep px-3 py-2 text-sm font-bold text-ink-soft">
          This event is on a read-only calendar and can't be changed here.
        </p>
      )}
      {/* min-w-0: a fieldset otherwise refuses to shrink below its content, and iOS date fields are wide */}
      <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-5">
        <TextInput value={state.title} onChange={(t) => patch({ title: t })} placeholder="What's happening?" autoFocus={target.mode === 'create'} />

        {people.length > 0 && (
          <div>
            <Label>Who</Label>
            <div className="flex flex-wrap gap-2">
              {people.map((p) => {
                const on = state.personIds.includes(p.id)
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      patch({ personIds: on ? state.personIds.filter((id) => id !== p.id) : [...state.personIds, p.id] })
                    }
                    className={`pressable flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-sm font-extrabold ${
                      on ? 'text-white' : 'bg-paper-deep text-ink-soft'
                    }`}
                    style={on ? { backgroundColor: p.color } : undefined}
                  >
                    <PersonAvatar name={p.name} color={p.color} size="sm" />
                    {p.name}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div className="flex items-end gap-3">
          <label className="min-w-0 flex-1">
            <Label>{state.allDay ? 'First day' : 'Date'}</Label>
            <input
              type="date"
              className={DATE_FIELD}
              value={state.date}
              onChange={(e) =>
                e.target.value && patch({ date: e.target.value, endDate: state.endDate < e.target.value ? e.target.value : state.endDate })
              }
            />
          </label>
          <button
            type="button"
            role="switch"
            aria-checked={state.allDay}
            onClick={() => patch({ allDay: !state.allDay })}
            className={`pressable min-h-11 shrink-0 rounded-xl px-3 text-sm font-extrabold ${
              state.allDay ? 'bg-ember text-white' : 'bg-paper-deep text-ink-soft'
            }`}
          >
            All day
          </button>
        </div>

        {state.allDay ? (
          <label>
            <Label>Last day</Label>
            <input
              type="date"
              className={DATE_FIELD}
              value={state.endDate}
              min={state.date}
              onChange={(e) => e.target.value && patch({ endDate: e.target.value })}
            />
          </label>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
            <label>
              <Label>Starts</Label>
              <input
                type="time"
                className={DATE_FIELD}
                value={state.startTime}
                onChange={(e) => {
                  if (!e.target.value) return
                  // keep the duration when the start moves
                  const duration = Math.max(
                    DateTime.fromFormat(state.endTime, 'HH:mm').diff(DateTime.fromFormat(state.startTime, 'HH:mm'), 'minutes').minutes,
                    15
                  )
                  patch({ startTime: e.target.value, endTime: addMinutes(e.target.value, duration) })
                }}
              />
            </label>
            <label>
              <Label>Ends</Label>
              <input
                type="time"
                className={DATE_FIELD}
                value={state.endTime}
                onChange={(e) => e.target.value && patch({ endTime: e.target.value })}
              />
            </label>
            {state.endTime <= state.startTime && (
              <p className="col-span-2 text-sm font-bold text-ember">The end time must be after the start.</p>
            )}
          </div>
        )}

        <div>
          <Label>Repeats</Label>
          <div className="flex flex-wrap gap-2">
            {REPEAT_OPTIONS.map((o) => {
              const on = (state.recurrence?.freq ?? 'none') === o.value
              return (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setRepeat(o.value)}
                  className={`pressable min-h-10 rounded-full px-3.5 text-sm font-extrabold ${
                    on ? 'bg-ink text-paper' : 'bg-paper-deep text-ink-soft'
                  }`}
                >
                  {o.label}
                </button>
              )
            })}
          </div>
          {state.recurrence?.freq === 'weekly' && (
            <div className="mt-3 flex justify-between gap-1">
              {WEEKDAY_SHORT.map((label, i) => {
                const on = state.recurrence?.byWeekdays?.includes(i) ?? false
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={WEEKDAY_LONG[i]}
                    aria-pressed={on}
                    onClick={() => {
                      const cur = state.recurrence?.byWeekdays ?? []
                      const next = on ? cur.filter((d) => d !== i) : [...cur, i]
                      patch({ recurrence: { ...state.recurrence!, byWeekdays: next.length > 0 ? next.sort((a, b) => a - b) : [i] } })
                    }}
                    className={`pressable flex h-10 w-10 items-center justify-center rounded-full text-sm font-extrabold ${
                      on ? 'bg-ember text-white' : 'bg-paper-deep text-ink-soft'
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          )}
          {state.recurrence && (
            <div className="mt-3 flex flex-col gap-2">
              <span className="text-sm font-bold text-ink-soft">{describeRecurrence(state.recurrence)}</span>
              <div className="flex items-center gap-2">
                <label className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="shrink-0 text-sm font-bold text-ink-faint">Until</span>
                  <input
                    // remount when cleared: iOS Safari can keep showing the old date after value is reset to ''
                    key={state.recurrence.untilDate ? 'until-set' : 'until-empty'}
                    type="date"
                    className={DATE_FIELD}
                    value={state.recurrence.untilDate ?? ''}
                    min={state.date}
                    onChange={(e) =>
                      patch({ recurrence: { ...state.recurrence!, untilDate: e.target.value || undefined } })
                    }
                  />
                </label>
                {/* outside the label: on iOS a tap inside the label can open the date picker instead */}
                {state.recurrence.untilDate && (
                  <button
                    type="button"
                    onClick={() => patch({ recurrence: { ...state.recurrence!, untilDate: undefined } })}
                    className="pressable min-h-11 shrink-0 rounded-xl bg-paper-deep px-3 text-sm font-extrabold text-ink-soft"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div>
          <Label>Location</Label>
          <TextInput value={state.location} onChange={(location) => patch({ location })} placeholder="Optional" />
        </div>

        {target.mode === 'create' && writable.length > 1 && (
          <div>
            <Label>Calendar</Label>
            <div className="flex flex-wrap gap-2">
              {writable.map((c) => {
                const on = state.calendarId === c.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => patch({ calendarId: c.id })}
                    className={`pressable flex min-h-10 items-center gap-2 rounded-full px-3.5 text-sm font-extrabold ${
                      on ? 'bg-ink text-paper' : 'bg-paper-deep text-ink-soft'
                    }`}
                  >
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: c.color }} />
                    {c.name}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </fieldset>

      {error && (
        <p role="alert" className="text-sm font-bold text-ember">
          {error}
        </p>
      )}

      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton type="submit" disabled={!valid || busy}>
            {target.mode === 'create' ? 'Add event' : 'Save'}
          </PrimaryButton>
          {target.mode === 'edit' && (
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              className="pressable ml-auto min-h-11 rounded-xl px-3 text-base font-extrabold text-ember"
            >
              {confirmDelete ? 'Tap again to delete' : 'Delete'}
            </button>
          )}
        </div>
      )}

      {scopeAsk && (
        <ScopePicker
          intent={scopeAsk}
          hideThis={scopeAsk === 'save' && recurrenceChanged}
          resetWarning={scopeAsk === 'save' && movesSeries && seriesHasOverrides}
          onCancel={() => setScopeAsk(null)}
          onPick={(scope) => {
            const intent = scopeAsk
            setScopeAsk(null)
            if (intent === 'save') save(scope)
            else doDelete(scope)
          }}
        />
      )}
    </form>
  )
}

/** "Just this one / this and following / all" for repeating events, as on the display. */
function ScopePicker({
  intent,
  hideThis,
  resetWarning,
  onCancel,
  onPick
}: {
  intent: 'save' | 'delete'
  hideThis: boolean
  /** saving to the whole series will reset individually changed/deleted occurrences */
  resetWarning: boolean
  onCancel: () => void
  onPick: (scope: EditScope) => void
}) {
  const btn = 'pressable min-h-12 w-full rounded-xl px-4 text-base font-extrabold'
  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-ink/35" onClick={onCancel}>
      <div
        className="w-full rounded-t-3xl bg-card p-5 shadow-card"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-3 font-display text-xl font-semibold">
          {intent === 'save' ? 'Change' : 'Delete'} a repeating event
        </h3>
        <div className="flex flex-col gap-2">
          {!hideThis && (
            <button type="button" className={`${btn} bg-paper-deep text-ink`} onClick={() => onPick('this')}>
              Just this one
            </button>
          )}
          <button type="button" className={`${btn} bg-paper-deep text-ink`} onClick={() => onPick('following')}>
            This and following
          </button>
          <button
            type="button"
            className={`${btn} ${intent === 'delete' ? 'bg-ember-deep' : 'bg-ember'} text-white`}
            onClick={() => onPick('all')}
          >
            All events in the series
          </button>
          {resetWarning && (
            <p className="px-1 text-sm font-semibold text-ink-soft">
              All events will follow the new schedule, which undoes any you changed or deleted one at a time.
            </p>
          )}
          <button type="button" className={`${btn} text-ink-soft`} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
