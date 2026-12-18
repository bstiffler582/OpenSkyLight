import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getPhotoStatus, uploadPhoto } from '../api/client'
import { Card, EmptyNote, PrimaryButton } from '../components/ui'

interface Upload {
  id: number
  file: File
  preview: string
  state: 'waiting' | 'sending' | 'saved' | 'failed'
  message?: string
}

let nextId = 1

/** Send photos from the phone to the display's screensaver folder. */
export function PhotosPage() {
  const queryClient = useQueryClient()
  const { data: status } = useQuery({
    queryKey: ['photoStatus'],
    queryFn: getPhotoStatus,
    refetchOnWindowFocus: true
  })
  const [uploads, setUploads] = useState<Upload[]>([])
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  // free the thumbnails when leaving the tab
  const previews = useRef<string[]>([])
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), [])

  const update = (id: number, patch: Partial<Upload>): void =>
    setUploads((list) => list.map((u) => (u.id === id ? { ...u, ...patch } : u)))

  const send = async (files: File[]): Promise<void> => {
    const batch: Upload[] = files.map((file) => {
      const preview = URL.createObjectURL(file)
      previews.current.push(preview)
      return { id: nextId++, file, preview, state: 'waiting' }
    })
    setUploads((list) => [...batch, ...list])
    setBusy(true)
    // one at a time: phone uploads over Wi-Fi are slow and this keeps the order
    for (const u of batch) {
      update(u.id, { state: 'sending' })
      try {
        await uploadPhoto(u.file)
        update(u.id, { state: 'saved' })
      } catch (err) {
        update(u.id, { state: 'failed', message: err instanceof Error ? err.message : 'Upload failed' })
      }
    }
    setBusy(false)
    void queryClient.invalidateQueries({ queryKey: ['photoStatus'] })
  }

  const noFolder = status && !status.hasFolder

  return (
    <div className="flex flex-col gap-4">
      <Card>
        {noFolder ? (
          <p className="text-base font-semibold text-ink-soft">
            The display doesn&apos;t have a photo folder yet. On the display, open Settings and choose one under{' '}
            <b>Photo screensaver</b>.
          </p>
        ) : (
          <p className="text-base font-semibold text-ink-soft">
            {status ? `${status.count} ${status.count === 1 ? 'photo' : 'photos'} in the screensaver.` : '…'} Photos you
            add show up the next time the screensaver starts.
          </p>
        )}
        <div className="mt-3">
          <PrimaryButton onClick={() => input.current?.click()} disabled={busy || !status || noFolder}>
            {busy ? 'Sending…' : 'Add photos'}
          </PrimaryButton>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = '' // so choosing the same photo again still fires
            if (files.length > 0) void send(files)
          }}
        />
      </Card>

      {uploads.length === 0 ? (
        <EmptyNote>Photos you send from this phone will be listed here.</EmptyNote>
      ) : (
        <Card>
          {uploads.map((u) => (
            <div key={u.id} className="flex min-h-16 items-center gap-3 border-b border-line/60 py-2 last:border-0">
              <img
                src={u.preview}
                alt=""
                // a file the phone can't show either (not really an image) leaves an empty square, not a broken icon
                onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
                className="h-12 w-12 shrink-0 rounded-lg bg-paper-deep object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{u.file.name}</div>
                <div
                  className={`text-sm font-semibold ${u.state === 'failed' ? 'text-ember' : 'text-ink-faint'}`}
                >
                  {u.state === 'waiting' && 'Waiting…'}
                  {u.state === 'sending' && 'Sending…'}
                  {u.state === 'saved' && 'Added to the screensaver'}
                  {u.state === 'failed' && u.message}
                </div>
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}
