// Classe del contatore gas (UNI EN 1359 / 12261 / 12480): portata massima
// in m³/h. Pesa sulla quota fissa di distribuzione. Solo utenze gas.
export enum MeterClass {
  G4 = 'G4',
  G6 = 'G6',
  G10 = 'G10',
  G16 = 'G16',
  G25 = 'G25',
  G40 = 'G40',
  G65 = 'G65',
  G100 = 'G100',
  G160 = 'G160',
  G250 = 'G250',
  G400 = 'G400',
  G650 = 'G650',
  G1000 = 'G1000',
}

// Come si legge il contatore: teleletto (gas smart meter, luce 2G/1G
// telegestito) o lettura manuale. Tutti i tipi tranne Internet.
export enum MeterReadingMode {
  REMOTE = 'REMOTE',
  MANUAL = 'MANUAL',
}

// Giorni senza letture reali oltre i quali un contatore teleletto è «fermo».
export const REMOTE_READING_STALE_DAYS = 60;
