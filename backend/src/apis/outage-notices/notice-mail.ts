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
// Indirizzo di e-distribuzione citato nel testo di un inoltro (non seguito da altro dominio).
const QUOTED_SENDER = /@([a-z0-9-]+\.)*e-distribuzione\.com(?![\w.-])/i;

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

const sha1 = (value: Buffer | string): string => createHash('sha1').update(value).digest('hex');

// Message-ID per il registro (varchar 500): mancante = sha1 del messaggio,
// troppo lungo = sha1 dell'identificativo (stabile tra un giro e l'altro).
function messageIdOf(mail: ParsedMail, raw: Buffer): string {
  const id = (mail.messageId ?? '').trim();
  if (!id) return `<sha1-${sha1(raw)}>`;
  return id.length > 500 ? `<sha1-${sha1(id)}>` : id;
}

// Prefissi di inoltro dei client di posta (Outlook italiano «I:», «Fw:», «Fwd:»).
const FORWARD_PREFIX = /^(\s*(I|FW|FWD|Inoltro|Inoltra)\s*:\s*)+/i;

export interface ParseOptions {
  /** Chi può inoltrare un avviso (allegato o testo citato): mai chiunque, la casella riceve da fuori. */
  forwarderAllowed?: (address: string) => boolean;
}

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

// null = non è un avviso di e-distribuzione. Inoltrata (solo da chi è
// ammesso) come allegato = si copia l'originale annidato, col Message-ID
// della mail ricevuta (registro); in linea = si copia così com'è.
export async function parseNotice(
  raw: Buffer,
  options: ParseOptions = {},
): Promise<ParsedNotice | null> {
  const mail = await simpleParser(raw);
  const messageId = messageIdOf(mail, raw);
  if (isEdistribuzioneSender(fromAddress(mail))) return toNotice(mail, messageId);
  if (!options.forwarderAllowed?.(fromAddress(mail).toLowerCase())) return null;
  const inner = await innerNotice(mail);
  if (inner) return toNotice(inner, messageId);
  // Inoltro in linea: l'indirizzo del mittente originale è citato nel testo.
  const body = `${mail.text ?? ''}\n${typeof mail.html === 'string' ? mail.html : ''}`;
  if (QUOTED_SENDER.test(body)) {
    const notice = toNotice(mail, messageId);
    return { ...notice, subject: notice.subject.replace(FORWARD_PREFIX, '').trim() };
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

// Impronta dell'avviso per i doppioni: le sole righe con un POD, dal POD in
// poi (POD, indirizzo, giorno e ore), così l'inoltro in linea con intestazione,
// citazione «>» e firma di chi inoltra vale come l'originale. Senza POD: tutto il testo.
export function contentHash(text: string): string {
  const podLines = text
    .split('\n')
    .map((line) => {
      const at = line.search(new RegExp(POD_RE.source, 'i'));
      return at < 0 ? null : line.slice(at);
    })
    .filter((line): line is string => line !== null);
  const basis = podLines.length ? podLines.join('\n') : text;
  return sha1(basis.replace(/\s+/g, ' ').trim());
}
