import type {TOption} from '../types/option.interface';

// Toponimi dell'indirizzo, comuni a immobili, impianti e complessi.
export const TOPONYMS = ['Contrada', 'Corso', 'Largo', 'Piazza', 'Strada', 'Via', 'Viale'] as const;

// Valore salvato → toponimo dell'elenco con le maiuscole giuste («via» → «Via»);
// un valore fuori elenco (dati importati) resta com'è.
export function normalizeToponym(value: string | null | undefined): string {
  const v = (value ?? '').trim();
  return TOPONYMS.find(t => t.toLowerCase() === v.toLowerCase()) ?? v;
}

// Opzioni del menu; un valore salvato fuori elenco resta scelto (e sceglibile).
export function toponymOptions(current?: string | null): TOption[] {
  const options: TOption[] = TOPONYMS.map(t => ({label: t, value: t}));
  const v = normalizeToponym(current);
  return v && !TOPONYMS.some(t => t === v) ? [...options, {label: v, value: v}] : options;
}
