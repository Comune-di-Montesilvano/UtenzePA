import { findPods } from './notice-mail';

// Cosa alimenta un POD, da UtenzePA (utenza non cancellata con utility_id = POD).
export interface SupplyInfo {
  utilityId: number;
  status: string;
  customerCode: string | null;
  meterNumber: string | null;
  /** null = non noto. */
  disconnectable: boolean | null;
  assets: {
    name: string;
    fn: string | null;
    address: string | null;
    destination: string | null;
    /** «Specifiche» dell'immobile. */
    details: string | null;
  }[];
  plants: {
    name: string;
    type: string | null;
    address: string | null;
    destination: string | null;
    notes: string | null;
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
  /** Riga di dettaglio della riga sopra (descrizione), rientrata. */
  sub?: boolean;
  /** Parte del testo da evidenziare nell'HTML. */
  strong?: string;
  /** Riga principale (immobile, impianto): in grassetto nell'HTML. */
  bold?: boolean;
}

const DESCRIPTION_MAX = 150;
const NOT_DISCONNECTABLE = 'NON disalimentabile';

// Descrizione su una riga: spazi e a capo compattati, oltre 150 caratteri tagliata.
function description(label: string, value: string | null): BlockLine[] {
  const flat = (value ?? '').replace(/\s+/g, ' ').trim();
  if (!flat) return [];
  const short = flat.length > DESCRIPTION_MAX ? `${flat.slice(0, DESCRIPTION_MAX - 1)}…` : flat;
  return [{ text: `${label}: ${short}`, sub: true }];
}

function disconnectableLabel(value: boolean | null): string {
  if (value === null) return 'disalimentabilità non nota';
  return value ? 'disalimentabile' : NOT_DISCONNECTABLE;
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
      lines.push({
        text: `Immobile: ${join([a.name, a.fn, a.address, a.destination])}`,
        bold: true,
      });
      lines.push(...description('Specifiche', a.details));
    }
    for (const p of s.plants) {
      const name = p.type ? `${p.name} (${p.type})` : p.name;
      const assets = p.assets.length ? `immobili: ${p.assets.join(', ')}` : null;
      lines.push({
        text: `Impianto: ${join([name, p.address, p.destination, assets])}`,
        bold: true,
      });
      lines.push(...description('Note', p.notes));
    }
    if (!s.assets.length && !s.plants.length) {
      lines.push({ text: 'Nessun immobile o impianto collegato in UtenzePA' });
    }
    const code = s.customerCode ? `codice cliente ${s.customerCode}` : null;
    const meter = s.meterNumber ? `matricola ${s.meterNumber}` : null;
    const disconnectable = disconnectableLabel(s.disconnectable);
    lines.push({
      text: `Utenza: ${join([s.status, code, meter, disconnectable])}`,
      ...(s.disconnectable === false ? { strong: NOT_DISCONNECTABLE } : {}),
    });
    const href = link(s.utilityId);
    if (href) lines.push({ text: `Scheda: ${href}`, href });
  }
  return lines;
}

// Testo semplice: righe rientrate sotto ogni riga con un POD, il resto
// identico; `note` (promemoria) dopo il blocco dell'ultimo POD, in testa se
// non ce ne sono.
export function enrichText(
  text: string,
  info: Map<string, SupplyInfo>,
  link: LinkFn,
  note?: string,
): string {
  const out: string[] = [];
  let afterLast = -1;
  for (const line of text.split('\n')) {
    out.push(line);
    const pods = findPods(line);
    if (pods.length) {
      out.push(...blockLines(pods, info, link).map((l) => `    → ${l.sub ? '  ' : ''}${l.text}`));
      afterLast = out.length;
    }
  }
  if (note) {
    if (afterLast < 0) out.unshift(note, '');
    else out.splice(afterLast, 0, '', note);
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
  const lines = blockLines(pods, info, link).map((l) => {
    if (l.href) return `<a href="${escapeHtml(l.href)}">Apri la scheda in UtenzePA</a>`;
    let html = escapeHtml(l.text);
    if (l.strong) {
      const strong = escapeHtml(l.strong);
      html = html.replace(strong, `<strong style="color:#b00020">${strong}</strong>`);
    }
    if (l.bold) html = `<strong>${html}</strong>`;
    return l.sub ? `<span style="padding-left:16px;font-style:italic">${html}</span>` : html;
  });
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
// `note` (promemoria) dopo l'elenco con l'ultimo POD (o dopo il suo
// elemento, fuori da un elenco), in testa se non ci sono POD.
export function enrichHtml(
  html: string,
  info: Map<string, SupplyInfo>,
  link: LinkFn,
  note?: string,
): string {
  let lastEnd = -1;
  let lastInList = false;
  let shift = 0;
  const out = html.replace(
    INNER_BLOCK,
    (whole: string, tag: string, inner: string, offset: number) => {
      const pods = findPods(decodeEntities(inner.replace(/<[^>]*>/g, ' ')));
      if (!pods.length) return whole;
      const block = blockHtml(pods, info, link);
      const isLi = tag.toLowerCase() === 'li';
      const replaced = isLi ? whole.replace(/<\/li>$/i, `${block}</li>`) : whole + block;
      shift += replaced.length - whole.length;
      lastEnd = offset + whole.length + shift;
      lastInList = isLi;
      return replaced;
    },
  );
  if (!note) return out;
  if (lastEnd < 0) return note + out;
  let at = lastEnd;
  if (lastInList) {
    const close = /<\/(ul|ol)>/i.exec(out.slice(lastEnd));
    if (close) at = lastEnd + close.index + close[0].length;
  }
  return out.slice(0, at) + note + out.slice(at);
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

/** Pagina pubblica di e-distribuzione per controllare un'interruzione dal numero di POD. */
export const OUTAGE_CHECK_URL = 'https://www.e-distribuzione.it/interruzione-corrente-primo.html';

export const CHECK_NOTE =
  'e-distribuzione non sempre segnala tutti i contatori coinvolti: se nella zona dei POD indicati ci sono utenze da verificare, controlla il loro POD su';

export function forwardHeader(received: Date | null): { text: string; html: string } {
  const when = received ? ` il ${romeDateTime(received)}` : '';
  const intro = `Avviso di e-distribuzione ricevuto${when}. Sotto ogni fornitura UtenzePA indica cosa alimenta.`;
  return {
    text: intro,
    html:
      '<div style="font-family:sans-serif;font-size:13px;color:#444;border-bottom:1px solid #ccc;padding-bottom:6px">' +
      `<p style="margin:0">${escapeHtml(intro)}</p>` +
      '</div>',
  };
}

// Promemoria dei POD non segnalati: sotto l'elenco dei POD (enrichText /
// enrichHtml), più grande del resto delle note di UtenzePA.
export function checkNote(): { text: string; html: string } {
  return {
    text: `${CHECK_NOTE} ${OUTAGE_CHECK_URL}`,
    html:
      '<p style="font-family:sans-serif;font-size:16px;font-weight:normal;color:#222;margin:12px 0">' +
      `${escapeHtml(CHECK_NOTE)} <a href="${OUTAGE_CHECK_URL}">${OUTAGE_CHECK_URL}</a></p>`,
  };
}
