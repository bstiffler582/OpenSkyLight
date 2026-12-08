import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** How many hours the day and week time grids fit on screen at once. */
export const MIN_VISIBLE_HOURS = 6
export const MAX_VISIBLE_HOURS = 24
/** 7am to 9pm */
export const DEFAULT_VISIBLE_HOURS = 14
/** One press of the zoom buttons */
export const ZOOM_STEP_HOURS = 2

const clampHours = (h: number): number => Math.min(MAX_VISIBLE_HOURS, Math.max(MIN_VISIBLE_HOURS, h))

interface ZoomState {
  visibleHours: number
  setVisibleHours(hours: number): void
}

/** Shared by the day and week views, and kept across restarts. */
export const useTimeGridZoom = create<ZoomState>()(
  persist(
    (set) => ({
      visibleHours: DEFAULT_VISIBLE_HOURS,
      setVisibleHours: (hours) => set({ visibleHours: clampHours(hours) })
    }),
    { name: 'osl-time-grid-zoom' }
  )
)
