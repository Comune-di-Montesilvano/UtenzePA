export enum HardType {
  WATER = 'WATER',
  LIGHT = 'LIGHT',
  GAS = 'GAS',
  INTERNET = 'INTERNET',
}

export const HardTypeDescription: Record<HardType, string> = {
  [HardType.WATER]: 'Acqua',
  [HardType.LIGHT]: 'Luce',
  [HardType.GAS]: 'Gas',
  [HardType.INTERNET]: 'Internet',
};

const hardTypeValues = Object.values(HardType).filter((v): v is HardType => typeof v === 'string');

export const HardTypeOptions = hardTypeValues.map(value => ({
  label: HardTypeDescription[value],
  value
}));

export const HardTypeIcon: Record<HardType, string> = {
  [HardType.WATER]: 'fa fa-tint',
  [HardType.LIGHT]: 'fa fa-bolt',
  [HardType.GAS]: 'fa fa-fire',
  [HardType.INTERNET]: 'fa fa-globe',
};

// Colori dei tipi contatore: fissi, definiti una volta sola in styles.scss
// (--type-*). Testo e icone sulla pagina: segue il tema chiaro/scuro.
export const HardTypeColor: Record<HardType, string> = {
  [HardType.WATER]: 'var(--type-water)',
  [HardType.LIGHT]: 'var(--type-light)',
  [HardType.GAS]: 'var(--type-gas)',
  [HardType.INTERNET]: 'var(--type-internet)',
};

// Fondo pieno con icona bianca (segnaposto della mappa): stesso colore nei due temi.
export const HardTypePinColor: Record<HardType, string> = {
  [HardType.WATER]: 'var(--type-water-solid)',
  [HardType.LIGHT]: 'var(--type-light-solid)',
  [HardType.GAS]: 'var(--type-gas-solid)',
  [HardType.INTERNET]: 'var(--type-internet-solid)',
};

// Icone Material per il tipo utenza (schede e tabelle nuove); HardTypeIcon
// (font-awesome) resta per gli usi esistenti.
export const HardTypeMatIcon: Record<HardType, string> = {
  [HardType.WATER]: 'water_drop',
  [HardType.LIGHT]: 'bolt',
  [HardType.GAS]: 'local_fire_department',
  [HardType.INTERNET]: 'wifi',
};

export namespace HardType {
  export function items(): { idx: number; label: string; icon: string; color: string; value: HardType }[] {
    return hardTypeValues.map((value, idx) => ({
      idx,
      label: HardTypeDescription[value],
      icon: HardTypeIcon[value],
      color: HardTypeColor[value],
      value,
    }));
  }
}
