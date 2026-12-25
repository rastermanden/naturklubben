import { authFromAddress, postResendEmail } from './authEmail'
import { formatDkkFromOre } from './shopStripe'
import { shippingMethodById } from './shopShipping'

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function preorderConfirmationMail(input: {
  fullName: string
  productName: string
  amountOre: number
  expectedDelivery: string | null
  shippingLabel: string
  pickupPointName: string | null
}): { subject: string; text: string; html: string } {
  const delivery = input.expectedDelivery?.trim() || '2027'
  const ship = input.pickupPointName
    ? `${input.shippingLabel}, ${input.pickupPointName}`
    : input.shippingLabel
  const subject = `Forudbestilling: ${input.productName}`
  const text = [
    `Hej ${input.fullName},`,
    '',
    `Tak for din forudbestilling af ${input.productName}.`,
    'Det er en forudbestilling. Du har betalt hele beløbet nu.',
    `Forventet levering: ${delivery}.`,
    `Beløb: ${formatDkkFromOre(input.amountOre)}.`,
    `Levering: ${ship}.`,
    '',
    'Vi skriver igen, når pakken er sendt.',
    '',
    'Venlig hilsen',
    'Naturklubben',
  ].join('\n')
  const html = `<!doctype html><html lang="da"><body>
<p>Hej ${escapeHtml(input.fullName)},</p>
<p>Tak for din forudbestilling af ${escapeHtml(input.productName)}.</p>
<p>Det er en forudbestilling. Du har betalt hele beløbet nu.</p>
<p>Forventet levering: ${escapeHtml(delivery)}.</p>
<p>Beløb: ${escapeHtml(formatDkkFromOre(input.amountOre))}.</p>
<p>Levering: ${escapeHtml(ship)}.</p>
<p>Vi skriver igen, når pakken er sendt.</p>
<p>Venlig hilsen<br>Naturklubben</p>
</body></html>`
  return { subject, text, html }
}

export function shippedMail(input: {
  fullName: string
  productName: string
  shippingLabel: string
  trackingCode: string | null
  testMode: boolean
}): { subject: string; text: string; html: string } {
  const subject = input.testMode
    ? `TEST: Pakken er sendt, ${input.productName}`
    : `Pakken er sendt: ${input.productName}`
  const tracking = input.trackingCode
    ? `Trackingnummer: ${input.trackingCode}`
    : 'Der er ikke noget trackingnummer endnu.'
  const testLine = input.testMode
    ? 'Dette er en testbesked. Der er ikke sendt en rigtig pakke.'
    : ''
  const text = [
    `Hej ${input.fullName},`,
    '',
    testLine,
    `Din ${input.productName} er sendt med ${input.shippingLabel}.`,
    tracking,
    '',
    'Venlig hilsen',
    'Naturklubben',
  ]
    .filter((line) => line !== '')
    .join('\n')
  const html = `<!doctype html><html lang="da"><body>
<p>Hej ${escapeHtml(input.fullName)},</p>
${testLine ? `<p>${escapeHtml(testLine)}</p>` : ''}
<p>Din ${escapeHtml(input.productName)} er sendt med ${escapeHtml(input.shippingLabel)}.</p>
<p>${escapeHtml(tracking)}</p>
<p>Venlig hilsen<br>Naturklubben</p>
</body></html>`
  return { subject, text, html }
}

export async function sendShopMail(input: {
  apiKey: string | undefined
  from: string | undefined
  to: string
  subject: string
  text: string
  html: string
  idempotencyKey?: string
  fetchImpl: typeof fetch
}): Promise<{ sent: boolean; retry: boolean }> {
  const apiKey = input.apiKey?.trim()
  if (!apiKey || !input.to.trim()) return { sent: false, retry: false }
  try {
    const result = await postResendEmail({
      apiKey,
      from: authFromAddress(input.from),
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
      idempotencyKey: input.idempotencyKey,
      fetchImpl: input.fetchImpl,
    })
    if (result.accepted) return { sent: true, retry: false }
    const retry = result.status === 429 || result.status >= 500
    return { sent: false, retry }
  } catch {
    return { sent: false, retry: true }
  }
}

export function shippingLabelFor(methodId: string): string {
  return shippingMethodById(methodId)?.label ?? methodId
}
