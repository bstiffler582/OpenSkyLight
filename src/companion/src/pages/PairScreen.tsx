import { useState } from 'react'
import { setToken, tokenFromLink } from '../api/client'
import { GhostButton, PrimaryButton, TextInput } from '../components/ui'
import { isHomeScreenApp } from '../homeScreen'

export function PairScreen({ onRetry }: { onRetry: () => void }) {
  const homeScreen = isHomeScreenApp()
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 px-8 text-center">
      <img src="/icon-192.png" alt="" className="h-20 w-20 rounded-3xl shadow-card" />
      <h1 className="font-display text-3xl font-semibold">OpenSkyLight</h1>
      <p className="max-w-xs text-base font-semibold text-ink-soft">
        {homeScreen
          ? "This home screen app isn't paired with the family display."
          : "This phone isn't paired with the family display."}
      </p>
      <ol className="max-w-xs list-decimal space-y-1.5 pl-5 text-left text-base font-semibold text-ink-soft">
        <li>On the display, open Settings → General</li>
        <li>
          Under <span className="font-extrabold">Companion app</span>, tap{' '}
          <span className="font-extrabold">Pair a phone</span>
        </li>
        <li>Scan the QR code with this phone's camera</li>
        {homeScreen && <li>In Safari, copy the page's address and paste it here</li>}
      </ol>
      {homeScreen ? <PasteLink onPaired={onRetry} /> : <GhostButton onClick={onRetry}>I've scanned it — retry</GhostButton>}
    </div>
  )
}

/** The camera opens links in Safari, never in a home screen app, so here the link is pasted. */
function PasteLink({ onPaired }: { onPaired: () => void }) {
  const [link, setLink] = useState('')
  const [bad, setBad] = useState(false)
  return (
    <form
      className="flex w-full max-w-xs flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        const token = tokenFromLink(link)
        setBad(token === null)
        if (!token) return
        setToken(token)
        onPaired()
      }}
    >
      <TextInput value={link} onChange={setLink} placeholder="Paste the address" />
      {bad && (
        <p role="alert" className="text-sm font-bold text-ember">
          That address has no pairing in it. Scan the QR code again and copy the whole address.
        </p>
      )}
      <PrimaryButton type="submit" disabled={link.trim() === ''}>
        Pair
      </PrimaryButton>
    </form>
  )
}
