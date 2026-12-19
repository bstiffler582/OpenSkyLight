import { isHomeScreenApp, iosSafari } from '../homeScreen'
import type { IpcChannel, IpcContract, IpcResult } from '@shared/ipc/contract'

const TOKEN_KEY = 'osl.companionToken'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY)
  // a refused token must not come back from the address on the next load
  if (window.location.hash) history.replaceState(null, '', window.location.pathname)
}

/** The token in a pairing link (…#t=…), or null. */
export function tokenFromLink(link: string): string | null {
  return link.match(/[#&]t=([A-Za-z0-9_-]+)/)?.[1] ?? null
}

/**
 * Take the pairing token from the QR link, then scrub it from the address —
 * except in iOS Safari, which saves the address as it stands when the page is
 * added to the home screen. That app can't see Safari's storage, so the address
 * is the only way for the pairing to reach it.
 */
export function adoptTokenFromUrl(): void {
  const token = tokenFromLink(window.location.hash)
  // the icon's address never changes, so a pairing made since then wins
  if (token && !(isHomeScreenApp() && getToken())) setToken(token)
  const keep = iosSafari() ? getToken() : null
  if (token || keep) history.replaceState(null, '', window.location.pathname + (keep ? `#t=${keep}` : ''))
}

let onUnauthorized: () => void = () => {}
export function setUnauthorizedHandler(fn: () => void): void {
  onUnauthorized = fn
}

export class RpcError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** Same shape as the kiosk renderer's ipcInvoke, over HTTP. */
export async function rpc<K extends IpcChannel>(
  channel: K,
  req: IpcContract[K]['req']
): Promise<IpcContract[K]['res']> {
  const res = await fetch(`/api/rpc/${channel}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getToken() ?? ''}`,
      'Content-Type': 'application/json'
    },
    body: req === undefined ? '' : JSON.stringify(req)
  })
  if (res.status === 401) {
    clearToken()
    onUnauthorized()
    throw new RpcError('UNAUTHORIZED', 'Not paired')
  }
  const json = (await res.json()) as IpcResult<IpcContract[K]['res']>
  if (!json.ok) throw new RpcError(json.error.code, json.error.message)
  return json.data
}

/** GET/POST /api/photos: plain fetch, since photos are too big for the JSON RPC channel. */
async function photosRequest<T>(init: RequestInit): Promise<T> {
  const res = await fetch('/api/photos', {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${getToken() ?? ''}` }
  })
  if (res.status === 401) {
    clearToken()
    onUnauthorized()
    throw new RpcError('UNAUTHORIZED', 'Not paired')
  }
  let json: IpcResult<T>
  try {
    json = (await res.json()) as IpcResult<T>
  } catch {
    throw new RpcError('FAILED', `Upload failed (${res.status})`)
  }
  if (!json.ok) throw new RpcError(json.error.code, json.error.message)
  return json.data
}

export interface PhotoFolderStatus {
  hasFolder: boolean
  count: number
}

export function getPhotoStatus(): Promise<PhotoFolderStatus> {
  return photosRequest({ method: 'GET' })
}

/** Sends one image file to the display's screensaver folder; returns the name it was saved as. */
export async function uploadPhoto(file: File): Promise<{ name: string }> {
  // the display refuses these too (MAX_PHOTO_BYTES); checking here saves sending them
  if (file.size > 40 * 1024 * 1024) throw new RpcError('TOO_LARGE', 'Photo is larger than 40 MB')
  return photosRequest({
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'X-Photo-Name': encodeURIComponent(file.name)
    },
    body: file
  })
}
