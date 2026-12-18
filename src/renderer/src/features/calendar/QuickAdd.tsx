import { useState } from 'react'
import { DateTime } from 'luxon'
import { parseQuickEvent } from '@shared/quickEvent'
import { usePeople } from '../../api/hooks'
import { useUi, ZONE } from '../../stores/uiStore'
import { BigButton, Dialog } from '../../components/ui'
import { OskInput } from '../../components/Osk'

/**
 * Describe an event in one sentence; the event editor opens filled in. Typed for
 * now: speech recognition will hand its text to the same parser.
 */
export function QuickAdd() {
  const quickAdd = useUi((s) => s.quickAdd)
  if (!quickAdd) return null
  return <QuickAddDialog initialText={quickAdd.text} />
}

function QuickAddDialog({ initialText }: { initialText: string }) {
  const close = useUi((s) => s.closeQuickAdd)
  const openDraft = useUi((s) => s.openDraft)
  const { data: people = [] } = usePeople()
  const [text, setText] = useState(initialText)
  const ready = text.trim().length > 0

  const submit = (): void => {
    if (ready) openDraft(parseQuickEvent(text, { people, now: DateTime.now().setZone(ZONE) }))
  }

  return (
    <Dialog open onClose={close} title="Quick add" wide>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <OskInput value={text} onChange={setText} placeholder="Describe the event" autoFocus />
        <p className="text-base font-semibold text-ink-soft">
          Try “Baseball practice Saturday at 9:30am at Riverside Park”. You can check it before it’s saved.
        </p>
        <div className="flex justify-end gap-3">
          <BigButton variant="ghost" onClick={close}>
            Cancel
          </BigButton>
          <BigButton onClick={submit} disabled={!ready} className="min-w-36">
            Continue
          </BigButton>
        </div>
      </form>
    </Dialog>
  )
}
