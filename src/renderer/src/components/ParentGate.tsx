import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ipcInvoke } from '../api/client'
import { useAuthMutations } from '../api/hooks'
import { useToasts } from '../stores/toastStore'
import { useUi } from '../stores/uiStore'
import { PinDialog } from './PinDialog'

/** much shorter than the main process's own window: kids use this screen too */
const RELOCK_MS = 30 * 1000

/**
 * For parent-only actions outside Settings: `guard(action)` runs the action,
 * asking for the parent PIN first when one is set and locked. The lock re-arms
 * 30 seconds after the last such action, or when the screen using it goes away. Render
 * `pinDialog` somewhere in the component.
 */
export function useParentGate(): { guard: (action: () => void) => void; pinDialog: ReactNode } {
  const { verifyPin, lock } = useAuthMutations()
  const pushToast = useToasts((s) => s.push)
  const [pending, setPending] = useState<(() => void) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const relock = (): void => {
    if (timer.current === null) return
    clearTimeout(timer.current)
    timer.current = null
    // an open Settings sheet relies on the unlock, and locks when it closes
    if (!useUi.getState().settingsOpen) lock.mutate(undefined)
  }
  const relockRef = useRef(relock)
  relockRef.current = relock
  useEffect(() => () => relockRef.current(), [])

  const run = (action: () => void, pinSet: boolean): void => {
    if (pinSet) {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => relockRef.current(), RELOCK_MS)
    }
    action()
  }

  const guard = (action: () => void): void => {
    // ask the main process: a cached "unlocked" may have run out
    ipcInvoke('auth:getStatus', undefined).then(
      (auth) => {
        if (auth.pinSet && !auth.unlocked) {
          setError(null)
          setPending(() => action)
        } else run(action, auth.pinSet)
      },
      (err: Error) => pushToast(err.message)
    )
  }

  const pinDialog = (
    <PinDialog
      open={pending !== null}
      title="Enter parent PIN"
      error={error}
      onClose={() => setPending(null)}
      onSubmit={(pin) =>
        verifyPin.mutate(
          { pin },
          {
            onSuccess: (res) => {
              if (!res.valid) {
                setError('Wrong PIN — try again')
                return
              }
              const action = pending
              setPending(null)
              if (action) run(action, true)
            }
          }
        )
      }
    />
  )

  return { guard, pinDialog }
}
