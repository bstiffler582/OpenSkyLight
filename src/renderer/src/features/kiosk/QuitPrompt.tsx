import { useEffect, useState } from 'react'
import { ipcInvoke } from '../../api/client'
import { PinDialog } from '../../components/PinDialog'

/**
 * Main blocks closing the kiosk while a parent PIN is set and pushes
 * `push:quitRequested`; this asks for the PIN and hands it back to main,
 * which checks it before quitting.
 */
export function QuitPrompt() {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return window.osl.on('push:quitRequested', () => {
      setError(null)
      setOpen(true)
    })
  }, [])

  return (
    <PinDialog
      open={open}
      title="Enter parent PIN to exit"
      error={error}
      onClose={() => setOpen(false)}
      onSubmit={(pin) => {
        ipcInvoke('app:quit', { pin })
          .then((res) => setError(res.valid ? null : 'Wrong PIN — try again'))
          .catch(() => setError('Could not exit — try again'))
      }}
    />
  )
}
