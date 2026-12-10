import { beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type DbHandle } from '../../src/main/db/client'
import { createListsService, type ListsService } from '../../src/main/services/listsService'
import { createMealsService, type MealsService } from '../../src/main/services/mealsService'
import { MIGRATIONS } from '../../src/main/db/migrations'
import Database from 'better-sqlite3'

describe('lists', () => {
  let handle: DbHandle
  let lists: ListsService

  beforeEach(() => {
    handle = openDatabase(':memory:')
    lists = createListsService(handle.db)
  })

  it('creates lists and adds items in order', () => {
    const list = lists.create({ name: 'Groceries', color: '#46A758', kind: 'grocery' })
    lists.addItem(list.id, 'Milk')
    lists.addItem(list.id, 'Eggs')
    const [loaded] = lists.getAll()
    expect(loaded.items.map((i) => i.text)).toEqual(['Milk', 'Eggs'])
  })

  it('toggling sinks checked items to the bottom', () => {
    const list = lists.create({ name: 'Groceries', color: '#46A758', kind: 'grocery' })
    const milk = lists.addItem(list.id, 'Milk')
    lists.addItem(list.id, 'Eggs')
    lists.toggleItem(milk.id)
    const [loaded] = lists.getAll()
    expect(loaded.items.map((i) => i.text)).toEqual(['Eggs', 'Milk'])
    expect(loaded.items[1].checked).toBe(true)
    lists.toggleItem(milk.id)
    expect(lists.getAll()[0].items[0].checked).toBe(false)
  })

  it('clearChecked removes only checked items', () => {
    const list = lists.create({ name: 'Todo', color: '#0091FF', kind: 'todo' })
    const a = lists.addItem(list.id, 'A')
    lists.addItem(list.id, 'B')
    lists.toggleItem(a.id)
    lists.clearChecked(list.id)
    const [loaded] = lists.getAll()
    expect(loaded.items.map((i) => i.text)).toEqual(['B'])
  })

  it('soft-deletes lists', () => {
    const list = lists.create({ name: 'Temp', color: '#0091FF', kind: 'custom' })
    lists.remove(list.id)
    expect(lists.getAll()).toHaveLength(0)
  })
})

describe('meals', () => {
  let handle: DbHandle
  let meals: MealsService

  beforeEach(() => {
    handle = openDatabase(':memory:')
    meals = createMealsService(handle.db)
  })

  it('sets, overwrites, and clears slots with one row per (weekday, slot)', () => {
    meals.set(3, 'dinner', 'Tacos')
    meals.set(3, 'dinner', ' Pizza ')
    meals.set(3, 'lunch', 'Sandwiches')
    expect(meals.list()).toHaveLength(2)
    expect(meals.list().find((m) => m.slot === 'dinner')?.text).toBe('Pizza')
    meals.set(3, 'dinner', null)
    meals.set(3, 'lunch', '   ')
    expect(meals.list()).toHaveLength(0)
  })

  it('keeps weekdays independent and lists in week/slot order', () => {
    meals.set(5, 'dinner', 'Pizza Friday')
    meals.set(0, 'dinner', 'Roast')
    meals.set(0, 'breakfast', 'Waffles')
    expect(meals.list().map((m) => [m.weekday, m.slot, m.text])).toEqual([
      [0, 'breakfast', 'Waffles'],
      [0, 'dinner', 'Roast'],
      [5, 'dinner', 'Pizza Friday']
    ])
  })
})

describe('meals migration (dated -> weekly)', () => {
  it('keeps the latest-dated entry per weekday and slot', () => {
    const sqlite = new Database(':memory:')
    sqlite.exec(`
      CREATE TABLE recipes (id TEXT PRIMARY KEY);
      CREATE TABLE meal_slots (id TEXT PRIMARY KEY, date TEXT NOT NULL, slot TEXT NOT NULL,
        recipe_id TEXT, free_text TEXT, UNIQUE (date, slot));
      CREATE INDEX idx_meal_slots_date ON meal_slots(date);
      INSERT INTO meal_slots VALUES
        ('a', '2026-06-03', 'dinner', NULL, 'Old Wednesday'),
        ('b', '2026-06-10', 'dinner', NULL, ' New Wednesday '),
        ('c', '2026-06-10', 'lunch', NULL, ''),
        ('d', '2026-06-14', 'dinner', NULL, 'Sunday roast');
    `)
    sqlite.exec(MIGRATIONS[1])
    const rows = sqlite.prepare('SELECT weekday, slot, text FROM weekly_meals ORDER BY weekday').all()
    expect(rows).toEqual([
      { weekday: 0, slot: 'dinner', text: 'Sunday roast' },
      { weekday: 3, slot: 'dinner', text: 'New Wednesday' }
    ])
  })
})
