import { useState } from 'react'
import { DateTime } from 'luxon'
import { MEAL_SLOTS, type MealSlotKind, type Weekday } from '@shared/types'
import { useMealMutations, useMeals } from '../api/hooks'
import { Card, PrimaryButton, TextInput } from '../components/ui'

const SLOT_COLORS: Record<MealSlotKind, string> = {
  breakfast: '#FFB224',
  lunch: '#46A758',
  dinner: '#D95B3A',
  snack: '#6E56CF'
}

const WEEKDAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6]
/** Luxon weekday names indexed by our 0 = Sunday convention. */
const weekdayName = (wd: Weekday): string => DateTime.now().set({ weekday: wd === 0 ? 7 : wd }).toFormat('cccc')

/** The recurring weekly meal plan: each weekday's meals repeat until changed. */
export function MealsPage() {
  const todayWd = (DateTime.now().weekday % 7) as Weekday
  const { data: meals = [] } = useMeals()
  const mutations = useMealMutations()
  const [editing, setEditing] = useState<{ weekday: Weekday; slot: MealSlotKind; text: string } | null>(null)

  const mealFor = (weekday: Weekday, slot: MealSlotKind): string | null =>
    meals.find((m) => m.weekday === weekday && m.slot === slot)?.text ?? null

  const save = (): void => {
    if (!editing) return
    const text = editing.text.trim()
    mutations.set.mutate({ weekday: editing.weekday, slot: editing.slot, text: text === '' ? null : text })
    setEditing(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm font-semibold text-ink-faint">Meals repeat every week until you change them.</p>
      {WEEKDAYS.map((weekday) => {
        return (
          <Card key={weekday}>
            <h2 className="mb-1 font-display text-xl font-semibold">
              {weekdayName(weekday)}
              {weekday === todayWd && <span className="ml-2 text-base font-bold text-ink-faint">Today</span>}
            </h2>
            {MEAL_SLOTS.map((slot) => {
              const text = mealFor(weekday, slot)
              const isEditing = editing?.weekday === weekday && editing.slot === slot
              return (
                <div key={slot} className="flex min-h-11 items-center gap-3 border-b border-line/60 last:border-0">
                  <span
                    className="w-20 shrink-0 text-sm font-extrabold uppercase"
                    style={{ color: SLOT_COLORS[slot] }}
                  >
                    {slot}
                  </span>
                  {isEditing ? (
                    <form
                      className="flex min-w-0 flex-1 gap-2 py-1"
                      onSubmit={(e) => {
                        e.preventDefault()
                        save()
                      }}
                    >
                      <TextInput
                        value={editing.text}
                        onChange={(t) => setEditing({ ...editing, text: t })}
                        placeholder="What's cooking?"
                        autoFocus
                      />
                      <PrimaryButton type="submit">Save</PrimaryButton>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditing({ weekday, slot, text: text ?? '' })}
                      className="pressable min-w-0 flex-1 py-2 text-left text-base font-semibold"
                    >
                      {text ?? <span className="text-ink-faint">Add…</span>}
                    </button>
                  )}
                </div>
              )
            })}
          </Card>
        )
      })}
    </div>
  )
}
