import { defineApp } from 'convex/server'
import { v } from 'convex/values'
import auth from '@convex-dev/auth/convex.config.js'
import authPassword from '@convex-dev/auth/components/password/convex.config.js'
import authEmail from '@convex-dev/auth/components/email/convex.config.js'
import resend from '@convex-dev/resend/convex.config.js'

/**
 * Miljøvariabler, funktionerne læser via `env` fra `_generated/server`.
 * De er valgfrie: mangler de, gælder standarden i koden (feed-token, VAPID)
 * eller svarer den pågældende funktion, at den ikke kan fortsætte
 * (rate-limit-hemmeligheden).
 */
const app = defineApp({
  env: {
    CALENDAR_FEED_TOKEN: v.optional(v.string()),
    RATE_LIMIT_HASH_SECRET: v.optional(v.string()),
    VAPID_SUBJECT: v.optional(v.string()),
    VAPID_PUBLIC_KEY: v.optional(v.string()),
    VAPID_PRIVATE_KEY: v.optional(v.string()),
    /**
     * Kun preview-deploymentet. `previewSeed:ensure` nægter at oprette
     * testbrugeren, medmindre denne er præcis `1`. Sættes ikke i produktion.
     */
    PREVIEW_SEED: v.optional(v.string()),
    PREVIEW_TEST_EMAIL: v.optional(v.string()),
    PREVIEW_TEST_PASSWORD: v.optional(v.string()),
    /**
     * Fælles adgangskode til de medlemmer, previewet opretter.
     * Sættes kun på preview-deploymentet. Uden den springes de konti over.
     */
    PREVIEW_SHARED_PASSWORD: v.optional(v.string()),
    /** Resend. Uden den logges auth-mailen i stedet for at blive sendt. */
    RESEND_API_KEY: v.optional(v.string()),
    /** Afsender, fx `Naturklubben <noreply@naturklubben.dk>`. */
    AUTH_EMAIL_FROM: v.optional(v.string()),
    /** Adressen i links fra mails, uden afsluttende skråstreg. */
    SITE_URL: v.optional(v.string()),
    /** Base-sti for app-links i mails, fx `/pr-preview/pr-123/` på PR-previews. */
    APP_BASE_PATH: v.optional(v.string()),
    /**
     * Modtageren, når nogen nævner assistenten. Profilen slås stadig op på
     * naturklubben-test@agentmail.to. Uden denne variabel sendes mailen dertil.
     */
    ASSISTANT_MENTION_EMAIL: v.optional(v.string()),
    /**
     * Modtageren, når der kommer en ny chatbesked. Uden denne variabel
     * bruges `ASSISTANT_MENTION_EMAIL`, og ellers assistentens egen adresse.
     */
    ASSISTANT_CHAT_EMAIL: v.optional(v.string()),
    /**
     * Betalt checkout. Standard er slået fra. Sæt præcis `true` for at åbne.
     */
    PAID_CHECKOUT_ENABLED: v.optional(v.string()),
    /**
     * Stripe-kontoen vælges kun med disse nøgler. Koden antager ikke et
     * bestemt firmanavn. Preview bruger testnøgler. Produktion kræver
     * live-nøgler.
     */
    STRIPE_SECRET_KEY: v.optional(v.string()),
    STRIPE_WEBHOOK_SECRET: v.optional(v.string()),
    SHIPMONDO_API_USER: v.optional(v.string()),
    SHIPMONDO_API_KEY: v.optional(v.string()),
    SHOP_SENDER_NAME: v.optional(v.string()),
    SHOP_SENDER_ADDRESS1: v.optional(v.string()),
    SHOP_SENDER_POSTAL_CODE: v.optional(v.string()),
    SHOP_SENDER_CITY: v.optional(v.string()),
    SHOP_SENDER_EMAIL: v.optional(v.string()),
  },
})

app.use(auth)
app.use(authPassword)
app.use(authEmail)
app.use(resend)

export default app
