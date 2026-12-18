import { useEffect, useRef, useState } from 'react'
import { ipcInvoke } from '../../api/client'
import { recordSentence, type Recording } from '../../lib/recorder'
import { BigButton } from '../../components/ui'
import { MicIcon } from '../../components/icons'

/** Listens for one sentence and hands over its text. */
export function Listening({ onText, onType }: { onText: (text: string) => void; onType: () => void }) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<'starting' | 'listening' | 'thinking' | { problem: string }>('starting')
  const [level, setLevel] = useState(0)
  const recording = useRef<Recording | null>(null)
  const heard = useRef(onText)
  heard.current = onText

  useEffect(() => {
    let gone = false
    setState('starting')
    const problem = (message: string): void => {
      if (!gone) setState({ problem: message })
    }
    recordSentence({
      level: setLevel,
      stopped: () => setState('thinking'),
      done: (samples) => {
        if (!samples) return problem('I didn’t hear anything.')
        ipcInvoke('speech:transcribe', { samples })
          .then(({ text }) => {
            if (gone) return
            if (/[\p{L}\d]/u.test(text)) heard.current(text)
            else problem('I didn’t catch that.')
          })
          .catch((err: Error) => problem(err.message))
      },
      error: () => problem('The recording didn’t work.')
    })
      .then((r) => {
        if (gone) return r.cancel()
        recording.current = r
        setState('listening')
      })
      .catch(() => problem('No microphone found. Check that it’s plugged in and that Windows lets apps use it.'))
    return () => {
      gone = true
      recording.current?.cancel()
      recording.current = null
    }
  }, [attempt])

  const failed = typeof state === 'object'
  return (
    <div className="flex flex-col items-center gap-5" data-listening={failed ? 'problem' : state}>
      <div className="relative flex h-32 w-32 items-center justify-center">
        {state === 'listening' && (
          <div
            className="absolute inset-0 rounded-full bg-ember-soft transition-transform duration-100"
            style={{ transform: `scale(${0.75 + level * 0.25})` }}
          />
        )}
        <div
          className={`relative flex h-20 w-20 items-center justify-center rounded-full ${
            failed ? 'bg-paper-deep text-ink-soft' : 'bg-ember text-white'
          } ${state === 'thinking' ? 'animate-pulse' : ''}`}
        >
          <MicIcon size={36} />
        </div>
      </div>
      <p role="status" className="text-center text-xl font-bold">
        {failed ? state.problem : { starting: 'One moment…', listening: 'Listening…', thinking: 'Got it…' }[state]}
      </p>
      {!failed && (
        <p className="text-center text-base font-semibold text-ink-soft">
          Try “Baseball practice Saturday at 9:30am” or “Add milk and eggs to the grocery list”.
        </p>
      )}
      <div className="flex gap-3">
        <BigButton variant="ghost" onClick={onType}>
          Type instead
        </BigButton>
        {failed ? (
          <BigButton onClick={() => setAttempt((n) => n + 1)} className="min-w-36">
            Try again
          </BigButton>
        ) : (
          <BigButton onClick={() => recording.current?.finish()} disabled={state !== 'listening'} className="min-w-36">
            Done
          </BigButton>
        )}
      </div>
    </div>
  )
}
