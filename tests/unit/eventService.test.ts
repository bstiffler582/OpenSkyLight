import { beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type DbHandle } from '../../src/main/db/client'
import { createEventService, type EventService } from '../../src/main/services/eventService'
import { createCalendarService } from '../../src/main/services/calendarService'

const CHI = 'America/Chicago'
const WINDOW = { start: '2026-06-01T00:00:00Z', end: '2026-07-01T00:00:00Z' }

describe('eventService', () => {
  let handle: DbHandle
  let service: EventService
  let calendarId: string

  beforeEach(() => {
    handle = openDatabase(':memory:')
    service = createEventService(handle.db)
    calendarId = createCalendarService(handle.db).list()[0].id
  })

  function createDaily9am() {
    return service.create({
      calendarId,
      title: 'Breakfast',
      start: '2026-06-01T14:00:00Z', // 9 AM Chicago
      end: '2026-06-01T14:30:00Z',
      tz: CHI,
      allDay: false,
      personIds: [],
      recurrence: { freq: 'daily' }
    })
  }

  it('creates and lists a one-off event', () => {
    service.create({
      calendarId,
      title: 'Dentist',
      start: '2026-06-10T19:00:00Z',
      end: '2026-06-10T20:00:00Z',
      tz: CHI,
      allDay: false,
      personIds: [],
      recurrence: null
    })
    const occs = service.getOccurrences(WINDOW)
    expect(occs).toHaveLength(1)
    expect(occs[0].title).toBe('Dentist')
    expect(occs[0].isRecurring).toBe(false)
  })

  it('rejects events that end before they start', () => {
    expect(() =>
      service.create({
        calendarId,
        title: 'Backwards',
        start: '2026-06-10T20:00:00Z',
        end: '2026-06-10T19:00:00Z',
        tz: CHI,
        allDay: false,
        personIds: [],
        recurrence: null
      })
    ).toThrow(/after start/i)
  })

  it('expands a recurring event', () => {
    createDaily9am()
    const occs = service.getOccurrences({ start: '2026-06-01T00:00:00Z', end: '2026-06-05T00:00:00Z' })
    expect(occs).toHaveLength(4)
    expect(occs.every((o) => o.isRecurring)).toBe(true)
  })

  it("update scope 'this' creates an exception without touching other occurrences", () => {
    const event = createDaily9am()
    service.update({
      id: event.id,
      scope: 'this',
      occurrenceStart: '2026-06-03T14:00:00Z',
      changes: { title: 'Pancake day', start: '2026-06-03T16:00:00Z', end: '2026-06-03T16:30:00Z' }
    })
    const occs = service.getOccurrences({ start: '2026-06-01T00:00:00Z', end: '2026-06-05T00:00:00Z' })
    expect(occs).toHaveLength(4)
    const changed = occs.find((o) => o.title === 'Pancake day')!
    expect(changed.start).toBe('2026-06-03T16:00:00Z')
    expect(changed.eventId).not.toBe(event.id)
    expect(changed.masterId).toBe(event.id)
    expect(occs.filter((o) => o.title === 'Breakfast')).toHaveLength(3)
  })

  it("update scope 'following' splits the series", () => {
    const event = createDaily9am()
    service.update({
      id: event.id,
      scope: 'following',
      occurrenceStart: '2026-06-04T14:00:00Z',
      changes: { title: 'Brunch' }
    })
    const occs = service.getOccurrences({ start: '2026-06-01T00:00:00Z', end: '2026-06-07T00:00:00Z' })
    const breakfasts = occs.filter((o) => o.title === 'Breakfast')
    const brunches = occs.filter((o) => o.title === 'Brunch')
    expect(breakfasts).toHaveLength(3) // Jun 1-3
    expect(brunches).toHaveLength(3) // Jun 4-6
    expect(brunches[0].start).toBe('2026-06-04T14:00:00Z')
    expect(new Set(brunches.map((b) => b.masterId)).size).toBe(1)
    expect(brunches[0].masterId).not.toBe(event.id)
  })

  it("update scope 'all' shifts the whole series by the edited delta", () => {
    const event = createDaily9am()
    // user edited the Jun 3 occurrence, moving 9:00 -> 10:00
    service.update({
      id: event.id,
      scope: 'all',
      occurrenceStart: '2026-06-03T14:00:00Z',
      changes: { start: '2026-06-03T15:00:00Z', end: '2026-06-03T15:30:00Z' }
    })
    const occs = service.getOccurrences({ start: '2026-06-01T00:00:00Z', end: '2026-06-03T00:00:00Z' })
    expect(occs[0].start).toBe('2026-06-01T15:00:00Z') // first occurrence moved too
  })

  describe("scope 'all' edits and individually changed occurrences", () => {
    const JUN1_4 = { start: '2026-06-01T00:00:00Z', end: '2026-06-05T00:00:00Z' }
    function seriesWithOverrides() {
      const event = createDaily9am()
      // Jun 3 renamed, Jun 2 deleted
      service.update({ id: event.id, scope: 'this', occurrenceStart: '2026-06-03T14:00:00Z', changes: { title: 'Pancake day' } })
      service.remove({ id: event.id, scope: 'this', occurrenceStart: '2026-06-02T14:00:00Z' })
      return event
    }

    it('reports when a series has overrides', () => {
      const plain = createDaily9am()
      expect(service.getEvent(plain.id)!.hasOverrides).toBe(false)
      const event = seriesWithOverrides()
      expect(service.getEvent(event.id)!.hasOverrides).toBe(true)
    })

    it('moving the series time resets overrides instead of duplicating them', () => {
      const event = seriesWithOverrides()
      service.update({
        id: event.id,
        scope: 'all',
        occurrenceStart: '2026-06-01T14:00:00Z',
        changes: { start: '2026-06-01T15:30:00Z', end: '2026-06-01T16:00:00Z' }
      })
      const occs = service.getOccurrences(JUN1_4)
      // one per day, all moved, no stranded "Pancake day", Jun 2 back
      expect(occs.map((o) => [o.title, o.start])).toEqual([
        ['Breakfast', '2026-06-01T15:30:00Z'],
        ['Breakfast', '2026-06-02T15:30:00Z'],
        ['Breakfast', '2026-06-03T15:30:00Z'],
        ['Breakfast', '2026-06-04T15:30:00Z']
      ])
      expect(service.getEvent(event.id)!.hasOverrides).toBe(false)
    })

    it('moving the series to another day also resets overrides', () => {
      const event = seriesWithOverrides()
      service.update({
        id: event.id,
        scope: 'all',
        occurrenceStart: '2026-06-01T14:00:00Z',
        changes: { start: '2026-06-02T14:00:00Z', end: '2026-06-02T14:30:00Z' }
      })
      expect(service.getOccurrences(JUN1_4).map((o) => o.title)).toEqual(['Breakfast', 'Breakfast', 'Breakfast'])
    })

    it('changing the pattern resets overrides', () => {
      const event = seriesWithOverrides()
      service.update({ id: event.id, scope: 'all', changes: { recurrence: { freq: 'daily', interval: 1 } } })
      expect(service.getOccurrences(JUN1_4)).toHaveLength(4)
      expect(service.getOccurrences(JUN1_4).some((o) => o.title === 'Pancake day')).toBe(false)
    })

    it('edits that do not move occurrences keep overrides', () => {
      const event = seriesWithOverrides()
      service.update({ id: event.id, scope: 'all', changes: { title: 'Family breakfast', location: 'Kitchen' } })
      // a duration-only change (same start) keeps them too
      service.update({
        id: event.id,
        scope: 'all',
        occurrenceStart: '2026-06-01T14:00:00Z',
        changes: { start: '2026-06-01T14:00:00Z', end: '2026-06-01T15:00:00Z' }
      })
      const occs = service.getOccurrences(JUN1_4)
      expect(occs.map((o) => o.title)).toEqual(['Family breakfast', 'Pancake day', 'Family breakfast'])
      expect(occs[0].end).toBe('2026-06-01T15:00:00Z')
      expect(service.getEvent(event.id)!.hasOverrides).toBe(true)
    })
  })

  it("delete scope 'this' removes one occurrence", () => {
    const event = createDaily9am()
    service.remove({ id: event.id, scope: 'this', occurrenceStart: '2026-06-02T14:00:00Z' })
    const occs = service.getOccurrences({ start: '2026-06-01T00:00:00Z', end: '2026-06-04T00:00:00Z' })
    expect(occs.map((o) => o.start)).toEqual(['2026-06-01T14:00:00Z', '2026-06-03T14:00:00Z'])
  })

  it("delete scope 'following' caps the series", () => {
    const event = createDaily9am()
    service.remove({ id: event.id, scope: 'following', occurrenceStart: '2026-06-04T14:00:00Z' })
    const occs = service.getOccurrences(WINDOW)
    expect(occs).toHaveLength(3) // Jun 1-3
  })

  it("delete scope 'all' removes everything including exceptions", () => {
    const event = createDaily9am()
    service.update({
      id: event.id,
      scope: 'this',
      occurrenceStart: '2026-06-03T14:00:00Z',
      changes: { title: 'Pancake day' }
    })
    service.remove({ id: event.id, scope: 'all' })
    expect(service.getOccurrences(WINDOW)).toHaveLength(0)
  })

  it('assigns and returns people', () => {
    const peopleIds = ['p1']
    handle.sqlite
      .prepare("INSERT INTO people (id, name, color, role, sort_order, created_at) VALUES ('p1','Kid','#46A758','child',0,'2026-01-01T00:00:00Z')")
      .run()
    service.create({
      calendarId,
      title: 'Soccer',
      start: '2026-06-10T21:00:00Z',
      end: '2026-06-10T22:00:00Z',
      tz: CHI,
      allDay: false,
      personIds: peopleIds,
      recurrence: null
    })
    const occs = service.getOccurrences(WINDOW)
    expect(occs[0].personIds).toEqual(['p1'])
  })
})
