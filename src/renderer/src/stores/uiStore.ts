import { create } from 'zustand'
import { DateTime } from 'luxon'
import type { CalendarViewKind, OccurrenceDto } from '@shared/types'
import type { QuickEventDraft } from '@shared/quickEvent'

export const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

export type EditorState =
  | { mode: 'closed' }
  | {
      mode: 'create'
      date: string
      /** minutes from midnight; default 9:00 */
      startMin?: number
      /** people the new event starts out assigned to */
      personIds?: string[]
      /** filled in from a quick-add sentence, for the user to check */
      draft?: QuickEventDraft
    }
  | { mode: 'edit'; occurrence: OccurrenceDto }

interface UiState {
  view: CalendarViewKind
  /** YYYY-MM-DD in the device zone */
  focusedDate: string
  hiddenPeople: string[]
  editor: EditorState
  settingsOpen: boolean
  /** the quick-add box and the sentence it starts with; null when closed */
  quickAdd: { text: string } | null

  setView(view: CalendarViewKind): void
  setFocusedDate(date: string): void
  goToday(): void
  step(direction: 1 | -1): void
  togglePerson(id: string): void
  openCreate(date?: string, startMin?: number, personIds?: string[]): void
  openEdit(occurrence: OccurrenceDto): void
  closeEditor(): void
  openQuickAdd(text?: string): void
  closeQuickAdd(): void
  /** Swap the quick-add box for the editor, filled in. */
  openDraft(draft: QuickEventDraft): void
  setSettingsOpen(open: boolean): void
}

const today = (): string => DateTime.now().setZone(ZONE).toISODate()!

export const useUi = create<UiState>((set, get) => ({
  view: 'home',
  focusedDate: today(),
  hiddenPeople: [],
  editor: { mode: 'closed' },
  settingsOpen: false,
  quickAdd: null,

  setView: (view) => set({ view }),
  setFocusedDate: (focusedDate) => set({ focusedDate }),
  goToday: () => set({ focusedDate: today() }),
  step: (direction) => {
    const { view, focusedDate } = get()
    if (view === 'home' || view === 'lists') return
    const d = DateTime.fromISO(focusedDate, { zone: ZONE })
    const next =
      view === 'day' || view === 'chores'
        ? d.plus({ days: direction })
        : view === 'month'
          ? d.plus({ months: direction })
          : d.plus({ weeks: direction })
    set({ focusedDate: next.toISODate()! })
  },
  togglePerson: (id) =>
    set((s) => ({
      hiddenPeople: s.hiddenPeople.includes(id)
        ? s.hiddenPeople.filter((p) => p !== id)
        : [...s.hiddenPeople, id]
    })),
  openCreate: (date, startMin, personIds) =>
    set({ editor: { mode: 'create', date: date ?? get().focusedDate, startMin, personIds } }),
  // birthdays come from people, not stored events: there's nothing to open
  openEdit: (occurrence) => {
    if (occurrence.kind === 'birthday') return
    set({ editor: { mode: 'edit', occurrence } })
  },
  closeEditor: () => set({ editor: { mode: 'closed' } }),
  openQuickAdd: (text = '') => set({ quickAdd: { text }, editor: { mode: 'closed' } }),
  closeQuickAdd: () => set({ quickAdd: null }),
  openDraft: (draft) => set({ quickAdd: null, editor: { mode: 'create', date: draft.date, draft } }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen })
}))
