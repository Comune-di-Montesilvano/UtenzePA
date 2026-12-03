// Dopo un rilascio una pagina aperta da prima chiede chunk con l'hash vecchio,
// che il nuovo container non ha più (404, "Failed to fetch dynamically imported
// module"): la scheda non si apre. Si ricarica la pagina, che prende
// index.html (no-cache) e i bundle nuovi. Al massimo una volta ogni minuto,
// per non entrare in un ciclo se il chunk manca davvero.
const KEY = 'utenzepa-chunk-reload';
const PATTERN = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

export function reloadOnChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (!PATTERN.test(message)) return false;
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

// Import dinamico che ricarica la pagina se il chunk non esiste più. Durante
// il ricaricamento la promessa resta in sospeso: niente toast di errore né
// segnalazione a GlitchTip per un errore che il ricaricamento risolve.
export function loadChunk<T>(load: () => Promise<T>): Promise<T> {
  return load().catch(error => {
    if (reloadOnChunkError(error)) return new Promise<T>(() => undefined);
    throw error;
  });
}

// ErrorHandler globale: un chunk mancante sfuggito a loadChunk (rotte lazy,
// import senza helper) ricarica la pagina invece di finire in GlitchTip;
// tutto il resto passa all'handler di Sentry.
export function chunkAwareErrorHandler(inner: {handleError(error: unknown): void}): {handleError(error: unknown): void} {
  return {
    handleError(error: unknown): void {
      // Promesse rifiutate: Zone le avvolge con l'errore in `rejection`.
      const cause = (error as {rejection?: unknown} | null)?.rejection ?? error;
      if (reloadOnChunkError(cause)) return;
      inner.handleError(error);
    },
  };
}
