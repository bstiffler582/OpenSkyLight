import { useEffect, useState, useSyncExternalStore } from 'react'
import { formatDuration } from '@shared/timer'
import { useSettings } from '../../api/hooks'
import { startAlarm, stopAlarm } from '../../lib/alarm'
import { useTimers } from '../../stores/timerStore'
import { useUi } from '../../stores/uiStore'

// narrower than this, the weather, people and view buttons leave no room in the header
const WIDE = window.matchMedia('(min-width: 1800px)')

function useWideScreen(): boolean {
  return useSyncExternalStore(
    (changed) => {
      WIDE.addEventListener('change', changed)
      return () => WIDE.removeEventListener('change', changed)
    },
    () => WIDE.matches
  )
}

/**
 * The running timers, shown wherever the home screen's Timers tile isn't there to
 * do it: in the header, or at the bottom of displays too narrow for that. Both
 * places render this; the one that doesn't apply stays empty.
 */
export function TimerDock({ place }: { place: 'header' | 'bottom' }) {
  const wide = useWideScreen()
  const timers = useTimers((s) => s.timers)
  const cancel = useTimers((s) => s.cancel)
  const view = useUi((s) => s.view)
  const { data: settings } = useSettings()
  const [now, setNow] = useState(() => Date.now())

  const active = timers.length > 0
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [active])

  const onTile = view === 'home' && settings?.homeLayout.some((tile) => tile.type === 'timer')
  if (!active || !settings || onTile || wide !== (place === 'header')) return null

  return (
    <div
      className={
        place === 'header'
          ? 'flex w-max gap-2'
          : // right of the zoom and customize buttons, which own the bottom-left corner
            'pointer-events-none fixed right-32 bottom-7 left-28 z-30 flex flex-wrap-reverse gap-2'
      }
    >
      {timers.map((t) => {
        const remaining = Math.max(0, Math.ceil((t.endsAt - now) / 1000))
        const ringing = remaining <= 0
        return (
          <div
            key={t.id}
            data-timer
            className={`pointer-events-auto flex h-14 shrink-0 items-center gap-3 rounded-full pr-1.5 pl-5 ${place === 'header' ? 'shadow-card' : 'shadow-float'} ${
              ringing ? 'animate-pulse bg-ember text-white' : 'bg-card text-ink'
            }`}
          >
            {t.label && <span className="max-w-40 truncate text-base font-bold">{t.label}</span>}
            <span className="font-display text-2xl leading-none tabular-nums">
              {ringing ? 'Done!' : formatDuration(remaining)}
            </span>
            <button
              type="button"
              aria-label={`${ringing ? 'Dismiss' : 'Cancel'} ${t.label ?? 'timer'}`}
              onClick={() => cancel(t.id)}
              className={`pressable flex h-11 w-11 items-center justify-center rounded-full text-base font-extrabold ${
                ringing ? 'bg-white/25' : 'text-ink-faint hover:bg-paper-deep'
              }`}
            >
              ✕
            </button>
          </div>
        )
      })}
    </div>
  )
}

/** Sounds the alarm when a timer ends, whatever is on screen. */
export function TimerAlarm() {
  const timers = useTimers((s) => s.timers)
  const [ringing, setRinging] = useState(false)
  useEffect(() => {
    const update = (): void => setRinging(timers.some((t) => Date.now() >= t.endsAt))
    update()
    if (timers.length === 0) return
    const t = setInterval(update, 250)
    return () => clearInterval(t)
  }, [timers])
  useEffect(() => {
    if (!ringing) return
    startAlarm()
    return () => stopAlarm()
  }, [ringing])
  return null
}
