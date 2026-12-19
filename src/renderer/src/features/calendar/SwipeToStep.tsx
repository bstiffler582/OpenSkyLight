import { useRef, type ReactNode } from 'react'
import type { CalendarViewKind } from '@shared/types'
import { useUi } from '../../stores/uiStore'

/** which way each view is swiped; the others aren't */
const SWIPE_AXIS: Partial<Record<CalendarViewKind, 'x' | 'y'>> = { month: 'y', week: 'x', day: 'x' }

/** a finger must travel this far along the axis to turn the page (px) */
const TURN_PX = 70
/** movement before a press counts as a swipe rather than a tap (px) */
const SLOP_PX = 10
/** the page gives this much of the way, up to a limit, to show the swipe is felt */
const GIVE = 0.3
const MAX_GIVE_PX = 48

interface Press {
  id: number
  x: number
  y: number
  swiping: boolean
}

/**
 * Swiping the calendar moves to the next or previous period, like the header's
 * arrows: up/down in the month, left/right in the week and day (where up/down
 * scrolls the hours).
 */
export function SwipeToStep({ children }: { children: ReactNode }) {
  const axis = useUi((s) => SWIPE_AXIS[s.view])
  const step = useUi((s) => s.step)
  const area = useRef<HTMLDivElement>(null)
  const press = useRef<Press | null>(null)
  /** a mouse drag ends in a click, which must not open the day or event under it */
  const swallowClick = useRef(false)

  const shift = (px: number): string => (axis === 'y' ? `translateY(${px}px)` : `translateX(${px}px)`)

  /** Let go: slide in the new period from `from`, or ease back from where the finger left it. */
  const settle = (from: number, fade: boolean): void => {
    const el = area.current
    if (!el) return
    el.style.transform = ''
    el.animate([{ transform: shift(from), opacity: fade ? 0.2 : 1 }, { transform: shift(0), opacity: 1 }], {
      duration: 260,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
    })
  }

  const give = (along: number): number => Math.max(-MAX_GIVE_PX, Math.min(MAX_GIVE_PX, along * GIVE))
  const travel = (e: React.PointerEvent, p: Press): { along: number; across: number } => {
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    return axis === 'y' ? { along: dy, across: dx } : { along: dx, across: dy }
  }

  const abandon = (e: React.PointerEvent): void => {
    const p = press.current
    press.current = null
    if (p?.swiping) settle(give(travel(e, p).along), false)
  }

  return (
    <div
      ref={area}
      data-swipe={axis}
      className={`h-full ${axis === 'y' ? 'touch-none' : axis === 'x' ? 'touch-pan-y' : ''}`}
      onPointerDownCapture={(e) => {
        swallowClick.current = false
        // a second finger makes it a pinch (the time grid's zoom)
        if (!e.isPrimary) return abandon(e)
        if (!axis || e.button !== 0) return
        // the views render their dialogs inside them
        if ((e.target as Element).closest('[data-hangs], [data-backdrop]')) return
        press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, swiping: false }
      }}
      onPointerMoveCapture={(e) => {
        const p = press.current
        if (!p || p.id !== e.pointerId) return
        // a mouse button let go outside the calendar
        if (e.buttons === 0) return abandon(e)
        const { along, across } = travel(e, p)
        if (!p.swiping) {
          if (Math.max(Math.abs(along), Math.abs(across)) < SLOP_PX) return
          if (Math.abs(along) <= Math.abs(across)) {
            press.current = null
            return
          }
          p.swiping = true
        }
        if (area.current) area.current.style.transform = shift(give(along))
      }}
      onPointerUpCapture={(e) => {
        const p = press.current
        if (!p || p.id !== e.pointerId) return
        if (!p.swiping) {
          press.current = null
          return
        }
        swallowClick.current = true
        const { along } = travel(e, p)
        if (Math.abs(along) < TURN_PX) return abandon(e)
        press.current = null
        // pulling the page up or left brings in what comes after it
        step(along < 0 ? 1 : -1)
        settle(along < 0 ? MAX_GIVE_PX : -MAX_GIVE_PX, true)
      }}
      onPointerCancelCapture={(e) => {
        if (press.current?.id === e.pointerId) abandon(e)
      }}
      onClickCapture={(e) => {
        if (!swallowClick.current) return
        swallowClick.current = false
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {children}
    </div>
  )
}
