import { useState, type ReactNode } from 'react'
import { DateTime } from 'luxon'
import type { DayChoreDto, PersonDto, StarChartDto } from '@shared/types'
import { useBalances, useChoreMutations, useChoresDay, usePeople, useStarCharts } from '../../api/hooks'
import { useUi, ZONE } from '../../stores/uiStore'
import { isToday, textOn } from '../../lib/format'
import { PersonAvatar } from '../../components/PersonAvatar'
import { CheckIcon, MoonIcon, SunIcon } from '../../components/icons'
import { BigButton } from '../../components/ui'
import { useParentGate } from '../../components/ParentGate'
import { RewardsDialog } from './RewardsDialog'
import { StarChartCard } from './StarCharts'

function StarBadge({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-sun-soft px-2.5 py-1 text-sm font-extrabold text-ember-deep">
      <span aria-hidden>★</span>
      {count}
    </span>
  )
}

function ChoreRow({
  chore,
  person,
  date,
  canCheck
}: {
  chore: DayChoreDto
  person: PersonDto
  date: string
  canCheck: boolean
}) {
  const mutations = useChoreMutations()
  const toggle = (): void => {
    if (!canCheck) return
    if (chore.completed) mutations.uncomplete.mutate({ choreId: chore.choreId, date })
    else mutations.complete.mutate({ choreId: chore.choreId, date })
  }
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={!canCheck}
      className={`pressable flex w-full items-center gap-3 rounded-2xl bg-card p-3 text-left shadow-card disabled:opacity-60 ${
        chore.completed ? 'opacity-75' : ''
      }`}
    >
      <span
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[3px] transition-colors"
        style={{
          borderColor: person.color,
          backgroundColor: chore.completed ? person.color : 'transparent'
        }}
      >
        {chore.completed && <CheckIcon size={24} className="animate-pop" style={{ color: textOn(person.color) }} />}
      </span>
      <span
        className={`min-w-0 flex-1 truncate text-lg font-bold ${chore.completed ? 'text-ink-faint line-through' : ''}`}
      >
        {chore.title}
      </span>
      {chore.starsValue > 0 && <StarBadge count={chore.starsValue} />}
    </button>
  )
}

/** A person's column: avatar, name and star balance, with cards below. */
function PersonColumn({ person, detail, children }: { person: PersonDto; detail: string; children: ReactNode }) {
  const { data: balances = [] } = useBalances()
  const balance = balances.find((b) => b.personId === person.id)?.balance ?? 0
  return (
    <div className="flex min-h-0 w-full flex-col rounded-card bg-paper-deep/40 p-3">
      <div className="mb-3 flex items-center gap-3">
        <PersonAvatar person={person} className="h-12 w-12 text-base" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xl font-bold">{person.name}</div>
          <div className="text-sm font-bold text-ink-faint">{detail}</div>
        </div>
        <StarBadge count={balance} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">{children}</div>
    </div>
  )
}

function ChoreGroups({ person, chores, date, canCheck }: { person: PersonDto; chores: DayChoreDto[]; date: string; canCheck: boolean }) {
  const groups: { key: string; label: string | null; Icon: typeof SunIcon | null; items: DayChoreDto[] }[] = [
    { key: 'morning', label: 'Morning', Icon: SunIcon, items: chores.filter((c) => c.routine === 'morning') },
    { key: 'anytime', label: null, Icon: null, items: chores.filter((c) => c.routine === null) },
    { key: 'evening', label: 'Evening', Icon: MoonIcon, items: chores.filter((c) => c.routine === 'evening') }
  ].filter((g) => g.items.length > 0)
  return groups.map((g) => (
    <div key={g.key} className="flex flex-col gap-2">
      {g.label && (
        <div className="mt-1 flex items-center gap-1.5 px-1 text-sm font-extrabold tracking-wide text-ink-faint uppercase">
          {g.Icon && <g.Icon size={15} />}
          {g.label}
        </div>
      )}
      {g.items.map((c) => (
        <ChoreRow key={c.choreId} chore={c} person={person} date={date} canCheck={canCheck} />
      ))}
    </div>
  ))
}

/** One half of the page: a heading over a row of per-person columns. */
function Half({
  title,
  people,
  empty,
  column
}: {
  title: string
  people: PersonDto[]
  empty: string
  column: (person: PersonDto) => ReactNode
}) {
  const setSettingsOpen = useUi((s) => s.setSettingsOpen)
  return (
    <section aria-label={title} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <h2 className="font-display mb-3 truncate text-2xl">{title}</h2>
      {people.length === 0 ? (
        <div className="animate-rise mt-10 flex flex-col items-center gap-4 text-center">
          <p className="max-w-sm text-base font-semibold text-ink-soft">{empty}</p>
          <BigButton variant="ghost" onClick={() => setSettingsOpen(true)}>
            Open settings
          </BigButton>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto">
          {people.map((person, i) => (
            <div
              key={person.id}
              className="animate-rise flex min-h-0 max-w-96 min-w-68 flex-1"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              {column(person)}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/** Star charts on one half, the day's chores on the other, and rewards to spend the stars on. */
export function StarsView() {
  const focusedDate = useUi((s) => s.focusedDate)
  const hiddenPeople = useUi((s) => s.hiddenPeople)
  const { data: people = [] } = usePeople()
  const { data: chores = [] } = useChoresDay(focusedDate)
  const { data: charts = [] } = useStarCharts()
  const { guard, pinDialog } = useParentGate()
  const [rewardsOpen, setRewardsOpen] = useState(false)
  const day = DateTime.fromISO(focusedDate, { zone: ZONE })
  // checking off chores for other days is allowed only for today and the past
  const canCheck = focusedDate <= DateTime.now().setZone(ZONE).toISODate()!

  const visible = people.filter((p) => !hiddenPeople.includes(p.id))
  const choresOf = (p: PersonDto): DayChoreDto[] => chores.filter((c) => c.personId === p.id)
  const chartsOf = (p: PersonDto): StarChartDto[] => charts.filter((c) => c.personId === p.id)

  return (
    <div className="flex h-full flex-col px-6 pb-6">
      <div className="animate-rise mb-3 flex items-center gap-4">
        <h1 className="font-display flex-1 text-4xl">Stars</h1>
        <BigButton variant="ghost" onClick={() => setRewardsOpen(true)}>
          ★ Rewards
        </BigButton>
      </div>

      <div className="flex min-h-0 flex-1 gap-6 portrait:flex-col">
        <Half
          title="Star charts"
          people={visible.filter((p) => chartsOf(p).length > 0)}
          empty="No star charts yet. Parents can add them in Settings → Stars."
          column={(person) => {
            const theirs = chartsOf(person)
            return (
              <PersonColumn person={person} detail={`${theirs.length} ${theirs.length === 1 ? 'chart' : 'charts'}`}>
                {theirs.map((c) => (
                  <StarChartCard key={c.id} chart={c} person={person} guard={guard} />
                ))}
              </PersonColumn>
            )
          }}
        />
        <div className="w-px shrink-0 bg-line portrait:h-px portrait:w-full" />
        <Half
          title={isToday(focusedDate) ? "Today's chores" : `Chores · ${day.toFormat('cccc, LLL d')}`}
          people={visible.filter((p) => choresOf(p).length > 0)}
          empty="No chores for this day. Parents can set up routines and chores in Settings → Stars."
          column={(person) => {
            const theirs = choresOf(person)
            return (
              <PersonColumn person={person} detail={`${theirs.filter((c) => c.completed).length}/${theirs.length} done`}>
                <ChoreGroups person={person} chores={theirs} date={focusedDate} canCheck={canCheck} />
              </PersonColumn>
            )
          }}
        />
      </div>

      <RewardsDialog open={rewardsOpen} onClose={() => setRewardsOpen(false)} />
      {pinDialog}
    </div>
  )
}
