// Differenze trovate dall'import rispetto all'anagrafica: l'import non la
// modifica mai, le segnala (dashboard ed elenco fatture).
export enum ImportIssueType {
  UNKNOWN_UTILITY = 'UNKNOWN_UTILITY',
  CIG_MISMATCH = 'CIG_MISMATCH',
  SUPPLIER_NAME_MISMATCH = 'SUPPLIER_NAME_MISMATCH',
  MISSING_COMMITMENT = 'MISSING_COMMITMENT',
  PERIOD_COVERED = 'PERIOD_COVERED',
  MIXED_CONTRACTS = 'MIXED_CONTRACTS',
  BATCH_NOT_SUPPORTED = 'BATCH_NOT_SUPPORTED',
  // Bloccante: POD trovato ma matricola diversa da quella in anagrafica.
  METER_MISMATCH = 'METER_MISMATCH',
  // Il pattern legge dati dal PDF ma in questa fattura non li trova (PDF assente o
  // layout cambiato): la fattura si importa, il pattern va controllato.
  PDF_DATA_MISSING = 'PDF_DATA_MISSING',
  // Lettura del contatore più bassa della precedente (stesso contatore): non importata.
  READING_DECREASING = 'READING_DECREASING',
  // Righe su un'utenza cessata o volturata, fuori dai periodi a carico del Comune
  // (stessa regola e tolleranza dell'anomalia «Fatture fuori dai periodi di attività»).
  UTILITY_NOT_ACTIVE = 'UTILITY_NOT_ACTIVE',
  // Due o più pattern del fornitore riconoscono la fattura alla pari: non se ne usa
  // nessuno e la fattura resta ferma finché non se ne corregge o elimina uno.
  PATTERN_AMBIGUOUS = 'PATTERN_AMBIGUOUS',
  // Matricola della fattura già di un'altra utenza non cancellata: non scritta
  // sull'utenza della riga (la fattura si importa lo stesso).
  METER_CONFLICT = 'METER_CONFLICT',
}
