import type {StatusInfo} from '../../core/helpers/entity-status';

// Stato della convenzione (calcolato dal backend, gemello di
// apis/consip-agreement/agreement-status.ts) e convenzione a cui aderire per
// un'utenza nuova. Attivazione = da quando si può aderire; scadenza = ultimo
// giorno per gli ordinativi.
// EXPIRED_IN_USE = scaduta ma con contratti ancora in corso.
export type AgreementStatus = 'UPCOMING' | 'ACTIVE' | 'EXPIRED' | 'EXPIRED_IN_USE' | 'UNKNOWN';

export const SUPPLY_KINDS = ['LIGHT', 'GAS', 'WATER', 'INTERNET', 'MOBILE', 'OTHER'] as const;

export const SUPPLY_KIND_LABEL: Record<string, string> = {
  LIGHT: 'Luce',
  GAS: 'Gas',
  WATER: 'Acqua',
  INTERNET: 'Connettività',
  MOBILE: 'Telefonia mobile',
  OTHER: 'Altro',
};

export const STATUS_OPTIONS: {label: string; value: AgreementStatus}[] = [
  {label: 'Attiva', value: 'ACTIVE'},
  {label: 'In arrivo', value: 'UPCOMING'},
  {label: 'Scaduta, contratti in corso', value: 'EXPIRED_IN_USE'},
  {label: 'Scaduta', value: 'EXPIRED'},
  {label: 'Senza date', value: 'UNKNOWN'},
];

// Ordine dell'elenco: attive, poi scadute con contratti in corso, poi in
// arrivo, scadute e senza date; a parità, scadenza dalla più lontana.
const STATUS_RANK: Record<AgreementStatus, number> = {
  ACTIVE: 0, EXPIRED_IN_USE: 1, UPCOMING: 2, EXPIRED: 3, UNKNOWN: 4,
};

export function compareAgreements(
  a: {status?: AgreementStatus; expiration_date?: DateLike},
  b: {status?: AgreementStatus; expiration_date?: DateLike},
): number {
  const rank = (x: {status?: AgreementStatus}) => (x.status ? STATUS_RANK[x.status] : 5);
  const day = (v: DateLike) => (v ? (typeof v === 'string' ? v.slice(0, 10) : toDay(v)) : '');
  return rank(a) - rank(b) || day(b.expiration_date).localeCompare(day(a.expiration_date));
}

function toDay(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export interface AgreementRef {
  id: number;
  name: string;
  activation_date: string | null;
  expiration_date: string | null;
}

export interface Recommendation {
  kind: string;
  current: AgreementRef | null;
  next: AgreementRef | null;
}

// Una voce del riquadro compatto: nomi brevi, le date nel tooltip.
export interface RecommendationLine {
  kind: string;
  label: string;
  currentName: string | null;
  currentId: number | null;
  nextName: string | null;
  nextId: number | null;
  tooltip: string;
}

type DateLike = Date | string | null | undefined;

// gg/mm/aaaa da 'AAAA-MM-GG' o da Date (giorno locale).
export function dayIt(v: DateLike): string {
  if (!v) return '';
  if (typeof v === 'string') {
    const [y, m, d] = v.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(v.getDate())}/${p(v.getMonth() + 1)}/${v.getFullYear()}`;
}

export function agreementBadge(
  status: AgreementStatus | undefined, activation: DateLike, expiration: DateLike, activeContracts = 0,
): StatusInfo | null {
  switch (status) {
    case 'UPCOMING':
      return {tone: 'info', label: 'In arrivo', icon: 'schedule',
        tooltip: expiration ? `Aderibile dal ${dayIt(activation)} al ${dayIt(expiration)}` : `Aderibile dal ${dayIt(activation)}`};
    case 'ACTIVE':
      return {tone: 'ok', label: 'Attiva', icon: 'event_available',
        tooltip: expiration ? `Aderibile fino al ${dayIt(expiration)}` : 'Aderibile, scadenza non indicata'};
    case 'EXPIRED_IN_USE':
      return {tone: 'warn', label: 'Scaduta, contratti in corso', icon: 'event_repeat',
        tooltip: `Ordinativi chiusi dal ${dayIt(expiration)}: ${activeContracts} `
          + (activeContracts === 1 ? 'contratto ancora in corso fino alla sua scadenza'
            : 'contratti ancora in corso fino alla loro scadenza')};
    case 'EXPIRED':
      return {tone: 'off', label: 'Scaduta', icon: 'event_busy',
        tooltip: `Ordinativi chiusi dal ${dayIt(expiration)} (i contratti già stipulati continuano)`};
    case 'UNKNOWN':
      return {tone: 'warn', label: 'Senza date', icon: 'help', tooltip: 'Indicare attivazione e scadenza'};
    default:
      return null;
  }
}

export function recommendationLines(list: Recommendation[]): RecommendationLine[] {
  return list.map(r => {
    const now = r.current
      ? `${r.current.name}: aderibile ${r.current.expiration_date ? `fino al ${dayIt(r.current.expiration_date)}` : 'senza scadenza indicata'}`
      : 'Nessuna convenzione attiva';
    const then = r.next ? `; poi ${r.next.name} dal ${dayIt(r.next.activation_date)}` : '';
    return {
      kind: r.kind,
      label: SUPPLY_KIND_LABEL[r.kind] ?? r.kind,
      currentName: r.current?.name ?? null,
      currentId: r.current?.id ?? null,
      nextName: r.next?.name ?? null,
      nextId: r.next?.id ?? null,
      tooltip: now + then,
    };
  });
}
