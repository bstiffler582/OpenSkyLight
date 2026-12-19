import { useEffect, useMemo, useState } from 'react'
import { DateTime } from 'luxon'
import { useQuery } from '@tanstack/react-query'
import { ipcInvoke } from '../../api/client'
import { useSettings } from '../../api/hooks'
import { ZONE } from '../../stores/uiStore'
import { useKioskState } from '../../stores/kioskStore'
import { onUserActivity, useActivityReporter } from './activityReporter'
import { shuffled } from '@shared/shuffle'

/** After a tap-to-wake, the sleep layer returns once there's been no input for this long. */
const WAKE_OVERRIDE_MS = 5 * 60 * 1000
const SLIDE_MS = 12_000
const WAKE_SHIELD_MS = 500
/** The screensaver outlasts the tap that closes it by this much, so its click can't land on what's underneath. */
const DISMISS_SHIELD_MS = 100

function useClock(): DateTime {
  const [now, setNow] = useState(() => DateTime.now().setZone(ZONE))
  useEffect(() => {
    const t = setInterval(() => setNow(DateTime.now().setZone(ZONE)), 10_000)
    return () => clearInterval(t)
  }, [])
  return now
}

const NO_PHOTOS: string[] = []

function ScreensaverOverlay({ onDismiss }: { onDismiss: () => void }) {
  const { data: listed = NO_PHOTOS } = useQuery({
    queryKey: ['screensaverPhotos'],
    queryFn: () => ipcInvoke('screensaver:listPhotos', undefined),
    staleTime: 60_000
  })
  // a new random order each time the screensaver starts (this overlay mounts
  // then); a refetch that finds the same photos keeps the order, since react-query
  // hands back the same array
  const photos = useMemo(() => shuffled(listed), [listed])
  const { data: settings } = useSettings()
  const [index, setIndex] = useState(0)
  const now = useClock()
  const timeFormat = settings?.timeFormat ?? '12h'

  useEffect(() => {
    if (photos.length < 2) return
    const t = setInterval(() => setIndex((i) => (i + 1) % photos.length), SLIDE_MS)
    return () => clearInterval(t)
  }, [photos.length])

  const current = photos.length > 0 ? photos[index % photos.length] : null
  const next = photos.length > 1 ? photos[(index + 1) % photos.length] : null

  return (
    <div
      data-screensaver
      className="fixed inset-0 z-[80] cursor-none bg-black"
      onPointerUp={() => window.setTimeout(onDismiss, DISMISS_SHIELD_MS)}
      onPointerCancel={onDismiss}
    >
      {current && (
        <img
          key={current}
          src={current}
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          style={{ animation: 'fade-in 1.2s ease both' }}
        />
      )}
      {/* preload the next slide so the crossfade never flashes */}
      {next && <img src={next} alt="" className="hidden" />}
      <div className="absolute bottom-10 left-12 select-none">
        <div className="font-display text-7xl font-semibold text-white/90 drop-shadow-lg">
          {timeFormat === '24h' ? now.toFormat('HH:mm') : now.toFormat('h:mm')}
        </div>
        <div className="mt-1 text-2xl font-bold text-white/70 drop-shadow-lg">{now.toFormat('cccc, LLLL d')}</div>
      </div>
    </div>
  )
}

function SleepOverlay({ onWake }: { onWake: () => void }) {
  const now = useClock()
  return (
    <div
      className="fixed inset-0 z-[90] cursor-none bg-black"
      onPointerDown={(e) => {
        // keep the overlay up briefly so the wake tap (and any late emulated click)
        // can't land on the UI underneath
        e.preventDefault()
        window.setTimeout(onWake, WAKE_SHIELD_MS)
      }}
    >
      <div className="absolute right-8 bottom-6 text-xl font-semibold text-white/15 select-none">
        {now.toFormat('h:mma').toLowerCase()}
      </div>
    </div>
  )
}

/** Mounts the sleep and screensaver layers based on main-process kiosk events. */
export function KioskOverlays() {
  const [screensaver, setScreensaver] = useState(false)
  const [sleeping, setSleeping] = useState(false)
  const [awakeOverride, setAwakeOverride] = useState(false)
  const setCovered = useKioskState((s) => s.setCovered)
  useActivityReporter()

  // let expensive tiles (camera streams) pause while a layer covers them
  const covered = (sleeping && !awakeOverride) || screensaver
  useEffect(() => {
    setCovered(covered)
  }, [covered, setCovered])

  useEffect(() => {
    const offIdle = window.osl.on('push:kioskIdle', (d) => {
      setScreensaver((d as { state?: string })?.state === 'screensaver')
    })
    const offSleep = window.osl.on('push:sleepState', (d) => {
      const isSleeping = Boolean((d as { sleeping?: boolean })?.sleeping)
      setSleeping(isSleeping)
      if (!isSleeping) {
        // window ended naturally — clear any tap-to-wake override
        setAwakeOverride(false)
      }
    })
    return () => {
      offIdle()
      offSleep()
    }
  }, [])

  // woken during the sleep window: stay awake while in use, go dark again once idle
  useEffect(() => {
    if (!awakeOverride) return
    let timer: number
    const restart = (): void => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setAwakeOverride(false), WAKE_OVERRIDE_MS)
    }
    restart()
    const off = onUserActivity(restart)
    return () => {
      off()
      window.clearTimeout(timer)
    }
  }, [awakeOverride])

  if (sleeping && !awakeOverride) return <SleepOverlay onWake={() => setAwakeOverride(true)} />
  if (screensaver) return <ScreensaverOverlay onDismiss={() => setScreensaver(false)} />
  return null
}
