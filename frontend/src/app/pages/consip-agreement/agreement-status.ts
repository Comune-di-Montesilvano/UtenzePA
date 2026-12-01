import type {StatusInfo} from '../../core/helpers/entity-status';

// Stato della convenzione (calcolato dal backend, gemello di
// apis/consip-agreement/agreement-status.ts) e convenzione a cui aderire per
// un'utenza nuova. Attivazione = da quando si può aderire; scadenza = ultimo
// giorno per gli ordinativi.
export type AgreementStatus = 'UPCOMING' | 'ACTIVE' | 'EXPIRED' | 'UNKNOWN';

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
  {label: 'Scaduta', value: 'EXPIRED'},
  {label: 'Senza date', value: 'UNKNOWN'},
];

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

export interface RecommendationLine {
  kind: string;
  label: string;
  current: string;
  currentId: number | null;
  next: string | null;
  nextId: number | null;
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

export function agreementBadge(status: AgreementStatus | undefined, activation: DateLike, expiration: DateLike): StatusInfo | null {
  switch (status) {
    case 'UPCOMING':
      return {tone: 'info', label: 'In arrivo', icon: 'schedule',
        tooltip: expiration ? `Aderibile dal ${dayIt(activation)} al ${dayIt(expiration)}` : `Aderibile dal ${dayIt(activation)}`};
    case 'ACTIVE':
      return {tone: 'ok', label: 'Attiva', icon: 'event_available',
        tooltip: expiration ? `Aderibile fino al ${dayIt(expiration)}` : 'Aderibile, scadenza non indicata'};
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
  return list.map(r => ({
    kind: r.kind,
    label: SUPPLY_KIND_LABEL[r.kind] ?? r.kind,
    current: r.current
      ? r.current.name + (r.current.expiration_date ? ` fino al ${dayIt(r.current.expiration_date)}` : '')
      : 'Nessuna convenzione attiva',
    currentId: r.current?.id ?? null,
    next: r.next ? `poi ${r.next.name} dal ${dayIt(r.next.activation_date)}` : null,
    nextId: r.next?.id ?? null,
  }));
}
