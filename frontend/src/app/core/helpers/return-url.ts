// Pagina da riaprire dopo il login (link diretto senza sessione, sessione
// scaduta): passata al login come `returnUrl`. Solo percorsi interni
// dell'app: un indirizzo esterno sarebbe un open redirect.

const DASHBOARD = '/';

function isLoginUrl(url: string): boolean {
  return url === '/login' || url.startsWith('/login?') || url.startsWith('/login/');
}

export function safeReturnUrl(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/')) return DASHBOARD;
  // "//host" e "/\host" sono indirizzi esterni per il browser.
  if (raw.startsWith('//') || raw.startsWith('/\\')) return DASHBOARD;
  if (isLoginUrl(raw)) return DASHBOARD;
  return raw;
}

export function loginQueryParams(currentUrl: string): { returnUrl?: string } {
  const target = safeReturnUrl(currentUrl);
  return target === DASHBOARD ? {} : { returnUrl: target };
}
