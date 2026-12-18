import { create } from 'zustand'

interface Toast {
  id: number
  message: string
  undo?: () => unknown
}

interface ToastState {
  toasts: Toast[]
  /** with `undo`, the toast has an Undo button and stays up longer */
  push(message: string, undo?: () => unknown): void
  dismiss(id: number): void
}

let nextId = 1

export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (message, undo) => {
    const id = nextId++
    set((s) => ({ toasts: [...s.toasts, { id, message, undo }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), undo ? 8000 : 4500)
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
}))
