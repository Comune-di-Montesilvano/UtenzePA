import { createHash } from 'crypto';
import { simpleParser, type ParsedMail } from 'mailparser';
import { normalizeUtilityCode } from '@apis/invoice-import/pattern/utility-code';

// Avviso di e-distribuzione letto dalla casella: copiato così com'è, senza
// interpretarne il tipo (lavori, annullamento, rinvio lo dice il testo).
export interface ParsedNotice {
  messageId: string;
  date: Date | null;
  from: string;
  subject: string;
  text: string;
  html: string | null;
}

const DOMAIN = 'e-distribuzione.com';

export function isEdistribuzioneSender(address: string): boolean {
  const domain = address.trim().toLowerCase().split('@').pop() ?? '';
  return domain === DOMAIN || domain.endsWith(`.${DOMAIN}`);
}

const fromAddress = (mail: ParsedMail): string => mail.from?.value?.[0]?.address ?? '';

// Il text/plain di e-distribuzione contiene <ul><li>: una riga per <li>.
function plainText(mail: ParsedMail): string {
  return (mail.text ?? '')
    .replace(/<\/?(ul|ol)>/gi, '\n')
    .replace(/<li>/gi, '\n')
    .replace(/<\/li>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(b|i|u|strong|em|span|div|p)(\s[^>]*)?>/gi, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function toNotice(mail: ParsedMail, messageId: string): ParsedNotice {
  return {
    messageId,
    date: mail.date ?? null,
    from: fromAddress(mail),
    subject: (mail.subject ?? '').trim(),
    text: plainText(mail),
    html: typeof mail.html === 'string' && mail.html ? mail.html : null,
  };
}

// Mail inoltrata come allegato: si scende in ogni message/rfc822.
async function innerNotice(mail: ParsedMail): Promise<ParsedMail | null> {
  for (const att of mail.attachments ?? []) {
    if (att.contentType !== 'message/rfc822') continue;
    const inner = await simpleParser(att.content);
    if (isEdistribuzioneSender(fromAddress(inner))) return inner;
    const deeper = await innerNotice(inner);
    if (deeper) return deeper;
  }
  return null;
}

const messageIdOf = (mail: ParsedMail, raw: Buffer): string =>
  (mail.messageId ?? '').trim() || `<sha1-${createHash('sha1').update(raw).digest('hex')}>`;

// Intestazioni di qualsiasi mail, per il registro (anche le non e-distribuzione).
export async function mailHeaders(
  raw: Buffer,
): Promise<{ messageId: string; from: string; subject: string; date: Date | null }> {
  const mail = await simpleParser(raw, { skipHtmlToText: true, skipTextToHtml: true });
  return {
    messageId: messageIdOf(mail, raw),
    from: fromAddress(mail),
    subject: (mail.subject ?? '').trim(),
    date: mail.date ?? null,
  };
}

// null = non è un avviso di e-distribuzione. Inoltrata come allegato = si
// copia l'originale annidato, col Message-ID della mail ricevuta (registro).
export async function parseNotice(raw: Buffer): Promise<ParsedNotice | null> {
  const mail = await simpleParser(raw);
  const messageId = messageIdOf(mail, raw);
  const inner = await innerNotice(mail);
  if (inner) return toNotice(inner, messageId);
  if (isEdistribuzioneSender(fromAddress(mail))) return toNotice(mail, messageId);
  // Inoltro in linea: l'indirizzo del mittente originale è citato nel testo.
  const body = `${mail.text ?? ''}\n${typeof mail.html === 'string' ? mail.html : ''}`;
  if (new RegExp(`@([a-z0-9-]+\\.)*${DOMAIN.replace(/[.-]/g, '\\$&')}\\b`, 'i').test(body)) {
    return toNotice(mail, messageId);
  }
  return null;
}

const POD_RE = /\bIT\d{3}E[0-9A-Z]{8,9}\b/gi;

// POD distinti, normalizzati come utilities.utility_id, in ordine di apparizione.
export function findPods(text: string): string[] {
  const out: string[] = [];
  for (const m of text.match(POD_RE) ?? []) {
    const pod = normalizeUtilityCode(m);
    if (!out.includes(pod)) out.push(pod);
  }
  return out;
}

const DATE_RE = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;

// Tutte le date gg/mm/aaaa del testo prima di oggi (AAAA-MM-GG); senza date = false.
export function allDatesPast(text: string, today: string): boolean {
  const days = [...text.matchAll(DATE_RE)].map(
    ([, d, m, y]) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`,
  );
  return days.length > 0 && days.every((day) => day < today);
}

export function contentHash(text: string): string {
  return createHash('sha1').update(text.replace(/\s+/g, ' ').trim()).digest('hex');
}
