import type { PersonDto, StarChartDto } from '@shared/types'
import { useStarChartMutations } from '../../api/hooks'
import { useToasts } from '../../stores/toastStore'
import { PlusIcon } from '../../components/icons'

/**
 * One behavior and its row of stars. Marking, undoing and resetting are
 * parent-only: each goes through `guard`, which asks for the PIN if needed.
 */
export function StarChartCard({
  chart,
  person,
  guard
}: {
  chart: StarChartDto
  person: PersonDto
  guard: (action: () => void) => void
}) {
  const mutations = useStarChartMutations()
  const pushToast = useToasts((s) => s.push)
  const { marks, goal, bonusStars, full } = chart.current
  const busy = mutations.mark.isPending || mutations.unmark.isPending || mutations.reset.isPending

  const mark = (): void =>
    guard(() =>
      mutations.mark.mutate(
        { id: chart.id },
        {
          onSuccess: (after) => {
            if (after.current.full) {
              const bonus = after.current.bonusStars
              pushToast(`${person.name} filled “${after.title}”${bonus > 0 ? ` and earned ${bonus} bonus stars` : ''}!`)
            }
          }
        }
      )
    )

  return (
    <div
      data-testid="star-chart"
      className={`rounded-2xl p-3 shadow-card transition-colors ${full ? 'bg-sun-soft' : 'bg-card'}`}
    >
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-lg leading-tight font-bold break-words">{chart.title}</span>
        {bonusStars > 0 && (
          <span className="shrink-0 text-sm font-extrabold text-ember-deep">+{bonusStars} bonus</span>
        )}
      </div>

      <div className="mt-2 flex items-center gap-3">
        <div
          role="img"
          aria-label={`${marks} of ${goal}`}
          className={`flex min-w-0 flex-1 flex-wrap gap-x-1 leading-none ${goal > 8 ? 'text-2xl' : 'text-3xl'}`}
        >
          {Array.from({ length: goal }, (_, i) => (
            <span key={i} aria-hidden className={i < marks ? 'animate-pop text-ember' : 'text-line'}>
              ★
            </span>
          ))}
        </div>
        {!full && (
          <button
            type="button"
            aria-label={`Add a mark to ${chart.title} for ${person.name}`}
            disabled={busy}
            onClick={mark}
            className="pressable flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-ember text-white disabled:opacity-40"
          >
            <PlusIcon size={26} />
          </button>
        )}
      </div>

      <div className="mt-1 flex min-h-11 items-center gap-2">
        <span className={`flex-1 text-sm font-bold ${full ? 'text-ember-deep' : 'text-ink-faint'}`}>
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
            onClick={() => guard(() => mutations.unmark.mutate({ id: chart.id }))}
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
            onClick={() => guard(() => mutations.reset.mutate({ id: chart.id }))}
            className="pressable min-h-11 rounded-xl bg-ember px-4 text-sm font-extrabold text-white disabled:opacity-40"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  )
}
