import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MessageView } from './types'
import { MessageBubble } from './MessageBubble'

afterEach(cleanup)

function message(pronouns: string | null): MessageView {
  return {
    messageId: 'm1' as MessageView['messageId'],
    room: 'general',
    authorId: 'p1' as MessageView['authorId'],
    authorName: 'Bo',
    authorPronouns: pronouns,
    authorCauses: [],
    chatColor: '#166534',
    avatarUrl: null,
    content: 'Hej',
    messageType: 'text',
    mentions: [],
    createdAt: 1,
    writtenAt: null,
    editedAt: null,
    deletedAt: null,
    deletedByAdmin: false,
    replyTo: null,
    reactions: [],
    poll: null,
    attachments: [],
  }
}

describe('MessageBubble vedhæftninger', () => {
  it('viser miniature og video-kontroller', () => {
    render(
      <MessageBubble
        message={{
          ...message(null),
          content: '',
          attachments: [
            {
              kind: 'image',
              url: 'https://example.test/full.jpg',
              thumbnailUrl: 'https://example.test/thumb.jpg',
              mimeType: 'image/jpeg',
              width: 800,
              height: 600,
            },
            {
              kind: 'video',
              url: 'https://example.test/clip.mp4',
              thumbnailUrl: 'https://example.test/poster.jpg',
              mimeType: 'video/mp4',
              width: 1280,
              height: 720,
            },
          ],
        }}
        isOwn={false}
        onReply={vi.fn()}
        onToggleReaction={vi.fn()}
      />,
    )
    const image = screen
      .getByRole('button', { name: 'Åbn billede' })
      .querySelector('img')
    expect(image?.getAttribute('src')).toBe('https://example.test/thumb.jpg')
    expect(image?.getAttribute('loading')).toBe('lazy')
    const video = document.querySelector('video')
    expect(video).not.toBeNull()
    expect(video?.getAttribute('controls')).not.toBeNull()
    expect(video?.getAttribute('playsinline')).not.toBeNull()
    expect(video?.getAttribute('preload')).toBe('metadata')
    expect(video?.getAttribute('poster')).toBe(
      'https://example.test/poster.jpg',
    )
  })
})

describe('MessageBubble pronominer', () => {
  it('viser pronominerne lige efter navnet', () => {
    render(
      <MessageBubble
        message={message('hen/hen')}
        isOwn={false}
        onReply={vi.fn()}
        onToggleReaction={vi.fn()}
      />,
    )
    const name = screen.getByText('Bo')
    expect(name.nextElementSibling?.textContent).toBe('hen/hen')
  })

  it('viser ikke "vil ikke oplyse"', () => {
    render(
      <MessageBubble
        message={message('vil ikke oplyse')}
        isOwn={false}
        onReply={vi.fn()}
        onToggleReaction={vi.fn()}
      />,
    )
    expect(screen.queryByText('vil ikke oplyse')).toBeNull()
  })
})
