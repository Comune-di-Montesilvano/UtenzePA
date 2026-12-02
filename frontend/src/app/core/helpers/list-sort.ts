// Ordinamento degli elenchi, uguale per tutti: vuoti sempre in fondo, numeri
// (anche in forma di testo: i DECIMAL arrivano come «120.50») come numeri,
// il resto in ordine alfabetico italiano senza distinguere maiuscole.

/** Numero o testo che è un numero; altrimenti null. */
export function toSortNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v)) return Number(v);
  return null;
}

const isEmpty = (v: unknown): boolean => v === null || v === undefined || v === '';

/** Confronto per Array.sort; order = 1 crescente, -1 decrescente. */
export function compareSortValues(v1: unknown, v2: unknown, order: number): number {
  const e1 = isEmpty(v1), e2 = isEmpty(v2);
  if (e1 || e2) return e1 === e2 ? 0 : e1 ? 1 : -1;
  const n1 = toSortNumber(v1), n2 = toSortNumber(v2);
  if (n1 !== null && n2 !== null) return order * (n1 - n2);
  if (v1 instanceof Date && v2 instanceof Date) return order * (v1.getTime() - v2.getTime());
  if (typeof v1 === 'boolean' && typeof v2 === 'boolean') return order * (Number(v1) - Number(v2));
  return order * String(v1).localeCompare(String(v2), 'it', {sensitivity: 'base'});
}

export interface SavedSort {
  active: string;
  direction: 'asc' | 'desc' | '';
}

/** Ordinamento ricordato per elenco (localStorage `list-sort:<chiave>`); vuoto se assente o rovinato. */
export function readSavedSort(listKey: string): SavedSort {
  try {
    const saved = JSON.parse(localStorage.getItem(`list-sort:${listKey}`) ?? 'null') as {active?: string; direction?: string} | null;
    if (saved?.active && (saved.direction === 'asc' || saved.direction === 'desc')) {
      return {active: saved.active, direction: saved.direction};
    }
  } catch {
    // valore rovinato: nessun ordinamento
  }
  return {active: '', direction: ''};
}

/** Salva l'ordinamento scelto (direzione vuota = lo dimentica). */
export function saveSort(listKey: string, sort: {active: string; direction: string}): void {
  const key = `list-sort:${listKey}`;
  try {
    if (sort.direction) localStorage.setItem(key, JSON.stringify({active: sort.active, direction: sort.direction}));
    else localStorage.removeItem(key);
  } catch {
    // storage non disponibile: vale solo per questa sessione
  }
}

/** sortData per MatTableDataSource: valori dall'accessor, confronto comune. */
export function listSortData<T>(value: (item: T, column: string) => unknown) {
  return (data: T[], sort: {active: string; direction: string}): T[] => {
    if (!sort.active || sort.direction === '') return data;
    const order = sort.direction === 'asc' ? 1 : -1;
    return [...data].sort((a, b) => compareSortValues(value(a, sort.active), value(b, sort.active), order));
  };
}
