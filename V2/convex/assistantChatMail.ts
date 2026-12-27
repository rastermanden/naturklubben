import { v } from 'convex/values'
import { internal } from './_generated/api'
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
} from './_generated/server'
import { authFromAddress, postResendEmail } from './authEmail'
import {
  assistantChatEmail,
  assistantNewMessageMail,
  messageMentionsAssistant,
} from './assistantMention'
import { findAssistantProfileId } from './assistantMentionMail'
import { previewOfChatAttachments } from './chatMedia'

export const detail = internalQuery({
  args: { messageId: v.id('messages') },
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.messageId)
    if (message === null || message.deletedAt !== undefined) return null
    const authorId = message.authorId
    if (authorId === undefined) return null
    const to = assistantChatEmail(
      env.ASSISTANT_CHAT_EMAIL,
      env.ASSISTANT_MENTION_EMAIL,
    )
    const assistantProfileId = await findAssistantProfileId(ctx)
    if (
      assistantProfileId !== null &&
      String(authorId) === String(assistantProfileId)
    ) {
      return null
    }
    if (
      messageMentionsAssistant({
        content: message.content,
        mentionIds: message.mentions.map((id) => String(id)),
        assistantProfileId:
          assistantProfileId === null ? null : String(assistantProfileId),
        authorProfileId: String(authorId),
      })
    ) {
      return null
    }
    const author = await ctx.db.get(authorId)
    const content =
      message.content.trim().length > 0
        ? message.content
        : previewOfChatAttachments(message.attachments) || message.content
    return {
      room: message.room,
      authorName: author?.fullName?.trim() || 'Et medlem',
      createdAt: message.createdAt,
      content,
      to,
    }
  },
})

/** True, hvis denne kørsel må sende. En række der allerede findes, betyder at mailen er taget. */
export const claim = internalMutation({
  args: { messageId: v.id('messages') },
  returns: v.boolean(),
  handler: async (ctx, args): Promise<boolean> => {
    const existing = await ctx.db
      .query('assistantChatMails')
      .withIndex('by_message', (q) => q.eq('messageId', args.messageId))
      .unique()
    if (existing !== null) return false
    await ctx.db.insert('assistantChatMails', {
      messageId: args.messageId,
      sentAt: Date.now(),
    })
    return true
  },
})

export const release = internalMutation({
  args: { messageId: v.id('messages') },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const existing = await ctx.db
      .query('assistantChatMails')
      .withIndex('by_message', (q) => q.eq('messageId', args.messageId))
      .unique()
    if (existing !== null) await ctx.db.delete(existing._id)
    return null
  },
})

/**
 * Sender højst én mail om den nye besked til den konfigurerede adresse.
 * Uden Resend-nøgle logges det, og beskeden i chatten er stadig gemt.
 * Preview (`PREVIEW_SEED=1`) sender ikke.
 */
export const notify = internalAction({
  args: { messageId: v.id('messages') },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    if (env.PREVIEW_SEED === '1') {
      console.log('Ny-besked-mail sprunget over i preview')
      return null
    }

    const message = await ctx.runQuery(internal.assistantChatMail.detail, {
      messageId: args.messageId,
    })
    if (message === null) return null
    const claimed = await ctx.runMutation(internal.assistantChatMail.claim, {
      messageId: args.messageId,
    })
    if (!claimed) return null

    const apiKey = env.RESEND_API_KEY?.trim()
    const mail = assistantNewMessageMail({
      room: message.room,
      authorName: message.authorName,
      createdAt: message.createdAt,
      content: message.content,
      siteUrl: env.SITE_URL ?? 'https://naturklubben.dk',
    })
    if (!apiKey) {
      console.log(`Ny-besked-mail uden nøgle (${message.room})`)
      return null
    }

    try {
      const result = await postResendEmail({
        apiKey,
        from: authFromAddress(env.AUTH_EMAIL_FROM),
        to: message.to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        fetchImpl: fetch,
      })
      if (!result.accepted) {
        console.error(`Ny-besked-mail afvist status ${result.status}`)
        await ctx.runMutation(internal.assistantChatMail.release, {
          messageId: args.messageId,
        })
      }
    } catch {
      console.error('Ny-besked-mail blev ikke sendt')
      await ctx.runMutation(internal.assistantChatMail.release, {
        messageId: args.messageId,
      })
    }
    return null
  },
})
