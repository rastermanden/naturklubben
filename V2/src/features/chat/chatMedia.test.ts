import { describe, expect, it } from 'vitest'
import {
  MAX_CHAT_ATTACHMENTS,
  chatAttachmentPreview,
  validateChatFiles,
} from './chatMedia'

function file(
  name: string,
  type: string,
  size: number,
): Pick<File, 'name' | 'type' | 'size'> {
  return { name, type, size }
}

describe('validateChatFiles', () => {
  it('afviser mere end fire filer i én besked', () => {
    const files = [
      file('a.jpg', 'image/jpeg', 100),
      file('b.jpg', 'image/jpeg', 100),
    ]
    expect(validateChatFiles(files, 3)).toBe(
      `Du kan højst sende ${MAX_CHAT_ATTACHMENTS} filer i én besked.`,
    )
  })

  it('lader en video over 50 MB gå videre til komprimering', () => {
    expect(
      validateChatFiles([file('klip.mp4', 'video/mp4', 51 * 1024 * 1024)], 0),
    ).toBeNull()
  })

  it('afviser et billede over 15 MB', () => {
    expect(
      validateChatFiles([file('stor.jpg', 'image/jpeg', 16 * 1024 * 1024)], 0),
    ).toMatch(/15 MB/)
  })

  it('afviser en ukendt filtype', () => {
    expect(
      validateChatFiles([file('noter.pdf', 'application/pdf', 100)], 0),
    ).toMatch(/kan ikke lægges op/)
  })
})

describe('chatAttachmentPreview', () => {
  it('viser dansk tekst for medie uden billedtekst', () => {
    expect(chatAttachmentPreview([{ kind: 'image' }])).toBe('📷 Billede')
    expect(chatAttachmentPreview([{ kind: 'video' }])).toBe('🎬 Video')
    expect(chatAttachmentPreview([{ kind: 'image' }, { kind: 'image' }])).toBe(
      '📷 Billeder',
    )
  })
})
