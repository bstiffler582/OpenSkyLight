import { useEffect, useId, useRef, useState } from 'react'
import { create } from 'zustand'
import Keyboard from 'react-simple-keyboard'
import 'react-simple-keyboard/build/css/index.css'

interface OskTarget {
  id: string
  el: HTMLInputElement
}

interface OskState {
  target: OskTarget | null
  open(target: OskTarget): void
  close(): void
  /** close only if `id` is still the active target (used by input blur) */
  closeIf(id: string): void
}

export const useOsk = create<OskState>((set) => ({
  target: null,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
  closeIf: (id) => set((s) => (s.target?.id === id ? { target: null } : {}))
}))

let pressing = false
for (const type of ['pointerdown', 'pointerup', 'pointercancel'] as const) {
  document.addEventListener(type, () => (pressing = type === 'pointerdown'), true)
}

/** Runs once no finger or button is down, so the layout never changes under a press. */
function afterPress(fn: () => void): void {
  if (!pressing) {
    window.setTimeout(fn, 150)
    return
  }
  const done = (): void => {
    document.removeEventListener('pointerup', done, true)
    document.removeEventListener('pointercancel', done, true)
    window.setTimeout(fn, 150)
  }
  document.addEventListener('pointerup', done, true)
  document.addEventListener('pointercancel', done, true)
}

export function OskInput({
  value,
  onChange,
  placeholder,
  autoFocus,
  className = ''
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  autoFocus?: boolean
  className?: string
}) {
  const id = useId()
  const open = useOsk((s) => s.open)
  const inputRef = useRef<HTMLInputElement>(null)

  // The keyboard must not outlive its input (e.g. the dialog holding it closed).
  // Removing a focused input fires no blur, so close here — but only if the
  // input really left the page: React StrictMode's simulated unmount in dev
  // keeps it, and must not close the keyboard an autoFocus just opened.
  useEffect(() => {
    const el = inputRef.current
    return () => {
      if (!el?.isConnected) useOsk.getState().closeIf(id)
    }
  }, [id])

  return (
    <input
      ref={inputRef}
      type="text"
      value={value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onFocus={(e) => {
        const el = e.target
        open({ id, el })
        // sheets and dialogs shorten to clear the keyboard: once they have, scroll only if the field is hidden
        if (el.closest('[data-hangs]')) {
          window.setTimeout(() => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50)
        } else el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }}
      onBlur={() => {
        // keyboard keys preventDefault on mousedown, so blur means a real tap elsewhere
        afterPress(() => useOsk.getState().closeIf(id))
      }}
      onChange={(e) => onChange(e.target.value)}
      className={`min-h-14 w-full scroll-my-6 rounded-2xl border-2 border-line bg-card px-4 text-xl font-semibold text-ink placeholder:text-ink-faint focus:border-ember focus:outline-none ${className}`}
    />
  )
}

const LAYOUTS = {
  default: [
    'q w e r t y u i o p',
    'a s d f g h j k l',
    "{shift} z x c v b n m ' {bksp}",
    '{numbers} {space} {done}'
  ],
  shift: [
    'Q W E R T Y U I O P',
    'A S D F G H J K L',
    '{shift} Z X C V B N M ! {bksp}',
    '{numbers} {space} {done}'
  ],
  numbers: ['1 2 3 4 5 6 7 8 9 0', '- / : ; ( ) $ & @ "', '{shift} . , ? ! # % + {bksp}', '{abc} {space} {done}']
}

const DISPLAY = {
  '{bksp}': '⌫',
  '{shift}': '⇧',
  '{space}': ' ',
  '{done}': 'Done',
  '{numbers}': '123',
  '{abc}': 'ABC'
}

function isKeyboardOrInput(node: EventTarget | null): boolean {
  const el = node as HTMLElement | null
  return !!(el?.closest?.('.osl-osk-tray') || el?.tagName === 'INPUT')
}

/**
 * Edit the field the way a real key would, at its own cursor or selection. The
 * keyboard component can keep the text and cursor itself, but its copy drifts
 * from the cursor on screen: keys then act on one place while another shows.
 * (execCommand is deprecated but has no replacement for this; it moves the
 * cursor, and fires the input event that React's onChange listens to.)
 */
function typeInto(el: HTMLInputElement, button: string): void {
  if (document.activeElement !== el) el.focus()
  if (button === '{bksp}') document.execCommand('delete')
  else document.execCommand('insertText', false, button === '{space}' ? ' ' : button)
}

/** Bottom-anchored on-screen keyboard, shown whenever an OskInput has focus. */
export function OskTray() {
  const { target, close } = useOsk()
  const [layout, setLayout] = useState<'default' | 'shift' | 'numbers'>('default')

  useEffect(() => {
    // an empty field starts with shift on, so the first letter is a capital
    // (shift releases itself after one key); a field with text starts lowercase
    setLayout(target?.el.value === '' ? 'shift' : 'default')
  }, [target])

  // Any tap that is neither on the keyboard nor on a text input dismisses the
  // tray. Listen to `click` (not pointerdown): closing earlier would reflow the
  // dialog mid-gesture and the tap would land on the moved layout.
  // Judge the tap by where it STARTED: focusing an input opens the tray, which
  // shifts the dialog/sheet up, so the release (and the click's target) can end
  // up off the input that was tapped.
  const pressedInside = useRef(false)
  useEffect(() => {
    const onPointerDown = (e: PointerEvent): void => {
      pressedInside.current = isKeyboardOrInput(e.target)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [])
  useEffect(() => {
    if (!target) return
    const onClick = (e: MouseEvent): void => {
      if (pressedInside.current || isKeyboardOrInput(e.target)) return
      close()
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [target, close])

  if (!target) return null

  return (
    <div
      // a near miss (between keys, below them, beside them) must not take focus
      // from the input: its blur would close the keyboard
      onMouseDown={(e) => e.preventDefault()}
      className="osl-osk-tray fixed inset-x-0 bottom-0 z-[60] border-t border-line bg-paper/95 px-3 pt-3 pb-4 shadow-float backdrop-blur-md"
    >
      <div className="mx-auto max-w-4xl">
        <Keyboard
          theme="hg-theme-default osl-keyboard"
          layout={LAYOUTS}
          layoutName={layout}
          display={DISPLAY}
          preventMouseDownDefault
          stopMouseDownPropagation
          onKeyPress={(button: string) => {
            if (!button.startsWith('{') || button === '{bksp}' || button === '{space}') typeInto(target.el, button)
            if (button === '{shift}') setLayout((l) => (l === 'shift' ? 'default' : 'shift'))
            else if (button === '{numbers}') setLayout('numbers')
            else if (button === '{abc}') setLayout('default')
            // the next word starts with a capital too (shift releases after one key)
            else if (button === '{space}') setLayout('shift')
            else if (button === '{done}') {
              ;(document.activeElement as HTMLElement | null)?.blur()
              close()
            } else if (layout === 'shift') setLayout('default')
          }}
        />
      </div>
    </div>
  )
}
