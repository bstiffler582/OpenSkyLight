import { useState } from 'react'
import { DateTime } from 'luxon'
import { parseQuickAdd, type NewList, type QuickAddRequest } from '@shared/quickAdd'
import { parseQuickEvent } from '@shared/quickEvent'
import { describeDuration } from '@shared/timer'
import { PERSON_COLORS } from '@shared/types'
import { ipcInvoke } from '../../api/client'
import { useLists, usePeople, useSpeechStatus } from '../../api/hooks'
import { useToasts } from '../../stores/toastStore'
import { useTimers } from '../../stores/timerStore'
import { useUi, ZONE } from '../../stores/uiStore'
import { BigButton, Dialog } from '../../components/ui'
import { Listening } from './Listening'
import { OskInput } from '../../components/Osk'

/**
 * Say what you want in one sentence. An event opens the editor filled in; list
 * items, new lists and timers happen right away, with Undo. With voice switched on
 * it listens first; otherwise, or when reopened to correct a sentence, it's typed.
 */
export function QuickAdd() {
  const quickAdd = useUi((s) => s.quickAdd)
  // asked for here, so the answer is there by the time the button is tapped
  const { data: speech } = useSpeechStatus()
  if (!quickAdd) return null
  return <QuickAddDialog initialText={quickAdd.text} canListen={speech?.state === 'ready'} />
}

/** "Milk, Eggs and Bread", or a count when there are many */
function describeItems(items: string[]): string {
  if (items.length > 3) return `${items.length} items`
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

async function addItems(listId: string, items: string[]): Promise<string[]> {
  const ids: string[] = []
  // one at a time, to keep them in the order they were said
  for (const text of items) ids.push((await ipcInvoke('listItems:add', { listId, text })).id)
  return ids
}

function QuickAddDialog({ initialText, canListen }: { initialText: string; canListen: boolean }) {
  const close = useUi((s) => s.closeQuickAdd)
  const openDraft = useUi((s) => s.openDraft)
  const pushToast = useToasts((s) => s.push)
  const { data: people = [] } = usePeople()
  const { data: lists } = useLists()
  const [text, setText] = useState(initialText)
  const [problem, setProblem] = useState<Extract<QuickAddRequest, { kind: 'problem' }> | null>(null)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(canListen && !initialText)
  // the lists decide what a sentence means, so wait for them
  const ready = text.trim().length > 0 && !busy && lists !== undefined
  const now = (): DateTime => DateTime.now().setZone(ZONE)

  const perform = async (request: Exclude<QuickAddRequest, { kind: 'event' | 'problem' }>): Promise<void> => {
    if (request.kind === 'timer') {
      const id = useTimers.getState().add(request.seconds, request.label)
      const name = request.label ? `${request.label} timer` : 'Timer'
      pushToast(`${name} set for ${describeDuration(request.seconds)}`, () => useTimers.getState().cancel(id))
    } else if (request.kind === 'addItems') {
      const ids = await addItems(request.listId, request.items)
      pushToast(`Added ${describeItems(request.items)} to ${request.listName}`, async () => {
        for (const id of ids) await ipcInvoke('listItems:delete', { id })
      })
    } else {
      const color = PERSON_COLORS[(4 + (lists?.length ?? 0)) % PERSON_COLORS.length]
      const list = await ipcInvoke('lists:create', { name: request.name, color, kind: request.listKind })
      await addItems(list.id, request.items)
      const contents = request.items.length > 0 ? ` with ${describeItems(request.items)}` : ''
      pushToast(`Created the list ${list.name}${contents}`, () => ipcInvoke('lists:delete', { id: list.id }))
      useUi.getState().setView('lists')
    }
  }

  const run = (request: Parameters<typeof perform>[0]): void => {
    setBusy(true)
    perform(request)
      .then(close)
      .catch((err: Error) => {
        pushToast(err.message)
        setListening(false)
        setBusy(false)
      })
  }

  const submit = (text: string): void => {
    if (!lists) return
    const request = parseQuickAdd(text, { people, lists, now: now() })
    if (request.kind === 'event') openDraft(request.draft)
    else if (request.kind === 'problem') {
      // show what was heard, to correct it
      setListening(false)
      setProblem(request)
    } else run(request)
  }
  const fix: NewList | undefined = problem?.fix

  if (listening)
    return (
      <Dialog open onClose={close} title="Quick add" wide>
        <Listening
          onText={(heard) => {
            setText(heard)
            submit(heard)
          }}
          onType={() => setListening(false)}
        />
      </Dialog>
    )

  return (
    <Dialog open onClose={close} title="Quick add" wide>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) submit(text)
        }}
      >
        <OskInput
          value={text}
          onChange={(t) => {
            setText(t)
            setProblem(null)
          }}
          placeholder="What would you like to add?"
          autoFocus
        />
        {problem ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="w-full text-base font-bold text-ember-deep">{problem.message}</p>
            {fix && (
              <BigButton variant="danger" onClick={() => run(fix)} disabled={busy}>
                Create “{fix.name}”
              </BigButton>
            )}
            <BigButton
              variant="danger"
              onClick={() => openDraft(parseQuickEvent(text, { people, now: now() }))}
              disabled={busy}
            >
              Make it an event
            </BigButton>
          </div>
        ) : (
          <p className="text-base font-semibold text-ink-soft">
            Try “Baseball practice Saturday at 9:30am”, “Add milk and eggs to the grocery list” or “Set a 5 minute
            timer”.
          </p>
        )}
        <div className="flex justify-end gap-3">
          {canListen && (
            <BigButton variant="ghost" onClick={() => setListening(true)} disabled={busy}>
              Say it
            </BigButton>
          )}
          <BigButton variant="ghost" onClick={close}>
            Cancel
          </BigButton>
          <BigButton onClick={() => submit(text)} disabled={!ready} className="min-w-36">
            Continue
          </BigButton>
        </div>
      </form>
    </Dialog>
  )
}
