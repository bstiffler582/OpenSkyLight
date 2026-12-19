import { and, asc, count, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import { DateTime } from 'luxon'
import type { AppDb } from '../db/client'
import { people, starChartMarks, starChartRounds, starCharts, starLedger } from '../db/schema'
import { uuidv7 } from '@shared/uuid'
import { isoUtc } from '@shared/dates'
import type { StarChartCreateInput, StarChartDto, StarChartUpdateInput } from '@shared/types'
import type { ChoresService } from './choresService'
import { invalid, notFound } from './errors'

type ChartRow = typeof starCharts.$inferSelect
type RoundRow = typeof starChartRounds.$inferSelect
/** the database, or a transaction on it */
type Conn = Pick<AppDb, 'select' | 'insert' | 'update' | 'delete'>

const now = (): string => isoUtc(DateTime.utc())

/**
 * Star charts: each time a behavior is seen it gets a mark, and the mark that
 * reaches the goal pays the chart's stars into the ledger all at once. A full
 * chart stays full until a parent resets it, which starts a new round.
 *
 * Every live chart has exactly one open round (reset_at is null). A round
 * copies the goal and stars when it fills, so later edits don't change it.
 */
export function createStarChartsService(db: AppDb, choresService: ChoresService) {
  function openRound(conn: Conn, chartId: string): RoundRow {
    const [round] = conn
      .select()
      .from(starChartRounds)
      .where(and(eq(starChartRounds.chartId, chartId), isNull(starChartRounds.resetAt)))
      .all()
    if (!round) throw notFound('Star chart')
    return round
  }

  function startRound(conn: Conn, chartId: string): void {
    conn.insert(starChartRounds).values({ id: uuidv7(), chartId, startedAt: now() }).run()
  }

  function marksIn(conn: Conn, roundId: string): number {
    const [row] = conn
      .select({ n: count() })
      .from(starChartMarks)
      .where(eq(starChartMarks.roundId, roundId))
      .all()
    return row.n
  }

  function liveChart(conn: Conn, id: string): ChartRow {
    const [row] = conn
      .select()
      .from(starCharts)
      .where(and(eq(starCharts.id, id), isNull(starCharts.deletedAt)))
      .all()
    if (!row) throw notFound('Star chart')
    return row
  }

  function toDto(row: ChartRow): StarChartDto {
    const round = openRound(db, row.id)
    const [filled] = db
      .select({ n: count() })
      .from(starChartRounds)
      .where(and(eq(starChartRounds.chartId, row.id), isNotNull(starChartRounds.filledAt)))
      .all()
    return {
      id: row.id,
      personId: row.personId,
      title: row.title,
      goal: row.goal,
      starsAward: row.starsAward,
      current: {
        marks: marksIn(db, round.id),
        goal: round.goal ?? row.goal,
        starsAward: round.starsAwarded ?? row.starsAward,
        full: round.filledAt !== null
      },
      timesFilled: filled.n
    }
  }

  function list(): StarChartDto[] {
    return db
      .select({ chart: starCharts })
      .from(starCharts)
      .innerJoin(people, eq(people.id, starCharts.personId))
      .where(and(isNull(starCharts.deletedAt), isNull(people.deletedAt)))
      // insertion order: charts made together share a created_at
      .orderBy(asc(sql`${starCharts}.rowid`))
      .all()
      .map((r) => toDto(r.chart))
  }

  /** One separate chart per person. */
  function create(input: StarChartCreateInput): StarChartDto[] {
    const ids = db.transaction((tx) =>
      [...new Set(input.personIds)].map((personId) => {
        const [person] = tx
          .select({ id: people.id })
          .from(people)
          .where(and(eq(people.id, personId), isNull(people.deletedAt)))
          .all()
        if (!person) throw notFound('Person')
        const id = uuidv7()
        tx.insert(starCharts)
          .values({
            id,
            personId,
            title: input.title,
            goal: input.goal,
            starsAward: input.starsAward,
            createdAt: now()
          })
          .run()
        startRound(tx, id)
        return id
      })
    )
    return ids.map((id) => toDto(liveChart(db, id)))
  }

  function update(input: StarChartUpdateInput): StarChartDto {
    liveChart(db, input.id)
    if (input.goal !== undefined) {
      // an edit must never fill a chart; a full one keeps its own goal until reset
      const round = openRound(db, input.id)
      const marks = marksIn(db, round.id)
      if (round.filledAt === null && input.goal <= marks) {
        throw invalid(`This chart already has ${marks} — the goal must be higher than that`)
      }
    }
    const patch: Partial<typeof starCharts.$inferInsert> = {}
    if (input.title !== undefined) patch.title = input.title
    if (input.goal !== undefined) patch.goal = input.goal
    if (input.starsAward !== undefined) patch.starsAward = input.starsAward
    if (Object.keys(patch).length > 0) {
      db.update(starCharts).set(patch).where(eq(starCharts.id, input.id)).run()
    }
    return toDto(liveChart(db, input.id))
  }

  /** Stars already earned from the chart are kept. */
  function remove(id: string): void {
    liveChart(db, id)
    db.update(starCharts).set({ deletedAt: now() }).where(eq(starCharts.id, id)).run()
  }

  function mark(id: string): StarChartDto {
    const chart = liveChart(db, id)
    db.transaction((tx) => {
      const round = openRound(tx, id)
      if (round.filledAt !== null) throw invalid('This chart is full — reset it to start again')
      const at = now()
      tx.insert(starChartMarks).values({ id: uuidv7(), roundId: round.id, markedAt: at }).run()
      if (marksIn(tx, round.id) < chart.goal) return
      tx.update(starChartRounds)
        .set({ filledAt: at, goal: chart.goal, starsAwarded: chart.starsAward })
        .where(eq(starChartRounds.id, round.id))
        .run()
      tx.insert(starLedger)
        .values({
          id: uuidv7(),
          personId: chart.personId,
          delta: chart.starsAward,
          reason: 'star_chart',
          refId: round.id,
          createdAt: at
        })
        .run()
    })
    return toDto(chart)
  }

  /** Take back the latest mark, and the stars too if that mark filled the chart. */
  function unmark(id: string): StarChartDto {
    const chart = liveChart(db, id)
    db.transaction((tx) => {
      const round = openRound(tx, id)
      const [last] = tx
        .select()
        .from(starChartMarks)
        .where(eq(starChartMarks.roundId, round.id))
        .orderBy(desc(sql`rowid`))
        .limit(1)
        .all()
      if (!last) throw invalid('Nothing to undo')
      if (round.filledAt !== null) {
        if (choresService.balanceOf(chart.personId) < (round.starsAwarded ?? 0)) {
          throw invalid("Can't undo — the stars from this chart have already been spent")
        }
        // an edit while the chart was full may have lowered the goal; reopening
        // must still leave at least one mark to go
        const left = marksIn(tx, round.id) - 1
        if (chart.goal <= left) {
          throw invalid(`Can't undo — the goal is now ${chart.goal}. Reset the chart instead`)
        }
        tx.delete(starLedger).where(and(eq(starLedger.refId, round.id), eq(starLedger.reason, 'star_chart'))).run()
        tx.update(starChartRounds)
          .set({ filledAt: null, goal: null, starsAwarded: null })
          .where(eq(starChartRounds.id, round.id))
          .run()
      }
      tx.delete(starChartMarks).where(eq(starChartMarks.id, last.id)).run()
    })
    return toDto(chart)
  }

  /** Empty a full chart. The stars it paid are kept. */
  function reset(id: string): StarChartDto {
    const chart = liveChart(db, id)
    db.transaction((tx) => {
      const round = openRound(tx, id)
      if (round.filledAt === null) throw invalid("This chart isn't full yet")
      tx.update(starChartRounds).set({ resetAt: now() }).where(eq(starChartRounds.id, round.id)).run()
      startRound(tx, id)
    })
    return toDto(chart)
  }

  return { list, create, update, remove, mark, unmark, reset }
}

export type StarChartsService = ReturnType<typeof createStarChartsService>
