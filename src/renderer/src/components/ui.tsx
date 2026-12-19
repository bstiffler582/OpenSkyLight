import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { XIcon } from './icons'
import { useOsk } from './Osk'

export function BigButton({
  children,
  onClick,
  variant = 'primary',
  disabled,
  className = ''
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  className?: string
}) {
  const styles = {
    primary: 'bg-ember text-white shadow-card hover:bg-ember-deep',
    ghost: 'bg-paper-deep text-ink hover:bg-line',
    danger: 'bg-transparent text-ember-deep border-2 border-ember-soft hover:bg-ember-soft'
  }[variant]
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`pressable min-h-14 rounded-2xl px-6 text-lg font-bold disabled:opacity-40 ${styles} ${className}`}
    >
      {children}
    </button>
  )
}

export function IconButton({
  children,
  onClick,
  label,
  className = ''
}: {
  children: ReactNode
  onClick?: () => void
  label: string
  className?: string
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`pressable flex h-13 w-13 items-center justify-center rounded-full text-ink-soft hover:bg-paper-deep ${className}`}
    >
      {children}
    </button>
  )
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="flex rounded-2xl bg-paper-deep p-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`pressable min-h-11 rounded-xl px-2 text-base font-bold transition-colors min-[1500px]:px-3 ${
            value === opt.value ? 'bg-card text-ink shadow-card' : 'text-ink-soft'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`pressable relative h-9 w-16 rounded-full transition-colors ${checked ? 'bg-ember' : 'bg-line'}`}
    >
      <span
        className={`absolute top-1 h-7 w-7 rounded-full bg-card shadow-card transition-all ${checked ? 'left-8' : 'left-1'}`}
      />
    </button>
  )
}

export function Stepper({ value, onChange, min = 0, max = 99 }: { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        className="pressable flex h-12 w-12 items-center justify-center rounded-full bg-paper-deep text-2xl font-bold"
      >
        −
      </button>
      <span className="w-12 text-center text-2xl font-extrabold">{value}</span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        className="pressable flex h-12 w-12 items-center justify-center rounded-full bg-paper-deep text-2xl font-bold"
      >
        +
      </button>
    </div>
  )
}

/**
 * Sheets and dialogs hang from the top of the screen, so the on-screen keyboard
 * opening or closing never moves what's in them: the box only gets shorter, to
 * end above the keyboard, or longer again. When the box is scrolled so far that
 * growing back would shift its content, it stays short until scrolled up.
 */
function useKeyboardRoom(): { boxRef: RefObject<HTMLDivElement | null>; short: boolean; onScroll: () => void } {
  const oskOpen = useOsk((s) => s.target !== null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState(false)
  const release = (): void => {
    const box = boxRef.current
    if (oskOpen || !box) return
    const roomBelow = box.scrollHeight - box.clientHeight - box.scrollTop
    const growth = Math.min(box.scrollHeight, window.innerHeight * 0.9) - box.clientHeight
    if (box.scrollTop === 0 || roomBelow >= growth) setHeld(false)
  }
  useLayoutEffect(() => {
    if (oskOpen) setHeld(true)
    else release()
    // only when the keyboard opens or closes; scrolling calls release itself
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oskOpen])
  return { boxRef, short: oskOpen || held, onScroll: release }
}

/** Dimmed area behind a sheet or dialog. A tap closes it, unless the keyboard is up: then it only puts that away. */
function Backdrop({ onClose }: { onClose: () => void }) {
  // noted on press: by the time the click arrives the keyboard has closed
  const keyboardWasUp = useRef(false)
  return (
    <div
      data-backdrop
      className="animate-fade-in absolute inset-0 bg-ink/35 backdrop-blur-[3px]"
      onPointerDown={() => (keyboardWasUp.current = useOsk.getState().target !== null)}
      onClick={() => {
        if (!keyboardWasUp.current) onClose()
      }}
    />
  )
}

export function Sheet({
  open,
  onClose,
  children,
  title,
  wide
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  title?: string
  wide?: boolean
}) {
  const { boxRef, short, onScroll } = useKeyboardRoom()
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40">
      <Backdrop onClose={onClose} />
      <div
        ref={boxRef}
        onScroll={onScroll}
        data-hangs
        className={`animate-sheet-down absolute inset-x-0 top-0 mx-auto w-full ${
          wide ? 'max-w-5xl' : 'max-w-2xl'
        } overflow-y-auto rounded-b-3xl bg-card p-6 shadow-float ${
          short ? 'max-h-[calc(100vh-17.5rem)]' : 'max-h-[94vh]'
        }`}
      >
        {title && (
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-3xl font-semibold">{title}</h2>
            <IconButton label="Close" onClick={onClose}>
              <XIcon size={26} />
            </IconButton>
          </div>
        )}
        {children}
      </div>
    </div>
  )
}

export function Dialog({
  open,
  onClose,
  children,
  title,
  wide = false
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  title?: string
  /** for dialogs whose rows hold several controls side by side */
  wide?: boolean
}) {
  const { boxRef, short, onScroll } = useKeyboardRoom()
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-6">
      <Backdrop onClose={onClose} />
      <div
        ref={boxRef}
        onScroll={onScroll}
        data-hangs
        className={`animate-pop relative w-full ${wide ? 'max-w-2xl' : 'max-w-md'} overflow-y-auto rounded-3xl bg-card p-6 shadow-float ${
          short ? 'max-h-[calc(100vh-19rem)]' : 'max-h-[90vh]'
        }`}
      >
        {title && <h3 className="font-display mb-4 text-2xl font-semibold">{title}</h3>}
        {children}
      </div>
    </div>
  )
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mb-1.5 text-sm font-extrabold tracking-wide text-ink-faint uppercase">{children}</div>
  )
}
