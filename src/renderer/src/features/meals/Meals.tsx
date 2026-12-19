import { useMemo, useState } from 'react'
import { DateTime } from 'luxon'
import { MEAL_SLOTS, type MealSlotDto, type MealSlotKind, type Weekday } from '@shared/types'
import { useMealMutations, useMeals } from '../../api/hooks'
import { Dialog, BigButton, FieldLabel } from '../../components/ui'
import { OskInput } from '../../components/Osk'
import { ZONE } from '../../stores/uiStore'

export const SLOT_META: Record<MealSlotKind, { letter: string; label: string; color: string }> = {
  breakfast: { letter: 'B', label: 'Breakfast', color: '#FFB224' },
  lunch: { letter: 'L', label: 'Lunch', color: '#46A758' },
  dinner: { letter: 'D', label: 'Dinner', color: '#D95B3A' },
  snack: { letter: 'S', label: 'Snack', color: '#6E56CF' }
}

/** Weekday (0 = Sunday … 6 = Saturday) of a YYYY-MM-DD date. */
export function weekdayOf(date: string): Weekday {
  return (DateTime.fromISO(date, { zone: ZONE }).weekday % 7) as Weekday
}

/**
 * Meals repeat weekly, so a date's meals are its weekday's meals. Returns a lookup
 * from YYYY-MM-DD to that weekday's meals, in slot order.
 */
export function useWeeklyMeals(): (date: string) => MealSlotDto[] {
  const { data } = useMeals()
  return useMemo(() => {
    const byWeekday = new Map<Weekday, MealSlotDto[]>()
    for (const m of data ?? []) {
      const arr = byWeekday.get(m.weekday) ?? []
      arr.push(m)
      byWeekday.set(m.weekday, arr)
    }
    for (const arr of byWeekday.values()) {
      arr.sort((a, b) => MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot))
    }
    return (date: string) => byWeekday.get(weekdayOf(date)) ?? []
  }, [data])
}

/** Compact per-day strip shown at the bottom of week columns / day view. */
export function MealStrip({
  date,
  meals,
  onOpen,
  compact = true,
  inline = false
}: {
  date: string
  meals: MealSlotDto[]
  onOpen: (date: string) => void
  compact?: boolean
  /** lay meals out side by side, wrapping only when they run out of width */
  inline?: boolean
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(date)}
      className="pressable w-full rounded-xl border border-dashed border-line/80 bg-card/50 px-2 py-1.5 text-left"
    >
      {meals.length === 0 ? (
        <span className={`font-bold text-ink-faint ${compact ? 'text-xs' : 'text-sm'}`}>+ Meals</span>
      ) : (
        <span className={inline ? 'flex flex-wrap gap-x-5 gap-y-0.5' : 'flex flex-col gap-0.5'}>
          {meals.map((m) => (
            <span
              key={m.slot}
              className={`flex min-w-0 items-center gap-1.5 ${inline ? 'max-w-full' : ''} ${compact ? 'text-xs' : 'text-sm'}`}
            >
              <span
                className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold text-white"
                style={{ backgroundColor: SLOT_META[m.slot].color }}
              >
                {SLOT_META[m.slot].letter}
              </span>
              <span className="truncate font-bold text-ink-soft">{m.text}</span>
            </span>
          ))}
        </span>
      )}
    </button>
  )
}

export function MealsDialog({
  date,
  meals,
  onClose
}: {
  date: string | null
  meals: MealSlotDto[]
  onClose: () => void
}) {
  // the form exists only while open, so what was typed never outlives its dialog
  return date ? <MealsForm key={date} date={date} meals={meals} onClose={onClose} /> : null
}

function MealsForm({ date, meals, onClose }: { date: string; meals: MealSlotDto[]; onClose: () => void }) {
  const mutations = useMealMutations()
  const [values, setValues] = useState<Record<MealSlotKind, string> | null>(null)

  const current: Record<MealSlotKind, string> =
    values ??
    (Object.fromEntries(
      MEAL_SLOTS.map((slot) => [slot, meals.find((m) => m.slot === slot)?.text ?? ''])
    ) as Record<MealSlotKind, string>)

  const weekday = weekdayOf(date)
  const save = (): void => {
    for (const slot of MEAL_SLOTS) {
      const original = meals.find((m) => m.slot === slot)?.text ?? ''
      if (current[slot].trim() !== original) {
        mutations.set.mutate({ weekday, slot, text: current[slot].trim() || null })
      }
    }
    onClose()
  }

  return (
    <Dialog open onClose={onClose} title={`Meals · Every ${DateTime.fromISO(date, { zone: ZONE }).toFormat('cccc')}`}>
      <div className="flex flex-col gap-3">
        <p className="text-sm font-semibold text-ink-faint">These repeat every week until you change them.</p>
        {MEAL_SLOTS.map((slot) => (
          <div key={slot}>
            <FieldLabel>{SLOT_META[slot].label}</FieldLabel>
            <OskInput
              value={current[slot]}
              onChange={(v) => setValues({ ...current, [slot]: v })}
              placeholder={`What's for ${slot}?`}
            />
          </div>
        ))}
        <div className="mt-1 flex gap-3">
          <div className="flex-1" />
          <BigButton variant="ghost" onClick={onClose}>
            Cancel
          </BigButton>
          <BigButton onClick={save}>Save</BigButton>
        </div>
      </div>
    </Dialog>
  )
}
