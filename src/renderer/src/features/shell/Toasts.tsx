import { useToasts } from '../../stores/toastStore'

export function Toasts() {
  const toasts = useToasts((s) => s.toasts)
  const dismiss = useToasts((s) => s.dismiss)
  const push = useToasts((s) => s.push)
  if (toasts.length === 0) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-8 z-[70] flex flex-col items-center gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="animate-pop pointer-events-auto flex max-w-xl items-center rounded-2xl bg-ink text-base font-bold text-paper shadow-float"
        >
          <button type="button" onClick={() => dismiss(t.id)} className="px-5 py-3 text-left">
            {t.message}
          </button>
          {t.undo && (
            <button
              type="button"
              onClick={() => {
                dismiss(t.id)
                Promise.resolve(t.undo!()).catch((err: Error) => push(err.message))
              }}
              className="pressable min-h-12 shrink-0 border-l border-paper/25 px-5 font-extrabold text-sun"
            >
              Undo
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
