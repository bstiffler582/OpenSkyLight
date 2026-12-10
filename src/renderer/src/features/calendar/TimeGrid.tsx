import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DateTime } from 'luxon'
import { inAllDayBand, initialScrollHour, layoutDayColumns, pressStartMinutes } from '@shared/calendarLayout'
import type { CalendarDto, OccurrenceDto, PersonDto } from '@shared/types'
import { ZONE } from '../../stores/uiStore'
import { occurrenceColors, stripedFill } from '../../lib/colors'
import { formatTime, isToday } from '../../lib/format'
import { MinusIcon, PlusIcon, RepeatIcon } from '../../components/icons'
import { MAX_VISIBLE_HOURS, MIN_VISIBLE_HOURS, useTimeGridZoom, ZOOM_STEP_HOURS } from '../../stores/timeGridZoomStore'

/** The hour the grid opens at when it isn't following the current time. */
const DEFAULT_START_HOUR = 7
/** Hours never get shorter than this, even zoomed all the way out on a short screen (px). */
const MIN_HOUR_PX = 24
/** Ctrl+wheel (a trackpad pinch) zoom speed, per pixel of wheel delta */
const WHEEL_ZOOM_RATE = 0.004
/** After a pinch, the lifting fingers must not count as a press on the grid (ms). */
const PINCH_CLICK_GUARD_MS = 400
/** Short events still get enough height to read and tap (px). */
const MIN_EVENT_PX = 26
/**
 * Empty scroll room below midnight, so the last hours' labels can scroll up clear
 * of the zoom buttons (which sit over the bottom of the hour gutter) (px).
 */
const ZOOM_CLEARANCE_PX = 112
/** Scroll a little above VIEW_START so its hour label (centered on the line) isn't cut in half (px). */
const LABEL_ROOM_PX = 12

/**
 * Width of the hour-label gutter. Views that line things up with the grid's day
 * columns (the week's day headers and all-day band) indent by the same amount.
 */
export const TIME_GUTTER_CLASS = 'pl-16'

/**
 * Fit `hours` hours to the scroll area's height, re-measured when it resizes;
 * the first and last hour labels keep their room so neither is cut in half.
 */
function useHourHeight(scroller: React.RefObject<HTMLDivElement | null>, hours: number): number {
  const [hourPx, setHourPx] = useState(0)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = (): void => setHourPx(Math.max(MIN_HOUR_PX, (el.clientHeight - 2 * LABEL_ROOM_PX) / hours))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [scroller, hours])
  return hourPx
}

/** Minutes since local midnight, ticking (for the "now" line). */
function useNowMinutes(): number {
  const read = (): number => {
    const now = DateTime.now().setZone(ZONE)
    return now.hour * 60 + now.minute
  }
  const [minutes, setMinutes] = useState(read)
  useEffect(() => {
    const timer = setInterval(() => setMinutes(read()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return minutes
}

/** One column of the time grid: a day (week view) or a person on one day (day view). */
export interface TimeGridColumn {
  key: string
  /** ISO date the column shows */
  date: string
  /** the column's events (all-day ones are skipped here; the view draws them above) */
  occurrences: OccurrenceDto[]
  /** for the "add an event" press target */
  label: string
  /** a new event started from this column is assigned to these people */
  personIds?: string[]
  /**
   * Plain cards with a stripe of this color, for when the column already says
   * whose events these are. Without it events are filled in their people's colors.
   */
  accent?: (occ: OccurrenceDto) => string
}

/**
 * A scrolling 24-hour grid with an hour axis and the given columns. Each
 * timed event is placed at its start and is as tall as it lasts; events that
 * overlap within a column sit side by side. Events that belong in the all-day
 * band (see inAllDayBand) are left to the view to draw above the grid.
 */
export function TimeGrid({
  columns,
  peopleById,
  calendarsById,
  timeFormat,
  onCreate,
  onEdit,
  compact = false,
  startHour = DEFAULT_START_HOUR,
  followNow = true
}: {
  columns: TimeGridColumn[]
  peopleById: Map<string, PersonDto>
  calendarsById: Map<string, CalendarDto>
  timeFormat: '12h' | '24h'
  /** startMin: where on the time scale the press landed (absent when opened from the keyboard) */
  onCreate: (date: string, startMin?: number, personIds?: string[]) => void
  onEdit: (occ: OccurrenceDto) => void
  /** narrow columns (week view): smaller event text */
  compact?: boolean
  /** the hour the grid opens scrolled to */
  startHour?: number
  /** when the grid shows today, open scrolled to the current time instead */
  followNow?: boolean
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const visibleHours = useTimeGridZoom((s) => s.visibleHours)
  const setVisibleHours = useTimeGridZoom((s) => s.setVisibleHours)
  const hourPx = useHourHeight(scroller, visibleHours)
  const nowMinutes = useNowMinutes()

  const dayCount = new Set(columns.map((c) => c.date)).size
  // open each day/week scrolled to the current time when it shows today (if
  // following now), else to startHour (not on every resize, nor when a person's
  // column comes or goes); the browser keeps the scroll within the grid. After
  // that, a zoom or resize keeps the time at the middle of the view in place.
  const viewKey = `${columns[0]?.date}+${dayCount}`
  const showsToday = followNow && columns.some((c) => isToday(c.date))
  const scrolledFor = useRef<string | null>(null)
  const shownPx = useRef(0)
  const centerHour = useRef<number | null>(null)
  const rememberCenter = (): void => {
    const el = scroller.current
    if (el && shownPx.current) centerHour.current = (el.scrollTop + el.clientHeight / 2) / shownPx.current
  }
  useLayoutEffect(() => {
    const el = scroller.current
    if (!hourPx || !el) return
    if (scrolledFor.current !== viewKey) {
      const hour = initialScrollHour(showsToday ? nowMinutes : null, startHour)
      el.scrollTop = hour * hourPx - LABEL_ROOM_PX
      scrolledFor.current = viewKey
    } else if (shownPx.current !== hourPx && centerHour.current !== null) {
      el.scrollTop = centerHour.current * hourPx - el.clientHeight / 2
    }
    shownPx.current = hourPx
    rememberCenter()
  }, [hourPx, viewKey, showsToday, nowMinutes, startHour])

  // Ctrl+wheel (what a trackpad pinch sends) zooms; a native listener, since
  // React's wheel listener is passive and couldn't stop the page zooming
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey) return
      e.preventDefault()
      const { visibleHours: hours, setVisibleHours: set } = useTimeGridZoom.getState()
      set(hours * Math.exp(e.deltaY * WHEEL_ZOOM_RATE))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // two-finger pinch on a touchscreen: fingers apart zooms in (fewer hours on screen)
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ distance: number; hours: number } | null>(null)
  const ignoreClicksUntil = useRef(0)
  const touchDistance = (): number => {
    const [a, b] = [...touches.current.values()]
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  }
  const pinchHandlers = {
    onPointerDownCapture: (e: React.PointerEvent): void => {
      if (e.pointerType !== 'touch') return
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.current.size === 2) pinch.current = { distance: touchDistance(), hours: visibleHours }
    },
    onPointerMoveCapture: (e: React.PointerEvent): void => {
      if (!touches.current.has(e.pointerId)) return
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinch.current && touches.current.size === 2) {
        setVisibleHours((pinch.current.hours * pinch.current.distance) / touchDistance())
      }
    },
    onPointerUpCapture: (e: React.PointerEvent): void => endTouch(e.pointerId),
    onPointerCancelCapture: (e: React.PointerEvent): void => endTouch(e.pointerId),
    onClickCapture: (e: React.MouseEvent): void => {
      if (Date.now() < ignoreClicksUntil.current) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
  }
  function endTouch(id: number): void {
    touches.current.delete(id)
    if (pinch.current && touches.current.size < 2) {
      pinch.current = null
      ignoreClicksUntil.current = Date.now() + PINCH_CLICK_GUARD_MS
    }
  }

  const hourLabel = (h: number): string =>
    DateTime.fromObject({ hour: h })
      .toFormat(timeFormat === '12h' ? 'ha' : 'HH:mm')
      .toLowerCase()
  const roomyAt = compact ? 44 : 52

  return (
    <div className="animate-rise relative min-h-0 flex-1">
      <div
        ref={scroller}
        data-time-grid
        onScroll={rememberCenter}
        {...pinchHandlers}
        className="relative h-full touch-pan-y overflow-y-auto rounded-card bg-card/70 shadow-card"
      >
        <div className="relative" style={{ height: 24 * hourPx }}>
          {/* hour lines and labels */}
          {Array.from({ length: 24 }, (_, h) => (
            <div key={h} className="pointer-events-none absolute inset-x-0" style={{ top: h * hourPx }}>
              {h > 0 && (
                <span className="absolute left-0 w-14 -translate-y-1/2 text-right text-xs font-extrabold text-ink-faint">
                  {hourLabel(h)}
                </span>
              )}
              <div className="absolute right-0 left-16 border-t border-line/70" />
            </div>
          ))}

          <div
            className="absolute inset-y-0 right-0 left-16 grid"
            style={{
              gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(0, 1fr))`
            }}
          >
            {columns.map(({ key, date, occurrences, label, accent, personIds }, i) => {
              const today = isToday(date)
              const timed = layoutDayColumns(
                date,
                occurrences.filter((o) => !inAllDayBand(o)),
                ZONE
              )
              return (
                <div
                  key={key}
                  data-day-column={date}
                  className={`relative ${i > 0 ? 'border-l border-line/70' : ''} ${today && dayCount > 1 ? 'bg-sun-soft/40' : ''}`}
                >
                  {/* empty time: press to add an event on this day, starting where the press landed */}
                  <button
                    type="button"
                    aria-label={label}
                    onClick={(e) => {
                      // a keyboard "click" has no position (detail 0): fall back to the default time
                      if (e.detail === 0) return onCreate(date, undefined, personIds)
                      const top = e.currentTarget.getBoundingClientRect().top
                      onCreate(date, pressStartMinutes(e.clientY - top, hourPx), personIds)
                    }}
                    className="absolute inset-0"
                  />

                  {/* events: placed by time, overlapping ones side by side */}
                  <div className="pointer-events-none absolute inset-y-0 right-1.5 left-0.5">
                    {timed.map(({ item: occ, startMin, endMin, col, cols }) => {
                      const height = Math.max(MIN_EVENT_PX, ((endMin - startMin) / 60) * hourPx - 2)
                      const roomy = height >= roomyAt
                      // the location gets its own line when there is room for one, else it follows the time
                      const locationLine = roomy && !!occ.location && height >= roomyAt + 20
                      return (
                        <button
                          key={occ.key}
                          type="button"
                          data-day-event
                          title={occ.location ? `${occ.title} — ${occ.location}` : occ.title}
                          onClick={() => onEdit(occ)}
                          className={`pressable pointer-events-auto absolute flex overflow-hidden rounded-lg text-left shadow-card ${
                            compact ? 'px-1.5' : 'px-2'
                          } ${roomy ? 'flex-col py-1' : 'items-center gap-2'} ${accent ? 'bg-card text-ink' : ''}`}
                          style={{
                            top: (startMin / 60) * hourPx + 1,
                            height,
                            left: `calc(${(col / cols) * 100}% + 2px)`,
                            width: `calc(${100 / cols}% - 4px)`,
                            ...(accent
                              ? { borderLeft: `5px solid ${accent(occ)}` }
                              : stripedFill(occurrenceColors(occ, peopleById, calendarsById)))
                          }}
                        >
                          {/* the title keeps its room; the time is what gets cut short */}
                          <span
                            className={`max-w-full shrink-0 truncate font-bold ${compact ? 'text-sm' : 'text-base'}`}
                          >
                            {occ.title}
                          </span>
                          <span
                            className={`flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap font-semibold opacity-90 ${
                              compact ? 'text-xs' : 'text-sm'
                            }`}
                          >
                            {formatTime(occ.start, timeFormat)} – {formatTime(occ.end, timeFormat)}
                            {occ.isRecurring && <RepeatIcon size={12} className="shrink-0 opacity-80" />}
                            {occ.location && !locationLine && (
                              <span data-event-location className="min-w-0 truncate font-normal">
                                · {occ.location}
                              </span>
                            )}
                          </span>
                          {locationLine && (
                            <span
                              data-event-location
                              className={`max-w-full min-w-0 truncate font-normal opacity-90 ${compact ? 'text-xs' : 'text-sm'}`}
                            >
                              {occ.location}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {today && (
                    <div
                      className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-ember"
                      style={{ top: (nowMinutes / 60) * hourPx }}
                    >
                      <span className="absolute -top-[5px] -left-[5px] h-2 w-2 rounded-full bg-ember" />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
        {/* past midnight: the line closes the day; the space below lets 10pm–11pm clear the zoom buttons */}
        <div aria-hidden className="ml-16 border-t border-line/70" style={{ height: ZOOM_CLEARANCE_PX }} />
      </div>

      {/* zoom: how many hours fit on screen (pinch and Ctrl+wheel do the same). The
          hour labels fade out behind it rather than peeking out half-covered. */}
      <div className="pointer-events-none absolute bottom-0 left-0 z-20 h-36 w-16 rounded-bl-card bg-linear-to-t from-card from-65% to-transparent" />
      <div className="absolute bottom-3 left-1 z-20 flex w-13 flex-col items-center overflow-hidden rounded-full bg-card shadow-float">
        <button
          type="button"
          aria-label="Zoom in (fewer hours)"
          disabled={visibleHours <= MIN_VISIBLE_HOURS}
          onClick={() => setVisibleHours(visibleHours - ZOOM_STEP_HOURS)}
          className="pressable flex h-11 w-full items-center justify-center text-ink disabled:opacity-30"
        >
          <PlusIcon size={20} />
        </button>
        <div className="w-8 border-t border-line/70" />
        <button
          type="button"
          aria-label="Zoom out (more hours)"
          disabled={visibleHours >= MAX_VISIBLE_HOURS}
          onClick={() => setVisibleHours(visibleHours + ZOOM_STEP_HOURS)}
          className="pressable flex h-11 w-full items-center justify-center text-ink disabled:opacity-30"
        >
          <MinusIcon size={20} />
        </button>
      </div>
    </div>
  )
}
