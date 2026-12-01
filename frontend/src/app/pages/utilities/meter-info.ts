import {TOption} from '../../core/types/option.interface';

// Gemello di backend/src/apis/utility/meter-info.ts.

// Classe del contatore gas: portata massima in m³/h. Solo utenze gas.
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

// Teleletto (gas smart meter, luce telegestita) o lettura manuale.
export enum MeterReadingMode {
  REMOTE = 'REMOTE',
  MANUAL = 'MANUAL',
}

export const METER_READING_MODE_LABEL: Record<MeterReadingMode, string> = {
  [MeterReadingMode.REMOTE]: 'Telelettura',
  [MeterReadingMode.MANUAL]: 'Lettura manuale',
};

export const METER_CLASS_OPTIONS: TOption[] = Object.values(MeterClass)
  .map(c => ({label: c, value: c}));

export const METER_READING_MODE_OPTIONS: TOption[] = Object.values(MeterReadingMode)
  .map(m => ({label: METER_READING_MODE_LABEL[m], value: m}));
