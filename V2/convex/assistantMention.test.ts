import { describe, expect, it } from 'vitest'
import {
  assistantChatEmail,
  assistantMentionEmail,
  assistantMentionMail,
  assistantNewMessageMail,
  assistantProfileEmail,
  formatChatTime,
  mentionsAssistantText,
  messageMentionsAssistant,
} from './assistantMention'

const author = 'member-1'
const bot = 'bot-1'

describe('mentionsAssistantText', () => {
  it.each([
    'Grok',
    'grok',
    'GROK',
    'Hej Grok!',
    '(Grok)',
    '@Grok',
    '@grok',
    'Grok Bot',
    'grok   bot',
  ])('rammer %s', (content) => {
    expect(mentionsAssistantText(content)).toBe(true)
  })

  it.each(['grokking', 'GrokBot', 'agrok', 'hej', 'Kasper'])(
    'rammer ikke %s',
    (content) => {
      expect(mentionsAssistantText(content)).toBe(false)
    },
  )
})

describe('messageMentionsAssistant', () => {
  it('rammer et gemt mention-id uden navnet i teksten', () => {
    expect(
      messageMentionsAssistant({
        content: 'kan du se det her',
        mentionIds: [bot],
        assistantProfileId: bot,
        authorProfileId: author,
      }),
    ).toBe(true)
  })

  it('springer assistentens egne beskeder over', () => {
    expect(
      messageMentionsAssistant({
        content: 'Jeg er Grok Bot',
        mentionIds: [bot],
        assistantProfileId: bot,
        authorProfileId: bot,
      }),
    ).toBe(false)
  })

  it('sender ikke til andre, bare fordi nogen er nævnt', () => {
    expect(
      messageMentionsAssistant({
        content: 'hej Kasper',
        mentionIds: ['kasper'],
        assistantProfileId: bot,
        authorProfileId: author,
      }),
    ).toBe(false)
  })
})

describe('assistantMentionMail', () => {
  it('bruger kun den konfigurerede adresse', () => {
    expect(assistantProfileEmail()).toBe('naturklubben-test@agentmail.to')
    expect(assistantMentionEmail(undefined)).toBe(
      'naturklubben-test@agentmail.to',
    )
    expect(assistantMentionEmail('  Andre@example.com ')).toBe(
      'andre@example.com',
    )
    expect(assistantMentionEmail('ikke en mail')).toBe(
      'naturklubben-test@agentmail.to',
    )
  })

  it('har rum, afsender, tid, tekst og link', () => {
    const mail = assistantMentionMail({
      room: 'admin',
      authorName: 'Martin',
      createdAt: Date.UTC(2026, 10, 3, 4, 42),
      content: 'Hej Grok\nkan du se det?',
      siteUrl: 'https://naturklubben.dk/',
    })
    expect(mail.subject).toBe('Omtale i Admin-chat')
    expect(mail.text).toContain('Martin')
    expect(mail.text).toContain('Admin-chat')
    expect(mail.text).toContain('Hej Grok\nkan du se det?')
    expect(mail.text).toContain('https://naturklubben.dk/admin/chat')
    expect(mail.html).toContain('https://naturklubben.dk/admin/chat')
    expect(mail.text).toMatch(/\d{2}\.\d{2}\.\d{4}/)
  })
})

describe('assistantNewMessageMail', () => {
  it('har rum, afsender, tid, tekst og link, og et andet emne end omtalen', () => {
    const mail = assistantNewMessageMail({
      room: 'general',
      authorName: 'Martin <script>',
      createdAt: Date.UTC(2026, 10, 3, 4, 42),
      content: 'Hej\n<b>der</b>',
      siteUrl: 'https://naturklubben.dk/',
    })
    expect(mail.subject).toBe('Ny besked i Chat')
    expect(mail.subject).not.toBe('Omtale i Chat')
    expect(mail.text).toContain('Martin <script>')
    expect(mail.text).toContain('Chat')
    expect(mail.text).toContain('Hej\n<b>der</b>')
    expect(mail.text).toContain('https://naturklubben.dk/chat')
    expect(mail.html).toContain('Martin &lt;script&gt;')
    expect(mail.html).toContain('Hej<br>&lt;b&gt;der&lt;/b&gt;')
    expect(mail.html).toContain('https://naturklubben.dk/chat')
    expect(mail.html).not.toContain('<script>')
    expect(mail.text).toContain(formatChatTime(Date.UTC(2026, 10, 3, 4, 42)))
    expect(formatChatTime(Date.UTC(2026, 10, 3, 4, 42))).toContain('05.42')
  })

  it('bruger Admin-chat og admin-linket', () => {
    const mail = assistantNewMessageMail({
      room: 'admin',
      authorName: 'Martin',
      createdAt: Date.UTC(2026, 10, 3, 4, 42),
      content: '📷 Billede',
      siteUrl: 'https://naturklubben.dk',
    })
    expect(mail.subject).toBe('Ny besked i Admin-chat')
    expect(mail.text).toContain('📷 Billede')
    expect(mail.text).toContain('https://naturklubben.dk/admin/chat')
    expect(mail.html).toContain('https://naturklubben.dk/admin/chat')
  })
})

describe('assistantChatEmail', () => {
  it('bruger chat-adressen, ellers omtalen, ellers standarden', () => {
    expect(assistantChatEmail(undefined, undefined)).toBe(
      'naturklubben-test@agentmail.to',
    )
    expect(assistantChatEmail(undefined, '  Omtale@example.com ')).toBe(
      'omtale@example.com',
    )
    expect(
      assistantChatEmail('  Chat@example.com ', 'omtale@example.com'),
    ).toBe('chat@example.com')
    expect(assistantChatEmail('ikke en mail', 'omtale@example.com')).toBe(
      'omtale@example.com',
    )
    expect(assistantChatEmail('ikke en mail', 'heller ikke')).toBe(
      'naturklubben-test@agentmail.to',
    )
  })
})
