import { useState } from 'react'
import type { StarChartDto } from '@shared/types'
import { MAX_CHART_GOAL } from '@shared/starCharts'
import { usePeople, useStarChartMutations, useStarCharts } from '../../api/hooks'
import { BigButton, Dialog, FieldLabel, Stepper } from '../../components/ui'
import { OskInput } from '../../components/Osk'
import { PlusIcon } from '../../components/icons'
import { textOn } from '../../lib/format'

/** Settings → Stars: add, edit and delete star charts. */
export function StarChartsSection() {
  const { data: people = [] } = usePeople()
  const { data: charts = [] } = useStarCharts()
  const mutations = useStarChartMutations()
  const peopleById = new Map(people.map((p) => [p.id, p]))

  const [editing, setEditing] = useState<StarChartDto | 'new' | null>(null)
  const [title, setTitle] = useState('')
  const [personIds, setPersonIds] = useState<string[]>([])
  const [goal, setGoal] = useState(5)
  const [bonusStars, setBonusStars] = useState(5)

  const existing = editing !== null && editing !== 'new' ? editing : null
  // a chart in progress can't be given a goal it has already reached
  const minGoal = existing && !existing.current.full ? existing.current.marks + 1 : 1

  const openEditor = (chart: StarChartDto | 'new'): void => {
    setEditing(chart)
    setTitle(chart === 'new' ? '' : chart.title)
    setPersonIds(chart === 'new' ? [] : [chart.personId])
    setGoal(chart === 'new' ? 5 : chart.goal)
    setBonusStars(chart === 'new' ? 5 : chart.bonusStars)
  }

  const canSave = title.trim() !== '' && personIds.length > 0
  const save = (): void => {
    if (!canSave) return
    const common = { title: title.trim(), goal, bonusStars }
    const done = { onSuccess: () => setEditing(null) }
    if (existing) mutations.update.mutate({ id: existing.id, ...common }, done)
    else mutations.create.mutate({ personIds, ...common }, done)
  }

  return (
    <div>
      <FieldLabel>Star charts</FieldLabel>
      <p className="mb-2 text-sm font-semibold text-ink-faint">
        Count a behavior each time you see it. Each time earns a star, and filling the chart earns the bonus.
      </p>
      <div className="flex flex-col gap-2">
        {charts.map((c) => {
          const person = peopleById.get(c.personId)
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => openEditor(c)}
              className="pressable flex items-center gap-3 rounded-2xl bg-paper-deep/50 p-3 text-left"
            >
              <span className="h-6 w-6 shrink-0 rounded-full" style={{ backgroundColor: person?.color ?? '#999' }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-bold">{c.title}</span>
                <span className="block text-sm font-bold text-ink-faint">
                  {person?.name ?? '—'} · {c.current.marks} of {c.current.goal}
                  {c.timesFilled > 0 ? ` · filled ${c.timesFilled}×` : ''}
                </span>
              </span>
              {c.bonusStars > 0 && (
                <span className="text-base font-extrabold text-ember-deep">+{c.bonusStars} bonus</span>
              )}
            </button>
          )
        })}
        <BigButton variant="ghost" onClick={() => openEditor('new')} disabled={people.length === 0}>
          <span className="flex items-center justify-center gap-2">
            <PlusIcon size={20} /> Add star chart
          </span>
        </BigButton>
      </div>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={existing ? 'Edit star chart' : 'Add star chart'}
        wide
      >
        <div className="flex flex-col gap-4">
          <div>
            <FieldLabel>Behavior</FieldLabel>
            <OskInput value={title} onChange={setTitle} placeholder="e.g. Kind to others" autoFocus={!existing} />
          </div>
          {existing ? (
            <p className="text-base font-bold text-ink-soft">For {peopleById.get(existing.personId)?.name ?? '—'}</p>
          ) : (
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
                      className={`pressable rounded-full border-2 px-4 py-2 text-base font-bold ${
                        on ? 'border-transparent' : 'border-line bg-card text-ink-soft'
                      }`}
                      style={on ? { backgroundColor: p.color, color: textOn(p.color) } : undefined}
                    >
                      {p.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <div className="flex gap-10">
            <div>
              <FieldLabel>Times to fill it</FieldLabel>
              <Stepper value={goal} onChange={setGoal} min={minGoal} max={MAX_CHART_GOAL} />
            </div>
            <div>
              <FieldLabel>Bonus stars when full</FieldLabel>
              <Stepper value={bonusStars} onChange={setBonusStars} />
            </div>
          </div>
          {existing?.current.full && (
            <p className="text-sm font-semibold text-ink-faint">
              This chart is full. A new goal or bonus applies after it is reset.
            </p>
          )}
          <div className="mt-1 flex gap-3">
            {existing && (
              <BigButton
                variant="danger"
                onClick={() => {
                  mutations.remove.mutate({ id: existing.id })
                  setEditing(null)
                }}
              >
                Delete
              </BigButton>
            )}
            <div className="flex-1" />
            <BigButton variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </BigButton>
            <BigButton onClick={save} disabled={!canSave || mutations.create.isPending || mutations.update.isPending}>
              Save
            </BigButton>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
