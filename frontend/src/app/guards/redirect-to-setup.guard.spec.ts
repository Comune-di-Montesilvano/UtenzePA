import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap, provideRouter, Router, UrlTree } from '@angular/router';
import { RedirectToSetupGuard } from './redirect-to-setup.guard';
import { AuthService } from '../services/auth.service';
import { SetupService } from '../services/setup.service';

describe('RedirectToSetupGuard', () => {
  let auth: { authenticated: boolean };
  let setup: { getStatus: () => Promise<boolean> };
  let guard: RedirectToSetupGuard;
  let router: Router;

  beforeEach(() => {
    auth = { authenticated: false };
    setup = { getStatus: () => Promise.resolve(false) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: SetupService, useValue: setup },
      ],
    });
    guard = TestBed.inject(RedirectToSetupGuard);
    router = TestBed.inject(Router);
  });

  const route = (params: Record<string, string> = {}) =>
    ({ queryParamMap: convertToParamMap(params) }) as ActivatedRouteSnapshot;

  it('senza sessione mostra il login', async () => {
    expect(await guard.canActivate(route())).toBe(true);
  });

  it('già autenticato: dal login alla dashboard', async () => {
    auth.authenticated = true;
    const result = await guard.canActivate(route());
    expect(router.serializeUrl(result as UrlTree)).toBe('/');
  });

  it('già autenticato: dal login alla pagina richiesta', async () => {
    auth.authenticated = true;
    const result = await guard.canActivate(route({ returnUrl: '/utilities?selectedId=12' }));
    expect(router.serializeUrl(result as UrlTree)).toBe('/utilities?selectedId=12');
  });

  it('già autenticato: returnUrl esterno ignorato', async () => {
    auth.authenticated = true;
    const result = await guard.canActivate(route({ returnUrl: '//evil.example' }));
    expect(router.serializeUrl(result as UrlTree)).toBe('/');
  });
});
