/**
 * Chatten (/chat og /admin/chat) fylder præcis skærmen: ingen footer, og
 * bannere og påmindelser skjules, så beskedlisten og skrivefeltet har plads.
 * Normaliseringen følger routerens: afsluttende skråstreg og store bogstaver
 * rammer stadig chat-siden.
 */
export function isChatPath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '').toLowerCase()
  return path === '/chat' || path === '/admin/chat'
}
