import { beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type DbHandle } from '../../src/main/db/client'
import { createChoresService, type ChoresService } from '../../src/main/services/choresService'
import { createStarChartsService, type StarChartsService } from '../../src/main/services/starChartsService'

describe('star charts', () => {
  let handle: DbHandle
  let chores: ChoresService
  let charts: StarChartsService

  beforeEach(() => {
    handle = openDatabase(':memory:')
    chores = createChoresService(handle.db, () => 'America/Chicago')
    charts = createStarChartsService(handle.db, chores)
    for (const [id, name] of [['kid1', 'Emma'], ['kid2', 'Leo']]) {
      handle.sqlite
        .prepare(
          "INSERT INTO people (id, name, color, role, sort_order, created_at) VALUES (?,?,'#46A758','child',0,'2026-01-01T00:00:00Z')"
        )
        .run(id, name)
    }
  })

  const make = (goal = 3, starsAward = 5) =>
    charts.create({ title: 'Kind to others', personIds: ['kid1'], goal, starsAward })[0]
  const fill = (id: string, times: number) => {
    for (let i = 0; i < times; i++) charts.mark(id)
  }

  it('gives each person their own chart', () => {
    const made = charts.create({ title: 'Good listener', personIds: ['kid1', 'kid2', 'kid1'], goal: 2, starsAward: 5 })
    expect(made.map((c) => c.personId)).toEqual(['kid1', 'kid2'])
    charts.mark(made[0].id)
    expect(charts.list().map((c) => c.current.marks)).toEqual([1, 0])
  })

  it('creates no charts at all if one person is unknown', () => {
    expect(() => charts.create({ title: 'X', personIds: ['kid1', 'nobody'], goal: 2, starsAward: 5 })).toThrow()
    expect(charts.list()).toHaveLength(0)
  })

  it('pays all the stars on the mark that fills it, and none before', () => {
    const { id } = make()
    fill(id, 2)
    expect(chores.balanceOf('kid1')).toBe(0)
    expect(charts.mark(id).current).toEqual({ marks: 3, goal: 3, starsAward: 5, full: true })
    expect(chores.balanceOf('kid1')).toBe(5)
  })

  it('stays full, taking no more marks, until it is reset', () => {
    const { id } = make()
    expect(() => charts.reset(id)).toThrow(/isn't full/)
    fill(id, 3)
    expect(() => charts.mark(id)).toThrow(/full/)
    expect(chores.balanceOf('kid1')).toBe(5)
    const after = charts.reset(id)
    expect(after.current).toMatchObject({ marks: 0, full: false })
    expect(after.timesFilled).toBe(1)
    expect(chores.balanceOf('kid1')).toBe(5)
    fill(id, 3)
    expect(chores.balanceOf('kid1')).toBe(10)
    expect(charts.list()[0].timesFilled).toBe(2)
  })

  it('undo removes the last mark, and the stars if it filled the chart', () => {
    const { id } = make()
    expect(() => charts.unmark(id)).toThrow(/Nothing to undo/)
    fill(id, 3)
    expect(charts.unmark(id)).toMatchObject({ current: { marks: 2, full: false }, timesFilled: 0 })
    expect(chores.balanceOf('kid1')).toBe(0)
    charts.mark(id)
    expect(chores.balanceOf('kid1')).toBe(5)
  })

  it('refuses to undo a full chart once its stars are spent', () => {
    const { id } = make()
    fill(id, 3)
    chores.adjustStars('kid1', -1)
    expect(() => charts.unmark(id)).toThrow(/already been spent/)
    expect(charts.list()[0].current).toMatchObject({ marks: 3, full: true })
    expect(chores.balanceOf('kid1')).toBe(4)
  })

  it('an edit never fills a chart', () => {
    const { id } = make(5)
    fill(id, 3)
    expect(() => charts.update({ id, goal: 3 })).toThrow(/must be higher/)
    expect(charts.update({ id, goal: 4 }).current.goal).toBe(4)
    expect(charts.mark(id).current.full).toBe(true)
  })

  it('editing a full chart applies after the reset', () => {
    const { id } = make()
    fill(id, 3)
    expect(charts.update({ id, goal: 2, starsAward: 9 }).current).toMatchObject({ marks: 3, goal: 3, starsAward: 5 })
    expect(() => charts.unmark(id)).toThrow(/Reset the chart/)
    expect(charts.reset(id).current).toMatchObject({ marks: 0, goal: 2, starsAward: 9 })
  })

  it('deleting a chart keeps the stars it paid', () => {
    const { id } = make()
    fill(id, 3)
    charts.remove(id)
    expect(charts.list()).toHaveLength(0)
    expect(() => charts.mark(id)).toThrow()
    expect(chores.balanceOf('kid1')).toBe(5)
  })

  it("leaves out a removed person's charts", () => {
    make()
    handle.sqlite.prepare("UPDATE people SET deleted_at = '2026-02-01T00:00:00Z' WHERE id = 'kid1'").run()
    expect(charts.list()).toHaveLength(0)
  })
})
