// Differenze trovate dall'import fatture dalla PEC (backend ImportIssueType).
export type ImportIssueType =
  | 'UNKNOWN_UTILITY'
  | 'CIG_MISMATCH'
  | 'SUPPLIER_NAME_MISMATCH'
  | 'MISSING_COMMITMENT'
  | 'PERIOD_COVERED'
  | 'MIXED_CONTRACTS'
  | 'BATCH_NOT_SUPPORTED'
  | 'METER_MISMATCH'
  | 'PDF_DATA_MISSING'
  | 'READING_DECREASING'
  | 'UTILITY_NOT_ACTIVE'
  | 'PATTERN_AMBIGUOUS'
  | 'METER_CONFLICT';

export const IMPORT_ISSUE_LABELS: Record<ImportIssueType, string> = {
  UNKNOWN_UTILITY: 'Utenza sconosciuta',
  CIG_MISMATCH: 'CIG diverso dal contratto',
  SUPPLIER_NAME_MISMATCH: 'Ragione sociale diversa',
  MISSING_COMMITMENT: 'Impegno mancante',
  PERIOD_COVERED: 'Periodo di consumo già coperto',
  MIXED_CONTRACTS: 'Contratti diversi sulle righe',
  BATCH_NOT_SUPPORTED: 'File con più fatture (lotto)',
  METER_MISMATCH: 'Matricola diversa (import fermo)',
  PDF_DATA_MISSING: 'Dati dal PDF non trovati',
  READING_DECREASING: 'Lettura più bassa della precedente',
  UTILITY_NOT_ACTIVE: 'Utenza cessata o volturata',
  PATTERN_AMBIGUOUS: 'Più pattern alla pari',
  METER_CONFLICT: "Matricola già di un'altra utenza",
};

// Tipi legati a una fattura di UtenzePA (il lotto non ne ha una).
export const INVOICE_ISSUE_SIGNAL_TYPES: ImportIssueType[] = [
  'UNKNOWN_UTILITY',
  'CIG_MISMATCH',
  'SUPPLIER_NAME_MISMATCH',
  'MISSING_COMMITMENT',
  'PERIOD_COVERED',
  'MIXED_CONTRACTS',
  'PDF_DATA_MISSING',
  'READING_DECREASING',
  'UTILITY_NOT_ACTIVE',
  'METER_CONFLICT',
];

export const importIssueLabel = (type: string): string =>
  IMPORT_ISSUE_LABELS[type as ImportIssueType] ?? type;

export interface ImportIssueGroup<T> {
  key: string;
  type: string;
  detail: string;
  pattern: string | null;
  items: T[];
}

// Stessa causa (tipo, testo e pattern) = una voce sola, con le fatture contate:
// es. «letture non trovate» dello stesso pattern su 30 fatture. Ordine del primo.
export function groupImportIssues<T extends {type: string; detail: string; pattern?: string | null}>(
  items: T[],
): ImportIssueGroup<T>[] {
  const groups = new Map<string, ImportIssueGroup<T>>();
  for (const item of items) {
    const pattern = item.pattern ?? null;
    const key = `${item.type}|${pattern ?? ''}|${item.detail}`;
    const group = groups.get(key) ?? {key, type: item.type, detail: item.detail, pattern, items: []};
    group.items.push(item);
    groups.set(key, group);
  }
  return [...groups.values()];
}
