import { promises as fs } from 'node:fs'
import { extname, join } from 'node:path'
import { PHOTO_EXTENSIONS } from '@shared/photos'

/** Largest photo a phone may upload. Phone camera JPEGs are typically 2–12 MB. */
export const MAX_PHOTO_BYTES = 40 * 1024 * 1024

/**
 * The image type from the file's first bytes, as the extension it is saved
 * with. The name a phone sends can't be trusted (iPhones call everything
 * image.jpg), so the content decides; anything else, HEIC included, is null.
 */
export function sniffImageType(data: Buffer): '.jpg' | '.png' | '.gif' | '.webp' | '.bmp' | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return '.jpg'
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return '.png'
  }
  const head = data.subarray(0, 12).toString('latin1')
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return '.gif'
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return '.webp'
  if (head.startsWith('BM') && data.length >= 26) return '.bmp'
  return null
}

/**
 * A safe file name stem from what the phone sent: no folders, no characters
 * Windows or Linux reject, not too long. The extension is dropped; the
 * caller adds the one that matches the content.
 */
export function photoStem(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? ''
  const stem = base
    .replace(/\.[^.]*$/, '') // the extension (extname misses it in names like ".jpg")
    .replace(/[^\p{L}\p{N} ._()-]+/gu, '-')
    .replace(/^[\s.-]+|[\s.-]+$/g, '')
    .slice(0, 80)
  return stem === '' ? 'photo' : stem
}

/** Photos in the folder that the screensaver will show. */
export async function countPhotos(folder: string): Promise<number> {
  const names = await fs.readdir(folder)
  return names.filter((n) => PHOTO_EXTENSIONS.has(extname(n).toLowerCase())).length
}

/** An upload refused for what it is, not because something broke. */
export class PhotoRejected extends Error {}

/**
 * Save an uploaded photo into the screensaver folder without overwriting
 * anything: "image.jpg" becomes "image (2).jpg" when the name is taken.
 * Returns the name it was saved as.
 */
export async function savePhoto(folder: string, rawName: string, data: Buffer): Promise<string> {
  const ext = sniffImageType(data)
  if (!ext) throw new PhotoRejected('Not a supported image (JPEG, PNG, WebP, GIF or BMP)')
  const stem = photoStem(rawName)
  for (let n = 1; n <= 1000; n++) {
    const name = n === 1 ? `${stem}${ext}` : `${stem} (${n})${ext}`
    try {
      await fs.writeFile(join(folder, name), data, { flag: 'wx' }) // wx: fail if it exists
      return name
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
    }
  }
  throw new PhotoRejected('Too many photos with that name')
}
