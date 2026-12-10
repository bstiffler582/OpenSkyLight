import { and, eq } from 'drizzle-orm'
import type { AppDb } from '../db/client'
import { weeklyMeals } from '../db/schema'
import { MEAL_SLOTS, type MealSlotDto, type MealSlotKind, type Weekday } from '@shared/types'

/**
 * Meals are a recurring weekly plan ("meal ideas"): each (weekday, slot) holds one
 * entry that repeats every week until someone changes it.
 */
export function createMealsService(db: AppDb) {
  function list(): MealSlotDto[] {
    return db
      .select()
      .from(weeklyMeals)
      .all()
      .map((r) => ({ weekday: r.weekday as Weekday, slot: r.slot, text: r.text }))
      .sort((a, b) => a.weekday - b.weekday || MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot))
  }

  function set(weekday: Weekday, slot: MealSlotKind, text: string | null): void {
    const trimmed = text?.trim() ?? ''
    if (trimmed === '') {
      db.delete(weeklyMeals)
        .where(and(eq(weeklyMeals.weekday, weekday), eq(weeklyMeals.slot, slot)))
        .run()
      return
    }
    db.insert(weeklyMeals)
      .values({ weekday, slot, text: trimmed })
      .onConflictDoUpdate({ target: [weeklyMeals.weekday, weeklyMeals.slot], set: { text: trimmed } })
      .run()
  }

  return { list, set }
}

export type MealsService = ReturnType<typeof createMealsService>
