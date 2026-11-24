import { describe, expect, it } from 'vitest'
import { prepareFromNote, readSelectedNote } from '../src/components/personal-continuity-api'

describe('manually selected personal preparation', () => {
  it('keeps only the first paragraph and preserves complete Unicode characters', () => {
    expect(prepareFromNote('  First line\r\nsecond line\r\n\r\nother private material')).toBe('First line\r\nsecond line')
    expect(prepareFromNote('甲'.repeat(299) + '😀')).toBe('甲'.repeat(299))
    expect(prepareFromNote('😀'.repeat(151))).toBe('😀'.repeat(150))
  })

  it('accepts only non-empty UTF-8 Markdown and text within the local size limit', async () => {
    await expect(readSelectedNote(new File(['练习'], 'my-note.MD'))).resolves.toBe('练习')
    for (const file of [
      new File(['hello'], 'note.exe'),
      new File([new Uint8Array([0xff, 0xfe])], 'note.txt'),
      new File(['a\0b'], 'note.md'),
      new File(['  '], 'note.txt'),
      new File(['a'.repeat(65537)], 'note.markdown'),
    ]) {
      await expect(readSelectedNote(file)).rejects.toThrow()
    }
  })
})
