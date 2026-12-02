// Numeri all'italiana in tutta l'app: punto per le migliaia SEMPRE (anche a
// 4 cifre: it-IT di Intl scrive «9000» ma «90.000») e virgola per i decimali.
// Unica fonte: niente toLocaleString('it-IT') sparsi nei componenti.

type NumberLike = number | string | null | undefined;

function toNumber(value: NumberLike): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** 1234.5 → «1.234,5»; null/vuoto/non numerico → ''. */
export function formatNumber(value: NumberLike, minDecimals = 0, maxDecimals = minDecimals): string {
  const n = toNumber(value);
  if (n === null) return '';
  const plain = n.toLocaleString('en-US', {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: Math.max(minDecimals, maxDecimals),
    useGrouping: false,
  });
  const [intPart, decPart] = plain.split('.');
  const negative = intPart.startsWith('-');
  const digits = negative ? intPart.slice(1) : intPart;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  // -0 dopo l'arrotondamento: niente segno.
  const sign = negative && /[1-9]/.test(plain) ? '-' : '';
  return sign + grouped + (decPart ? `,${decPart}` : '');
}

/** Importo in euro: «1.234,50 €»; null/vuoto → ''. */
export function formatEuro(value: NumberLike): string {
  const text = formatNumber(value, 2);
  return text ? `${text} €` : '';
}
