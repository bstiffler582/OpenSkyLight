import { useState } from 'react'
import type { PersonDto, StarChartDto } from '@shared/types'
import { MAX_CHART_GOAL } from '@shared/starCharts'
import { useStarChartMutations, useStarCharts } from '../api/hooks'
import { Card, EmptyNote, FieldLabel, GhostButton, PersonAvatar, PrimaryButton, SectionLabel, TextInput } from '../components/ui'

/** Star charts per person: mark, undo and reset, plus add, edit and delete. */
export function StarCharts({ people }: { people: PersonDto[] }) {
  const { data: charts = [], isPending } = useStarCharts()
  const [editingId, setEditingId] = useState<string | 'new' | null>(null)
  if (people.length === 0) return null

  return (
    <div className="flex flex-col gap-4">
      {/* the column gap already spaces it; cancel the label's own bottom margin */}
      <div className="-mb-2">
        <SectionLabel>Star charts</SectionLabel>
      </div>
      {isPending && <EmptyNote>Loading…</EmptyNote>}
      {!isPending && charts.length === 0 && (
        <EmptyNote>No star charts yet. Add one to count a behavior toward stars.</EmptyNote>
      )}

      {people
        .filter((p) => charts.some((c) => c.personId === p.id))
        .map((person) => (
          <Card key={person.id}>
            <div className="mb-1 flex items-center gap-2.5">
              <PersonAvatar name={person.name} color={person.color} />
              <h2 className="flex-1 truncate font-display text-xl font-semibold">{person.name}</h2>
            </div>
            {charts
              .filter((c) => c.personId === person.id)
              .map((chart) => (
                <div key={chart.id} className="border-b border-line/60 py-3 last:border-0 last:pb-0">
                  {editingId === chart.id ? (
                    <StarChartEditor chart={chart} people={people} onDone={() => setEditingId(null)} />
                  ) : (
                    <ChartRow chart={chart} person={person} onEdit={() => setEditingId(chart.id)} />
                  )}
                </div>
              ))}
          </Card>
        ))}

      {editingId === 'new' ? (
        <Card>
          <StarChartEditor chart={null} people={people} onDone={() => setEditingId(null)} />
        </Card>
      ) : (
        <GhostButton onClick={() => setEditingId('new')}>+ New star chart</GhostButton>
      )}
    </div>
  )
}

function ChartRow({ chart, person, onEdit }: { chart: StarChartDto; person: PersonDto; onEdit: () => void }) {
  const { mark, unmark, reset } = useStarChartMutations()
  const { marks, goal, bonusStars, full } = chart.current
  const busy = mark.isPending || unmark.isPending || reset.isPending
  // only the latest action's error: each tap clears the others
  const error = mark.error ?? unmark.error ?? reset.error
  const run = (action: typeof mark): void => {
    for (const m of [mark, unmark, reset]) m.reset()
    action.mutate({ id: chart.id })
  }

  return (
    <div data-testid="star-chart">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            aria-label={`Edit ${chart.title} for ${person.name}`}
            onClick={onEdit}
            className="pressable flex min-h-11 w-full items-center gap-2 text-left"
          >
            <span className="min-w-0 flex-1 text-base font-bold break-words">{chart.title}</span>
            {bonusStars > 0 && (
              <span className="shrink-0 text-sm font-extrabold text-ink-faint">+{bonusStars} bonus</span>
            )}
          </button>
          <div
            role="img"
            aria-label={`${marks} of ${goal}`}
            className={`flex flex-wrap gap-x-0.5 leading-none ${goal > 10 ? 'text-xl' : 'text-2xl'}`}
          >
            {Array.from({ length: goal }, (_, i) => (
              <span key={i} aria-hidden className={i < marks ? 'text-ember' : 'text-line'}>
                ★
              </span>
            ))}
          </div>
        </div>
        {!full && (
          <button
            type="button"
            aria-label={`Add a mark to ${chart.title} for ${person.name}`}
            disabled={busy}
            onClick={() => run(mark)}
            className="pressable h-13 w-13 shrink-0 rounded-full bg-ember text-2xl font-extrabold text-white disabled:opacity-40"
          >
            +
          </button>
        )}
      </div>

      <div className="mt-1 flex min-h-11 items-center gap-2">
        <span className={`flex-1 text-sm font-bold ${full ? 'text-ember' : 'text-ink-faint'}`}>
          {!full
            ? `${marks} of ${goal} · ${goal - marks} to go`
            : bonusStars > 0
              ? `Full! +${bonusStars} bonus`
              : 'Full!'}
        </span>
        {marks > 0 && (
          <button
            type="button"
            aria-label={`Undo the last mark on ${chart.title} for ${person.name}`}
            disabled={busy}
            onClick={() => run(unmark)}
            className="pressable min-h-11 rounded-xl px-3 text-sm font-extrabold text-ink-soft disabled:opacity-40"
          >
            Undo
          </button>
        )}
        {full && (
          <button
            type="button"
            aria-label={`Reset ${chart.title} for ${person.name}`}
            disabled={busy}
            onClick={() => run(reset)}
            className="pressable min-h-11 rounded-xl bg-ember px-4 text-sm font-extrabold text-white disabled:opacity-40"
          >
            Reset
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm font-bold text-ember">
          {error.message}
        </p>
      )}
    </div>
  )
}

function CountField({
  label,
  noun,
  value,
  onChange,
  min,
  max,
  star = false
}: {
  label: string
  /** for the buttons' labels: "Fewer stars", "More stars" */
  noun: string
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  star?: boolean
}) {
  const button = 'pressable h-11 w-11 rounded-xl bg-paper-deep text-lg font-extrabold disabled:opacity-40'
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`Fewer ${noun}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className={button}
        >
          −
        </button>
        <span className="min-w-12 text-center text-base font-extrabold tabular-nums">
          {star && '★ '}
          {value}
        </span>
        <button
          type="button"
          aria-label={`More ${noun}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className={button}
        >
          +
        </button>
      </div>
    </div>
  )
}

/** The same options as the display; a chart stays with its person once made. */
function StarChartEditor({
  chart,
  people,
  onDone
}: {
  chart: StarChartDto | null
  people: PersonDto[]
  onDone: () => void
}) {
  const { create, update, remove } = useStarChartMutations()
  const [title, setTitle] = useState(chart?.title ?? '')
  const [personIds, setPersonIds] = useState<string[]>([])
  const [goal, setGoal] = useState(chart?.goal ?? 5)
  const [bonusStars, setBonusStars] = useState(chart?.bonusStars ?? 5)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // a chart in progress can't be given a goal it has already reached
  const minGoal = chart && !chart.current.full ? chart.current.marks + 1 : 1
  const valid = title.trim() !== '' && (chart !== null || personIds.length > 0)
  const busy = create.isPending || update.isPending || remove.isPending
  const error = create.error ?? update.error ?? remove.error

  const save = (): void => {
    if (!valid || busy) return
    const common = { title: title.trim(), goal, bonusStars }
    if (chart) update.mutate({ id: chart.id, ...common }, { onSuccess: onDone })
    else create.mutate({ personIds, ...common }, { onSuccess: onDone })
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
        <FieldLabel>Behavior</FieldLabel>
        <TextInput value={title} onChange={setTitle} placeholder="e.g. Kind to others" autoFocus={!chart} />
      </div>

      {!chart && (
        <div>
          <FieldLabel>Who (each gets their own chart)</FieldLabel>
          <div className="flex flex-wrap gap-2">
            {people.map((p) => {
              const on = personIds.includes(p.id)
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPersonIds(on ? personIds.filter((x) => x !== p.id) : [...personIds, p.id])}
                  className={`pressable flex min-h-11 items-center gap-1.5 rounded-full py-1 pr-3 pl-1.5 text-sm font-extrabold ${
                    on ? 'bg-ember text-white' : 'bg-paper-deep text-ink-soft'
                  }`}
                >
                  <PersonAvatar name={p.name} color={p.color} size="sm" />
                  {p.name}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-x-6 gap-y-4">
        <CountField label="Times to fill it" noun="times" value={goal} onChange={setGoal} min={minGoal} max={MAX_CHART_GOAL} />
        <CountField label="Bonus stars when full" noun="bonus stars" value={bonusStars} onChange={setBonusStars} min={0} max={99} star />
      </div>
      {chart?.current.full && (
        <p className="text-sm font-semibold text-ink-faint">
          This chart is full. A new goal or bonus applies after it is reset.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-bold text-ember">
          {error.message}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <PrimaryButton type="submit" disabled={!valid || busy}>
          {chart ? 'Save' : 'Add star chart'}
        </PrimaryButton>
        <GhostButton onClick={onDone}>Cancel</GhostButton>
        {chart && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (confirmDelete) remove.mutate({ id: chart.id }, { onSuccess: onDone })
              else setConfirmDelete(true)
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
