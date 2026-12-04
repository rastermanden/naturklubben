import { describe, expect, it } from 'vitest'
import { isChatPath } from './isChatPath'

describe('isChatPath', () => {
  it.each(['/chat', '/chat/', '/admin/chat', '/admin/chat/', '/Admin/Chat'])(
    'genkender %s som chatten',
    (path) => expect(isChatPath(path)).toBe(true),
  )
  it.each(['/', '/admin', '/chatroom', '/admin/chat/x', '/profil'])(
    'genkender ikke %s',
    (path) => expect(isChatPath(path)).toBe(false),
  )
})
