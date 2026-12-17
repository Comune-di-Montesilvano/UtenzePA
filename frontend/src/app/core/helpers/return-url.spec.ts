import { loginQueryParams, safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it('tiene un percorso interno con query', () => {
    expect(safeReturnUrl('/utilities?selectedId=12')).toBe('/utilities?selectedId=12');
  });

  it('valori assenti o vuoti: dashboard', () => {
    expect(safeReturnUrl(null)).toBe('/');
    expect(safeReturnUrl(undefined)).toBe('/');
    expect(safeReturnUrl('')).toBe('/');
  });

  it('rifiuta indirizzi esterni (open redirect)', () => {
    expect(safeReturnUrl('https://evil.example')).toBe('/');
    expect(safeReturnUrl('//evil.example')).toBe('/');
    expect(safeReturnUrl('/\\evil.example')).toBe('/');
    expect(safeReturnUrl('javascript:alert(1)')).toBe('/');
  });

  it('non torna al login', () => {
    expect(safeReturnUrl('/login')).toBe('/');
    expect(safeReturnUrl('/login?returnUrl=%2Fx')).toBe('/');
  });
});

describe('loginQueryParams', () => {
  it('porta la pagina richiesta', () => {
    expect(loginQueryParams('/building?selectedId=3')).toEqual({ returnUrl: '/building?selectedId=3' });
  });

  it('niente parametro per dashboard o login', () => {
    expect(loginQueryParams('/')).toEqual({});
    expect(loginQueryParams('/login')).toEqual({});
    expect(loginQueryParams('')).toEqual({});
  });
});
