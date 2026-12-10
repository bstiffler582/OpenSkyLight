import { useState } from 'react'
import { DateTime } from 'luxon'
import type { ChoreDto, PersonDto, RecurrenceInput } from '@shared/types'
import { describeRecurrence } from '@shared/recurrence/build'
import {
  useBalances,
  useChoreMutations,
  useChores,
  useChoresDay,
  usePeople,
  useRedemptionMutations,
  useRedemptions,
  useStarMutations
} from '../api/hooks'
import { Card, CheckCircle, EmptyNote, GhostButton, PersonAvatar, PrimaryButton, SectionLabel, TextInput } from '../components/ui'

type Schedule = 'daily' | 'weekly' | 'once'
type Routine = 'any' | 'morning' | 'evening'

/** rrule convention: 0 = Monday … 6 = Sunday */
const WEEKDAY_SHORT = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const todayRruleWeekday = (): number => DateTime.now().weekday - 1

function scheduleOf(recurrence: RecurrenceInput | null): Schedule {
  if (!recurrence) return 'once'
  return recurrence.freq === 'weekly' ? 'weekly' : 'daily'
}

/** Stars tab: star balances (with manual add/remove) plus today's chores. */
export function StarsPage() {
  const today = DateTime.now().toISODate()!
  const { data: dayChores = [], isPending } = useChoresDay(today)
  const { data: people = [] } = usePeople()
  const { data: balances = [] } = useBalances()
  const mutations = useChoreMutations()
  const [showForm, setShowForm] = useState(false)
  const [showManage, setShowManage] = useState(false)

  const balanceOf = (personId: string): number => balances.find((b) => b.personId === personId)?.balance ?? 0

  return (
    <div className="flex flex-col gap-4">
      <RewardRequests people={people} />
      <StarBalances people={people} balanceOf={balanceOf} />

      {/* the column gap already spaces it; cancel the label's own bottom margin */}
      <div className="-mb-2">
        <SectionLabel>Today's chores</SectionLabel>
      </div>
      {isPending && <EmptyNote>Loading…</EmptyNote>}
      {!isPending && dayChores.length === 0 && <EmptyNote>No chores today.</EmptyNote>}

      {people
        .filter((p) => dayChores.some((c) => c.personId === p.id))
        .map((person) => {
          const theirs = dayChores.filter((c) => c.personId === person.id)
          const done = theirs.filter((c) => c.completed).length
          return (
            <Card key={person.id}>
              <div className="mb-1 flex items-center gap-2.5">
                <PersonAvatar name={person.name} color={person.color} />
                <h2 className="flex-1 truncate font-display text-xl font-semibold">{person.name}</h2>
                <span className="text-sm font-extrabold text-ink-faint">
                  {done}/{theirs.length} done
                </span>
              </div>
              {theirs.map((chore) => (
                <div key={chore.choreId} className="flex items-center border-b border-line/60 last:border-0">
                  <CheckCircle
                    checked={chore.completed}
                    color={person.color}
                    onTap={() =>
                      chore.completed
                        ? mutations.uncomplete.mutate({ choreId: chore.choreId, date: today })
                        : mutations.complete.mutate({ choreId: chore.choreId, date: today })
                    }
                    label={`${chore.completed ? 'Uncheck' : 'Check off'} ${chore.title}`}
                  />
                  <span
                    className={`min-w-0 flex-1 truncate py-2 text-base font-semibold ${chore.completed ? 'text-ink-faint line-through' : ''}`}
                  >
                    {chore.title}
                  </span>
                  {chore.starsValue > 0 && (
                    <span className="shrink-0 text-sm font-extrabold text-ink-faint">★ {chore.starsValue}</span>
                  )}
                </div>
              ))}
            </Card>
          )
        })}

      {showForm ? (
        <Card>
          <ChoreEditor chore={null} people={people} onDone={() => setShowForm(false)} />
        </Card>
      ) : (
        people.length > 0 && <GhostButton onClick={() => setShowForm(true)}>+ New chore</GhostButton>
      )}

      <GhostButton onClick={() => setShowManage((v) => !v)}>
        {showManage ? 'Hide all chores' : 'Manage all chores'}
      </GhostButton>
      {showManage && <ManageChores people={people} />}
    </div>
  )
}

/** Reward requests waiting for a parent: grant, or deny to give the stars back. */
function RewardRequests({ people }: { people: PersonDto[] }) {
  const { data: requests = [] } = useRedemptions()
  const mutations = useRedemptionMutations()
  const busy = mutations.grant.isPending || mutations.deny.isPending
  const error = mutations.grant.error ?? mutations.deny.error
  if (requests.length === 0) return null
  return (
    <div>
      <SectionLabel>Waiting for approval</SectionLabel>
      <Card>
        {requests.map((r) => {
          const person = people.find((p) => p.id === r.personId)
          return (
            <div key={r.id} className="flex flex-col gap-2 border-b border-line/60 py-2.5 first:pt-0 last:border-0 last:pb-0">
              <div className="flex items-center gap-2.5">
                {person && <PersonAvatar name={person.name} color={person.color} size="sm" />}
                <span className="min-w-0 flex-1 truncate text-base font-bold">
                  {person?.name ?? 'Someone'} → {r.rewardTitle}
                </span>
                <span className="shrink-0 text-sm font-extrabold text-ember">★ {r.starsSpent}</span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => mutations.deny.mutate({ redemptionId: r.id })}
                  className="pressable min-h-11 flex-1 rounded-xl bg-paper-deep px-3 text-base font-extrabold text-ink-soft disabled:opacity-40"
                >
                  Deny
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => mutations.grant.mutate({ redemptionId: r.id })}
                  className="pressable min-h-11 flex-1 rounded-xl bg-ember px-3 text-base font-extrabold text-white disabled:opacity-40"
                >
                  Grant
                </button>
              </div>
            </div>
          )
        })}
        <p className="pt-2 text-xs font-semibold text-ink-faint">Denying a request gives the stars back.</p>
        {error && (
          <p role="alert" className="pt-1 text-sm font-bold text-ember">
            Couldn't update the request: {error.message}
          </p>
        )}
      </Card>
    </div>
  )
}

/** Every family member's balance, with − / + to remove or award stars by hand. */
function StarBalances({ people, balanceOf }: { people: PersonDto[]; balanceOf: (personId: string) => number }) {
  const stars = useStarMutations()
  if (people.length === 0) return <EmptyNote>Add family members on the kiosk to track stars.</EmptyNote>
  return (
    <div>
      <SectionLabel>Star balances</SectionLabel>
      <Card>
        {people.map((p) => {
          const balance = balanceOf(p.id)
          return (
            <div key={p.id} className="flex min-h-14 items-center gap-2.5 border-b border-line/60 last:border-0">
              <PersonAvatar name={p.name} color={p.color} />
              <span className="min-w-0 flex-1 truncate text-base font-bold">{p.name}</span>
              <button
                type="button"
                aria-label={`Remove a star from ${p.name}`}
                disabled={balance <= 0 || stars.adjust.isPending}
                onClick={() => stars.adjust.mutate({ personId: p.id, delta: -1 })}
                className="pressable h-11 w-11 rounded-xl bg-paper-deep text-lg font-extrabold disabled:opacity-40"
              >
                −
              </button>
              <span className="min-w-12 text-center text-lg font-extrabold tabular-nums text-ember">★ {balance}</span>
              <button
                type="button"
                aria-label={`Give ${p.name} a star`}
                disabled={stars.adjust.isPending}
                onClick={() => stars.adjust.mutate({ personId: p.id, delta: 1 })}
                className="pressable h-11 w-11 rounded-xl bg-paper-deep text-lg font-extrabold disabled:opacity-40"
              >
                +
              </button>
            </div>
          )
        })}
        {stars.adjust.error && (
          <p role="alert" className="pt-2 text-sm font-bold text-ember">
            Couldn't change stars: {stars.adjust.error.message}
          </p>
        )}
      </Card>
    </div>
  )
}

/** Segmented pill control, phone-sized. */
function Segmented<T extends string>({
  value,
  onChange,
  options
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
}) {
  return (
    <div className="flex overflow-hidden rounded-xl bg-paper-deep p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`min-h-10 flex-1 rounded-[10px] px-2 text-sm font-extrabold ${
            value === o.value ? 'bg-card shadow-card' : 'text-ink-soft'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function FieldLabel({ children }: { children: string }) {
  return <div className="mb-1.5 text-xs font-extrabold tracking-wider text-ink-faint uppercase">{children}</div>
}

/**
 * Add or edit a chore with the same options as the kiosk: who, stars, routine,
 * and repeat (every day / weekly on chosen days / one time). Existing chores can
 * also be deleted.
 */
function ChoreEditor({ chore, people, onDone }: { chore: ChoreDto | null; people: PersonDto[]; onDone: () => void }) {
  const mutations = useChoreMutations()
  const [title, setTitle] = useState(chore?.title ?? '')
  const [personId, setPersonId] = useState(chore?.personId ?? people[0]?.id ?? '')
  const [stars, setStars] = useState(chore?.starsValue ?? 1)
  const [routine, setRoutine] = useState<Routine>(chore?.routine ?? 'any')
  const initialSchedule = chore ? scheduleOf(chore.recurrence) : 'daily'
  const [schedule, setSchedule] = useState<Schedule>(initialSchedule)
  const [weekdays, setWeekdays] = useState<number[]>(
    chore?.recurrence?.byWeekdays?.length ? chore.recurrence.byWeekdays : [todayRruleWeekday()]
  )
  const [confirmDelete, setConfirmDelete] = useState(false)

  const valid = title.trim() !== '' && personId !== '' && (schedule !== 'weekly' || weekdays.length > 0)

  const save = (): void => {
    if (!valid) return
    const recurrence: RecurrenceInput | null =
      schedule === 'once'
        ? null
        : schedule === 'daily'
          ? { freq: 'daily' }
          : { freq: 'weekly', byWeekdays: [...weekdays].sort((a, b) => a - b) }
    const common = {
      title: title.trim(),
      personId,
      starsValue: stars,
      recurrence,
      routine: routine === 'any' ? null : routine
    }
    const today = DateTime.now().toISODate()!
    if (!chore) {
      mutations.create.mutate({ ...common, anchorDate: today })
    } else {
      // turning a repeating chore into a one-time one puts it on today, not on its old start date
      const anchorDate = schedule === 'once' && initialSchedule !== 'once' ? today : undefined
      mutations.update.mutate({ id: chore.id, ...common, ...(anchorDate ? { anchorDate } : {}) })
    }
    onDone()
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div>
        <FieldLabel>Chore</FieldLabel>
        <TextInput value={title} onChange={setTitle} placeholder="e.g. Feed the dog" autoFocus={!chore} />
      </div>

      <div>
        <FieldLabel>Who</FieldLabel>
        <div className="flex flex-wrap gap-2">
          {people.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPersonId(p.id)}
              className={`pressable flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-sm font-extrabold ${
                personId === p.id ? 'bg-ember text-white' : 'bg-paper-deep text-ink-soft'
              }`}
            >
              <PersonAvatar name={p.name} color={p.color} size="sm" />
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div>
          <FieldLabel>Stars</FieldLabel>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Fewer stars"
              onClick={() => setStars((s) => Math.max(0, s - 1))}
              className="pressable h-10 w-10 rounded-xl bg-paper-deep text-lg font-extrabold"
            >
              −
            </button>
            <span className="min-w-10 text-center text-base font-extrabold tabular-nums">★ {stars}</span>
            <button
              type="button"
              aria-label="More stars"
              onClick={() => setStars((s) => Math.min(99, s + 1))}
              className="pressable h-10 w-10 rounded-xl bg-paper-deep text-lg font-extrabold"
            >
              +
            </button>
          </div>
        </div>
      </div>

      <div>
        <FieldLabel>Routine</FieldLabel>
        <Segmented
          value={routine}
          onChange={setRoutine}
          options={[
            { value: 'any', label: 'Anytime' },
            { value: 'morning', label: 'Morning' },
            { value: 'evening', label: 'Evening' }
          ]}
        />
      </div>

      <div>
        <FieldLabel>Repeats</FieldLabel>
        <Segmented
          value={schedule}
          onChange={setSchedule}
          options={[
            { value: 'daily', label: 'Every day' },
            { value: 'weekly', label: 'Weekly' },
            { value: 'once', label: 'One time' }
          ]}
        />
        {schedule === 'weekly' && (
          <div className="mt-3 flex justify-between gap-1">
            {WEEKDAY_SHORT.map((label, i) => {
              const on = weekdays.includes(i)
              return (
                <button
                  key={i}
                  type="button"
                  aria-label={['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]}
                  aria-pressed={on}
                  onClick={() => setWeekdays(on ? weekdays.filter((d) => d !== i) : [...weekdays, i])}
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
        {schedule === 'once' && (
          <p className="mt-2 text-sm font-semibold text-ink-faint">Shows up today only.</p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <PrimaryButton type="submit" disabled={!valid}>
          {chore ? 'Save' : 'Add chore'}
        </PrimaryButton>
        <GhostButton onClick={onDone}>Cancel</GhostButton>
        {chore && (
          <button
            type="button"
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true)
                return
              }
              mutations.remove.mutate({ id: chore.id })
              onDone()
            }}
            className="pressable ml-auto min-h-11 rounded-xl px-3 text-base font-extrabold text-ember"
          >
            {confirmDelete ? 'Tap again to delete' : 'Delete'}
          </button>
        )}
      </div>
    </form>
  )
}

function ManageChores({ people }: { people: PersonDto[] }) {
  const { data: chores = [] } = useChores()
  const [editingId, setEditingId] = useState<string | null>(null)
  if (chores.length === 0) return <EmptyNote>No chores defined yet.</EmptyNote>
  return (
    <div className="flex flex-col gap-3">
      {chores.map((chore) => (
        <ManageChoreRow
          key={chore.id}
          chore={chore}
          people={people}
          editing={editingId === chore.id}
          onEdit={() => setEditingId(chore.id)}
          onDone={() => setEditingId(null)}
        />
      ))}
    </div>
  )
}

function ManageChoreRow({
  chore,
  people,
  editing,
  onEdit,
  onDone
}: {
  chore: ChoreDto
  people: PersonDto[]
  editing: boolean
  onEdit: () => void
  onDone: () => void
}) {
  const mutations = useChoreMutations()
  const person = people.find((p) => p.id === chore.personId)

  if (editing) {
    return (
      <Card>
        <ChoreEditor chore={chore} people={people} onDone={onDone} />
      </Card>
    )
  }

  return (
    <Card className={chore.active ? '' : 'opacity-60'}>
      <div className="flex items-center gap-2.5">
        {person && <PersonAvatar name={person.name} color={person.color} size="sm" />}
        <button type="button" onClick={onEdit} className="pressable min-w-0 flex-1 py-1 text-left">
          <span className="block truncate text-base font-bold">{chore.title}</span>
          <span className="block truncate text-sm font-bold text-ink-faint">
            {person?.name ?? '—'} · {chore.recurrence ? describeRecurrence(chore.recurrence) : 'One time'}
            {chore.routine ? ` · ${chore.routine}` : ''}
          </span>
        </button>
        {chore.starsValue > 0 && (
          <span className="shrink-0 text-sm font-extrabold text-ink-faint">★ {chore.starsValue}</span>
        )}
        <button
          type="button"
          onClick={() => mutations.update.mutate({ id: chore.id, active: !chore.active })}
          className="pressable shrink-0 rounded-lg bg-paper-deep px-2.5 py-1.5 text-sm font-extrabold text-ink-soft"
        >
          {chore.active ? 'Pause' : 'Resume'}
        </button>
      </div>
    </Card>
  )
}
