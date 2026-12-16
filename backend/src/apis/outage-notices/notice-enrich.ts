import { findPods } from './notice-mail';

// Cosa alimenta un POD, da UtenzePA (utenza non cancellata con utility_id = POD).
export interface SupplyInfo {
  utilityId: number;
  status: string;
  customerCode: string | null;
  assets: { name: string; fn: string | null; address: string | null; destination: string | null }[];
  plants: {
    name: string;
    type: string | null;
    address: string | null;
    destination: string | null;
    assets: string[];
  }[];
}

export type LinkFn = (utilityId: number) => string | null;

export const UNKNOWN_SUPPLY = 'Fornitura non presente in UtenzePA';
const PREFIX = '[UtenzePA] ';

const join = (parts: (string | null | undefined)[]): string =>
  parts.filter((p): p is string => !!p && !!p.trim()).join(' · ');

interface BlockLine {
  text: string;
  href?: string;
}

function blockLines(pods: string[], info: Map<string, SupplyInfo>, link: LinkFn): BlockLine[] {
  const lines: BlockLine[] = [];
  for (const pod of pods) {
    if (pods.length > 1) lines.push({ text: `${pod}:` });
    const s = info.get(pod);
    if (!s) {
      lines.push({ text: UNKNOWN_SUPPLY });
      continue;
    }
    for (const a of s.assets) {
      lines.push({ text: `Immobile: ${join([a.name, a.fn, a.address, a.destination])}` });
    }
    for (const p of s.plants) {
      const name = p.type ? `${p.name} (${p.type})` : p.name;
      const assets = p.assets.length ? `immobili: ${p.assets.join(', ')}` : null;
      lines.push({ text: `Impianto: ${join([name, p.address, p.destination, assets])}` });
    }
    if (!s.assets.length && !s.plants.length) {
      lines.push({ text: 'Nessun immobile o impianto collegato in UtenzePA' });
    }
    const code = s.customerCode ? `codice cliente ${s.customerCode}` : null;
    lines.push({ text: `Utenza: ${join([s.status, code])}` });
    const href = link(s.utilityId);
    if (href) lines.push({ text: `Scheda: ${href}`, href });
  }
  return lines;
}

// Testo semplice: righe rientrate sotto ogni riga con un POD, il resto identico.
export function enrichText(text: string, info: Map<string, SupplyInfo>, link: LinkFn): string {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    out.push(line);
    const pods = findPods(line);
    if (pods.length) out.push(...blockLines(pods, info, link).map((l) => `    → ${l.text}`));
  }
  return out.join('\n');
}

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const decodeEntities = (s: string): string =>
  s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&');

function blockHtml(pods: string[], info: Map<string, SupplyInfo>, link: LinkFn): string {
  const lines = blockLines(pods, info, link).map((l) =>
    l.href ? `<a href="${escapeHtml(l.href)}">Apri la scheda in UtenzePA</a>` : escapeHtml(l.text),
  );
  return (
    '<div style="margin:2px 0 8px 16px;color:#444;font-size:13px;font-weight:normal">' +
    lines.join('<br>') +
    '</div>'
  );
}

// Elementi più interni (nessun blocco annidato): il POD si cerca nel loro testo.
const INNER_BLOCK =
  /<(li|p|div|td)\b[^>]*>((?:(?!<\/?(?:li|p|div|td|ul|ol|table|tr)\b)[\s\S])*?)<\/\1>/gi;

// HTML: blocco in fondo al <li> che contiene il POD (resta nella voce
// dell'elenco), dopo l'elemento negli altri casi. Il resto è identico.
export function enrichHtml(html: string, info: Map<string, SupplyInfo>, link: LinkFn): string {
  return html.replace(INNER_BLOCK, (whole: string, tag: string, inner: string) => {
    const pods = findPods(decodeEntities(inner.replace(/<[^>]*>/g, ' ')));
    if (!pods.length) return whole;
    const block = blockHtml(pods, info, link);
    if (tag.toLowerCase() === 'li') return whole.replace(/<\/li>$/i, `${block}</li>`);
    return whole + block;
  });
}

export function forwardSubject(subject: string): string {
  return subject.startsWith(PREFIX) ? subject : `${PREFIX}${subject}`;
}

function romeDateTime(d: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('it-IT', {
      timeZone: 'Europe/Rome',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export function forwardHeader(received: Date | null): { text: string; html: string } {
  const when = received ? ` il ${romeDateTime(received)}` : '';
  const text = `Avviso di e-distribuzione ricevuto${when}. Sotto ogni fornitura UtenzePA indica cosa alimenta.`;
  return {
    text,
    html: `<p style="font-family:sans-serif;font-size:13px;color:#444;border-bottom:1px solid #ccc;padding-bottom:6px">${escapeHtml(text)}</p>`,
  };
}
