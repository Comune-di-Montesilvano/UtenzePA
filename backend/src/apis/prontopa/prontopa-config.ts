// Collegamento con ProntoPA (segnalazioni di guasti). Un solo segreto, uguale nelle
// due applicazioni: chi chiama lo manda come Bearer, chi riceve lo confronta. Apre
// solo letture, da entrambe le parti.
const MIN_TOKEN_LENGTH = 32;

// null = collegamento spento (segreto assente o troppo corto).
export function prontopaToken(env: NodeJS.ProcessEnv): string | null {
  const token = (env.PRONTOPA_TOKEN ?? '').trim();
  return token.length >= MIN_TOKEN_LENGTH ? token : null;
}

// null = indirizzo di ProntoPA assente o non valido: nessun conteggio nelle schede.
export function prontopaUrl(env: NodeJS.ProcessEnv): string | null {
  const url = (env.PRONTOPA_URL ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(url) ? url : null;
}
