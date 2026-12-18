import { describe, expect, it } from 'vitest'
import { photoStem, sniffImageType } from '../../src/main/companion/photoUpload'

describe('sniffImageType', () => {
  it('recognises the image types the screensaver shows', () => {
    expect(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0]))).toBe('.jpg')
    expect(sniffImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('.png')
    expect(sniffImageType(Buffer.from('GIF89a......'))).toBe('.gif')
    expect(sniffImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('.webp')
    expect(sniffImageType(Buffer.concat([Buffer.from('BM'), Buffer.alloc(40)]))).toBe('.bmp')
  })

  it('rejects everything else, HEIC and empty files included', () => {
    expect(sniffImageType(Buffer.from('\0\0\0\x18ftypheic'))).toBeNull()
    expect(sniffImageType(Buffer.from('<html>'))).toBeNull()
    expect(sniffImageType(Buffer.alloc(0))).toBeNull()
  })
})

describe('photoStem', () => {
  it('keeps an ordinary name without its extension', () => {
    expect(photoStem('IMG_2041.JPG')).toBe('IMG_2041')
    expect(photoStem('Beach day (2).jpeg')).toBe('Beach day (2)')
  })

  it('drops folders and characters Windows rejects', () => {
    expect(photoStem('../../evil.jpg')).toBe('evil')
    expect(photoStem('C:\\Users\\x\\a.png')).toBe('a')
    expect(photoStem('a<b>c:d?.jpg')).toBe('a-b-c-d')
  })

  it('falls back to "photo" when nothing usable is left', () => {
    expect(photoStem('')).toBe('photo')
    expect(photoStem('.jpg')).toBe('photo')
    expect(photoStem('...')).toBe('photo')
  })

  it('keeps names short', () => {
    expect(photoStem(`${'x'.repeat(200)}.jpg`)).toHaveLength(80)
  })
})
