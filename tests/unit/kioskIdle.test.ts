import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const electronMock = vi.hoisted(() => ({
  app: { isPackaged: false },
  dialog: {},
  net: {},
  powerMonitor: { getSystemIdleTime: vi.fn(() => 0) },
  powerSaveBlocker: { start: vi.fn(() => 1), stop: vi.fn(), isStarted: vi.fn(() => true) },
  protocol: { handle: vi.fn() }
}))
vi.mock('electron', () => electronMock)

const panelMock = vi.hoisted(() => ({ panelOff: vi.fn(), panelOn: vi.fn() }))
vi.mock('../../src/main/kiosk/linuxDisplay', () => panelMock)

import { createKiosk } from '../../src/main/kiosk/kiosk'
import { createActivityThrottle } from '../../src/shared/activityThrottle'

const realPlatform = process.platform
function setPlatform(p: string): void {
  Object.defineProperty(process, 'platform', { value: p, configurable: true })
}
const settings = {
  getAll: () => ({ screensaver: { folder: '/photos', idleMinutes: 1 }, sleep: { enabled: false } })
} as never

function makeKiosk() {
  const broadcast = vi.fn()
  const kiosk = createKiosk({ settings, broadcast })
  const states = () => broadcast.mock.calls.filter((c) => c[0] === 'push:kioskIdle').map((c) => c[1].state)
  return { kiosk, states }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})
afterEach(() => {
  vi.useRealTimers()
  setPlatform(realPlatform)
})

describe('kiosk idle detection', () => {
  it('on Linux uses renderer-reported activity, not powerMonitor', () => {
    setPlatform('linux')
    const { kiosk, states } = makeKiosk()
    kiosk.start()
    vi.advanceTimersByTime(55_000)
    kiosk.reportActivity()
    vi.advanceTimersByTime(30_000)
    expect(states()).toEqual([])
    vi.advanceTimersByTime(35_000)
    expect(states()).toEqual(['screensaver'])
    kiosk.reportActivity()
    vi.advanceTimersByTime(5_000)
    expect(states()).toEqual(['screensaver', 'active'])
    expect(electronMock.powerMonitor.getSystemIdleTime).not.toHaveBeenCalled()
    kiosk.stop()
  })
  it('on Windows keeps using powerMonitor.getSystemIdleTime', () => {
    setPlatform('win32')
    electronMock.powerMonitor.getSystemIdleTime.mockReturnValue(120)
    const { kiosk, states } = makeKiosk()
    kiosk.start()
    vi.advanceTimersByTime(5_000)
    expect(states()).toEqual(['screensaver'])
    expect(electronMock.powerMonitor.getSystemIdleTime).toHaveBeenCalled()
    kiosk.stop()
  })
})

describe('waking during the sleep window', () => {
  it('on Linux keeps the panel on while in use and turns it off after 5 idle minutes', () => {
    setPlatform('linux')
    vi.setSystemTime(new Date(2026, 0, 5, 22, 0))
    const kiosk = createKiosk({
      settings: {
        getAll: () => ({
          screensaver: { folder: null, idleMinutes: 10 },
          sleep: { enabled: true, start: '21:30', end: '06:30' }
        })
      } as never,
      broadcast: vi.fn()
    })
    kiosk.start()
    vi.advanceTimersByTime(5_000)
    expect(panelMock.panelOff).toHaveBeenCalledTimes(1)

    // wake, then keep using it for 12 minutes
    for (let i = 0; i < 4; i++) {
      kiosk.reportActivity()
      vi.advanceTimersByTime(4 * 60_000)
    }
    expect(panelMock.panelOn).toHaveBeenCalledTimes(1)
    expect(panelMock.panelOff).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(60_000)
    expect(panelMock.panelOff).toHaveBeenCalledTimes(2)
    kiosk.stop()
  })
})

describe('createActivityThrottle', () => {
  it('sends the first event at once, then at most once per interval', () => {
    let t = 0
    const send = vi.fn()
    const report = createActivityThrottle(send, 3_000, () => t)
    report()
    report()
    t = 2_999
    report()
    expect(send).toHaveBeenCalledTimes(1)
    t = 3_000
    report()
    expect(send).toHaveBeenCalledTimes(2)
  })
})
