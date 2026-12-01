// Stato della convenzione CONSIP dalle sue date (mai salvato) e convenzione a
// cui aderire per un'utenza nuova, per tipo di fornitura.
// Attivazione = da quando si può aderire; scadenza = ultimo giorno per gli
// ordinativi (i contratti già stipulati continuano dopo).

export type AgreementStatus = 'UPCOMING' | 'ACTIVE' | 'EXPIRED' | 'UNKNOWN';

// Tipo di fornitura: i tipi di utenza più la telefonia mobile e «altro».
export const SUPPLY_KINDS = ['LIGHT', 'GAS', 'WATER', 'INTERNET', 'MOBILE', 'OTHER'] as const;
export type SupplyKind = (typeof SUPPLY_KINDS)[number];

type DateLike = Date | string | null | undefined;

export interface AgreementDates {
  activation_date: DateLike;
  expiration_date: DateLike;
}

// 'AAAA-MM-GG': stringhe come arrivano, Date come giorno locale.
export function ymd(v: DateLike): string | null {
  if (!v) return null;
  if (typeof v === 'string') return v.slice(0, 10);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
}

const ROME_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function romeToday(now = new Date()): string {
  return ROME_DAY.format(now);
}

// Attivazione futura = in arrivo; scadenza passata = scaduta; senza
// attivazione conta solo la scadenza; senza date = sconosciuto.
export function agreementStatus(a: AgreementDates, today: string): AgreementStatus {
  const from = ymd(a.activation_date);
  const to = ymd(a.expiration_date);
  if (from && from > today) return 'UPCOMING';
  if (to && to < today) return 'EXPIRED';
  if (!from && !to) return 'UNKNOWN';
  return 'ACTIVE';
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

type Candidate = AgreementDates & {
  id: number;
  name: string;
  kind: string | null;
  safeguard: boolean;
};

const ref = (a: Candidate): AgreementRef => ({
  id: a.id,
  name: a.name,
  activation_date: ymd(a.activation_date),
  expiration_date: ymd(a.expiration_date),
});

// Per ogni tipo presente: attiva che scade più tardi (senza scadenza in fondo)
// e prossima in arrivo (attivazione più vicina). Salvaguardia e convenzioni
// senza tipo non si propongono.
export function recommendations(list: Candidate[], today: string): Recommendation[] {
  const usable = list.filter((a) => a.kind && !a.safeguard);
  const kinds = [...new Set(usable.map((a) => a.kind as string))].sort(
    (x, y) =>
      (SUPPLY_KINDS as readonly string[]).indexOf(x) -
      (SUPPLY_KINDS as readonly string[]).indexOf(y),
  );
  return kinds.map((kind) => {
    const own = usable.filter((a) => a.kind === kind);
    const active = own
      .filter((a) => agreementStatus(a, today) === 'ACTIVE')
      .sort((x, y) =>
        (ymd(y.expiration_date) ?? '0000').localeCompare(ymd(x.expiration_date) ?? '0000'),
      );
    const upcoming = own
      .filter((a) => agreementStatus(a, today) === 'UPCOMING')
      .sort((x, y) =>
        (ymd(x.activation_date) as string).localeCompare(ymd(y.activation_date) as string),
      );
    return {
      kind,
      current: active[0] ? ref(active[0]) : null,
      next: upcoming[0] ? ref(upcoming[0]) : null,
    };
  });
}
